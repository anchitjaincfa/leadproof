/**
 * LEADPROOF — WORKFLOW ROW SHAPES (CONTRACT.md §5)
 *
 * OWNER: Agent 7.
 *
 * A CURRENT-STATE row plus an APPEND-ONLY audit log. This is NOT event sourcing: `CaseState` is
 * the authority on where a case is, and the log records how it got there.
 *
 * `workflow_state`, `filing_window_state` and `suppression_state` are SEPARATE ORTHOGONAL fields.
 * A case must never become EXPIRED after it was already SUBMITTED, so no command that refreshes
 * the filing window may touch the workflow state.
 */

import type { FilingWindowState, NoteCode, SuppressionState, WorkflowState } from '@/contracts/enums';
import type { Instant } from '@/contracts/evaluation';

export interface CaseState {
  readonly claim_case_id: string;
  readonly tenant_id: string;
  readonly lead_fee_id: string;
  readonly workflow_state: WorkflowState;
  /** Orthogonal. Refreshing this NEVER moves `workflow_state`. */
  readonly filing_window_state: FilingWindowState;
  /** Orthogonal. A suppressed case can still be resolved. */
  readonly suppression_state: SuppressionState;
  readonly opened_at: Instant;
  readonly resolved_at: Instant | null;
  readonly last_transition_at: Instant;
  readonly staged_draft_version_id: string | null;
  readonly current_submission_attempt_id: string | null;
  readonly attempt_count: number;
}

export const CASE_EVENT_TYPE = [
  'CASE_OPENED',
  'DRAFT_STAGED',
  'DRAFT_UNSTAGED',
  'USER_RECORDED_AS_SUBMITTED',
  'MARKETPLACE_ACKNOWLEDGED',
  'OUTCOME_RECORDED',
  'CASE_SUPPRESSED',
  'CASE_UNSUPPRESSED',
  'FILING_WINDOW_REFRESHED',
  'APPEAL_OPENED',
  'DECISION_OVERRIDDEN',
  'STATEMENT_LINE_MATCHED',
  'MANUAL_ALLOCATION_RECORDED',
] as const;
export type CaseEventType = (typeof CASE_EVENT_TYPE)[number];

export interface CaseEvent {
  readonly tenant_id: string;
  readonly claim_case_id: string;
  readonly event_type: CaseEventType;
  /** The ONLY note mechanism. There is no free text (CONTRACT.md §0.3). */
  readonly note_code: NoteCode | null;
  readonly occurred_at: Instant;
  readonly actor_id: string;
  /** Canonical serialisation of the command's typed arguments. Never operator prose. */
  readonly payload: string;
}

export type AuditEntityType =
  | 'CLAIM_CASE'
  | 'SUBMISSION_ATTEMPT'
  | 'DECISION_OVERRIDE'
  | 'RECOVERY_ALLOCATION'
  | 'FINANCIAL_TRANSACTION';

export interface AuditEvent {
  readonly tenant_id: string;
  readonly actor_id: string;
  readonly entity_type: AuditEntityType;
  readonly entity_id: string;
  readonly action: string;
  /** A note_code, never free text. */
  readonly reason: NoteCode;
  readonly before_value: string | null;
  readonly after_value: string | null;
  readonly request_id: string;
  readonly created_at: Instant;
}

export interface WorkflowContext {
  /** The injected clock (CONTRACT.md §0.8). Never Date.now(). */
  readonly clock: Instant;
  readonly actor_id: string;
  readonly request_id: string;
}
