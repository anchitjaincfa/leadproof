/**
 * LEADPROOF — THUMBTACK `T_AND_S_REPORT` LANE (CONTRACT.md §3f)
 *
 * OWNER: Agent 3. PURE.
 *
 * `TT_TOS_VIOLATION` always routes to Trust & Safety. A refund follows ONLY from Thumbtack's own
 * determination and is NEVER asserted by Leadproof — this ground can never make a fee
 * `submission_ready`, because `submission_ready` requires `resolution_path = REFUND_REQUEST`
 * (CONTRACT.md §4c) and this ground is `T_AND_S_REPORT`.
 */

import type { PredicateEvaluation, RecommendedAction } from '@/contracts/evaluation';
import { groundSpec, predicateSpec } from './policy';
import {
  TT_EXPLANATION,
  buildGroundDraft,
  buildPredicate,
  evidenceFor,
  type GroundDraft,
  type ThumbtackContext,
} from './support';
import { TT_FACT_TYPE, latestFactOfType } from './facts';

export function evaluateTosViolation(ctx: ThumbtackContext): GroundDraft {
  const spec = groundSpec(ctx.version, 'TT_TOS_VIOLATION');
  const anchorAt = ctx.input.lead?.lead_delivered_at ?? null;

  const contentSpec = predicateSpec(spec, 'VIOLATING_CONTENT_IDENTIFIED');
  const clauseSpec = predicateSpec(spec, 'TOS_CLAUSE_CITED');

  const contentFact = latestFactOfType(ctx.input.facts, TT_FACT_TYPE.VIOLATING_CONTENT);
  const clauseFact = latestFactOfType(ctx.input.facts, TT_FACT_TYPE.TOS_CLAUSE_CITATION);

  const predicates: PredicateEvaluation[] = [
    buildPredicate(
      contentSpec,
      contentFact === null ? 'UNPROVEN' : 'PASS',
      contentFact === null
        ? TT_EXPLANATION.VIOLATING_CONTENT_ABSENT
        : TT_EXPLANATION.VIOLATING_CONTENT_IDENTIFIED,
      anchorAt,
      contentFact === null ? [] : [evidenceFor(contentFact, anchorAt)],
    ),
    buildPredicate(
      clauseSpec,
      clauseFact === null ? 'UNPROVEN' : 'PASS',
      clauseFact === null
        ? TT_EXPLANATION.TOS_CLAUSE_NOT_CITED
        : TT_EXPLANATION.TOS_CLAUSE_CITED,
      anchorAt,
      clauseFact === null ? [] : [evidenceFor(clauseFact, anchorAt)],
    ),
  ];

  return buildGroundDraft(ctx, spec, predicates);
}

/**
 * The ONLY action this lane may ever recommend. Leadproof does not, and must not, assert that a
 * refund follows from a report.
 */
export function tosViolationAction(draft: GroundDraft): RecommendedAction {
  return {
    action_code: 'ROUTE_TO_T_AND_S',
    priority: 1,
    ground_code: draft.ground_code,
    blocked_by_predicate_codes: draft.missing_predicate_codes,
    due_at: null,
  };
}

export function evaluateReportLane(ctx: ThumbtackContext): readonly GroundDraft[] {
  return [evaluateTosViolation(ctx)];
}
