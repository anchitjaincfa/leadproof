/**
 * CONTRACT.md §4a — THE AGGREGATION TRUTH TABLE, exhaustively.
 *
 * This suite is the reason the contract exists: it is the ONE place ground_result truth is
 * defined, so every rule 1/2/3/3a/3b/4/5/6 path, the disjunction resolution, the
 * FAILED > CONFLICT > UNPROVEN > SUPPORTED precedence and the submission_ready formula are
 * pinned here. Agents 3 and 4 never compute a GroundResult; they feed this.
 */

import { describe, expect, it } from 'vitest';

import {
  GROUND_RESULT,
  type GroundCode,
  type GroundResult,
  type PolicyBasis,
  type PolicyState,
  type PredicateCode,
  type PredicateResult,
  type PrerequisiteGate,
  type PrerequisiteResult,
  type ResolutionPath,
} from '@/contracts/enums';
import type {
  GroundEvaluation,
  PredicateEvaluation,
  PrerequisiteEvaluation,
} from '@/contracts/evaluation';
import {
  computeSubmissionReady,
  groundResultPrecedence,
  resolveDisjunction,
  rollupGroundResult,
} from '@/contracts/rollup';

// ---------------------------------------------------------------------------
// builders
// ---------------------------------------------------------------------------

interface PredOptions {
  readonly mandatory?: boolean;
  readonly disjunction_group?: string | null;
  readonly is_applicability_predicate?: boolean;
}

function pred(
  predicate_code: PredicateCode,
  result: PredicateResult,
  options: PredOptions = {},
): PredicateEvaluation {
  return {
    predicate_code,
    result,
    mandatory: options.mandatory ?? true,
    disjunction_group: options.disjunction_group ?? null,
    is_applicability_predicate: options.is_applicability_predicate ?? false,
    anchor_kind: 'LEAD_DELIVERED_AT',
    anchor_at: '2026-09-01T12:00:00.000Z',
    explanation_code: 'TEST',
    evidence: [],
  };
}

function rollup(
  policy_basis: PolicyBasis,
  policy_state: PolicyState,
  predicates: readonly PredicateEvaluation[],
): GroundResult {
  return rollupGroundResult({ policy_basis, policy_state, predicates });
}

function ground(
  ground_code: GroundCode,
  result: GroundResult,
  overrides: {
    readonly resolution_path?: ResolutionPath;
    readonly policy_state?: PolicyState;
    readonly policy_basis?: PolicyBasis;
  } = {},
): GroundEvaluation {
  return {
    ground_code,
    resolution_path: overrides.resolution_path ?? 'REFUND_REQUEST',
    policy_basis: overrides.policy_basis ?? 'NAMED_GROUND',
    policy_version_id: '00000000-0000-4000-8000-000000000010',
    policy_version_code: 'TEST_V1',
    policy_state: overrides.policy_state ?? 'CURRENT',
    result,
    predicates: [],
    missing_predicate_codes: [],
    refusal_explanation_code: null,
  };
}

function gate(
  gate_code: PrerequisiteGate,
  result: PrerequisiteResult,
  applies_to_path: ResolutionPath = 'REFUND_REQUEST',
): PrerequisiteEvaluation {
  return {
    gate_code,
    result,
    anchor_kind: 'LEAD_DELIVERED_AT',
    anchor_at: '2026-09-01T12:00:00.000Z',
    reason_code: 'TEST',
    applies_to_path,
  };
}

const ALL_PASS: readonly PredicateEvaluation[] = [
  pred('LEAD_PHONE_KNOWN', 'PASS'),
  pred('CALL_ATTEMPTED_TO_LEAD_PHONE', 'PASS'),
];

// ---------------------------------------------------------------------------

describe('rule 1 — EXPLICITLY_INELIGIBLE always FAILS, predicates are informational only', () => {
  it('FAILS even when every predicate passes', () => {
    expect(rollup('EXPLICITLY_INELIGIBLE', 'CURRENT', ALL_PASS)).toBe('FAILED');
  });

  it('FAILS with no predicates at all', () => {
    expect(rollup('EXPLICITLY_INELIGIBLE', 'CURRENT', [])).toBe('FAILED');
  });

  it('outranks rule 3 — a policy CONFLICT does not soften an explicit ineligibility', () => {
    expect(rollup('EXPLICITLY_INELIGIBLE', 'CONFLICT', ALL_PASS)).toBe('FAILED');
  });

  it('outranks rule 2 — a NOT_APPLICABLE applicability predicate does not soften it', () => {
    const predicates = [pred('LEAD_HAS_TT_NUMBER', 'NOT_APPLICABLE', { is_applicability_predicate: true })];
    expect(rollup('EXPLICITLY_INELIGIBLE', 'CURRENT', predicates)).toBe('FAILED');
  });

  it('the refusal predicate itself passes and the ground still FAILS', () => {
    expect(rollup('EXPLICITLY_INELIGIBLE', 'CURRENT', [pred('REASON_EXPLICITLY_INELIGIBLE', 'PASS')])).toBe('FAILED');
  });
});

describe('rule 3 — UNLISTED_DISCRETIONARY is never an automatic refusal', () => {
  it('is UNPROVEN even when every predicate passes', () => {
    expect(rollup('UNLISTED_DISCRETIONARY', 'CURRENT', ALL_PASS)).toBe('UNPROVEN');
  });

  it('is UNPROVEN even when a predicate FAILS', () => {
    expect(rollup('UNLISTED_DISCRETIONARY', 'CURRENT', [pred('LEAD_PHONE_KNOWN', 'FAIL')])).toBe('UNPROVEN');
  });

  it('outranks a policy CONFLICT in the literal ordering of the table', () => {
    expect(rollup('UNLISTED_DISCRETIONARY', 'CONFLICT', ALL_PASS)).toBe('UNPROVEN');
  });

  it('but is OUTRANKED by applicability — an inapplicable ground is not "discretionary"', () => {
    // The ANGI_UNLISTED_EXCEPTION noise fix. Before the reorder this returned UNPROVEN and fired
    // MANUAL_REVIEW on every Angi fee, forever.
    const predicates = [
      pred('UNLISTED_REASON_DOCUMENTED', 'NOT_APPLICABLE', { is_applicability_predicate: true }),
    ];
    expect(rollup('UNLISTED_DISCRETIONARY', 'CURRENT', predicates)).toBe('NOT_APPLICABLE');
  });

  it('and applies normally once the unlisted reason IS documented', () => {
    const predicates = [
      pred('UNLISTED_REASON_DOCUMENTED', 'PASS', { is_applicability_predicate: true }),
    ];
    expect(rollup('UNLISTED_DISCRETIONARY', 'CURRENT', predicates)).toBe('UNPROVEN');
  });
});

describe('rule 4 — policy_state CONFLICT stops with CONFLICT', () => {
  it('CONFLICTs even when every predicate passes', () => {
    expect(rollup('NAMED_GROUND', 'CONFLICT', ALL_PASS)).toBe('CONFLICT');
  });

  it('CONFLICTs even when a predicate FAILS (a conflict is never a confident refusal)', () => {
    expect(rollup('NAMED_GROUND', 'CONFLICT', [pred('LEAD_PHONE_KNOWN', 'FAIL')])).toBe('CONFLICT');
  });

  it('POLICY_CONFLICT basis with a CONFLICT state also CONFLICTs', () => {
    expect(rollup('POLICY_CONFLICT', 'CONFLICT', ALL_PASS)).toBe('CONFLICT');
  });
});

describe('rule 5 — policy_state UNSUPPORTED stops with UNPROVEN', () => {
  it('is UNPROVEN when no policy version covers the primary anchor', () => {
    expect(rollup('NAMED_GROUND', 'UNSUPPORTED', ALL_PASS)).toBe('UNPROVEN');
  });

  it('is UNPROVEN even with a failing predicate — we cannot refuse on policy we do not have', () => {
    expect(rollup('NAMED_GROUND', 'UNSUPPORTED', [pred('LEAD_PHONE_KNOWN', 'FAIL')])).toBe('UNPROVEN');
  });
});

describe('rule 6 — STALE evaluates normally; it is blocked at staging, not at roll-up', () => {
  it('a STALE ground with all predicates passing is still SUPPORTED', () => {
    expect(rollup('NAMED_GROUND', 'STALE', ALL_PASS)).toBe('SUPPORTED');
  });

  it('a STALE ground with a failing predicate is FAILED', () => {
    expect(rollup('NAMED_GROUND', 'STALE', [pred('LEAD_PHONE_KNOWN', 'FAIL')])).toBe('FAILED');
  });

  it('a STALE ground with an unproven predicate is UNPROVEN', () => {
    expect(rollup('NAMED_GROUND', 'STALE', [pred('LEAD_PHONE_KNOWN', 'UNPROVEN')])).toBe('UNPROVEN');
  });

  it('but a SUPPORTED STALE ground can never stage (see submission_ready)', () => {
    const result = computeSubmissionReady(
      [ground('ANGI_INVALID_CONTACT', 'SUPPORTED', { policy_state: 'STALE' })],
      [],
      'OPEN',
      'CONFIRMED',
    );
    expect(result.ready).toBe(false);
    expect(result.ground_code).toBeNull();
  });
});

describe('rule 2 — the applicability predicate short-circuits the whole ground, FIRST', () => {
  it('NOT_APPLICABLE on the applicability predicate makes the ground NOT_APPLICABLE', () => {
    const predicates = [
      pred('LEAD_HAS_TT_NUMBER', 'NOT_APPLICABLE', { is_applicability_predicate: true }),
      pred('PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS', 'FAIL'),
    ];
    expect(rollup('NAMED_GROUND', 'CURRENT', predicates)).toBe('NOT_APPLICABLE');
  });

  it('gates even when the applicability predicate is not mandatory', () => {
    const predicates = [
      pred('LEAD_HAS_TT_NUMBER', 'NOT_APPLICABLE', { is_applicability_predicate: true, mandatory: false }),
      pred('PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS', 'PASS'),
    ];
    expect(rollup('NAMED_GROUND', 'CURRENT', predicates)).toBe('NOT_APPLICABLE');
  });

  it('outranks every policy-state rule: NOT_APPLICABLE beats CONFLICT, UNSUPPORTED and STALE', () => {
    for (const state of ['CONFLICT', 'UNSUPPORTED', 'STALE'] as const) {
      const predicates = [
        pred('UNLISTED_REASON_DOCUMENTED', 'NOT_APPLICABLE', { is_applicability_predicate: true }),
      ];
      expect(rollup('NAMED_GROUND', state, predicates)).toBe('NOT_APPLICABLE');
    }
  });

  it('a PASSING applicability predicate lets the rest of the table run', () => {
    const predicates = [
      pred('LEAD_HAS_TT_NUMBER', 'PASS', { is_applicability_predicate: true }),
      pred('PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS', 'FAIL'),
    ];
    expect(rollup('NAMED_GROUND', 'CURRENT', predicates)).toBe('FAILED');
  });

  it('an UNPROVEN applicability predicate does NOT short-circuit — it flows into rule 7', () => {
    const predicates = [
      pred('LEAD_HAS_TT_NUMBER', 'UNPROVEN', { is_applicability_predicate: true }),
      pred('PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS', 'PASS'),
    ];
    expect(rollup('NAMED_GROUND', 'CURRENT', predicates)).toBe('UNPROVEN');
  });

  it('NOT_APPLICABLE on a NON-applicability MANDATORY SINGLE counts as PASS, not a short-circuit', () => {
    const predicates = [
      pred('LEAD_PHONE_KNOWN', 'NOT_APPLICABLE'),
      pred('CALL_ATTEMPTED_TO_LEAD_PHONE', 'PASS'),
    ];
    expect(rollup('NAMED_GROUND', 'CURRENT', predicates)).toBe('SUPPORTED');
  });

  it('a ground made only of NOT_APPLICABLE non-applicability predicates is SUPPORTED', () => {
    const predicates = [
      pred('LEAD_PHONE_KNOWN', 'NOT_APPLICABLE'),
      pred('CALL_ATTEMPTED_TO_LEAD_PHONE', 'NOT_APPLICABLE'),
    ];
    expect(rollup('NAMED_GROUND', 'CURRENT', predicates)).toBe('SUPPORTED');
  });
});

describe('rule 7 — disjunction resolution ("one of")', () => {
  it('any member PASS resolves the group to PASS', () => {
    const members = [pred('CARRIER_INVALID_RESULT', 'FAIL'), pred('WRONG_OWNER_STATEMENT', 'PASS')];
    expect(resolveDisjunction(members)).toBe('PASS');
  });

  it('REGRESSION: [NOT_APPLICABLE, UNPROVEN] is UNPROVEN, NOT PASS', () => {
    // The bug this pins: if an inapplicable disjunct could carry the group, an unprovable claim
    // would reach SUPPORTED with no evidence behind it. Inapplicable members are set aside;
    // only the APPLICABLE members decide the group.
    const members = [
      pred('CARRIER_INVALID_RESULT', 'NOT_APPLICABLE'),
      pred('WRONG_OWNER_STATEMENT', 'UNPROVEN'),
    ];
    expect(resolveDisjunction(members)).toBe('UNPROVEN');
  });

  it('a NOT_APPLICABLE member is set aside — a PASSING applicable member still resolves PASS', () => {
    const members = [
      pred('CARRIER_INVALID_RESULT', 'NOT_APPLICABLE'),
      pred('WRONG_OWNER_STATEMENT', 'PASS'),
    ];
    expect(resolveDisjunction(members)).toBe('PASS');
  });

  it('a NOT_APPLICABLE member is set aside — "all members FAIL" means all APPLICABLE members', () => {
    const members = [
      pred('CARRIER_INVALID_RESULT', 'NOT_APPLICABLE'),
      pred('WRONG_OWNER_STATEMENT', 'FAIL'),
    ];
    expect(resolveDisjunction(members)).toBe('FAIL');
  });

  it('a NOT_APPLICABLE member is set aside — a CONFLICTing applicable member resolves CONFLICT', () => {
    const members = [
      pred('CARRIER_INVALID_RESULT', 'NOT_APPLICABLE'),
      pred('WRONG_OWNER_STATEMENT', 'CONFLICT'),
    ];
    expect(resolveDisjunction(members)).toBe('CONFLICT');
  });

  it('a group where EVERY member is NOT_APPLICABLE resolves NOT_APPLICABLE', () => {
    const members = [
      pred('CARRIER_INVALID_RESULT', 'NOT_APPLICABLE'),
      pred('WRONG_OWNER_STATEMENT', 'NOT_APPLICABLE'),
    ];
    expect(resolveDisjunction(members)).toBe('NOT_APPLICABLE');
  });

  it('through the full table: a wholly inapplicable group counts as PASS at rule 6', () => {
    const predicates = [
      pred('LEAD_PHONE_KNOWN', 'PASS'),
      pred('CARRIER_INVALID_RESULT', 'NOT_APPLICABLE', { disjunction_group: 'invalidity' }),
      pred('WRONG_OWNER_STATEMENT', 'NOT_APPLICABLE', { disjunction_group: 'invalidity' }),
    ];
    expect(rollup('NAMED_GROUND', 'CURRENT', predicates)).toBe('SUPPORTED');
  });

  it('through the full table: [NOT_APPLICABLE, UNPROVEN] leaves the GROUND UNPROVEN', () => {
    const predicates = [
      pred('LEAD_PHONE_KNOWN', 'PASS'),
      pred('CALL_ATTEMPTED_TO_LEAD_PHONE', 'PASS'),
      pred('CARRIER_INVALID_RESULT', 'NOT_APPLICABLE', { disjunction_group: 'invalidity' }),
      pred('WRONG_OWNER_STATEMENT', 'UNPROVEN', { disjunction_group: 'invalidity' }),
    ];
    expect(rollup('NAMED_GROUND', 'CURRENT', predicates)).toBe('UNPROVEN');
  });

  it('all members FAIL resolves the group to FAIL', () => {
    const members = [pred('CARRIER_INVALID_RESULT', 'FAIL'), pred('WRONG_OWNER_STATEMENT', 'FAIL')];
    expect(resolveDisjunction(members)).toBe('FAIL');
  });

  it('any CONFLICT (with no PASS and not all FAIL) resolves the group to CONFLICT', () => {
    const members = [
      pred('CARRIER_INVALID_RESULT', 'CONFLICT'),
      pred('WRONG_OWNER_STATEMENT', 'UNPROVEN'),
    ];
    expect(resolveDisjunction(members)).toBe('CONFLICT');
  });

  it('a FAIL plus a CONFLICT is CONFLICT, not FAIL — "all members FAIL" means ALL', () => {
    const members = [
      pred('CARRIER_INVALID_RESULT', 'FAIL'),
      pred('WRONG_OWNER_STATEMENT', 'CONFLICT'),
    ];
    expect(resolveDisjunction(members)).toBe('CONFLICT');
  });

  it('otherwise the group is UNPROVEN', () => {
    const members = [
      pred('CARRIER_INVALID_RESULT', 'FAIL'),
      pred('WRONG_OWNER_STATEMENT', 'UNPROVEN'),
    ];
    expect(resolveDisjunction(members)).toBe('UNPROVEN');
  });

  it('an empty group is UNPROVEN, never PASS', () => {
    expect(resolveDisjunction([])).toBe('UNPROVEN');
  });

  it('through the full table: mandatory PASS + a disjunction that PASSES is SUPPORTED', () => {
    const predicates = [
      pred('LEAD_PHONE_KNOWN', 'PASS'),
      pred('CALL_ATTEMPTED_TO_LEAD_PHONE', 'PASS'),
      pred('CARRIER_INVALID_RESULT', 'FAIL', { disjunction_group: 'invalidity' }),
      pred('WRONG_OWNER_STATEMENT', 'PASS', { disjunction_group: 'invalidity' }),
    ];
    expect(rollup('NAMED_GROUND', 'CURRENT', predicates)).toBe('SUPPORTED');
  });

  it('through the full table: a disjunction where every member FAILS fails the ground', () => {
    const predicates = [
      pred('LEAD_PHONE_KNOWN', 'PASS'),
      pred('CARRIER_INVALID_RESULT', 'FAIL', { disjunction_group: 'invalidity' }),
      pred('WRONG_OWNER_STATEMENT', 'FAIL', { disjunction_group: 'invalidity' }),
    ];
    expect(rollup('NAMED_GROUND', 'CURRENT', predicates)).toBe('FAILED');
  });

  it('two independent groups resolve independently', () => {
    const predicates = [
      pred('CARRIER_INVALID_RESULT', 'PASS', { disjunction_group: 'a' }),
      pred('WRONG_OWNER_STATEMENT', 'FAIL', { disjunction_group: 'a' }),
      pred('SAME_LEAD_OR_HOMEOWNER', 'UNPROVEN', { disjunction_group: 'b' }),
      pred('SAME_CUSTOMER_IDENTITY', 'UNPROVEN', { disjunction_group: 'b' }),
    ];
    expect(rollup('NAMED_GROUND', 'CURRENT', predicates)).toBe('UNPROVEN');
  });
});

describe('rule 7 precedence is exactly FAILED > CONFLICT > UNPROVEN > SUPPORTED', () => {
  it('FAIL beats CONFLICT and UNPROVEN', () => {
    const predicates = [
      pred('LEAD_PHONE_KNOWN', 'UNPROVEN'),
      pred('CALL_ATTEMPTED_TO_LEAD_PHONE', 'CONFLICT'),
      pred('CARRIER_INVALID_RESULT', 'FAIL'),
    ];
    expect(rollup('NAMED_GROUND', 'CURRENT', predicates)).toBe('FAILED');
  });

  it('CONFLICT beats UNPROVEN', () => {
    const predicates = [
      pred('LEAD_PHONE_KNOWN', 'UNPROVEN'),
      pred('CALL_ATTEMPTED_TO_LEAD_PHONE', 'CONFLICT'),
    ];
    expect(rollup('NAMED_GROUND', 'CURRENT', predicates)).toBe('CONFLICT');
  });

  it('UNPROVEN beats SUPPORTED', () => {
    const predicates = [
      pred('LEAD_PHONE_KNOWN', 'PASS'),
      pred('CALL_ATTEMPTED_TO_LEAD_PHONE', 'UNPROVEN'),
    ];
    expect(rollup('NAMED_GROUND', 'CURRENT', predicates)).toBe('UNPROVEN');
  });

  it('all PASS is SUPPORTED — the strongest statement the engine may make', () => {
    expect(rollup('NAMED_GROUND', 'CURRENT', ALL_PASS)).toBe('SUPPORTED');
  });

  it('non-mandatory predicates never affect the roll-up', () => {
    const predicates = [
      pred('LEAD_PHONE_KNOWN', 'PASS'),
      pred('CALL_ATTEMPTED_TO_LEAD_PHONE', 'FAIL', { mandatory: false }),
      pred('CARRIER_INVALID_RESULT', 'CONFLICT', { mandatory: false }),
    ];
    expect(rollup('NAMED_GROUND', 'CURRENT', predicates)).toBe('SUPPORTED');
  });

  it('groundResultPrecedence orders FAILED < CONFLICT < UNPROVEN < SUPPORTED', () => {
    expect(groundResultPrecedence('FAILED')).toBeLessThan(groundResultPrecedence('CONFLICT'));
    expect(groundResultPrecedence('CONFLICT')).toBeLessThan(groundResultPrecedence('UNPROVEN'));
    expect(groundResultPrecedence('UNPROVEN')).toBeLessThan(groundResultPrecedence('SUPPORTED'));
    expect(groundResultPrecedence('NOT_APPLICABLE')).toBeGreaterThan(groundResultPrecedence('SUPPORTED'));
  });

  it('there is no ELIGIBLE — SUPPORTED is the strongest ground_result in the enum', () => {
    const members: string[] = [...GROUND_RESULT];
    expect(members).not.toContain('ELIGIBLE');
    expect([...GROUND_RESULT].sort()).toEqual(
      ['CONFLICT', 'FAILED', 'NOT_APPLICABLE', 'SUPPORTED', 'UNPROVEN'],
    );
  });
});

// ---------------------------------------------------------------------------
// submission_ready
// ---------------------------------------------------------------------------

describe('computeSubmissionReady — consumes ground.result and NOTHING else (CONTRACT 4c)', () => {
  const openConfirmed = ['OPEN', 'CONFIRMED'] as const;

  it('NEVER returns true for a ground whose result is not SUPPORTED', () => {
    for (const result of GROUND_RESULT) {
      const out = computeSubmissionReady(
        [ground('ANGI_INVALID_CONTACT', result)],
        [gate('ANGI_LEAD_AGE', 'PASS')],
        openConfirmed[0],
        openConfirmed[1],
      );
      if (result === 'SUPPORTED') {
        expect(out.ready).toBe(true);
        expect(out.ground_code).toBe('ANGI_INVALID_CONTACT');
      } else {
        expect(out.ready).toBe(false);
        expect(out.ground_code).toBeNull();
      }
    }
  });

  it('is false for every non-CURRENT policy_state, even on a SUPPORTED ground', () => {
    for (const policy_state of ['STALE', 'UNSUPPORTED', 'CONFLICT'] as const) {
      const out = computeSubmissionReady(
        [ground('ANGI_INVALID_CONTACT', 'SUPPORTED', { policy_state })],
        [],
        'OPEN',
        'CONFIRMED',
      );
      expect(out.ready).toBe(false);
    }
  });

  it('is false unless the filing window is OPEN', () => {
    for (const state of ['EXPIRED', 'NOT_APPLICABLE', 'UNPROVEN'] as const) {
      const out = computeSubmissionReady(
        [ground('ANGI_INVALID_CONTACT', 'SUPPORTED')],
        [],
        state,
        'CONFIRMED',
      );
      expect(out.ready).toBe(false);
    }
  });

  it('is false unless the match is CONFIRMED', () => {
    for (const state of ['UNMATCHED', 'PROPOSED'] as const) {
      const out = computeSubmissionReady(
        [ground('ANGI_INVALID_CONTACT', 'SUPPORTED')],
        [],
        'OPEN',
        state,
      );
      expect(out.ready).toBe(false);
    }
  });

  it('is false when a REFUND_REQUEST gate FAILS or is UNPROVEN', () => {
    for (const result of ['FAIL', 'UNPROVEN'] as const) {
      const out = computeSubmissionReady(
        [ground('ANGI_INVALID_CONTACT', 'SUPPORTED')],
        [gate('ANGI_GOOD_STANDING', result)],
        'OPEN',
        'CONFIRMED',
      );
      expect(out.ready).toBe(false);
    }
  });

  it('a NOT_APPLICABLE gate does not block', () => {
    const out = computeSubmissionReady(
      [ground('ANGI_INVALID_CONTACT', 'SUPPORTED')],
      [gate('ANGI_NOT_ANNUAL_SUBSCRIPTION', 'NOT_APPLICABLE')],
      'OPEN',
      'CONFIRMED',
    );
    expect(out.ready).toBe(true);
  });

  it('gates are scoped per path — a failing AUTOMATIC gate never blocks a REFUND_REQUEST ground', () => {
    const out = computeSubmissionReady(
      [ground('ANGI_INVALID_CONTACT', 'SUPPORTED')],
      [gate('TT_FILING_WINDOW', 'FAIL', 'AUTOMATIC')],
      'OPEN',
      'CONFIRMED',
    );
    expect(out.ready).toBe(true);
  });

  it('an AUTOMATIC-path ground can never stage, however supported it is', () => {
    const out = computeSubmissionReady(
      [ground('TT_NUMBERS_UNRESPONSIVE', 'SUPPORTED', { resolution_path: 'AUTOMATIC' })],
      [],
      'OPEN',
      'CONFIRMED',
    );
    expect(out.ready).toBe(false);
  });

  it('a T_AND_S_REPORT ground can never stage', () => {
    const out = computeSubmissionReady(
      [ground('TT_TOS_VIOLATION', 'SUPPORTED', { resolution_path: 'T_AND_S_REPORT' })],
      [],
      'OPEN',
      'CONFIRMED',
    );
    expect(out.ready).toBe(false);
  });

  it('the five refusal grounds can never stage — they are FAILED by rule 1', () => {
    const refusals: readonly GroundCode[] = [
      'CUSTOMER_UNRESPONSIVE',
      'HIRED_ANOTHER_PRO',
      'DECIDED_NOT_TO_PROCEED',
      'COMPARING_QUOTES',
      'LOST_THE_BID',
    ];
    const grounds = refusals.map((code) =>
      ground(code, rollup('EXPLICITLY_INELIGIBLE', 'CURRENT', [pred('REASON_EXPLICITLY_INELIGIBLE', 'PASS')]), {
        policy_basis: 'EXPLICITLY_INELIGIBLE',
      }),
    );
    for (const g of grounds) expect(g.result).toBe('FAILED');
    expect(computeSubmissionReady(grounds, [], 'OPEN', 'CONFIRMED').ready).toBe(false);
  });

  it('one SUPPORTED ground among failures still stages, and names that ground', () => {
    const out = computeSubmissionReady(
      [
        ground('ANGI_DUPLICATE', 'FAILED'),
        ground('ANGI_WRONG_LOCATION', 'UNPROVEN'),
        ground('ANGI_INVALID_CONTACT', 'SUPPORTED'),
      ],
      [gate('ANGI_LEAD_AGE', 'PASS'), gate('ANGI_CALL_WITHIN_24H', 'PASS')],
      'OPEN',
      'CONFIRMED',
    );
    expect(out.ready).toBe(true);
    expect(out.ground_code).toBe('ANGI_INVALID_CONTACT');
  });

  it('no grounds at all is not ready', () => {
    expect(computeSubmissionReady([], [], 'OPEN', 'CONFIRMED').ready).toBe(false);
  });
});
