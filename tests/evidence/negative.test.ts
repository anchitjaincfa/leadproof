/**
 * CONTRACT.md §4c — "a negative predicate may PASS only when the relevant stream has
 * completeness = COMPLETE_FOR_PREDICATE. Otherwise UNPROVEN."
 *
 * The whole product is the difference between "we found nothing" and "there was nothing".
 */

import { describe, expect, it } from 'vitest';
import { assessEvidence } from '@/engine/evidence/assess';
import {
  NEGATIVE_PREDICATE_CODES,
  canProveNegative,
  isNegativePredicate,
} from '@/engine/evidence/negative';
import { evidence, fact, interval } from './_factories';

const CUSTOMER_REQUEST_AT = '2026-08-01T09:00:00.000Z';
const DEADLINE_72H = '2026-08-04T09:00:00.000Z';

describe('the negative-predicate registry', () => {
  it('names the absence claims the marketplaces actually ask us to prove', () => {
    expect(NEGATIVE_PREDICATE_CODES).toContain('NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H');
    expect(NEGATIVE_PREDICATE_CODES).toContain('NO_PERSONAL_CONTACT_SHARED');
    expect(NEGATIVE_PREDICATE_CODES).toContain('PROJECT_ZIP_NOT_IN_SET');
    expect(isNegativePredicate('PROJECT_ZIP_NOT_IN_SET')).toBe(true);
  });

  it('excludes predicates whose FAIL is an observation rather than an absence', () => {
    // "open to other dates" is a stated field on the request (§3e), not a missing record.
    expect(isNegativePredicate('REQUESTED_DATE_NOT_FLEXIBLE')).toBe(false);
    expect(isNegativePredicate('CARRIER_INVALID_RESULT')).toBe(false);
  });
});

describe('canProveNegative — completeness is the gate', () => {
  it('PASSES only on a completely observed stream', () => {
    const outcome = canProveNegative({
      predicate_code: 'NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H',
      observed_contradicting_event: false,
      evidence: [evidence({ completeness: 'COMPLETE_FOR_PREDICATE', temporal_fit: 'COVERS_ANCHOR' })],
    });
    expect(outcome.result).toBe('PASS');
    expect(outcome.explanation_code).toBe('NEGATIVE_PROVEN_BY_COMPLETE_STREAM');
    expect(outcome.proving_fact_id).toBe('fact-0001');
  });

  it('is UNPROVEN, never PASS, over a PARTIAL stream', () => {
    const outcome = canProveNegative({
      predicate_code: 'NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H',
      observed_contradicting_event: false,
      evidence: [evidence({ completeness: 'PARTIAL' })],
    });
    expect(outcome.result).toBe('UNPROVEN');
    expect(outcome.result).not.toBe('PASS');
    expect(outcome.explanation_code).toBe('NEGATIVE_STREAM_INCOMPLETE');
    expect(outcome.proving_fact_id).toBeNull();
  });

  it('is UNPROVEN, never FAIL, over a PARTIAL stream — we do not know it did not happen either', () => {
    const outcome = canProveNegative({
      predicate_code: 'NO_PERSONAL_CONTACT_SHARED',
      observed_contradicting_event: false,
      evidence: [evidence({ completeness: 'PARTIAL' })],
    });
    expect(outcome.result).not.toBe('FAIL');
  });

  it('is UNPROVEN when the stream was never supported', () => {
    const outcome = canProveNegative({
      predicate_code: 'NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H',
      observed_contradicting_event: false,
      evidence: [evidence({ completeness: 'UNKNOWN' })],
    });
    expect(outcome.result).toBe('UNPROVEN');
    expect(outcome.explanation_code).toBe('NEGATIVE_STREAM_UNSUPPORTED');
  });

  it('is UNPROVEN when no evidence was offered at all', () => {
    const outcome = canProveNegative({
      predicate_code: 'PROJECT_ZIP_NOT_IN_SET',
      observed_contradicting_event: false,
      evidence: [],
    });
    expect(outcome.result).toBe('UNPROVEN');
    expect(outcome.explanation_code).toBe('NEGATIVE_NO_EVIDENCE');
  });

  it('FAILS when a contradicting event was actually observed', () => {
    const outcome = canProveNegative({
      predicate_code: 'NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H',
      observed_contradicting_event: true,
      evidence: [evidence({ completeness: 'COMPLETE_FOR_PREDICATE' })],
    });
    expect(outcome.result).toBe('FAIL');
    expect(outcome.explanation_code).toBe('NEGATIVE_DISPROVEN_BY_OBSERVED_EVENT');
  });

  it('refuses to PASS on a complete stream observed only AFTER the anchor', () => {
    const outcome = canProveNegative({
      predicate_code: 'PROJECT_ZIP_NOT_IN_SET',
      observed_contradicting_event: false,
      evidence: [evidence({ completeness: 'COMPLETE_FOR_PREDICATE', temporal_fit: 'AFTER_ONLY' })],
    });
    expect(outcome.result).toBe('UNPROVEN');
    expect(outcome.explanation_code).toBe('NEGATIVE_TEMPORAL_FIT_INSUFFICIENT');
  });

  it('refuses to PASS when the artifact digest no longer matches', () => {
    const outcome = canProveNegative({
      predicate_code: 'PROJECT_ZIP_NOT_IN_SET',
      observed_contradicting_event: false,
      evidence: [evidence({ completeness: 'COMPLETE_FOR_PREDICATE', integrity: 'FAILED' })],
    });
    expect(outcome.result).toBe('UNPROVEN');
    expect(outcome.explanation_code).toBe('NEGATIVE_INTEGRITY_FAILED');
  });

  it('surfaces an UNRESOLVED conflict rather than picking a side', () => {
    const outcome = canProveNegative({
      predicate_code: 'PROJECT_ZIP_NOT_IN_SET',
      observed_contradicting_event: false,
      evidence: [
        evidence({ completeness: 'COMPLETE_FOR_PREDICATE', conflict_state: 'UNRESOLVED' }),
      ],
    });
    expect(outcome.result).toBe('CONFLICT');
    expect(outcome.explanation_code).toBe('NEGATIVE_EVIDENCE_CONFLICT');
  });

  it('accepts a complete fact standing beside an incomplete one', () => {
    const outcome = canProveNegative({
      predicate_code: 'NO_PERSONAL_CONTACT_SHARED',
      observed_contradicting_event: false,
      evidence: [
        evidence({ fact_id: 'fact-partial', completeness: 'PARTIAL' }),
        evidence({ fact_id: 'fact-complete', completeness: 'COMPLETE_FOR_PREDICATE' }),
      ],
    });
    expect(outcome.result).toBe('PASS');
    expect(outcome.proving_fact_id).toBe('fact-complete');
  });
});

describe('canProveNegative end to end, over real coverage intervals', () => {
  // The Thumbtack 72h window. PROJECT_RESPONSE_STATUS is the only stream that can speak for
  // every contacted pro; this pro's own empty thread never can (§3d, P0/D9).
  const projectKeyedFact = fact({
    fact_id: 'fact-insights-1',
    fact_type: 'competition_insights',
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    valid_from: CUSTOMER_REQUEST_AT,
    valid_to: '2026-08-05T00:00:00.000Z',
    captured_at: DEADLINE_72H,
  });

  const predicate = {
    code: 'NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H',
    anchor_kind: 'CUSTOMER_REQUEST_SUBMITTED_AT',
    anchor_at: CUSTOMER_REQUEST_AT,
  } as const;

  it('PASSES when PROJECT_RESPONSE_STATUS observed the whole 72h window', () => {
    const coverage = [interval('PROJECT_RESPONSE_STATUS', '2026-07-01T00:00:00.000Z', null)];
    const assessed = assessEvidence(projectKeyedFact, predicate, coverage, {
      required_from: CUSTOMER_REQUEST_AT,
      required_to: DEADLINE_72H,
    });
    expect(assessed.completeness).toBe('COMPLETE_FOR_PREDICATE');
    expect(
      canProveNegative({
        predicate_code: predicate.code,
        observed_contradicting_event: false,
        evidence: [assessed],
      }).result,
    ).toBe('PASS');
  });

  it('is UNPROVEN when the connector dropped out inside the 72h window', () => {
    const coverage = [
      interval('PROJECT_RESPONSE_STATUS', '2026-07-01T00:00:00.000Z', '2026-08-02T00:00:00.000Z'),
      interval('PROJECT_RESPONSE_STATUS', '2026-08-02T00:00:00.000Z', '2026-08-03T00:00:00.000Z', 'GAP', 'CONNECTOR_DOWN'),
      interval('PROJECT_RESPONSE_STATUS', '2026-08-03T00:00:00.000Z', null),
    ];
    const assessed = assessEvidence(projectKeyedFact, predicate, coverage, {
      required_from: CUSTOMER_REQUEST_AT,
      required_to: DEADLINE_72H,
    });
    expect(assessed.completeness).toBe('PARTIAL');
    const outcome = canProveNegative({
      predicate_code: predicate.code,
      observed_contradicting_event: false,
      evidence: [assessed],
    });
    expect(outcome.result).toBe('UNPROVEN');
    expect(outcome.explanation_code).toBe('NEGATIVE_STREAM_INCOMPLETE');
  });

  it('is UNPROVEN when the marketplace exposes no project response status at all', () => {
    const coverage = [interval('OWN_MESSAGES', '2026-07-01T00:00:00.000Z', null)];
    const assessed = assessEvidence(projectKeyedFact, predicate, coverage, {
      required_from: CUSTOMER_REQUEST_AT,
      required_to: DEADLINE_72H,
    });
    expect(assessed.completeness).toBe('UNKNOWN');
    expect(
      canProveNegative({
        predicate_code: predicate.code,
        observed_contradicting_event: false,
        evidence: [assessed],
      }).explanation_code,
    ).toBe('NEGATIVE_STREAM_UNSUPPORTED');
  });

  it('is UNPROVEN for a ZIP set proven only by a screenshot taken today', () => {
    const coverage = [interval('SETTINGS', '2026-07-01T00:00:00.000Z', null)];
    const screenshot = fact({
      fact_id: 'fact-shot-1',
      fact_type: 'enabled_zips',
      issuer: 'PRO',
      custodian: 'USER_UPLOAD',
      extraction_method: 'OPERATOR_SELECTION',
      captured_at: '2026-09-15T09:00:00.000Z',
    });
    const assessed = assessEvidence(
      screenshot,
      { code: 'PROJECT_ZIP_NOT_IN_SET', anchor_kind: 'LEAD_DELIVERED_AT', anchor_at: '2026-08-01T10:05:00.000Z' },
      coverage,
    );
    expect(assessed.temporal_fit).toBe('AFTER_ONLY');
    const outcome = canProveNegative({
      predicate_code: 'PROJECT_ZIP_NOT_IN_SET',
      observed_contradicting_event: false,
      evidence: [assessed],
    });
    expect(outcome.result).toBe('UNPROVEN');
    expect(outcome.explanation_code).toBe('NEGATIVE_TEMPORAL_FIT_INSUFFICIENT');
  });
});
