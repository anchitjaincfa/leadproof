/**
 * LEADPROOF — SUBMISSION ATTEMPTS (CONTRACT.md §0.1, §5)
 *
 * OWNER: Agent 7.
 *
 * Recording a submission is "the user recorded this as submitted". Leadproof NEVER files with a
 * marketplace, so there is no code path here that talks to one: an attempt is a record of what a
 * human did, capturing the case, the exact reason and text they submitted, the attachment
 * manifest, the operator and the timestamp.
 *
 * A `submission_attempt` is IMMUTABLE. An appeal creates a NEW attempt; the old payload and
 * evidence manifest stay byte-identical. Appeals require NEW EVIDENCE — a paraphrase of the
 * previous text is refused.
 */

import type { AttachmentLabelCode } from '@/engine/draft/types';
import { canonicalize } from '@/engine/draft/canonical';
import type { Instant } from '@/contracts/evaluation';
import { sha256Hex } from './hash';

export const SUBMISSION_CHANNEL = [
  'MARKETPLACE_WEB_FORM',
  'MARKETPLACE_APP',
  'MARKETPLACE_SUPPORT_CHAT',
  'MARKETPLACE_PHONE',
] as const;
export type SubmissionChannel = (typeof SUBMISSION_CHANNEL)[number];

export interface SubmissionAttachmentRecord {
  readonly ordinal: number;
  readonly artifact_id: string;
  readonly sha256: string;
  readonly label_code: AttachmentLabelCode;
}

export interface SubmissionAttempt {
  readonly submission_attempt_id: string;
  readonly tenant_id: string;
  readonly claim_case_id: string;
  readonly draft_version_id: string;
  readonly attempt_number: number;
  /** When the OPERATOR says they filed it. */
  readonly submitted_at: Instant;
  /** When Leadproof recorded it, from the injected clock. */
  readonly recorded_at: Instant;
  readonly channel: SubmissionChannel;
  readonly external_reference: string | null;
  readonly reason_code: string;
  readonly narrative: string;
  readonly payload_hash: string;
  readonly evidence_manifest_hash: string;
  readonly attachments: readonly SubmissionAttachmentRecord[];
  readonly fact_ids: readonly string[];
  readonly operator_id: string;
  /** Structural: the product never claims to have submitted anything. */
  readonly record_kind: 'USER_RECORDED_AS_SUBMITTED';
  readonly recorded_by_product: false;
  readonly simulated: true;
}

export type RecordSubmissionErrorCode =
  | 'ATTEMPT_NUMBER_NOT_SEQUENTIAL'
  | 'EMPTY_NARRATIVE'
  | 'EMPTY_REASON_CODE'
  | 'SUBMITTED_AT_AFTER_CLOCK';

export interface RecordSubmissionInput {
  readonly submission_attempt_id: string;
  readonly tenant_id: string;
  readonly claim_case_id: string;
  readonly draft_version_id: string;
  readonly previous_attempt_number: number;
  readonly submitted_at: Instant;
  readonly channel: SubmissionChannel;
  readonly external_reference: string | null;
  readonly reason_code: string;
  readonly narrative: string;
  readonly canonical_payload: string;
  readonly attachments: readonly SubmissionAttachmentRecord[];
  readonly fact_ids: readonly string[];
  readonly operator_id: string;
  readonly clock: Instant;
}

export type RecordSubmissionResult =
  | { readonly ok: true; readonly attempt: SubmissionAttempt }
  | { readonly ok: false; readonly error_code: RecordSubmissionErrorCode };

/** The manifest is what makes "new evidence" checkable: artifacts AND the facts they prove. */
export function evidenceManifest(
  attachments: readonly SubmissionAttachmentRecord[],
  fact_ids: readonly string[],
): string {
  return canonicalize({
    attachments: [...attachments]
      .sort((a, b) => (a.artifact_id < b.artifact_id ? -1 : a.artifact_id > b.artifact_id ? 1 : 0))
      .map((a) => ({ artifact_id: a.artifact_id, sha256: a.sha256, label_code: a.label_code })),
    fact_ids: [...new Set(fact_ids)].sort(),
  });
}

export function recordSubmission(input: RecordSubmissionInput): RecordSubmissionResult {
  if (input.narrative.trim().length === 0) return { ok: false, error_code: 'EMPTY_NARRATIVE' };
  if (input.reason_code.trim().length === 0) return { ok: false, error_code: 'EMPTY_REASON_CODE' };
  if (Date.parse(input.submitted_at) > Date.parse(input.clock)) {
    return { ok: false, error_code: 'SUBMITTED_AT_AFTER_CLOCK' };
  }

  const manifest = evidenceManifest(input.attachments, input.fact_ids);
  const attempt: SubmissionAttempt = {
    submission_attempt_id: input.submission_attempt_id,
    tenant_id: input.tenant_id,
    claim_case_id: input.claim_case_id,
    draft_version_id: input.draft_version_id,
    attempt_number: input.previous_attempt_number + 1,
    submitted_at: input.submitted_at,
    recorded_at: input.clock,
    channel: input.channel,
    external_reference: input.external_reference,
    reason_code: input.reason_code,
    narrative: input.narrative,
    payload_hash: sha256Hex(input.canonical_payload),
    evidence_manifest_hash: sha256Hex(manifest),
    attachments: [...input.attachments].sort((a, b) => a.ordinal - b.ordinal),
    fact_ids: [...new Set(input.fact_ids)].sort(),
    operator_id: input.operator_id,
    record_kind: 'USER_RECORDED_AS_SUBMITTED',
    recorded_by_product: false,
    simulated: true,
  };
  return { ok: true, attempt: freezeAttempt(attempt) };
}

/** Deep-freeze so a mutation attempt throws in strict mode instead of silently succeeding. */
export function freezeAttempt(attempt: SubmissionAttempt): SubmissionAttempt {
  for (const attachment of attempt.attachments) Object.freeze(attachment);
  Object.freeze(attempt.attachments);
  Object.freeze(attempt.fact_ids);
  return Object.freeze(attempt);
}

export type AppealErrorCode = 'APPEAL_REQUIRES_NEW_EVIDENCE' | 'APPEAL_IS_PARAPHRASE';

/** New evidence means at least one fact_id or artifact the previous attempt did not carry. */
export function appealNewEvidence(
  previous: SubmissionAttempt,
  next_fact_ids: readonly string[],
  next_attachments: readonly SubmissionAttachmentRecord[],
): readonly string[] {
  const seenFacts = new Set(previous.fact_ids);
  const seenArtifacts = new Set(previous.attachments.map((a) => a.artifact_id));
  const added = new Set<string>();
  for (const id of next_fact_ids) if (!seenFacts.has(id)) added.add(id);
  for (const a of next_attachments) if (!seenArtifacts.has(a.artifact_id)) added.add(a.artifact_id);
  return [...added].sort();
}

/**
 * An appeal is admissible ONLY on new evidence. Rewording the same facts is explicitly refused —
 * that is the paraphrase case, and it is the most common way an appeal wastes a filing.
 */
export function checkAppealAdmissible(
  previous: SubmissionAttempt,
  next: { readonly fact_ids: readonly string[]; readonly attachments: readonly SubmissionAttachmentRecord[]; readonly narrative: string },
): { readonly ok: true; readonly new_evidence: readonly string[] } | { readonly ok: false; readonly error_code: AppealErrorCode } {
  const added = appealNewEvidence(previous, next.fact_ids, next.attachments);
  if (added.length > 0) return { ok: true, new_evidence: added };
  const manifestUnchanged =
    evidenceManifest(next.attachments, next.fact_ids) === evidenceManifest(previous.attachments, previous.fact_ids);
  if (manifestUnchanged && next.narrative !== previous.narrative) {
    return { ok: false, error_code: 'APPEAL_IS_PARAPHRASE' };
  }
  return { ok: false, error_code: 'APPEAL_REQUIRES_NEW_EVIDENCE' };
}

/** Proves an earlier attempt was not mutated when a later one was created. */
export function assertAttemptUnchanged(before: SubmissionAttempt, after: SubmissionAttempt): void {
  const a = canonicalize(before as unknown as Record<string, unknown>);
  const b = canonicalize(after as unknown as Record<string, unknown>);
  if (a !== b) throw new Error(`submission_attempt ${before.submission_attempt_id} was mutated`);
}
