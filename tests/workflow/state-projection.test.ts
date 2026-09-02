import { describe, expect, it } from 'vitest';
import { computeSubmissionReady } from '@/contracts/rollup';
import type { GroundEvaluation, PrerequisiteEvaluation } from '@/contracts/evaluation';
import { applyCommand, applyAll } from '@/server/workflow';
import { attempt, context, newCase } from './helpers';

function ground(result: GroundEvaluation['result']): GroundEvaluation {
  return {
    ground_code: 'TT_INVALID_PHONE',
    resolution_path: 'REFUND_REQUEST',
    policy_basis: 'NAMED_GROUND',
    policy_version_id: 'pv-1',
    policy_version_code: 'TT-2026-07',
    policy_state: 'CURRENT',
    result,
    predicates: [],
    missing_predicate_codes: [],
    refusal_explanation_code: null,
  };
}

const NO_GATES: readonly PrerequisiteEvaluation[] = [];

describe('state-projection', () => {
  it('a case that was already SUBMITTED never becomes EXPIRED in workflow_state', () => {
    const submitted = applyAll(
      newCase(),
      [
        { kind: 'STAGE', draft_version_id: 'draft-1', submission_ready: true },
        { kind: 'RECORD_SUBMISSION', attempt: attempt(0) },
      ],
      context(),
    );
    expect(submitted.ok).toBe(true);
    if (!submitted.ok) return;
    expect(submitted.state.workflow_state).toBe('SUBMITTED');

    const expired = applyCommand(
      submitted.state,
      { kind: 'REFRESH_FILING_WINDOW', filing_window_state: 'EXPIRED' },
      context({ clock: '2026-09-20T00:00:00.000Z' }),
    );
    expect(expired.ok).toBe(true);
    if (!expired.ok) return;

    // The two fields are orthogonal: the window closed, the submission still happened.
    expect(expired.state.filing_window_state).toBe('EXPIRED');
    expect(expired.state.workflow_state).toBe('SUBMITTED');
    expect(expired.state.current_submission_attempt_id).toBe('attempt-1');
    expect(expired.events.map((e) => e.event_type)).toEqual(['FILING_WINDOW_REFRESHED']);
  });

  it('an expired-but-submitted case can still be resolved', () => {
    const submitted = applyAll(
      newCase(),
      [
        { kind: 'STAGE', draft_version_id: 'draft-1', submission_ready: true },
        { kind: 'RECORD_SUBMISSION', attempt: attempt(0) },
        { kind: 'REFRESH_FILING_WINDOW', filing_window_state: 'EXPIRED' },
        { kind: 'RECORD_OUTCOME', outcome: 'DENIED', note_code: 'MARKETPLACE_RESPONSE_RECORDED' },
      ],
      context(),
    );
    expect(submitted.ok).toBe(true);
    if (!submitted.ok) return;
    expect(submitted.state.workflow_state).toBe('RESOLVED');
    expect(submitted.state.filing_window_state).toBe('EXPIRED');
  });

  it('a suppressed case can still be resolved: suppression is orthogonal', () => {
    const result = applyAll(
      newCase(),
      [
        { kind: 'STAGE', draft_version_id: 'draft-1', submission_ready: true },
        { kind: 'RECORD_SUBMISSION', attempt: attempt(0) },
        { kind: 'SUPPRESS', note_code: 'CLIENT_DECLINED_TO_FILE' },
        { kind: 'RECORD_OUTCOME', outcome: 'APPROVED', note_code: 'MARKETPLACE_RESPONSE_RECORDED' },
      ],
      context(),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.suppression_state).toBe('SUPPRESSED');
    expect(result.state.workflow_state).toBe('RESOLVED');
    expect(result.state.resolved_at).toBe(context().clock);
  });

  it('refuses to stage a case that is not submission_ready, expired, or suppressed', () => {
    const notReady = applyCommand(newCase(), { kind: 'STAGE', draft_version_id: 'd', submission_ready: false }, context());
    expect(notReady).toMatchObject({ ok: false, error_code: 'NOT_SUBMISSION_READY' });

    const expiredCase = { ...newCase(), filing_window_state: 'EXPIRED' as const };
    expect(applyCommand(expiredCase, { kind: 'STAGE', draft_version_id: 'd', submission_ready: true }, context())).toMatchObject({
      ok: false,
      error_code: 'FILING_WINDOW_NOT_OPEN',
    });

    const suppressed = { ...newCase(), suppression_state: 'SUPPRESSED' as const };
    expect(applyCommand(suppressed, { kind: 'STAGE', draft_version_id: 'd', submission_ready: true }, context())).toMatchObject({
      ok: false,
      error_code: 'CASE_SUPPRESSED',
    });
  });

  it('refuses illegal workflow transitions', () => {
    const open = newCase();
    expect(applyCommand(open, { kind: 'RECORD_SUBMISSION', attempt: attempt(0) }, context())).toMatchObject({
      ok: false,
      error_code: 'ILLEGAL_TRANSITION',
    });
    expect(applyCommand(open, { kind: 'RECORD_ACKNOWLEDGEMENT', note_code: 'NO_NOTE' }, context())).toMatchObject({
      ok: false,
      error_code: 'ILLEGAL_TRANSITION',
    });
    expect(applyCommand(open, { kind: 'UNSTAGE', note_code: 'CLIENT_DECLINED_TO_FILE' }, context())).toMatchObject({
      ok: false,
      error_code: 'ILLEGAL_TRANSITION',
    });
  });

  it('requires a sequential attempt number', () => {
    const staged = applyCommand(newCase(), { kind: 'STAGE', draft_version_id: 'd', submission_ready: true }, context());
    expect(staged.ok).toBe(true);
    if (!staged.ok) return;
    expect(applyCommand(staged.state, { kind: 'RECORD_SUBMISSION', attempt: attempt(4) }, context())).toMatchObject({
      ok: false,
      error_code: 'ATTEMPT_NUMBER_NOT_SEQUENTIAL',
    });
  });

  it('records a submission as "the user recorded it", never as the product submitting', () => {
    const result = applyAll(
      newCase(),
      [
        { kind: 'STAGE', draft_version_id: 'draft-1', submission_ready: true },
        { kind: 'RECORD_SUBMISSION', attempt: attempt(0) },
      ],
      context(),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.events.map((e) => e.event_type)).toEqual(['DRAFT_STAGED', 'USER_RECORDED_AS_SUBMITTED']);
    expect(result.audit.every((a) => a.entity_type === 'CLAIM_CASE')).toBe(true);
    expect(result.audit.every((a) => typeof a.reason === 'string')).toBe(true);
  });

  it('never yields submission_ready for a ground that is not SUPPORTED', () => {
    for (const result of ['FAILED', 'UNPROVEN', 'CONFLICT', 'NOT_APPLICABLE'] as const) {
      expect(computeSubmissionReady([ground(result)], NO_GATES, 'OPEN', 'CONFIRMED').ready).toBe(false);
    }
    expect(computeSubmissionReady([ground('SUPPORTED')], NO_GATES, 'OPEN', 'CONFIRMED').ready).toBe(true);
    expect(computeSubmissionReady([ground('SUPPORTED')], NO_GATES, 'EXPIRED', 'CONFIRMED').ready).toBe(false);
    expect(computeSubmissionReady([ground('SUPPORTED')], NO_GATES, 'OPEN', 'UNMATCHED').ready).toBe(false);
  });
});
