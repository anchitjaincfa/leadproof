/**
 * LEADPROOF — §4a AGGREGATION TRUTH TABLE
 *
 * OWNER: Agent 1 (contracts) ONLY.
 *
 * This is the SINGLE source of roll-up truth. No other module may compute a GroundResult or
 * decide submission_ready. Agents 3 and 4 produce PredicateEvaluations; this file turns them
 * into a GroundResult. Divergence here is the seam bug the whole contract exists to prevent.
 */

import type {
  GroundEvaluation,
  PredicateEvaluation,
  PrerequisiteEvaluation,
  EvaluationRun,
} from './evaluation';
import type { GroundCode, GroundResult, PolicyBasis, PolicyState, PredicateResult } from './enums';

/** §4a rule 7: FAILED > CONFLICT > UNPROVEN > SUPPORTED. */
const PRECEDENCE: readonly GroundResult[] = ['FAILED', 'CONFLICT', 'UNPROVEN', 'SUPPORTED'];

export interface RollupInput {
  readonly policy_basis: PolicyBasis;
  readonly policy_state: PolicyState;
  readonly predicates: readonly PredicateEvaluation[];
}

/**
 * §4a, implemented literally and in order. Every early return is a numbered rule.
 *
 * ORDERING NOTE — the applicability check is rule 2, NOT rule 4. A ground that does not apply to
 * this fee at all cannot meaningfully be discretionary, conflicted or unsupported: inapplicability
 * is a STRONGER statement than any of them. Running it fourth is what made
 * ANGI_UNLISTED_EXCEPTION return UNPROVEN and fire MANUAL_REVIEW on every Angi fee forever —
 * permanent noise on a queue whose entire value is that an entry means something.
 *
 * A refusal (rule 1) still outranks everything, because an explicitly ineligible reason is
 * ineligible whether or not it applies.
 */
export function rollupGroundResult(input: RollupInput): GroundResult {
  const { policy_basis, policy_state, predicates } = input;

  // Rule 1 — explicitly ineligible reasons always FAIL. Predicates are informational only.
  if (policy_basis === 'EXPLICITLY_INELIGIBLE') return 'FAILED';

  // Rule 2 — applicability short-circuits the whole ground, ahead of every policy-state rule.
  const applicability = predicates.find((p) => p.is_applicability_predicate);
  if (applicability && applicability.result === 'NOT_APPLICABLE') return 'NOT_APPLICABLE';

  // Rule 3 — an unlisted discretionary reason is never an automatic refusal.
  if (policy_basis === 'UNLISTED_DISCRETIONARY') return 'UNPROVEN';

  // Rule 4 — a first-party policy conflict must not produce a confident answer.
  if (policy_state === 'CONFLICT') return 'CONFLICT';

  // Rule 5 — no policy version covers this ground's primary anchor.
  if (policy_state === 'UNSUPPORTED') return 'UNPROVEN';

  // Rule 6 — STALE evaluates normally; it is blocked at staging, not at roll-up.

  // Rule 7 — resolve disjunction groups.
  const groups = new Map<string, PredicateEvaluation[]>();
  const singles: PredicateEvaluation[] = [];
  for (const p of predicates) {
    if (!p.mandatory) continue;
    if (p.disjunction_group) {
      const bucket = groups.get(p.disjunction_group);
      if (bucket) bucket.push(p);
      else groups.set(p.disjunction_group, [p]);
    } else {
      singles.push(p);
    }
  }

  const resolved: PredicateResult[] = [];
  for (const p of singles) resolved.push(p.result);
  for (const members of groups.values()) resolved.push(resolveDisjunction(members));

  // Rule 7 (cont.) — first match wins, in precedence order.
  // NOT_APPLICABLE on a non-applicability MANDATORY SINGLE counts as PASS.
  let sawConflict = false;
  let sawUnproven = false;
  for (const r of resolved) {
    if (r === 'FAIL') return 'FAILED';
    if (r === 'CONFLICT') sawConflict = true;
    else if (r === 'UNPROVEN') sawUnproven = true;
  }
  if (sawConflict) return 'CONFLICT';
  if (sawUnproven) return 'UNPROVEN';
  return 'SUPPORTED';
}

/**
 * §4a rule 7 — disjunction resolution.
 *
 * NOT_APPLICABLE members are SET ASIDE FIRST. An inapplicable disjunct must never satisfy the
 * group on its own: in `CARRIER_INVALID_RESULT or WRONG_OWNER_STATEMENT`, letting one
 * NOT_APPLICABLE member carry the group would push an unprovable claim to SUPPORTED with no
 * evidence behind it — exactly the failure class this contract exists to prevent. The rule
 * "NOT_APPLICABLE counts as PASS for roll-up" governs MANDATORY SINGLES only (rule 7), never
 * disjunction members.
 *
 *   all members NOT_APPLICABLE   -> NOT_APPLICABLE  (genuinely inapplicable; counts as PASS at
 *                                                    rule 7, because there is nothing to prove)
 *   else, over the APPLICABLE members ONLY:
 *     any member PASS            -> PASS
 *     else all members FAIL      -> FAIL
 *     else any member CONFLICT   -> CONFLICT
 *     else                       -> UNPROVEN
 */
export function resolveDisjunction(members: readonly PredicateEvaluation[]): PredicateResult {
  if (members.length === 0) return 'UNPROVEN';

  // Step 1 — partition. Inapplicable members are evidence about nothing.
  const applicable = members.filter((m) => m.result !== 'NOT_APPLICABLE');

  // Step 2 — the whole disjunction is inapplicable to this fee.
  if (applicable.length === 0) return 'NOT_APPLICABLE';

  // Step 3 — the applicable members alone decide the group.
  const results = applicable.map((m) => m.result);
  if (results.some((r) => r === 'PASS')) return 'PASS';
  if (results.every((r) => r === 'FAIL')) return 'FAIL';
  if (results.some((r) => r === 'CONFLICT')) return 'CONFLICT';
  return 'UNPROVEN';
}

export function groundResultPrecedence(result: GroundResult): number {
  const i = PRECEDENCE.indexOf(result);
  return i === -1 ? PRECEDENCE.length : i;
}

/**
 * CONTRACT.md §4c — submission_ready consumes ground.result ONLY.
 * It must never re-derive predicate logic; all roll-up lives in rollupGroundResult.
 */
export function computeSubmissionReady(
  grounds: readonly GroundEvaluation[],
  prerequisites: readonly PrerequisiteEvaluation[],
  filingWindowState: EvaluationRun['filing_window_state'],
  matchState: EvaluationRun['match_state'],
): { ready: boolean; ground_code: GroundCode | null } {
  if (filingWindowState !== 'OPEN') return { ready: false, ground_code: null };
  if (matchState !== 'CONFIRMED') return { ready: false, ground_code: null };

  const candidates = grounds.filter(
    (g) =>
      g.result === 'SUPPORTED' &&
      g.resolution_path === 'REFUND_REQUEST' &&
      g.policy_state === 'CURRENT',
  );
  if (candidates.length === 0) return { ready: false, ground_code: null };

  // Gates are scoped per (marketplace, resolution_path); AUTOMATIC grounds are not gated by
  // REFUND_REQUEST prerequisites.
  const blocking = prerequisites.filter(
    (p) => p.applies_to_path === 'REFUND_REQUEST' && p.result !== 'PASS' && p.result !== 'NOT_APPLICABLE',
  );
  if (blocking.length > 0) return { ready: false, ground_code: null };

  return { ready: true, ground_code: candidates[0]!.ground_code };
}
