/**
 * THE SEAM ORACLE, EXECUTED (CONTRACT.md §6, §7).
 *
 * One complete golden fixture driven end to end through the SAME public evaluator the app calls,
 * asserting the COMPLETE output vector — not one label. It is green today against EMPTY_RULESET
 * and becomes the real oracle the moment Agent 3 registers the Thumbtack rule set.
 */

import { describe, expect, it } from 'vitest';

// Side-effect import: this is what populates the registry. Without it the suite would silently
// grade EMPTY_RULESET forever and the oracle would never bind to Agents 3 and 4.
import '@/policy';

import type {
  EvaluationInput,
  FilingWindowAssessment,
  GroundEvaluationDraft,
  Instant,
  MarketplaceRuleSet,
  PredicateEvaluation,
  PrerequisiteEvaluation,
} from '@/contracts/evaluation';
import { assertSynthetic } from '@/contracts/personas';
import { SEED_ANCHOR, addHours } from '@/engine/clock';
import {
  EMPTY_RULESET,
  REFUSAL_POLICY_VERSION_CODE,
  createEvaluator,
  evaluate,
  hasRuleSet,
} from '@/engine/evaluate';
import { assertOutputVector, diffOutputVector } from '../fixtures/schema';
import {
  AUTO_REFUND_DEADLINE_AT,
  FILING_DEADLINE_AT,
  REQUEST_SUBMITTED_AT,
  SEAM_CLOCK_AT,
  TT_NUMBERS_72H_BASELINE,
  TT_NUMBERS_72H_INPUT,
  TT_NUMBERS_72H_TARGET,
} from '../fixtures/seam-oracle';

const evaluateEmpty = createEvaluator({});
const evaluateExplicitEmpty = createEvaluator({
  ANGI: EMPTY_RULESET.ANGI,
  THUMBTACK: EMPTY_RULESET.THUMBTACK,
});

// ---------------------------------------------------------------------------
// builders for the orchestration tests (no marketplace policy involved)
// ---------------------------------------------------------------------------

function stubPredicate(result: PredicateEvaluation['result']): PredicateEvaluation {
  return {
    predicate_code: 'LEAD_HAS_TT_NUMBER',
    result,
    mandatory: true,
    disjunction_group: null,
    is_applicability_predicate: false,
    anchor_kind: 'LEAD_DELIVERED_AT',
    anchor_at: TT_NUMBERS_72H_INPUT.lead?.lead_delivered_at ?? null,
    explanation_code: 'STUB',
    evidence: [],
  };
}

function stubDraft(
  ground_code: GroundEvaluationDraft['ground_code'],
  resolution_path: GroundEvaluationDraft['resolution_path'],
  predicateResult: PredicateEvaluation['result'],
): GroundEvaluationDraft {
  return {
    ground_code,
    resolution_path,
    policy_basis: 'NAMED_GROUND',
    policy_version_id: '00000000-0000-4000-8000-000000000020',
    policy_version_code: 'STUB_V1',
    policy_state: 'CURRENT',
    predicates: [stubPredicate(predicateResult)],
    missing_predicate_codes: [],
    refusal_explanation_code: null,
  };
}

function stubRuleSet(
  grounds: readonly GroundEvaluationDraft[],
  prerequisites: readonly PrerequisiteEvaluation[] = [],
  filing: FilingWindowAssessment = {
    state: 'OPEN',
    deadline_at: FILING_DEADLINE_AT,
    days_late: null,
  },
): MarketplaceRuleSet {
  return {
    marketplace: 'THUMBTACK',
    prerequisites: (): readonly PrerequisiteEvaluation[] => prerequisites,
    grounds: (): readonly GroundEvaluationDraft[] => grounds,
    filingWindow: (): FilingWindowAssessment => filing,
  };
}

function withInput(overrides: Partial<EvaluationInput>): EvaluationInput {
  return { ...TT_NUMBERS_72H_INPUT, ...overrides };
}

// ---------------------------------------------------------------------------

describe('seam oracle — the fixture itself', () => {
  it('the input is 100% synthetic (CONTRACT 0.3)', () => {
    expect(() => assertSynthetic(TT_NUMBERS_72H_INPUT)).not.toThrow();
  });

  it('every instant is derived from SEED_ANCHOR, so the fixture never expires', () => {
    expect(SEAM_CLOCK_AT).toBe(SEED_ANCHOR);
    expect(REQUEST_SUBMITTED_AT).toBe('2026-09-01T12:00:00.000Z');
    expect(AUTO_REFUND_DEADLINE_AT).toBe('2026-09-04T12:00:00.000Z');
    expect(FILING_DEADLINE_AT).toBe('2026-10-16T12:00:00.000Z');
  });

  it('the clock is 24h into a 72h window — the window is still open', () => {
    expect(addHours(REQUEST_SUBMITTED_AT, 72)).toBe(AUTO_REFUND_DEADLINE_AT);
    expect(SEAM_CLOCK_AT < AUTO_REFUND_DEADLINE_AT).toBe(true);
  });
});

describe('seam oracle — COMPLETE output vector against EMPTY_RULESET', () => {
  it('matches the baseline vector exactly', () => {
    const run = evaluateEmpty(TT_NUMBERS_72H_BASELINE.input, TT_NUMBERS_72H_BASELINE.clock_at);
    expect(diffOutputVector({ run }, TT_NUMBERS_72H_BASELINE.expect)).toEqual([]);
    assertOutputVector({ run }, TT_NUMBERS_72H_BASELINE.expect, TT_NUMBERS_72H_BASELINE.id);
  });

  it('an explicitly-registered EMPTY_RULESET behaves identically to an absent one', () => {
    const a = evaluateEmpty(TT_NUMBERS_72H_INPUT, SEAM_CLOCK_AT);
    const b = evaluateExplicitEmpty(TT_NUMBERS_72H_INPUT, SEAM_CLOCK_AT);
    expect(b.output_hash).toBe(a.output_hash);
  });

  it('carries simulated: true, a 64-hex output hash and a derived run id', () => {
    const run = evaluateEmpty(TT_NUMBERS_72H_INPUT, SEAM_CLOCK_AT);
    expect(run.simulated).toBe(true);
    expect(run.output_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(run.run_id).toBe(`run-${run.output_hash.slice(0, 32)}`);
    expect(run.clock_at).toBe(SEAM_CLOCK_AT);
    expect(run.evaluated_at).toBe(SEAM_CLOCK_AT);
    expect(run.supersedes_run_id).toBeNull();
  });

  it('is deterministic: same input and clock give the same hash, a different clock does not', () => {
    const a = evaluateEmpty(TT_NUMBERS_72H_INPUT, SEAM_CLOCK_AT);
    const b = evaluateEmpty(TT_NUMBERS_72H_INPUT, SEAM_CLOCK_AT);
    const c = evaluateEmpty(TT_NUMBERS_72H_INPUT, addHours(SEAM_CLOCK_AT, 1));
    expect(b.output_hash).toBe(a.output_hash);
    expect(b.run_id).toBe(a.run_id);
    expect(c.output_hash).not.toBe(a.output_hash);
  });
});

describe('seam oracle — the refusal grounds are appended to EVERY evaluation (CONTRACT 4a)', () => {
  it('appears on a Thumbtack fee', () => {
    const run = evaluateEmpty(TT_NUMBERS_72H_INPUT, SEAM_CLOCK_AT);
    const refusals = run.grounds.filter((g) => g.policy_basis === 'EXPLICITLY_INELIGIBLE');
    expect(refusals.map((g) => g.ground_code).sort()).toEqual([
      'COMPARING_QUOTES',
      'CUSTOMER_UNRESPONSIVE',
      'DECIDED_NOT_TO_PROCEED',
      'HIRED_ANOTHER_PRO',
      'LOST_THE_BID',
    ]);
    for (const g of refusals) {
      expect(g.result).toBe('FAILED');
      expect(g.refusal_explanation_code).toBe(`REFUSAL_${g.ground_code}`);
      expect(g.predicates).toHaveLength(1);
      expect(g.predicates[0]!.predicate_code).toBe('REASON_EXPLICITLY_INELIGIBLE');
      expect(g.predicates[0]!.result).toBe('PASS');
    }
  });

  it('appears on an Angi fee too, and cites the shared refusal policy version', () => {
    const input = withInput({
      account: { ...TT_NUMBERS_72H_INPUT.account, marketplace: 'ANGI' },
    });
    const run = evaluateEmpty(input, SEAM_CLOCK_AT);
    expect(run.grounds).toHaveLength(5);
    expect(run.policy_version_codes).toEqual([REFUSAL_POLICY_VERSION_CODE]);
  });

  it('a refusal never produces a recommended action and never stages', () => {
    const run = evaluateEmpty(TT_NUMBERS_72H_INPUT, SEAM_CLOCK_AT);
    expect(run.recommended_actions).toEqual([]);
    expect(run.submission_ready).toBe(false);
    expect(run.submission_ready_ground_code).toBeNull();
  });
});

describe('seam oracle — the orchestrator, exercised through a stub rule set', () => {
  it('never computes a ground result itself: it rolls up whatever predicates it is handed', () => {
    const ruleSet = stubRuleSet([stubDraft('TT_INVALID_PHONE', 'REFUND_REQUEST', 'UNPROVEN')]);
    const run = createEvaluator({ THUMBTACK: ruleSet })(TT_NUMBERS_72H_INPUT, SEAM_CLOCK_AT);
    const ground = run.grounds.find((g) => g.ground_code === 'TT_INVALID_PHONE');
    expect(ground?.result).toBe('UNPROVEN');
    expect(run.submission_ready).toBe(false);
  });

  it('STAGE_SUBMISSION appears if and ONLY if submission_ready is true', () => {
    const ruleSet = stubRuleSet(
      [stubDraft('TT_INVALID_PHONE', 'REFUND_REQUEST', 'PASS')],
      [
        {
          gate_code: 'TT_FILING_WINDOW',
          result: 'PASS',
          anchor_kind: 'FEE_INCURRED_AT',
          anchor_at: TT_NUMBERS_72H_INPUT.fee.fee_incurred_at,
          reason_code: 'WITHIN_45D',
          applies_to_path: 'REFUND_REQUEST',
        },
      ],
    );
    const run = createEvaluator({ THUMBTACK: ruleSet })(TT_NUMBERS_72H_INPUT, SEAM_CLOCK_AT);
    expect(run.submission_ready).toBe(true);
    expect(run.submission_ready_ground_code).toBe('TT_INVALID_PHONE');
    const staged = run.recommended_actions.filter((a) => a.action_code === 'STAGE_SUBMISSION');
    expect(staged).toHaveLength(1);
    expect(staged[0]!.ground_code).toBe('TT_INVALID_PHONE');
  });

  it('a failing REFUND_REQUEST gate removes STAGE_SUBMISSION without touching the ground result', () => {
    const ruleSet = stubRuleSet(
      [stubDraft('TT_INVALID_PHONE', 'REFUND_REQUEST', 'PASS')],
      [
        {
          gate_code: 'TT_FEE_IS_CHARGED',
          result: 'FAIL',
          anchor_kind: 'FEE_INCURRED_AT',
          anchor_at: TT_NUMBERS_72H_INPUT.fee.fee_incurred_at,
          reason_code: 'FREE_LEAD',
          applies_to_path: 'REFUND_REQUEST',
        },
      ],
    );
    const run = createEvaluator({ THUMBTACK: ruleSet })(TT_NUMBERS_72H_INPUT, SEAM_CLOCK_AT);
    expect(run.grounds.find((g) => g.ground_code === 'TT_INVALID_PHONE')?.result).toBe('SUPPORTED');
    expect(run.submission_ready).toBe(false);
    expect(run.recommended_actions.some((a) => a.action_code === 'STAGE_SUBMISSION')).toBe(false);
  });

  it('an UNPROVEN gate produces COLLECT_EVIDENCE', () => {
    const ruleSet = stubRuleSet(
      [],
      [
        {
          gate_code: 'TT_NOT_ALREADY_REFUNDED',
          result: 'UNPROVEN',
          anchor_kind: 'FEE_INCURRED_AT',
          anchor_at: TT_NUMBERS_72H_INPUT.fee.fee_incurred_at,
          reason_code: 'NO_BILLING_EXPORT',
          applies_to_path: 'REFUND_REQUEST',
        },
      ],
    );
    const run = createEvaluator({ THUMBTACK: ruleSet })(TT_NUMBERS_72H_INPUT, SEAM_CLOCK_AT);
    expect(run.recommended_actions.some((a) => a.action_code === 'COLLECT_EVIDENCE')).toBe(true);
  });

  it('WAIT_AUTO_REFUND while the 72h window is open, and it outranks everything else', () => {
    const ruleSet = stubRuleSet([
      stubDraft('TT_NUMBERS_UNRESPONSIVE', 'AUTOMATIC', 'UNPROVEN'),
      stubDraft('TT_INVALID_PHONE', 'REFUND_REQUEST', 'UNPROVEN'),
    ]);
    const run = createEvaluator({ THUMBTACK: ruleSet })(TT_NUMBERS_72H_INPUT, SEAM_CLOCK_AT);
    const first = run.recommended_actions[0]!;
    expect(first.action_code).toBe('WAIT_AUTO_REFUND');
    expect(first.ground_code).toBe('TT_NUMBERS_UNRESPONSIVE');
    expect(first.due_at).toBe(AUTO_REFUND_DEADLINE_AT);
    expect(first.priority).toBe(1);
    // outranks but does NOT suppress the manual ground
    expect(
      run.recommended_actions.some(
        (a) => a.action_code === 'COLLECT_EVIDENCE' && a.ground_code === 'TT_INVALID_PHONE',
      ),
    ).toBe(true);
  });

  it('at exactly +72h the window is still open — a reply AT the deadline still defeats it', () => {
    const ruleSet = stubRuleSet([stubDraft('TT_NUMBERS_UNRESPONSIVE', 'AUTOMATIC', 'UNPROVEN')]);
    const run = createEvaluator({ THUMBTACK: ruleSet })(
      TT_NUMBERS_72H_INPUT,
      AUTO_REFUND_DEADLINE_AT,
    );
    expect(run.recommended_actions[0]!.action_code).toBe('WAIT_AUTO_REFUND');
  });

  it('one millisecond later, with no matched credit, it becomes RECONCILE_EXPECTED_AUTO_REFUND', () => {
    const past: Instant = '2026-09-04T12:00:00.001Z';
    const ruleSet = stubRuleSet([stubDraft('TT_NUMBERS_UNRESPONSIVE', 'AUTOMATIC', 'UNPROVEN')]);
    const run = createEvaluator({ THUMBTACK: ruleSet })(TT_NUMBERS_72H_INPUT, past);
    expect(run.recommended_actions[0]!.action_code).toBe('RECONCILE_EXPECTED_AUTO_REFUND');
  });

  it('a matched, unreversed credit stops the reconcile nag', () => {
    const input = withInput({
      transactions: [
        {
          financial_transaction_id: 'txn-tt-0001',
          transaction_kind: 'REFUND_CREDIT',
          direction: 'CREDIT',
          occurred_at: '2026-09-04T13:00:00.000Z',
          amount: { amount_minor: 8000, currency: 'USD' },
          expires_at: null,
          reverses_transaction_id: null,
        },
      ],
    });
    const ruleSet = stubRuleSet([stubDraft('TT_NUMBERS_UNRESPONSIVE', 'AUTOMATIC', 'UNPROVEN')]);
    const run = createEvaluator({ THUMBTACK: ruleSet })(input, '2026-09-05T12:00:00.000Z');
    expect(
      run.recommended_actions.some((a) => a.action_code === 'RECONCILE_EXPECTED_AUTO_REFUND'),
    ).toBe(false);
  });

  it('a reversed credit does NOT count as matched — the reconcile task comes back', () => {
    const input = withInput({
      transactions: [
        {
          financial_transaction_id: 'txn-tt-0001',
          transaction_kind: 'REFUND_CREDIT',
          direction: 'CREDIT',
          occurred_at: '2026-09-04T13:00:00.000Z',
          amount: { amount_minor: 8000, currency: 'USD' },
          expires_at: null,
          reverses_transaction_id: null,
        },
        {
          financial_transaction_id: 'txn-tt-0002',
          transaction_kind: 'REVERSAL',
          direction: 'DEBIT',
          occurred_at: '2026-09-04T18:00:00.000Z',
          amount: { amount_minor: 8000, currency: 'USD' },
          expires_at: null,
          reverses_transaction_id: 'txn-tt-0001',
        },
      ],
    });
    const ruleSet = stubRuleSet([stubDraft('TT_NUMBERS_UNRESPONSIVE', 'AUTOMATIC', 'UNPROVEN')]);
    const run = createEvaluator({ THUMBTACK: ruleSet })(input, '2026-09-05T12:00:00.000Z');
    expect(
      run.recommended_actions.some((a) => a.action_code === 'RECONCILE_EXPECTED_AUTO_REFUND'),
    ).toBe(true);
  });

  it('a POLICY_CONFLICT ground is CONFLICT and always MANUAL_REVIEW, never a confident refusal', () => {
    const draft: GroundEvaluationDraft = {
      ...stubDraft('TT_JOB_CHANGED', 'REFUND_REQUEST', 'PASS'),
      policy_basis: 'POLICY_CONFLICT',
      policy_state: 'CONFLICT',
    };
    const run = createEvaluator({ THUMBTACK: stubRuleSet([draft]) })(
      TT_NUMBERS_72H_INPUT,
      SEAM_CLOCK_AT,
    );
    expect(run.grounds.find((g) => g.ground_code === 'TT_JOB_CHANGED')?.result).toBe('CONFLICT');
    expect(
      run.recommended_actions.some(
        (a) => a.action_code === 'MANUAL_REVIEW' && a.ground_code === 'TT_JOB_CHANGED',
      ),
    ).toBe(true);
    expect(run.submission_ready).toBe(false);
  });

  it('a STALE ground can be SUPPORTED, still cannot stage, and always emits MANUAL_REVIEW', () => {
    const draft: GroundEvaluationDraft = {
      ...stubDraft('TT_INVALID_PHONE', 'REFUND_REQUEST', 'PASS'),
      policy_state: 'STALE',
    };
    const run = createEvaluator({ THUMBTACK: stubRuleSet([draft]) })(
      TT_NUMBERS_72H_INPUT,
      SEAM_CLOCK_AT,
    );
    expect(run.grounds.find((g) => g.ground_code === 'TT_INVALID_PHONE')?.result).toBe('SUPPORTED');
    expect(run.submission_ready).toBe(false);
    expect(
      run.recommended_actions.some(
        (a) => a.action_code === 'MANUAL_REVIEW' && a.ground_code === 'TT_INVALID_PHONE',
      ),
    ).toBe(true);
  });

  it('ROUTE_TO_T_AND_S is the only move for a supported TOS violation — no refund is asserted', () => {
    const run = createEvaluator({
      THUMBTACK: stubRuleSet([stubDraft('TT_TOS_VIOLATION', 'T_AND_S_REPORT', 'PASS')]),
    })(TT_NUMBERS_72H_INPUT, SEAM_CLOCK_AT);
    expect(
      run.recommended_actions.some((a) => a.action_code === 'ROUTE_TO_T_AND_S'),
    ).toBe(true);
    expect(run.submission_ready).toBe(false);
  });

  it('every action priority is positional, contiguous and starts at 1', () => {
    const run = createEvaluator({
      THUMBTACK: stubRuleSet([
        stubDraft('TT_NUMBERS_UNRESPONSIVE', 'AUTOMATIC', 'UNPROVEN'),
        stubDraft('TT_INVALID_PHONE', 'REFUND_REQUEST', 'UNPROVEN'),
        stubDraft('TT_DUPLICATE', 'REFUND_REQUEST', 'UNPROVEN'),
      ]),
    })(TT_NUMBERS_72H_INPUT, SEAM_CLOCK_AT);
    const contiguous: number[] = [];
    for (let i = 0; i < run.recommended_actions.length; i += 1) contiguous.push(i + 1);
    expect(run.recommended_actions.map((a) => a.priority)).toEqual(contiguous);
    expect(contiguous.length).toBeGreaterThan(0);
  });
});

describe('a NOT_APPLICABLE ground is SILENT — the regression that guards queue noise', () => {
  function inapplicable(
    ground_code: GroundEvaluationDraft['ground_code'],
    overrides: Partial<GroundEvaluationDraft> = {},
  ): GroundEvaluationDraft {
    const base = stubDraft(ground_code, 'REFUND_REQUEST', 'PASS');
    return {
      ...base,
      predicates: [
        {
          ...stubPredicate('NOT_APPLICABLE'),
          predicate_code: 'UNLISTED_REASON_DOCUMENTED',
          is_applicability_predicate: true,
        },
      ],
      ...overrides,
    };
  }

  it('rolls up to NOT_APPLICABLE', () => {
    const run = createEvaluator({ THUMBTACK: stubRuleSet([inapplicable('TT_DUPLICATE')]) })(
      TT_NUMBERS_72H_INPUT,
      SEAM_CLOCK_AT,
    );
    expect(run.grounds.find((g) => g.ground_code === 'TT_DUPLICATE')?.result).toBe('NOT_APPLICABLE');
  });

  it('produces NO recommended action at all — not MANUAL_REVIEW, not COLLECT_EVIDENCE', () => {
    // Every shape that would otherwise nag: discretionary, conflicted, unsupported, stale.
    const cases: readonly Partial<GroundEvaluationDraft>[] = [
      {},
      { policy_basis: 'UNLISTED_DISCRETIONARY' },
      { policy_basis: 'POLICY_CONFLICT', policy_state: 'CONFLICT' },
      { policy_state: 'UNSUPPORTED' },
      { policy_state: 'STALE' },
    ];
    for (const overrides of cases) {
      const run = createEvaluator({
        THUMBTACK: stubRuleSet([inapplicable('TT_DUPLICATE', overrides)]),
      })(TT_NUMBERS_72H_INPUT, SEAM_CLOCK_AT);
      expect(run.grounds.find((g) => g.ground_code === 'TT_DUPLICATE')?.result).toBe(
        'NOT_APPLICABLE',
      );
      expect(run.recommended_actions.filter((a) => a.ground_code === 'TT_DUPLICATE')).toEqual([]);
    }
  });

  it('applicability now outranks UNLISTED_DISCRETIONARY (§4a rule 2 before rule 3)', () => {
    // This is the ANGI_UNLISTED_EXCEPTION noise fix: an inapplicable discretionary ground is
    // silent, where it used to return UNPROVEN and fire MANUAL_REVIEW on every single fee.
    const run = createEvaluator({
      THUMBTACK: stubRuleSet([
        inapplicable('TT_DUPLICATE', { policy_basis: 'UNLISTED_DISCRETIONARY' }),
      ]),
    })(TT_NUMBERS_72H_INPUT, SEAM_CLOCK_AT);
    expect(run.recommended_actions).toEqual([]);
  });

  it('but an APPLICABLE discretionary ground still reaches MANUAL_REVIEW', () => {
    const applicable: GroundEvaluationDraft = {
      ...stubDraft('TT_DUPLICATE', 'REFUND_REQUEST', 'PASS'),
      policy_basis: 'UNLISTED_DISCRETIONARY',
      predicates: [
        {
          ...stubPredicate('PASS'),
          predicate_code: 'UNLISTED_REASON_DOCUMENTED',
          is_applicability_predicate: true,
        },
      ],
    };
    const run = createEvaluator({ THUMBTACK: stubRuleSet([applicable]) })(
      TT_NUMBERS_72H_INPUT,
      SEAM_CLOCK_AT,
    );
    expect(run.grounds.find((g) => g.ground_code === 'TT_DUPLICATE')?.result).toBe('UNPROVEN');
    expect(
      run.recommended_actions.some(
        (a) => a.action_code === 'MANUAL_REVIEW' && a.ground_code === 'TT_DUPLICATE',
      ),
    ).toBe(true);
  });
});

describe('seam oracle — through the PUBLIC evaluator the app calls', () => {
  it('matches the baseline today, and the target vector once Agent 3 registers Thumbtack', () => {
    const run = evaluate(TT_NUMBERS_72H_INPUT, SEAM_CLOCK_AT);
    const fixture = hasRuleSet('THUMBTACK') ? TT_NUMBERS_72H_TARGET : TT_NUMBERS_72H_BASELINE;
    assertOutputVector({ run }, fixture.expect, fixture.id);
  });
});
