/**
 * LEADPROOF — THUMBTACK RULE SET (CONTRACT.md §3c–§3g, §7 agent 3)
 *
 * OWNER: Agent 3.
 *
 * PURE. No DB access, no I/O, no `Date.now()`. `now` is the `clock` argument, which orchestration
 * takes from the injected clock and records as `evaluation_run.clock_at` (§0.8).
 *
 * BOUNDARY. This module produces `PrerequisiteEvaluation[]` and `PredicateEvaluation[]` grouped
 * into ground DRAFTS. It never computes a `GroundResult` and never decides `submission_ready`:
 * `src/contracts/rollup.ts` (Agent 1) is the single source of roll-up truth (§4a), and this file
 * neither imports nor reimplements it.
 */

import type {
  EvaluationInput,
  Instant,
  PrerequisiteEvaluation,
  RecommendedAction,
} from '@/contracts/evaluation';
import type { FilingWindowState, PredicateCode } from '@/contracts/enums';
import { GROUND_PRIMARY_ANCHOR } from '@/contracts/enums';

import {
  THUMBTACK_POLICY_V2026_09,
  THUMBTACK_POLICY_VERSIONS,
  selectThumbtackPolicyVersion,
  type ThumbtackPolicyVersion,
} from './policy';
import {
  MS_PER_DAY,
  anchorInstant,
  ms,
  type GroundDraft,
  type GroundDraftWithResult,
  type ThumbtackContext,
} from './support';
import {
  evaluateFilingWindow,
  evaluateThumbtackPrerequisites,
  filingWindowDeadline,
} from './prerequisites';
import { evaluateAutomaticLane, replyDeadline } from './automatic';
import { evaluateRefundRequestLane } from './refundRequest';
import { evaluateReportLane } from './report';

export const THUMBTACK_ENGINE_VERSION = 'thumbtack-rules@1.0.0';

export interface ThumbtackEvaluation {
  readonly marketplace: 'THUMBTACK';
  readonly engine_version: string;
  readonly clock_at: Instant;
  readonly filing_window_state: FilingWindowState;
  readonly filing_window_deadline_at: Instant | null;
  readonly filing_window_days_late: number | null;
  readonly prerequisites: readonly PrerequisiteEvaluation[];
  /** Ground drafts WITHOUT `result`. Roll them up with `rollupGroundResult` (§4a). */
  readonly grounds: readonly GroundDraft[];
  readonly policy_version_ids: readonly string[];
  readonly policy_version_codes: readonly string[];
}

function buildContext(input: EvaluationInput, clock: Instant): ThumbtackContext {
  // The fee anchor is always present, so it selects the working spec table. Each ground then has
  // its own applicable version applied below, from its OWN primary anchor (§4b).
  const version: ThumbtackPolicyVersion =
    selectThumbtackPolicyVersion(input.fee.fee_incurred_at) ?? THUMBTACK_POLICY_V2026_09;
  return { input, clock, version };
}

/**
 * CONTRACT.md §4b — policy version lives on the GROUND, selected by that ground's PRIMARY ANCHOR.
 * No covering version ⇒ `policy_state = UNSUPPORTED` (§4a rule 3a ⇒ UNPROVEN ⇒ MANUAL_REVIEW).
 * An existing `CONFLICT` outranks `UNSUPPORTED`, because rule 3 precedes rule 3a.
 */
function applyGroundPolicyVersion(draft: GroundDraft, input: EvaluationInput): GroundDraft {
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

function filingWindowFrom(gate: PrerequisiteEvaluation): FilingWindowState {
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

/**
 * THE Thumbtack entry point. All three lanes are evaluated on every fee: a refusal on one ground
 * never suppresses another (§0.4), and the automatic lane outranks but does not suppress a
 * supported manual ground (§4a recommended_actions).
 */
export function evaluateThumbtack(input: EvaluationInput, clock: Instant): ThumbtackEvaluation {
  const ctx = buildContext(input, clock);

  const prerequisites = evaluateThumbtackPrerequisites(ctx);
  const filingGate = evaluateFilingWindow(ctx);
  const deadline = filingWindowDeadline(ctx);
  const filingState = filingWindowFrom(filingGate);
  const daysLate =
    filingState === 'EXPIRED' ? Math.ceil((ms(clock) - ms(deadline)) / MS_PER_DAY) : null;

  const grounds = [
    ...evaluateAutomaticLane(ctx),
    ...evaluateRefundRequestLane(ctx),
    ...evaluateReportLane(ctx),
  ].map((draft) => applyGroundPolicyVersion(draft, input));

  const versionIds = Array.from(new Set(grounds.map((g) => g.policy_version_id)));
  const versionCodes = Array.from(new Set(grounds.map((g) => g.policy_version_code)));

  return {
    marketplace: 'THUMBTACK',
    engine_version: THUMBTACK_ENGINE_VERSION,
    clock_at: clock,
    filing_window_state: filingState,
    filing_window_deadline_at: deadline,
    filing_window_days_late: daysLate,
    prerequisites,
    grounds,
    policy_version_ids: versionIds,
    policy_version_codes: versionCodes,
  };
}

// ---------------------------------------------------------------------------
// RECOMMENDED ACTIONS
// ---------------------------------------------------------------------------

/**
 * Ranked actions for the Thumbtack lanes. Takes grounds that have ALREADY been rolled up by
 * `rollupGroundResult`, so this function never re-derives a `GroundResult` — it only reads one.
 *
 * Ranking (lower `priority` first):
 *   1  the automatic lane — it outranks a manual ground but never suppresses it
 *   2  ROUTE_TO_T_AND_S — always emitted for TT_TOS_VIOLATION, and never implies a refund
 *   3  STAGE_SUBMISSION for a supported, current, ungated REFUND_REQUEST ground
 *   4  MANUAL_REVIEW for CONFLICT / STALE / UNSUPPORTED
 *   5  COLLECT_EVIDENCE naming the predicates that are missing
 */
export function thumbtackRecommendedActions(
  grounds: readonly GroundDraftWithResult[],
  prerequisites: readonly PrerequisiteEvaluation[],
  input: EvaluationInput,
  clock: Instant,
): readonly RecommendedAction[] {
  const actions: RecommendedAction[] = [];
  const refundGatesClear = prerequisites
    .filter((p) => p.applies_to_path === 'REFUND_REQUEST')
    .every((p) => p.result === 'PASS' || p.result === 'NOT_APPLICABLE');

  const reversed = new Set<string>();
  for (const t of input.transactions) {
    if (t.transaction_kind === 'REVERSAL' && t.reverses_transaction_id !== null) {
      reversed.add(t.reverses_transaction_id);
    }
  }
  const hasMatchedCredit = input.transactions.some(
    (t) => t.transaction_kind === 'REFUND_CREDIT' && !reversed.has(t.financial_transaction_id),
  );

  const autoDeadline = replyDeadline({
    input,
    clock,
    version: selectThumbtackPolicyVersion(input.fee.fee_incurred_at) ?? THUMBTACK_POLICY_V2026_09,
  });

  for (const ground of grounds) {
    const blocked: readonly PredicateCode[] = ground.missing_predicate_codes;

    if (ground.ground_code === 'TT_TOS_VIOLATION') {
      // §3f — ALWAYS. A refund follows only from Thumbtack's own determination.
      actions.push({
        action_code: 'ROUTE_TO_T_AND_S',
        priority: 2,
        ground_code: ground.ground_code,
        blocked_by_predicate_codes: blocked,
        due_at: null,
      });
      continue;
    }

    if (ground.policy_state === 'CONFLICT' || ground.result === 'CONFLICT') {
      actions.push({
        action_code: 'MANUAL_REVIEW',
        priority: 4,
        ground_code: ground.ground_code,
        blocked_by_predicate_codes: blocked,
        due_at: null,
      });
      continue;
    }
    if (ground.policy_state === 'STALE' || ground.policy_state === 'UNSUPPORTED') {
      actions.push({
        action_code: 'MANUAL_REVIEW',
        priority: 4,
        ground_code: ground.ground_code,
        blocked_by_predicate_codes: blocked,
        due_at: null,
      });
      continue;
    }
    if (ground.result === 'NOT_APPLICABLE' || ground.result === 'FAILED') continue;

    if (ground.resolution_path === 'AUTOMATIC') {
      if (ground.result !== 'SUPPORTED') {
        if (blocked.length > 0) {
          actions.push({
            action_code: 'COLLECT_EVIDENCE',
            priority: 5,
            ground_code: ground.ground_code,
            blocked_by_predicate_codes: blocked,
            due_at: null,
          });
        }
        continue;
      }
      if (hasMatchedCredit) continue;
      const beforeDeadline = autoDeadline !== null && ms(clock) <= ms(autoDeadline);
      actions.push({
        action_code: beforeDeadline ? 'WAIT_AUTO_REFUND' : 'RECONCILE_EXPECTED_AUTO_REFUND',
        priority: 1,
        ground_code: ground.ground_code,
        blocked_by_predicate_codes: [],
        due_at: autoDeadline,
      });
      continue;
    }

    if (ground.result === 'SUPPORTED' && ground.policy_state === 'CURRENT') {
      if (refundGatesClear) {
        actions.push({
          action_code: 'STAGE_SUBMISSION',
          priority: 3,
          ground_code: ground.ground_code,
          blocked_by_predicate_codes: [],
          due_at: null,
        });
      }
      continue;
    }
    if (blocked.length > 0) {
      actions.push({
        action_code: 'COLLECT_EVIDENCE',
        priority: 5,
        ground_code: ground.ground_code,
        blocked_by_predicate_codes: blocked,
        due_at: null,
      });
    }
  }

  return actions.slice().sort((a, b) => a.priority - b.priority);
}

/**
 * The rule set as one value, so orchestration can hold "the Thumbtack rules" without importing
 * five modules. When Agent 1 lands `MarketplaceRuleSet`, this object is the adapter surface.
 */
export const THUMBTACK_RULE_SET = {
  marketplace: 'THUMBTACK',
  engine_version: THUMBTACK_ENGINE_VERSION,
  policy_versions: THUMBTACK_POLICY_VERSIONS,
  evaluate: evaluateThumbtack,
  recommendedActions: thumbtackRecommendedActions,
} as const;

export * from './policy';
export * from './support';
export * from './facts';
export * from './prerequisites';
export * from './automatic';
export * from './refundRequest';
export * from './report';
