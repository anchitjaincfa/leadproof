/**
 * LEADPROOF — SUBMISSION FIELD SETS AND CLIPBOARD PAYLOAD
 *
 * OWNER: Agent 7.
 *
 * The EXACT field set each marketplace form asks for, plus a clipboard payload a human pastes.
 * There is NO submit action anywhere in this module (CONTRACT.md §0.1).
 */

import type { GroundCode, Issuer, Marketplace, PredicateCode, ResolutionPath } from '@/contracts/enums';
import type { GroundEvaluation, Money } from '@/contracts/evaluation';
import { formatMoney } from '@/engine/ledger/money';
import { attributionOf } from './provenance';
import type {
  AttachmentChecklistItem,
  ClipboardBlock,
  ClipboardPayload,
  DraftAttachmentCandidate,
  SubmissionField,
  SubmissionFieldSet,
  SubmissionFormCode,
} from './types';

/** Thumbtack accepts up to SIX screenshots on a refund request. */
export const THUMBTACK_MAX_SCREENSHOTS = 6;

export const MARKETPLACE_DISPLAY_NAME: Readonly<Record<Marketplace, string>> = {
  ANGI: 'Angi',
  THUMBTACK: 'Thumbtack',
};

/** The reason the marketplace's own form offers. Never a Leadproof-internal ground code. */
export const MARKETPLACE_REASON_CODE: Partial<Record<GroundCode, string>> = {
  ANGI_INVALID_CONTACT: 'WRONG_OR_INVALID_CONTACT_INFO',
  ANGI_WRONG_LOCATION: 'OUTSIDE_SERVICE_AREA',
  ANGI_SERVICE_MISMATCH: 'SERVICE_NOT_OFFERED',
  ANGI_DUPLICATE: 'DUPLICATE_LEAD',
  ANGI_PAUSED_LEADS: 'LEADS_WERE_PAUSED',
  TT_JOB_CHANGED: 'JOB_CHANGED_SIGNIFICANTLY',
  TT_FIRST_CONTACT_NO_THANKS: 'NO_THANKS_ON_FIRST_CONTACT',
  TT_CALENDAR_UNAVAILABLE: 'UNAVAILABLE_ON_REQUESTED_DATE',
  TT_INVALID_PHONE: 'INVALID_PHONE_NUMBER',
  TT_DUPLICATE: 'DUPLICATE_LEAD',
  TT_TOS_VIOLATION: 'TERMS_OF_SERVICE_VIOLATION',
};

export function formCodeFor(marketplace: Marketplace, path: ResolutionPath): SubmissionFormCode {
  if (marketplace === 'ANGI') return 'ANGI_LEAD_CREDIT_REQUEST';
  return path === 'T_AND_S_REPORT' ? 'THUMBTACK_TRUST_AND_SAFETY_REPORT' : 'THUMBTACK_REFUND_REQUEST';
}

/**
 * Angi's lead credit request exposes no documented attachment limit, so the cap is `null` and the
 * checklist is produced uncapped. Thumbtack's cap is six.
 */
export function maxAttachmentsFor(form_code: SubmissionFormCode): number | null {
  return form_code === 'ANGI_LEAD_CREDIT_REQUEST' ? null : THUMBTACK_MAX_SCREENSHOTS;
}

export interface SubmissionFieldSetInput {
  readonly marketplace: Marketplace;
  readonly resolution_path: ResolutionPath;
  readonly ground_code: GroundCode;
  readonly lead_external_id: string | null;
  readonly external_project_id: string | null;
  readonly fee_external_id: string;
  readonly fee_amount: Money;
  readonly narrative: string;
  readonly attachment_count: number;
}

export function buildSubmissionFieldSet(input: SubmissionFieldSetInput): SubmissionFieldSet {
  const formCode = formCodeFor(input.marketplace, input.resolution_path);
  const reasonCode = MARKETPLACE_REASON_CODE[input.ground_code] ?? 'OTHER';
  const max = maxAttachmentsFor(formCode);
  const fields: SubmissionField[] = [];

  if (formCode === 'THUMBTACK_TRUST_AND_SAFETY_REPORT') {
    fields.push({
      field_code: 'PROJECT_IDENTIFIER',
      label: 'Project',
      value: input.external_project_id ?? '',
      value_kind: 'IDENTIFIER',
      required: true,
    });
    fields.push({
      field_code: 'REPORT_REASON',
      label: 'Report reason',
      value: reasonCode,
      value_kind: 'CODE',
      required: true,
    });
  } else {
    fields.push({
      field_code: 'LEAD_IDENTIFIER',
      label: 'Lead',
      value: input.lead_external_id ?? '',
      value_kind: 'IDENTIFIER',
      required: true,
    });
    fields.push({
      field_code: 'FEE_IDENTIFIER',
      label: 'Charge',
      value: input.fee_external_id,
      value_kind: 'IDENTIFIER',
      required: true,
    });
    fields.push({
      field_code: formCode === 'ANGI_LEAD_CREDIT_REQUEST' ? 'CREDIT_REASON' : 'REFUND_REASON',
      label: formCode === 'ANGI_LEAD_CREDIT_REQUEST' ? 'Credit reason' : 'Refund reason',
      value: reasonCode,
      value_kind: 'CODE',
      required: true,
    });
    fields.push({
      field_code: 'REQUESTED_AMOUNT',
      label: 'Amount',
      value: formatMoney(input.fee_amount),
      value_kind: 'MONEY',
      required: true,
    });
  }

  fields.push({
    field_code: 'EXPLANATION',
    label: 'Explanation',
    value: input.narrative,
    value_kind: 'TEXT',
    required: true,
  });

  fields.push({
    field_code: 'SCREENSHOTS',
    label: max === null ? 'Attachments' : `Screenshots (up to ${String(max)})`,
    value: String(input.attachment_count),
    value_kind: 'LIST',
    required: false,
  });

  return {
    marketplace: input.marketplace,
    form_code: formCode,
    reason_code: reasonCode,
    fields,
    max_attachments: max,
  };
}

// ---------------------------------------------------------------------------
// ATTACHMENTS
// ---------------------------------------------------------------------------

const ISSUER_PRIORITY: Readonly<Record<Issuer, number>> = {
  MARKETPLACE: 0,
  CARRIER: 1,
  CUSTOMER: 2,
  PRO: 3,
  LEADPROOF: 4,
};

function mandatoryPassingPredicates(ground: GroundEvaluation): ReadonlySet<PredicateCode> {
  const set = new Set<PredicateCode>();
  for (const predicate of ground.predicates) {
    if (predicate.mandatory && predicate.result === 'PASS') set.add(predicate.predicate_code);
  }
  return set;
}

/**
 * Deterministic selection: most mandatory predicates covered first, then the most authoritative
 * issuer, then artifact_id. When a cap applies (Thumbtack's six), the overflow is reported rather
 * than silently dropped.
 */
export function selectAttachments(
  candidates: readonly DraftAttachmentCandidate[],
  ground: GroundEvaluation,
  cap: number | null,
): { readonly checklist: readonly AttachmentChecklistItem[]; readonly omitted: readonly string[] } {
  const mandatory = mandatoryPassingPredicates(ground);
  const ranked = [...candidates].sort((a, b) => {
    const aCovers = a.predicate_codes.filter((p) => mandatory.has(p)).length;
    const bCovers = b.predicate_codes.filter((p) => mandatory.has(p)).length;
    if (aCovers !== bCovers) return bCovers - aCovers;
    const byIssuer = ISSUER_PRIORITY[a.issuer] - ISSUER_PRIORITY[b.issuer];
    if (byIssuer !== 0) return byIssuer;
    return a.artifact_id < b.artifact_id ? -1 : a.artifact_id > b.artifact_id ? 1 : 0;
  });

  const kept = cap === null ? ranked : ranked.slice(0, cap);
  const omitted = cap === null ? [] : ranked.slice(cap).map((c) => c.artifact_id);

  return {
    checklist: kept.map(
      (candidate, i): AttachmentChecklistItem => ({
        ordinal: i + 1,
        artifact_id: candidate.artifact_id,
        sha256: candidate.sha256,
        label_code: candidate.label_code,
        attribution: attributionOf(candidate.issuer, candidate.custodian),
        supports_predicate_codes: [...candidate.predicate_codes].sort(),
        fact_ids: [...candidate.fact_ids].sort(),
      }),
    ),
    omitted,
  };
}

// ---------------------------------------------------------------------------
// CLIPBOARD
// ---------------------------------------------------------------------------

export function buildClipboard(
  submission: SubmissionFieldSet,
  narrative: string,
  checklist: readonly AttachmentChecklistItem[],
): ClipboardPayload {
  const identifiers = submission.fields
    .filter((f) => f.value_kind === 'IDENTIFIER' || f.value_kind === 'MONEY')
    .map((f) => `${f.label}: ${f.value}`)
    .join('\n');

  const attachments = checklist
    .map((item) => `${String(item.ordinal)}. ${item.label_code} (${item.attribution}) sha256:${item.sha256}`)
    .join('\n');

  const blocks: ClipboardBlock[] = [
    { block_code: 'REASON', label: 'Reason', text: submission.reason_code },
    { block_code: 'IDENTIFIERS', label: 'Identifiers', text: identifiers },
    { block_code: 'NARRATIVE', label: 'Explanation', text: narrative },
    {
      block_code: 'ATTACHMENTS',
      label: 'Attachment checklist',
      text: attachments.length > 0 ? attachments : 'none',
    },
  ];

  return {
    blocks,
    plain_text: blocks.map((b) => `${b.label}\n${b.text}`).join('\n\n'),
  };
}
