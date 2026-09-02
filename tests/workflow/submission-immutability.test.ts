import { describe, expect, it } from 'vitest';
import {
  applyAll,
  applyCommand,
  assertAttemptUnchanged,
  checkAppealAdmissible,
  evidenceManifest,
  recordSubmission,
} from '@/server/workflow';
import { CLOCK, attempt, context, newCase } from './helpers';

function submittedCase() {
  const result = applyAll(
    newCase(),
    [
      { kind: 'STAGE', draft_version_id: 'draft-1', submission_ready: true },
      { kind: 'RECORD_SUBMISSION', attempt: attempt(0) },
      { kind: 'RECORD_OUTCOME', outcome: 'DENIED', note_code: 'MARKETPLACE_RESPONSE_RECORDED' },
    ],
    context(),
  );
  if (!result.ok) throw new Error(result.error_code);
  return result.state;
}

describe('submission-immutability', () => {
  it('records a submission as a user action, never as a product action', () => {
    const first = attempt(0);
    expect(first.record_kind).toBe('USER_RECORDED_AS_SUBMITTED');
    expect(first.recorded_by_product).toBe(false);
    expect(first.attempt_number).toBe(1);
    expect(first.operator_id).toBe('operator-1');
    expect(first.recorded_at).toBe(CLOCK);
    expect(first.submitted_at).toBe('2026-08-19T10:00:00.000Z');
    expect(first.reason_code).toBe('INVALID_PHONE_NUMBER');
    expect(first.payload_hash).toHaveLength(64);
    expect(first.evidence_manifest_hash).toHaveLength(64);
  });

  it('is frozen: any mutation throws', () => {
    const first = attempt(0);
    expect(() => {
      (first as unknown as { narrative: string }).narrative = 'rewritten';
    }).toThrow();
    expect(() => {
      (first.attachments as unknown as { push: (x: unknown) => void }).push({});
    }).toThrow();
    expect(Object.isFrozen(first)).toBe(true);
  });

  it('hashes the same payload to the same value, and a different payload differently', () => {
    const a = attempt(0);
    const b = attempt(0);
    expect(a.payload_hash).toBe(b.payload_hash);
    const different = recordSubmission({
      submission_attempt_id: 'attempt-x',
      tenant_id: 'tenant-1',
      claim_case_id: 'case-1',
      draft_version_id: 'draft-1',
      previous_attempt_number: 0,
      submitted_at: '2026-08-19T10:00:00.000Z',
      channel: 'MARKETPLACE_WEB_FORM',
      external_reference: null,
      reason_code: 'INVALID_PHONE_NUMBER',
      narrative: 'different text',
      canonical_payload: '{"a":2}',
      attachments: [],
      fact_ids: [],
      operator_id: 'operator-1',
      clock: CLOCK,
    });
    expect(different.ok).toBe(true);
    if (!different.ok) return;
    expect(different.attempt.payload_hash).not.toBe(a.payload_hash);
  });

  it('refuses an appeal that adds no new evidence', () => {
    const first = attempt(0);
    const outcome = applyCommand(
      submittedCase(),
      {
        kind: 'OPEN_APPEAL',
        draft_version_id: 'draft-2',
        previous_attempt: first,
        fact_ids: [...first.fact_ids],
        attachments: [...first.attachments],
        narrative: first.narrative,
      },
      context(),
    );
    expect(outcome).toMatchObject({ ok: false, error_code: 'APPEAL_REQUIRES_NEW_EVIDENCE' });
  });

  it('refuses an appeal that is only a paraphrase of the previous text', () => {
    const first = attempt(0);
    const check = checkAppealAdmissible(first, {
      fact_ids: [...first.fact_ids],
      attachments: [...first.attachments],
      narrative: 'The same facts, said a different way.',
    });
    expect(check).toEqual({ ok: false, error_code: 'APPEAL_IS_PARAPHRASE' });
  });

  it('accepts an appeal on new evidence and leaves the old attempt byte-identical', () => {
    const first = attempt(0);
    const frozenCopy = { ...first, attachments: [...first.attachments], fact_ids: [...first.fact_ids] };

    const appealed = applyCommand(
      submittedCase(),
      {
        kind: 'OPEN_APPEAL',
        draft_version_id: 'draft-2',
        previous_attempt: first,
        fact_ids: ['fact-call', 'fact-customer-statement'],
        attachments: [...first.attachments],
        narrative: 'A second statement from the number owner has been obtained.',
      },
      context(),
    );
    expect(appealed.ok).toBe(true);
    if (!appealed.ok) return;
    expect(appealed.state.workflow_state).toBe('STAGED');
    expect(appealed.state.attempt_count).toBe(1);
    expect(appealed.events[0].event_type).toBe('APPEAL_OPENED');

    const second = attempt(1, { id: 'attempt-2', fact_ids: ['fact-call', 'fact-customer-statement'] });
    const recorded = applyCommand(appealed.state, { kind: 'RECORD_SUBMISSION', attempt: second }, context());
    expect(recorded.ok).toBe(true);
    if (!recorded.ok) return;
    expect(recorded.state.attempt_count).toBe(2);
    expect(recorded.state.current_submission_attempt_id).toBe('attempt-2');

    // The original attempt and its evidence manifest are untouched.
    expect(() => {
      assertAttemptUnchanged(frozenCopy, first);
    }).not.toThrow();
    expect(second.evidence_manifest_hash).not.toBe(first.evidence_manifest_hash);
    expect(first.attempt_number).toBe(1);
  });

  it('treats a new artifact as new evidence even when the fact set is unchanged', () => {
    const first = attempt(0);
    const check = checkAppealAdmissible(first, {
      fact_ids: [...first.fact_ids],
      attachments: [
        ...first.attachments,
        { ordinal: 2, artifact_id: 'art-statement', sha256: 'sha-art-statement', label_code: 'CUSTOMER_STATEMENT' },
      ],
      narrative: first.narrative,
    });
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    expect(check.new_evidence).toContain('art-statement');
  });

  it('builds a stable evidence manifest regardless of input order', () => {
    const a = evidenceManifest(
      [
        { ordinal: 1, artifact_id: 'b', sha256: 'sb', label_code: 'CUSTOMER_STATEMENT' },
        { ordinal: 2, artifact_id: 'a', sha256: 'sa', label_code: 'CARRIER_CALL_RECORD' },
      ],
      ['f2', 'f1'],
    );
    const b = evidenceManifest(
      [
        { ordinal: 2, artifact_id: 'a', sha256: 'sa', label_code: 'CARRIER_CALL_RECORD' },
        { ordinal: 1, artifact_id: 'b', sha256: 'sb', label_code: 'CUSTOMER_STATEMENT' },
      ],
      ['f1', 'f2', 'f1'],
    );
    expect(a).toBe(b);
  });

  it('refuses a submission recorded in the future or with no narrative', () => {
    const base = {
      submission_attempt_id: 'attempt-9',
      tenant_id: 'tenant-1',
      claim_case_id: 'case-1',
      draft_version_id: 'draft-1',
      previous_attempt_number: 0,
      channel: 'MARKETPLACE_WEB_FORM' as const,
      external_reference: null,
      reason_code: 'INVALID_PHONE_NUMBER',
      canonical_payload: '{}',
      attachments: [],
      fact_ids: [],
      operator_id: 'operator-1',
      clock: CLOCK,
    };
    expect(recordSubmission({ ...base, submitted_at: CLOCK, narrative: '   ' })).toEqual({
      ok: false,
      error_code: 'EMPTY_NARRATIVE',
    });
    expect(recordSubmission({ ...base, submitted_at: '2026-09-01T00:00:00.000Z', narrative: 'text' })).toEqual({
      ok: false,
      error_code: 'SUBMITTED_AT_AFTER_CLOCK',
    });
  });
});
