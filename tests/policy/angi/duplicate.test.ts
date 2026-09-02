/**
 * CONTRACT.md §3b — ANGI_DUPLICATE.
 *
 * The relation is DIRECTIONAL (the target is always the later fee) and NON-TRANSITIVE.
 * With A at day 0, B at day 30 and C at day 60: B->A and C->B qualify, C->A does not.
 * Closing that relation transitively would invent a claim Angi never allowed.
 */

import { describe, expect, it } from 'vitest';
import { rollupGroundResult } from '@/contracts/rollup';
import type { EvaluationInput, LeadFeeInput, LeadInput } from '@/contracts/evaluation';
import { angiDuplicateGround, selectAngiDuplicateComparator } from '@/policy/angi';
import { MS_DAY, fact, fee, input, lead, predicateOf, shift } from './support';

const DAY0 = '2026-06-01T10:00:00.000Z';
const DAY30 = shift(DAY0, 30 * MS_DAY);
const DAY60 = shift(DAY0, 60 * MS_DAY);
const CLOCK = '2026-09-01T00:00:00.000Z';

interface Charge {
  readonly fee: LeadFeeInput;
  readonly lead: LeadInput;
}

function charge(suffix: string, deliveredAt: string, projectId = 'proj-0001'): Charge {
  return {
    fee: fee({ lead_fee_id: `fee-000${suffix}`, external_fee_id: `ANGI-FEE-000${suffix}`, lead_id: `lead-000${suffix}` }),
    lead: lead({
      lead_id: `lead-000${suffix}`,
      external_lead_id: `ANGI-LEAD-000${suffix}`,
      customer_project_id: projectId,
      lead_delivered_at: deliveredAt,
    }),
  };
}

const A = charge('1', DAY0);
const B = charge('2', DAY30);
const C = charge('3', DAY60);

function duplicate(target: Charge, comparators: readonly Charge[], overrides: Partial<EvaluationInput> = {}) {
  const draft = angiDuplicateGround(
    input({
      fee: target.fee,
      lead: target.lead,
      comparator_fees: comparators.map((c) => c.fee),
      comparator_leads: comparators.map((c) => c.lead),
      ...overrides,
    }),
    CLOCK,
  );
  return {
    ...draft,
    result: rollupGroundResult({
      policy_basis: draft.policy_basis,
      policy_state: draft.policy_state,
      predicates: draft.predicates,
    }),
  };
}

describe('the A / B / C chain is NON-TRANSITIVE', () => {
  it('B -> A qualifies (30 days apart)', () => {
    expect(duplicate(B, [A]).result).toBe('SUPPORTED');
  });

  it('C -> B qualifies (30 days apart)', () => {
    expect(duplicate(C, [B]).result).toBe('SUPPORTED');
  });

  it('C -> A does NOT qualify (60 days apart)', () => {
    const ground = duplicate(C, [A]);
    expect(ground.result).toBe('FAILED');
    expect(predicateOf(ground, 'DUPLICATE_INTERVAL_WITHIN_45D').result).toBe('FAIL');
    expect(predicateOf(ground, 'DUPLICATE_INTERVAL_WITHIN_45D').explanation_code).toBe(
      'DUPLICATE_INTERVAL_EXCEEDS_45_DAYS',
    );
  });

  it('picks the NEAREST earlier fee when both A and B are offered to C', () => {
    const selected = selectAngiDuplicateComparator(
      input({
        fee: C.fee,
        lead: C.lead,
        comparator_fees: [A.fee, B.fee],
        comparator_leads: [A.lead, B.lead],
      }),
      CLOCK,
    );
    expect(selected?.fee.lead_fee_id).toBe(B.fee.lead_fee_id);
    expect(duplicate(C, [A, B]).result).toBe('SUPPORTED');
  });
});

describe('direction', () => {
  it('refuses to treat a LATER fee as the comparator — the target is always the later fee', () => {
    const ground = duplicate(A, [B]);
    expect(predicateOf(ground, 'COMPARATOR_FEE_IDENTIFIED').result).toBe('FAIL');
    expect(predicateOf(ground, 'COMPARATOR_FEE_IDENTIFIED').explanation_code).toBe(
      'NO_EARLIER_COMPARATOR_FEE',
    );
    expect(ground.result).toBe('FAILED');
  });

  it('is UNPROVEN when no comparator fee was supplied at all', () => {
    const ground = duplicate(C, []);
    expect(ground.result).toBe('UNPROVEN');
    expect(predicateOf(ground, 'COMPARATOR_FEE_IDENTIFIED').explanation_code).toBe(
      'NO_COMPARATOR_FEE_SUPPLIED',
    );
  });
});

describe('the 45-day boundary is inclusive', () => {
  it('PASSES at exactly 45 days', () => {
    const target = charge('9', shift(DAY0, 45 * MS_DAY));
    expect(duplicate(target, [A]).result).toBe('SUPPORTED');
    expect(predicateOf(duplicate(target, [A]), 'DUPLICATE_INTERVAL_WITHIN_45D').result).toBe('PASS');
  });

  it('FAILS one millisecond later', () => {
    const target = charge('9', shift(DAY0, 45 * MS_DAY + 1));
    expect(predicateOf(duplicate(target, [A]), 'DUPLICATE_INTERVAL_WITHIN_45D').result).toBe('FAIL');
  });
});

describe('identity', () => {
  it('is UNPROVEN across different projects with no identity evidence', () => {
    const target = charge('4', DAY30, 'proj-0002');
    const ground = duplicate(target, [A]);
    expect(predicateOf(ground, 'SAME_CUSTOMER_IDENTITY').result).toBe('UNPROVEN');
    expect(ground.result).toBe('UNPROVEN');
  });

  it('FAILS when identity facts prove two different homeowners', () => {
    const target = charge('5', DAY30, 'proj-0002');
    const ground = duplicate(target, [A], {
      facts: [
        fact({
          fact_id: 'fact-id-0001',
          fact_type: 'CUSTOMER_IDENTITY',
          normalized_value: { lead_fee_id: target.fee.lead_fee_id, identity_key: '+15550100101' },
        }),
        fact({
          fact_id: 'fact-id-0002',
          fact_type: 'CUSTOMER_IDENTITY',
          normalized_value: { lead_fee_id: A.fee.lead_fee_id, identity_key: '+15550100102' },
        }),
      ],
    });
    expect(predicateOf(ground, 'SAME_CUSTOMER_IDENTITY').result).toBe('FAIL');
    expect(ground.result).toBe('FAILED');
  });

  it('is SUPPORTED across different projects when identity facts match', () => {
    const target = charge('6', DAY30, 'proj-0002');
    const ground = duplicate(target, [A], {
      facts: [
        fact({
          fact_id: 'fact-id-0003',
          fact_type: 'CUSTOMER_IDENTITY',
          normalized_value: { lead_fee_id: target.fee.lead_fee_id, identity_key: '+15550100101' },
        }),
        fact({
          fact_id: 'fact-id-0004',
          fact_type: 'CUSTOMER_IDENTITY',
          normalized_value: { lead_fee_id: A.fee.lead_fee_id, identity_key: '+15550100101' },
        }),
      ],
    });
    expect(ground.result).toBe('SUPPORTED');
  });
});
