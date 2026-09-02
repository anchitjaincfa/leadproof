/**
 * LEADPROOF — DRAFT TYPES (CONTRACT.md §0.1, §0.3, §4c, §5 draft_version)
 *
 * OWNER: Agent 7.
 *
 * A draft is DETERMINISTIC and SLOT-FILLED. There is no model in this path. Every factual
 * sentence is assembled from typed predicate facts; no factual value ever originates in prose,
 * and there is no free-text input anywhere (CONTRACT.md §0.3).
 */

import type {
  Custodian,
  GroundCode,
  Integrity,
  Issuer,
  Marketplace,
  PredicateCode,
  ResolutionPath,
  TemporalFit,
} from '@/contracts/enums';
import type { EvaluationRun, EvidenceFact, Instant, Minor, Money } from '@/contracts/evaluation';

// ---------------------------------------------------------------------------
// SLOTS — the only channel through which a fact reaches a sentence
// ---------------------------------------------------------------------------

export const SLOT_CODE = [
  // engine-derived, never caller-supplied
  'MARKETPLACE_NAME',
  'POLICY_VERSION_CODE',
  'REASON_LABEL',
  // fee / lead identification
  'LEAD_EXTERNAL_ID',
  'LEAD_DELIVERED_AT',
  'FEE_EXTERNAL_ID',
  'FEE_AMOUNT',
  'FEE_INCURRED_AT',
  // phone
  'LEAD_PHONE',
  'CALL_ATTEMPTED_AT',
  'CARRIER_DISPOSITION',
  'WRONG_OWNER_STATEMENT_AT',
  // location
  'PROJECT_ZIP',
  'SERVICE_AREA_OBSERVED_AT',
  'SERVICE_AREA_ZIP_COUNT',
  // service
  'LEAD_SERVICE_ID',
  'TAXONOMY_VERSION',
  'ENABLED_SERVICES_OBSERVED_AT',
  // duplicates
  'COMPARATOR_FEE_EXTERNAL_ID',
  'COMPARATOR_DELIVERED_AT',
  'DUPLICATE_INTERVAL_DAYS',
  // angi pause
  'PAUSE_STARTED_AT',
  'PAUSE_ENDED_AT',
  // thumbtack job changed
  'CHANGED_FIELD',
  'ORIGINAL_VALUE',
  'CHANGED_VALUE',
  'CHANGE_OCCURRED_AT',
  // thumbtack first-contact decline
  'SOURCE_CHANNEL',
  'FIRST_CUSTOMER_MESSAGE_AT',
  // thumbtack calendar
  'REQUESTED_DATE',
  'CALENDAR_BLOCK_FROM',
  'CALENDAR_BLOCK_TO',
  // trust and safety
  'VIOLATING_CONTENT_LOCATOR',
  'TOS_CLAUSE',
  'VIOLATION_OBSERVED_AT',
] as const;
export type SlotCode = (typeof SLOT_CODE)[number];

/** Supplied by the engine from the evaluation run, never by a caller. */
export const ENGINE_DERIVED_SLOTS: readonly SlotCode[] = [
  'MARKETPLACE_NAME',
  'POLICY_VERSION_CODE',
  'REASON_LABEL',
];

export type SlotValue =
  | { readonly kind: 'INSTANT'; readonly instant: Instant }
  | { readonly kind: 'DATE'; readonly instant: Instant }
  | { readonly kind: 'MONEY'; readonly money: Money }
  | { readonly kind: 'INTEGER'; readonly integer: number }
  | { readonly kind: 'DURATION_DAYS'; readonly days: number }
  | { readonly kind: 'REGISTRY_ID'; readonly id: string }
  | { readonly kind: 'ENUM'; readonly member: string }
  | { readonly kind: 'CODE'; readonly code: string };

/**
 * A typed fact bound to a slot. `predicate_code` is the predicate this value was proven under;
 * `fact_ids` are the evidence rows behind it. A value with neither cannot be rendered in a
 * factual sentence.
 */
export interface DraftSlotValue {
  readonly slot: SlotCode;
  readonly value: SlotValue;
  readonly predicate_code: PredicateCode | null;
  readonly fact_ids: readonly string[];
}

// ---------------------------------------------------------------------------
// PROVENANCE
// ---------------------------------------------------------------------------

/**
 * How a cited fact reached Leadproof, in the UI's own words. `issuer` and `custodian` are
 * independent (CONTRACT.md §4c): a marketplace PDF a human uploaded is NOT marketplace-verified,
 * and this union makes that distinction impossible to lose.
 */
export type FactAttribution =
  | 'MARKETPLACE_VERIFIED'
  | 'MARKETPLACE_ISSUED_USER_SUPPLIED'
  | 'CARRIER_RECORD'
  | 'CARRIER_ISSUED_USER_SUPPLIED'
  | 'COUNTERPARTY_STATEMENT'
  | 'PRO_SELF_REPORTED'
  | 'LEADPROOF_DERIVED';

export interface DraftCitation {
  readonly fact_id: string;
  readonly predicate_code: PredicateCode | null;
  readonly issuer: Issuer;
  readonly custodian: Custodian;
  readonly attribution: FactAttribution;
  readonly integrity: Integrity;
  readonly temporal_fit: TemporalFit;
  readonly slot_codes: readonly SlotCode[];
  readonly sentence_ordinals: readonly number[];
}

export type SentenceRole = 'IDENTIFICATION' | 'FACT_STATEMENT' | 'REQUEST_STATEMENT';

export interface DraftSentence {
  /** 1-based. */
  readonly ordinal: number;
  readonly role: SentenceRole;
  readonly text: string;
  /** A factual sentence MUST carry provenance; the checker rejects one that does not. */
  readonly is_factual: boolean;
  readonly slot_codes: readonly SlotCode[];
  readonly predicate_codes: readonly PredicateCode[];
  readonly fact_ids: readonly string[];
}

// ---------------------------------------------------------------------------
// SUBMISSION FIELD SET
// ---------------------------------------------------------------------------

export const SUBMISSION_FORM_CODE = [
  'ANGI_LEAD_CREDIT_REQUEST',
  'THUMBTACK_REFUND_REQUEST',
  'THUMBTACK_TRUST_AND_SAFETY_REPORT',
] as const;
export type SubmissionFormCode = (typeof SUBMISSION_FORM_CODE)[number];

export const SUBMISSION_FIELD_CODE = [
  'LEAD_IDENTIFIER',
  'FEE_IDENTIFIER',
  'PROJECT_IDENTIFIER',
  'CREDIT_REASON',
  'REFUND_REASON',
  'REPORT_REASON',
  'EXPLANATION',
  'REQUESTED_AMOUNT',
  'SCREENSHOTS',
] as const;
export type SubmissionFieldCode = (typeof SUBMISSION_FIELD_CODE)[number];

export interface SubmissionField {
  readonly field_code: SubmissionFieldCode;
  readonly label: string;
  readonly value: string;
  readonly value_kind: 'CODE' | 'TEXT' | 'IDENTIFIER' | 'MONEY' | 'LIST';
  readonly required: boolean;
}

export interface SubmissionFieldSet {
  readonly marketplace: Marketplace;
  readonly form_code: SubmissionFormCode;
  readonly reason_code: string;
  readonly fields: readonly SubmissionField[];
  /**
   * Thumbtack accepts up to SIX screenshots. Angi's credit request exposes no documented upload
   * limit, so it is `null` and the checklist is produced for the operator without a cap.
   */
  readonly max_attachments: number | null;
}

// ---------------------------------------------------------------------------
// ATTACHMENTS
// ---------------------------------------------------------------------------

export const ATTACHMENT_LABEL_CODE = [
  'CARRIER_CALL_RECORD',
  'MARKETPLACE_LEAD_DETAIL',
  'MARKETPLACE_BILLING_DETAIL',
  'MARKETPLACE_MESSAGE_THREAD',
  'SERVICE_AREA_SETTINGS',
  'ENABLED_SERVICES_SETTINGS',
  'LEAD_FLOW_PAUSE_SETTINGS',
  'CALENDAR_AVAILABILITY',
  'CUSTOMER_STATEMENT',
  'DUPLICATE_COMPARISON',
  'PROJECT_CHANGE_HISTORY',
  'REPORTED_CONTENT',
] as const;
export type AttachmentLabelCode = (typeof ATTACHMENT_LABEL_CODE)[number];

export interface DraftAttachmentCandidate {
  readonly artifact_id: string;
  readonly sha256: string;
  readonly mime_type: string;
  readonly byte_size: number;
  readonly label_code: AttachmentLabelCode;
  readonly issuer: Issuer;
  readonly custodian: Custodian;
  readonly fact_ids: readonly string[];
  readonly predicate_codes: readonly PredicateCode[];
}

export interface AttachmentChecklistItem {
  readonly ordinal: number;
  readonly artifact_id: string;
  readonly sha256: string;
  readonly label_code: AttachmentLabelCode;
  readonly attribution: FactAttribution;
  readonly supports_predicate_codes: readonly PredicateCode[];
  readonly fact_ids: readonly string[];
}

// ---------------------------------------------------------------------------
// CLIPBOARD AND ACTIONS
// ---------------------------------------------------------------------------

export type ClipboardBlockCode = 'REASON' | 'IDENTIFIERS' | 'NARRATIVE' | 'ATTACHMENTS';

export interface ClipboardBlock {
  readonly block_code: ClipboardBlockCode;
  readonly label: string;
  readonly text: string;
}

export interface ClipboardPayload {
  readonly blocks: readonly ClipboardBlock[];
  readonly plain_text: string;
}

/**
 * A CLOSED union with no submit member. Leadproof never files with a marketplace
 * (CONTRACT.md §0.1); "recorded as submitted" is the strongest action that exists.
 */
export type DraftAction =
  | 'COPY_NARRATIVE'
  | 'COPY_FULL_PAYLOAD'
  | 'COPY_ATTACHMENT_CHECKLIST'
  | 'RECORD_AS_SUBMITTED';

export const DRAFT_ACTIONS: readonly DraftAction[] = [
  'COPY_NARRATIVE',
  'COPY_FULL_PAYLOAD',
  'COPY_ATTACHMENT_CHECKLIST',
  'RECORD_AS_SUBMITTED',
];

// ---------------------------------------------------------------------------
// THE DRAFT
// ---------------------------------------------------------------------------

export interface Draft {
  readonly tenant_id: string;
  readonly claim_case_id: string;
  readonly lead_fee_id: string;
  readonly evaluation_run_id: string;
  readonly ground_code: GroundCode;
  readonly marketplace: Marketplace;
  readonly resolution_path: ResolutionPath;
  readonly policy_version_id: string;
  readonly policy_version_code: string;
  readonly submission: SubmissionFieldSet;
  readonly narrative: string;
  readonly sentences: readonly DraftSentence[];
  readonly citations: readonly DraftCitation[];
  readonly attachment_checklist: readonly AttachmentChecklistItem[];
  readonly attachments_omitted: readonly string[];
  readonly clipboard: ClipboardPayload;
  readonly available_actions: readonly DraftAction[];
  readonly requested_amount_minor: Minor;
  readonly created_at: Instant;
  readonly created_by: string;
  /** Stable serialisation the server hashes into `draft_version.payload_hash`. */
  readonly canonical_payload: string;
  readonly simulated: true;
}

export interface DraftBuildInput {
  readonly tenant_id: string;
  readonly claim_case_id: string;
  /** The immutable evaluation run this draft is derived from. Nothing else may set a verdict. */
  readonly run: EvaluationRun;
  readonly ground_code: GroundCode;
  readonly marketplace: Marketplace;
  readonly lead_external_id: string | null;
  readonly external_project_id: string | null;
  readonly fee_external_id: string;
  readonly fee_amount: Money;
  readonly facts: readonly EvidenceFact[];
  readonly slots: readonly DraftSlotValue[];
  readonly attachments: readonly DraftAttachmentCandidate[];
  /** The injected clock (CONTRACT.md §0.8). Never Date.now(). */
  readonly clock: Instant;
  readonly created_by: string;
}
