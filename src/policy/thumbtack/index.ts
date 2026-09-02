/**
 * LEADPROOF — THUMBTACK RULE SET (CONTRACT.md §3c–§3g, §7 agent 3)
 *
 * OWNER: Agent 3.
 *
 * PURE. No DB access, no I/O, no `Date.now()`. `now` is the `clock` argument, which the
 * orchestrator takes from the injected clock and records as `evaluation_run.clock_at` (§0.8).
 *
 * BOUNDARY. This module implements `MarketplaceRuleSet` VERBATIM and registers it. It produces
 * `PrerequisiteEvaluation[]` and `GroundEvaluationDraft[]` — drafts WITHOUT `result`, because only
 * `rollupGroundResult()` in `src/contracts/rollup.ts` may compute a `GroundResult` (§4a). Nothing
 * here imports or reimplements roll-up, `submission_ready`, or the recommended-action ranking.
 *
 * The five refusal grounds are appended by the orchestrator, so they are deliberately NOT emitted
 * here.
 */

import type {
  EvaluationInput,
  FilingWindowAssessment,
  GroundEvaluationDraft,
  Instant,
  MarketplaceRuleSet,
  PrerequisiteEvaluation,
} from '@/contracts/evaluation';
import type { FilingWindowState } from '@/contracts/enums';
import { GROUND_PRIMARY_ANCHOR } from '@/contracts/enums';
import { registerMarketplaceRuleSet } from '@/engine/evaluate';

import {
  THUMBTACK_POLICY_V2026_09,
  selectThumbtackPolicyVersion,
  type ThumbtackPolicyVersion,
} from './policy';
import { MS_PER_DAY, anchorInstant, ms, type ThumbtackContext } from './support';
import {
  evaluateFilingWindow,
  evaluateThumbtackPrerequisites,
  filingWindowDeadline,
} from './prerequisites';
import { evaluateAutomaticLane } from './automatic';
import { evaluateRefundRequestLane } from './refundRequest';
import { evaluateReportLane } from './report';

export const THUMBTACK_RULES_VERSION = 'thumbtack-rules@1.0.0';

function buildContext(input: EvaluationInput, clock: Instant): ThumbtackContext {
  // `fee_incurred_at` is always present, so it selects the working spec table. Each ground then
  // gets its OWN applicable version applied below, from its own primary anchor (§4b).
  const version: ThumbtackPolicyVersion =
    selectThumbtackPolicyVersion(input.fee.fee_incurred_at) ?? THUMBTACK_POLICY_V2026_09;
  return { input, clock, version };
}

/**
 * CONTRACT.md §4b — the policy version lives on the GROUND, selected by that ground's PRIMARY
 * ANCHOR. No covering version ⇒ `policy_state = UNSUPPORTED` (§4a rule 3a ⇒ UNPROVEN ⇒
 * MANUAL_REVIEW). An existing `CONFLICT` is preserved, because rule 3 precedes rule 3a.
 */
function applyGroundPolicyVersion(
  draft: GroundEvaluationDraft,
  input: EvaluationInput,
): GroundEvaluationDraft {
  const anchorAt = anchorInstant(input, GROUND_PRIMARY_ANCHOR[draft.ground_code]);
  const version = selectThumbtackPolicyVersion(anchorAt);
  if (version === null) {
    if (draft.policy_state === 'CONFLICT') return draft;
    return { ...draft, policy_state: 'UNSUPPORTED' };
  }
  return {
    ...draft,
    policy_version_id: version.policy_version_id,
    policy_version_code: version.version_code,
  };
}

function filingWindowStateFrom(gate: PrerequisiteEvaluation): FilingWindowState {
  switch (gate.result) {
    case 'PASS':
      return 'OPEN';
    case 'FAIL':
      return 'EXPIRED';
    case 'NOT_APPLICABLE':
      return 'NOT_APPLICABLE';
    default:
      return 'UNPROVEN';
  }
}

export function thumbtackPrerequisites(
  input: EvaluationInput,
  clock: Instant,
): readonly PrerequisiteEvaluation[] {
  return evaluateThumbtackPrerequisites(buildContext(input, clock));
}

/**
 * EXACTLY ONE draft per Thumbtack ground, on every fee. All three lanes always run: a refusal on
 * one ground never suppresses another (§0.4), and a ground with no supporting evidence comes back
 * UNPROVEN rather than being omitted.
 */
export function thumbtackGrounds(
  input: EvaluationInput,
  clock: Instant,
): readonly GroundEvaluationDraft[] {
  const ctx = buildContext(input, clock);
  return [
    ...evaluateAutomaticLane(ctx),
    ...evaluateRefundRequestLane(ctx),
    ...evaluateReportLane(ctx),
  ].map((draft) => applyGroundPolicyVersion(draft, input));
}

/** Thumbtack's boundary is INCLUSIVE: `now <= fee_incurred_at + 45d` (CONTRACT.md §2). */
export function thumbtackFilingWindow(
  input: EvaluationInput,
  clock: Instant,
): FilingWindowAssessment {
  const ctx = buildContext(input, clock);
  const gate = evaluateFilingWindow(ctx);
  const deadline = filingWindowDeadline(ctx);
  const state = filingWindowStateFrom(gate);
  return {
    state,
    deadline_at: deadline,
    days_late: state === 'EXPIRED' ? Math.trunc((ms(clock) - ms(deadline)) / MS_PER_DAY) : null,
  };
}

/** `MarketplaceRuleSet`, implemented verbatim. */
export const THUMBTACK_RULE_SET: MarketplaceRuleSet = {
  marketplace: 'THUMBTACK',
  prerequisites: thumbtackPrerequisites,
  grounds: thumbtackGrounds,
  filingWindow: thumbtackFilingWindow,
};

/** Side-effect registration at module load, per the wiring note in src/engine/evaluate.ts. */
registerMarketplaceRuleSet(THUMBTACK_RULE_SET);

export * from './policy';
export * from './support';
export * from './facts';
export * from './prerequisites';
export * from './automatic';
export * from './refundRequest';
export * from './report';
