/**
 * LEADPROOF — run/action assembly (Agent 8).
 * Object assembly only. `submission_ready` is passed in from the engine's §4c formula; it is
 * never computed here, and the contracts roll-up helper is deliberately not imported.
 */

import type {
  ActionCode,
  EvaluationRun,
  FilingWindowState,
  GroundCode,
  GroundEvaluation,
  Instant,
  MatchState,
  PredicateCode,
  PrerequisiteEvaluation,
  PreventionOutcome,
  RecommendedAction,
} from '../view-model';
import { artifactSha, CLOCK, ENGINE_VERSION, TENANT_ID } from './build';

export function action(
  action_code: ActionCode,
  priority: number,
  a: {
    readonly ground_code?: GroundCode | null;
    readonly blocked_by?: readonly PredicateCode[];
    readonly due_at?: Instant | null;
  } = {},
): RecommendedAction {
  return {
    action_code,
    priority,
    ground_code: a.ground_code ?? null,
    blocked_by_predicate_codes: a.blocked_by ?? [],
    due_at: a.due_at ?? null,
  };
}

export interface RunArgs {
  readonly run_id: string;
  readonly claim_case_id: string;
  readonly lead_fee_id: string;
  readonly evaluated_at?: Instant;
  readonly filing_window_state: FilingWindowState;
  readonly filing_window_deadline_at: Instant | null;
  readonly filing_window_days_late?: number | null;
  readonly match_state: MatchState;
  readonly prerequisites: readonly PrerequisiteEvaluation[];
  readonly grounds: readonly GroundEvaluation[];
  readonly recommended_actions: readonly RecommendedAction[];
  readonly prevention?: { readonly outcome: PreventionOutcome; readonly setting_type: string | null; readonly rationale_code: string } | null;
  readonly submission_ready: boolean;
  readonly submission_ready_ground_code?: GroundCode | null;
  readonly policy_versions: readonly { readonly id: string; readonly code: string }[];
}

export function mkRun(a: RunArgs): EvaluationRun {
  return {
    run_id: a.run_id,
    tenant_id: TENANT_ID,
    claim_case_id: a.claim_case_id,
    lead_fee_id: a.lead_fee_id,
    engine_version: ENGINE_VERSION,
    evaluated_at: a.evaluated_at ?? CLOCK,
    clock_at: CLOCK,
    filing_window_state: a.filing_window_state,
    filing_window_deadline_at: a.filing_window_deadline_at,
    filing_window_days_late: a.filing_window_days_late ?? null,
    match_state: a.match_state,
    prerequisites: a.prerequisites,
    grounds: a.grounds,
    recommended_actions: a.recommended_actions,
    prevention: a.prevention ?? null,
    submission_ready: a.submission_ready,
    submission_ready_ground_code: a.submission_ready_ground_code ?? null,
    policy_version_ids: a.policy_versions.map((p) => p.id),
    policy_version_codes: a.policy_versions.map((p) => p.code),
    supersedes_run_id: null,
    output_hash: artifactSha(a.run_id),
    simulated: true,
  };
}
