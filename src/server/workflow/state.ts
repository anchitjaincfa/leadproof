/**
 * LEADPROOF — WORKFLOW STATE MACHINE (CONTRACT.md §5)
 *
 * OWNER: Agent 7.
 *
 * Current-state row plus an append-only log. Pure: no DB access, no `Date.now()`.
 *
 * THE BUG THIS FILE EXISTS TO PREVENT: a case must never become EXPIRED after it was already
 * SUBMITTED. `filing_window_state` is a SEPARATE FIELD from `workflow_state`, and
 * `REFRESH_FILING_WINDOW` is structurally incapable of moving `workflow_state` — it writes one
 * field and nothing else. Likewise `suppression_state`: a suppressed case can still be resolved.
 */

import type { FilingWindowState, NoteCode, WorkflowState } from '@/contracts/enums';
import { canonicalize } from '@/engine/draft/canonical';
import type { SubmissionAttachmentRecord, SubmissionAttempt } from './submission';
import { checkAppealAdmissible } from './submission';
import type { AuditEvent, CaseEvent, CaseEventType, CaseState, WorkflowContext } from './types';

export type WorkflowCommand =
  | { readonly kind: 'STAGE'; readonly draft_version_id: string; readonly submission_ready: boolean }
  | { readonly kind: 'UNSTAGE'; readonly note_code: NoteCode }
  | { readonly kind: 'RECORD_SUBMISSION'; readonly attempt: SubmissionAttempt }
  | { readonly kind: 'RECORD_ACKNOWLEDGEMENT'; readonly note_code: NoteCode }
  | { readonly kind: 'RECORD_OUTCOME'; readonly outcome: CaseOutcome; readonly note_code: NoteCode }
  | {
      readonly kind: 'OPEN_APPEAL';
      readonly draft_version_id: string;
      readonly previous_attempt: SubmissionAttempt;
      readonly fact_ids: readonly string[];
      readonly attachments: readonly SubmissionAttachmentRecord[];
      readonly narrative: string;
    }
  | { readonly kind: 'SUPPRESS'; readonly note_code: NoteCode }
  | { readonly kind: 'UNSUPPRESS'; readonly note_code: NoteCode }
  | { readonly kind: 'REFRESH_FILING_WINDOW'; readonly filing_window_state: FilingWindowState };

export type CaseOutcome = 'APPROVED' | 'PARTIALLY_APPROVED' | 'DENIED' | 'NO_RESPONSE';

export type TransitionErrorCode =
  | 'ILLEGAL_TRANSITION'
  | 'NOT_SUBMISSION_READY'
  | 'FILING_WINDOW_NOT_OPEN'
  | 'CASE_SUPPRESSED'
  | 'ATTEMPT_NUMBER_NOT_SEQUENTIAL'
  | 'ATTEMPT_CASE_MISMATCH'
  | 'APPEAL_REQUIRES_NEW_EVIDENCE'
  | 'APPEAL_IS_PARAPHRASE'
  | 'NOTE_CODE_REQUIRED';

export type TransitionResult =
  | {
      readonly ok: true;
      readonly state: CaseState;
      readonly events: readonly CaseEvent[];
      readonly audit: readonly AuditEvent[];
    }
  | { readonly ok: false; readonly error_code: TransitionErrorCode; readonly state: CaseState };

/** The complete legal `workflow_state` graph. Nothing outside this map can move a case. */
export const LEGAL_WORKFLOW_TRANSITIONS: Readonly<Record<WorkflowState, readonly WorkflowState[]>> = {
  OPEN: ['STAGED'],
  STAGED: ['OPEN', 'SUBMITTED'],
  SUBMITTED: ['PENDING_REVIEW', 'RESOLVED'],
  PENDING_REVIEW: ['RESOLVED'],
  // Only an appeal reopens a resolved case, and only on new evidence.
  RESOLVED: ['STAGED'],
};

export function isLegalWorkflowTransition(from: WorkflowState, to: WorkflowState): boolean {
  if (from === to) return true;
  return LEGAL_WORKFLOW_TRANSITIONS[from].includes(to);
}

export function openCase(args: {
  readonly claim_case_id: string;
  readonly tenant_id: string;
  readonly lead_fee_id: string;
  readonly filing_window_state: FilingWindowState;
  readonly context: WorkflowContext;
}): { readonly state: CaseState; readonly events: readonly CaseEvent[] } {
  const state: CaseState = {
    claim_case_id: args.claim_case_id,
    tenant_id: args.tenant_id,
    lead_fee_id: args.lead_fee_id,
    workflow_state: 'OPEN',
    filing_window_state: args.filing_window_state,
    suppression_state: 'ACTIVE',
    opened_at: args.context.clock,
    resolved_at: null,
    last_transition_at: args.context.clock,
    staged_draft_version_id: null,
    current_submission_attempt_id: null,
    attempt_count: 0,
  };
  return { state, events: [event(state, 'CASE_OPENED', null, args.context, { lead_fee_id: args.lead_fee_id })] };
}

function event(
  state: CaseState,
  event_type: CaseEventType,
  note_code: NoteCode | null,
  context: WorkflowContext,
  payload: Record<string, unknown>,
): CaseEvent {
  return {
    tenant_id: state.tenant_id,
    claim_case_id: state.claim_case_id,
    event_type,
    note_code,
    occurred_at: context.clock,
    actor_id: context.actor_id,
    payload: canonicalize(payload),
  };
}

function audit(
  state: CaseState,
  next: CaseState,
  action: string,
  reason: NoteCode,
  context: WorkflowContext,
): AuditEvent {
  return {
    tenant_id: state.tenant_id,
    actor_id: context.actor_id,
    entity_type: 'CLAIM_CASE',
    entity_id: state.claim_case_id,
    action,
    reason,
    before_value: canonicalize(state as unknown as Record<string, unknown>),
    after_value: canonicalize(next as unknown as Record<string, unknown>),
    request_id: context.request_id,
    created_at: context.clock,
  };
}

function reject(state: CaseState, error_code: TransitionErrorCode): TransitionResult {
  return { ok: false, error_code, state };
}

export function applyCommand(
  state: CaseState,
  command: WorkflowCommand,
  context: WorkflowContext,
): TransitionResult {
  switch (command.kind) {
    // -----------------------------------------------------------------------
    // ORTHOGONAL FIELDS — these touch exactly one field and never workflow_state.
    // -----------------------------------------------------------------------
    case 'REFRESH_FILING_WINDOW': {
      const next: CaseState = {
        ...state,
        filing_window_state: command.filing_window_state,
        last_transition_at: context.clock,
      };
      return {
        ok: true,
        state: next,
        events: [
          event(state, 'FILING_WINDOW_REFRESHED', null, context, {
            from: state.filing_window_state,
            to: command.filing_window_state,
          }),
        ],
        audit: [audit(state, next, 'REFRESH_FILING_WINDOW', 'NO_NOTE', context)],
      };
    }

    case 'SUPPRESS':
    case 'UNSUPPRESS': {
      if (command.note_code === 'NO_NOTE') return reject(state, 'NOTE_CODE_REQUIRED');
      const suppressed = command.kind === 'SUPPRESS';
      const next: CaseState = {
        ...state,
        suppression_state: suppressed ? 'SUPPRESSED' : 'ACTIVE',
        last_transition_at: context.clock,
      };
      return {
        ok: true,
        state: next,
        events: [
          event(state, suppressed ? 'CASE_SUPPRESSED' : 'CASE_UNSUPPRESSED', command.note_code, context, {
            from: state.suppression_state,
            to: next.suppression_state,
          }),
        ],
        audit: [audit(state, next, command.kind, command.note_code, context)],
      };
    }

    // -----------------------------------------------------------------------
    // WORKFLOW STATE
    // -----------------------------------------------------------------------
    case 'STAGE': {
      if (!isLegalWorkflowTransition(state.workflow_state, 'STAGED')) return reject(state, 'ILLEGAL_TRANSITION');
      if (state.workflow_state === 'RESOLVED') return reject(state, 'ILLEGAL_TRANSITION');
      if (!command.submission_ready) return reject(state, 'NOT_SUBMISSION_READY');
      if (state.filing_window_state !== 'OPEN') return reject(state, 'FILING_WINDOW_NOT_OPEN');
      if (state.suppression_state === 'SUPPRESSED') return reject(state, 'CASE_SUPPRESSED');
      const next: CaseState = {
        ...state,
        workflow_state: 'STAGED',
        staged_draft_version_id: command.draft_version_id,
        last_transition_at: context.clock,
      };
      return {
        ok: true,
        state: next,
        events: [event(state, 'DRAFT_STAGED', null, context, { draft_version_id: command.draft_version_id })],
        audit: [audit(state, next, 'STAGE', 'NO_NOTE', context)],
      };
    }

    case 'UNSTAGE': {
      if (state.workflow_state !== 'STAGED') return reject(state, 'ILLEGAL_TRANSITION');
      const next: CaseState = {
        ...state,
        workflow_state: 'OPEN',
        staged_draft_version_id: null,
        last_transition_at: context.clock,
      };
      return {
        ok: true,
        state: next,
        events: [event(state, 'DRAFT_UNSTAGED', command.note_code, context, {})],
        audit: [audit(state, next, 'UNSTAGE', command.note_code, context)],
      };
    }

    case 'RECORD_SUBMISSION': {
      if (state.workflow_state !== 'STAGED') return reject(state, 'ILLEGAL_TRANSITION');
      if (command.attempt.claim_case_id !== state.claim_case_id) return reject(state, 'ATTEMPT_CASE_MISMATCH');
      if (command.attempt.attempt_number !== state.attempt_count + 1) {
        return reject(state, 'ATTEMPT_NUMBER_NOT_SEQUENTIAL');
      }
      const next: CaseState = {
        ...state,
        workflow_state: 'SUBMITTED',
        current_submission_attempt_id: command.attempt.submission_attempt_id,
        attempt_count: command.attempt.attempt_number,
        staged_draft_version_id: null,
        last_transition_at: context.clock,
      };
      return {
        ok: true,
        state: next,
        // "the user recorded this as submitted" — never "submitted".
        events: [
          event(state, 'USER_RECORDED_AS_SUBMITTED', null, context, {
            submission_attempt_id: command.attempt.submission_attempt_id,
            attempt_number: command.attempt.attempt_number,
            reason_code: command.attempt.reason_code,
            payload_hash: command.attempt.payload_hash,
            evidence_manifest_hash: command.attempt.evidence_manifest_hash,
            submitted_at: command.attempt.submitted_at,
            operator_id: command.attempt.operator_id,
            channel: command.attempt.channel,
          }),
        ],
        audit: [audit(state, next, 'RECORD_SUBMISSION', 'NO_NOTE', context)],
      };
    }

    case 'RECORD_ACKNOWLEDGEMENT': {
      if (state.workflow_state !== 'SUBMITTED') return reject(state, 'ILLEGAL_TRANSITION');
      const next: CaseState = { ...state, workflow_state: 'PENDING_REVIEW', last_transition_at: context.clock };
      return {
        ok: true,
        state: next,
        events: [event(state, 'MARKETPLACE_ACKNOWLEDGED', command.note_code, context, {})],
        audit: [audit(state, next, 'RECORD_ACKNOWLEDGEMENT', command.note_code, context)],
      };
    }

    case 'RECORD_OUTCOME': {
      if (state.workflow_state !== 'SUBMITTED' && state.workflow_state !== 'PENDING_REVIEW') {
        return reject(state, 'ILLEGAL_TRANSITION');
      }
      const next: CaseState = {
        ...state,
        workflow_state: 'RESOLVED',
        resolved_at: context.clock,
        last_transition_at: context.clock,
      };
      return {
        ok: true,
        state: next,
        events: [event(state, 'OUTCOME_RECORDED', command.note_code, context, { outcome: command.outcome })],
        audit: [audit(state, next, 'RECORD_OUTCOME', command.note_code, context)],
      };
    }

    case 'OPEN_APPEAL': {
      if (state.workflow_state !== 'RESOLVED') return reject(state, 'ILLEGAL_TRANSITION');
      const admissible = checkAppealAdmissible(command.previous_attempt, {
        fact_ids: command.fact_ids,
        attachments: command.attachments,
        narrative: command.narrative,
      });
      if (!admissible.ok) return reject(state, admissible.error_code);
      // The filing window is deliberately NOT re-checked: an appeal contests a decision already
      // made on a timely filing. Staging a NEW claim still requires an open window.
      const next: CaseState = {
        ...state,
        workflow_state: 'STAGED',
        staged_draft_version_id: command.draft_version_id,
        resolved_at: null,
        last_transition_at: context.clock,
      };
      return {
        ok: true,
        state: next,
        events: [
          event(state, 'APPEAL_OPENED', null, context, {
            draft_version_id: command.draft_version_id,
            previous_attempt_id: command.previous_attempt.submission_attempt_id,
            new_evidence: admissible.new_evidence,
          }),
        ],
        audit: [audit(state, next, 'OPEN_APPEAL', 'NO_NOTE', context)],
      };
    }

    default:
      return reject(state, 'ILLEGAL_TRANSITION');
  }
}

/** Convenience: fold a sequence of commands, stopping at the first rejection. */
export function applyAll(
  state: CaseState,
  commands: readonly WorkflowCommand[],
  context: WorkflowContext,
): TransitionResult {
  let current = state;
  const events: CaseEvent[] = [];
  const auditRows: AuditEvent[] = [];
  for (const command of commands) {
    const result = applyCommand(current, command, context);
    if (!result.ok) return result;
    current = result.state;
    events.push(...result.events);
    auditRows.push(...result.audit);
  }
  return { ok: true, state: current, events, audit: auditRows };
}
