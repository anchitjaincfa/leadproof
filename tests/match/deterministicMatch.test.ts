/**
 * Matching is deterministic by external id first (CONTRACT.md §5). Fuzzy matching is out of scope.
 *
 * The two properties that matter most:
 *   - an UNMATCHED fee is FIRST CLASS: visible, reasoned, never dropped
 *   - a REJECTED candidate attaches to the CANDIDATE, so rejecting A leaves B possible
 */

import { describe, expect, it } from 'vitest';
import { ingest } from '@/engine/ingest';
import type { NormalizedChargeRow, NormalizedLeadRow } from '@/engine/ingest';
import { applyMatchDecision, deriveMatchState, matchFeesToLeads, resolveFee } from '@/engine/match';
import { chargeRow, leadRow, persona, request, CLOCK } from '../ingest/fixtures';

function charges(rows: readonly Record<string, unknown>[]): readonly NormalizedChargeRow[] {
  const result = ingest('charges', request(rows));
  if (result.rejected.length > 0) {
    throw new Error(`FIXTURE_REJECTED_${result.rejected[0].error_code}`);
  }
  return result.accepted.map((row) => row.normalized_payload);
}

function leads(rows: readonly Record<string, unknown>[]): readonly NormalizedLeadRow[] {
  const result = ingest('leads', request(rows));
  if (result.rejected.length > 0) {
    throw new Error(`FIXTURE_REJECTED_${result.rejected[0].error_code}`);
  }
  return result.accepted.map((row) => row.normalized_payload);
}

/** A second lead on the SAME project, so a project-keyed charge has two candidates. */
function siblingLeadRow(): Record<string, unknown> {
  return leadRow({
    external_lead_id: 'ANGI-LEAD-X02',
    lead_delivered_at: '2026-08-19T14:00:00.000Z',
    customer_request_submitted_at: '2026-08-19T13:00:00.000Z',
  });
}

describe('deterministic id matching', () => {
  it('confirms a fee whose billing export names the lead', () => {
    const [aggregate] = matchFeesToLeads({
      charges: charges([chargeRow()]),
      leads: leads([leadRow()]),
      proposed_at: CLOCK,
    });
    expect(aggregate.match_state).toBe('CONFIRMED');
    expect(aggregate.lead_id).toBe('lead-angi-x01');
    expect(aggregate.candidates).toHaveLength(1);
    expect(aggregate.candidates[0].match_basis).toBe('EXTERNAL_LEAD_ID');
    expect(aggregate.unmatched_reason_code).toBeNull();
  });

  it('applies the confirmed lead to the fee, and only then', () => {
    const feeRows = charges([chargeRow()]);
    const [aggregate] = matchFeesToLeads({
      charges: feeRows,
      leads: leads([leadRow()]),
      proposed_at: CLOCK,
    });
    expect(feeRows[0].fee.lead_id).toBeNull();
    expect(resolveFee(feeRows[0], aggregate).lead_id).toBe('lead-angi-x01');
  });

  it('never guesses when the named lead is missing', () => {
    const [aggregate] = matchFeesToLeads({
      charges: charges([chargeRow()]),
      leads: [],
      proposed_at: CLOCK,
    });
    expect(aggregate.match_state).toBe('UNMATCHED');
    expect(aggregate.candidates).toEqual([]);
    expect(aggregate.unmatched_reason_code).toBe('EXTERNAL_LEAD_ID_NOT_FOUND');
  });

  it('keeps a charge with no linking identifier as a first-class unmatched fee', () => {
    const [aggregate] = matchFeesToLeads({
      charges: charges([
        chargeRow({
          external_lead_id: null,
          external_project_id: null,
          customer_display_name: null,
          customer_phone_e164: null,
        }),
      ]),
      leads: leads([leadRow()]),
      proposed_at: CLOCK,
    });
    expect(aggregate.match_state).toBe('UNMATCHED');
    expect(aggregate.lead_id).toBeNull();
    expect(aggregate.unmatched_reason_code).toBe('NO_LINKING_IDENTIFIER_IN_CHARGE');
    // Still present in the output. Never silently dropped.
    expect(aggregate.external_fee_id).toBe('ANGI-FEE-X01');
  });

  it('proposes, never confirms, from a project id alone', () => {
    const [aggregate] = matchFeesToLeads({
      charges: charges([chargeRow({ external_lead_id: null })]),
      leads: leads([leadRow(), siblingLeadRow()]),
      proposed_at: CLOCK,
    });
    expect(aggregate.match_state).toBe('PROPOSED');
    expect(aggregate.candidates).toHaveLength(2);
    expect(aggregate.candidates.every((c) => c.decision === 'PENDING')).toBe(true);
    expect(aggregate.candidates.every((c) => c.match_basis === 'EXTERNAL_PROJECT_ID')).toBe(true);
    expect(aggregate.lead_id).toBeNull();
  });

  it('proposes on exact registry-phone equality inside the fee window', () => {
    const [aggregate] = matchFeesToLeads({
      charges: charges([chargeRow({ external_lead_id: null, external_project_id: null })]),
      leads: leads([leadRow({ external_project_id: 'ANGI-PROJ-X09' })]),
      proposed_at: CLOCK,
    });
    expect(aggregate.match_state).toBe('PROPOSED');
    expect(aggregate.candidates[0].match_basis).toBe('EXACT_PHONE_IN_FEE_WINDOW');
  });

  it('does not propose a phone match outside the 45-day fee window', () => {
    const [aggregate] = matchFeesToLeads({
      charges: charges([
        chargeRow({
          external_lead_id: null,
          external_project_id: null,
          fee_incurred_at: '2026-11-01T15:00:00.000Z',
        }),
      ]),
      leads: leads([leadRow({ external_project_id: 'ANGI-PROJ-X09' })]),
      proposed_at: CLOCK,
    });
    expect(aggregate.match_state).toBe('UNMATCHED');
  });
});

describe('candidate decisions', () => {
  const chargeRows = charges([chargeRow({ external_lead_id: null })]);
  const leadRows = leads([leadRow(), siblingLeadRow()]);

  function fresh() {
    const [aggregate] = matchFeesToLeads({
      charges: chargeRows,
      leads: leadRows,
      proposed_at: CLOCK,
    });
    return aggregate;
  }

  it('rejecting one candidate leaves its sibling alive', () => {
    const aggregate = fresh();
    const [first, second] = aggregate.candidates;
    const next = applyMatchDecision(
      aggregate,
      {
        match_candidate_id: first.match_candidate_id,
        decision: 'REJECTED',
        decided_at: CLOCK,
        decided_by: '00000000-0000-4000-8000-000000000009',
        note_code: 'MATCH_REJECTED_BY_OPERATOR',
      },
      chargeRows[0],
      leadRows,
    );

    expect(next.match_state).toBe('PROPOSED');
    expect(next.candidates).toHaveLength(2);
    const rejected = next.candidates.find((c) => c.match_candidate_id === first.match_candidate_id);
    const survivor = next.candidates.find((c) => c.match_candidate_id === second.match_candidate_id);
    expect(rejected?.decision).toBe('REJECTED');
    expect(survivor?.decision).toBe('PENDING');
    expect(next.lead_id).toBeNull();
  });

  it('confirming a sibling after rejecting the first still links the fee', () => {
    const aggregate = fresh();
    const [first, second] = aggregate.candidates;
    const afterReject = applyMatchDecision(
      aggregate,
      {
        match_candidate_id: first.match_candidate_id,
        decision: 'REJECTED',
        decided_at: CLOCK,
        decided_by: '00000000-0000-4000-8000-000000000009',
        note_code: 'MATCH_REJECTED_BY_OPERATOR',
      },
      chargeRows[0],
      leadRows,
    );
    const afterConfirm = applyMatchDecision(
      afterReject,
      {
        match_candidate_id: second.match_candidate_id,
        decision: 'CONFIRMED',
        decided_at: CLOCK,
        decided_by: '00000000-0000-4000-8000-000000000009',
        note_code: 'MATCH_CONFIRMED_BY_OPERATOR',
      },
      chargeRows[0],
      leadRows,
    );

    expect(afterConfirm.match_state).toBe('CONFIRMED');
    expect(afterConfirm.lead_id).toBe(second.lead_id);
  });

  it('rejecting every candidate collapses to UNMATCHED with a reason, not to silence', () => {
    let aggregate = fresh();
    for (const candidate of [...aggregate.candidates]) {
      aggregate = applyMatchDecision(
        aggregate,
        {
          match_candidate_id: candidate.match_candidate_id,
          decision: 'REJECTED',
          decided_at: CLOCK,
          decided_by: '00000000-0000-4000-8000-000000000009',
          note_code: 'MATCH_REJECTED_BY_OPERATOR',
        },
        chargeRows[0],
        leadRows,
      );
    }
    expect(aggregate.match_state).toBe('UNMATCHED');
    expect(aggregate.unmatched_reason_code).toBe('ALL_CANDIDATES_REJECTED');
  });

  it('confirming one candidate closes its siblings, because a fee maps to 0..1 leads', () => {
    const aggregate = fresh();
    const next = applyMatchDecision(
      aggregate,
      {
        match_candidate_id: aggregate.candidates[0].match_candidate_id,
        decision: 'CONFIRMED',
        decided_at: CLOCK,
        decided_by: '00000000-0000-4000-8000-000000000009',
        note_code: 'MATCH_CONFIRMED_BY_OPERATOR',
      },
      chargeRows[0],
      leadRows,
    );
    expect(next.candidates.filter((c) => c.decision === 'CONFIRMED')).toHaveLength(1);
    expect(next.candidates.filter((c) => c.decision === 'PENDING')).toHaveLength(0);
  });

  it('derives fee state from candidate decisions only', () => {
    expect(deriveMatchState([])).toBe('UNMATCHED');
    const base = {
      match_candidate_id: 'case-angi-x01-mc-1',
      lead_fee_id: 'fee-angi-x01',
      lead_id: 'lead-angi-x01',
      match_basis: 'EXTERNAL_PROJECT_ID' as const,
      confidence: 0.6,
      proposed_at: CLOCK,
      decided_at: null,
      decided_by: null,
      note_code: null,
    };
    expect(deriveMatchState([{ ...base, decision: 'PENDING' }])).toBe('PROPOSED');
    expect(deriveMatchState([{ ...base, decision: 'REJECTED' }])).toBe('UNMATCHED');
    expect(
      deriveMatchState([
        { ...base, decision: 'REJECTED' },
        { ...base, match_candidate_id: 'case-angi-x01-mc-2', decision: 'CONFIRMED' },
      ]),
    ).toBe('CONFIRMED');
  });
});

describe('registry identity', () => {
  it('every identity hint the matcher compares comes from the closed registry', () => {
    expect(persona('P01').phone_e164).toMatch(/^\+15550100\d{3}$/);
  });
});
