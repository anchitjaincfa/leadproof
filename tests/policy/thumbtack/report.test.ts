/**
 * CI suite: `policy-golden` (CONTRACT.md §3f, §6 fixture T8).
 *
 * The T_AND_S_REPORT lane. Leadproof NEVER asserts that a refund follows from a report.
 */

import { describe, expect, it } from 'vitest';
import { rollupGroundResult } from '@/contracts/rollup';
import { evaluateReportLane, evaluateTosViolation, tosViolationAction } from '@/policy/thumbtack/report';
import { fact, makeContext, resultOf } from './_factories';

const violation = () =>
  fact({
    fact_id: 'fact-violating-content',
    fact_type: 'VIOLATING_CONTENT',
    issuer: 'MARKETPLACE',
    normalized_value: { content_code: 'SUSPECTED_SCAM' },
  });

const clause = () =>
  fact({
    fact_id: 'fact-tos-clause',
    fact_type: 'TOS_CLAUSE_CITATION',
    issuer: 'MARKETPLACE',
    normalized_value: { clause_code: 'TERMS_OF_USE_PROHIBITED_CONDUCT' },
  });

describe('TT_TOS_VIOLATION', () => {
  it('is a T_AND_S_REPORT ground, never a REFUND_REQUEST one', () => {
    const draft = evaluateTosViolation(makeContext());
    expect(draft.resolution_path).toBe('T_AND_S_REPORT');
  });

  it('T8 — scam content with a cited clause supports the REPORT, not a refund', () => {
    const draft = evaluateTosViolation(makeContext({ facts: [violation(), clause()] }));
    expect(resultOf(draft, 'VIOLATING_CONTENT_IDENTIFIED')).toBe('PASS');
    expect(resultOf(draft, 'TOS_CLAUSE_CITED')).toBe('PASS');
    expect(
      rollupGroundResult({
        policy_basis: draft.policy_basis,
        policy_state: draft.policy_state,
        predicates: draft.predicates,
      }),
    ).toBe('SUPPORTED');
  });

  it('T8 — the only action is ROUTE_TO_T_AND_S', () => {
    const draft = evaluateTosViolation(makeContext({ facts: [violation(), clause()] }));
    const action = tosViolationAction(draft);
    expect(action.action_code).toBe('ROUTE_TO_T_AND_S');
    expect(action.ground_code).toBe('TT_TOS_VIOLATION');
  });

  it('a supported report can never make a fee submission_ready — the path is wrong', () => {
    // CONTRACT.md §4c requires resolution_path === REFUND_REQUEST for staging.
    expect(evaluateTosViolation(makeContext()).resolution_path).not.toBe('REFUND_REQUEST');
  });

  it('is UNPROVEN with no violating content on file', () => {
    const draft = evaluateTosViolation(makeContext({ facts: [] }));
    expect(resultOf(draft, 'VIOLATING_CONTENT_IDENTIFIED')).toBe('UNPROVEN');
    expect(draft.missing_predicate_codes).toEqual([
      'VIOLATING_CONTENT_IDENTIFIED',
      'TOS_CLAUSE_CITED',
    ]);
  });

  it('content without a cited clause is UNPROVEN, never FAILED', () => {
    const draft = evaluateTosViolation(makeContext({ facts: [violation()] }));
    expect(resultOf(draft, 'TOS_CLAUSE_CITED')).toBe('UNPROVEN');
    expect(
      rollupGroundResult({
        policy_basis: draft.policy_basis,
        policy_state: draft.policy_state,
        predicates: draft.predicates,
      }),
    ).toBe('UNPROVEN');
  });

  it('the lane emits exactly one ground', () => {
    const lane = evaluateReportLane(makeContext());
    expect(lane.map((g) => g.ground_code)).toEqual(['TT_TOS_VIOLATION']);
  });
});
