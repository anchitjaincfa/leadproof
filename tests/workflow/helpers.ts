import type { WorkflowContext } from '@/server/workflow';
import { openCase, recordSubmission, type SubmissionAttempt } from '@/server/workflow';

export const CLOCK = '2026-08-20T12:00:00.000Z';

export function context(overrides: Partial<WorkflowContext> = {}): WorkflowContext {
  return { clock: CLOCK, actor_id: 'operator-1', request_id: 'req-1', ...overrides };
}

export function newCase() {
  return openCase({
    claim_case_id: 'case-1',
    tenant_id: 'tenant-1',
    lead_fee_id: 'fee-1',
    filing_window_state: 'OPEN',
    context: context(),
  }).state;
}

export function attempt(
  attempt_number_minus_one: number,
  options: {
    readonly fact_ids?: readonly string[];
    readonly narrative?: string;
    readonly id?: string;
    readonly artifact_id?: string;
  } = {},
): SubmissionAttempt {
  const result = recordSubmission({
    submission_attempt_id: options.id ?? 'attempt-1',
    tenant_id: 'tenant-1',
    claim_case_id: 'case-1',
    draft_version_id: 'draft-1',
    previous_attempt_number: attempt_number_minus_one,
    submitted_at: '2026-08-19T10:00:00.000Z',
    channel: 'MARKETPLACE_WEB_FORM',
    external_reference: null,
    reason_code: 'INVALID_PHONE_NUMBER',
    narrative: options.narrative ?? 'Lead LEAD-0001 was delivered on 2026-08-01 14:30 UTC.',
    canonical_payload: '{"a":1}',
    attachments: [
      {
        ordinal: 1,
        artifact_id: options.artifact_id ?? 'art-call',
        sha256: 'sha-art-call',
        label_code: 'CARRIER_CALL_RECORD',
      },
    ],
    fact_ids: options.fact_ids ?? ['fact-call'],
    operator_id: 'operator-1',
    clock: CLOCK,
  });
  if (!result.ok) throw new Error(result.error_code);
  return result.attempt;
}
