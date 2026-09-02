/**
 * LEADPROOF — INGEST TYPES AND THE SIX CANONICAL IMPORT FORMATS
 *
 * OWNER: Agent 5.
 *
 * There is ONE strict canonical import format per artifact kind. The field arrays below are the
 * frozen wire contract other agents and the UI code against — adding, renaming or removing a
 * member is a breaking change.
 */

import type { Completeness, Custodian, FundingKind, Issuer, TransactionKind } from '@/contracts/enums';
import type {
  ContactEventInput,
  CustomerProjectInput,
  EvidenceFact,
  FeeFundingAllocationInput,
  Instant,
  LeadFeeInput,
  LeadInput,
  SettingObservationInput,
  FinancialTransactionInput,
} from '@/contracts/evaluation';
import type { IngestErrorCode } from './errors';

export const INGEST_KIND = [
  'charges',
  'leads',
  'contact_events',
  'settings_snapshots',
  'competition_insights',
  'financial_transactions',
] as const;
export type IngestKind = (typeof INGEST_KIND)[number];

// ---------------------------------------------------------------------------
// CANONICAL FIELD SETS — FROZEN
// ---------------------------------------------------------------------------

export const CHARGE_FIELDS = [
  'external_fee_id',
  'external_lead_id',
  'external_project_id',
  'fee_incurred_at',
  'amount_minor',
  'currency',
  'fee_status',
  'customer_display_name',
  'customer_phone_e164',
  'funding',
] as const;

export const CHARGE_FUNDING_FIELDS = [
  'funding_kind',
  'amount_minor',
  'currency',
  'created_at',
] as const;

export const LEAD_FIELDS = [
  'external_lead_id',
  'external_project_id',
  'source_type',
  'lead_delivered_at',
  'lead_accepted_at',
  'has_marketplace_number',
  'customer_request_submitted_at',
  'project_timezone',
  'customer_persona_id',
  'customer_display_name',
  'customer_phone_e164',
  'project_street_address',
  'project_city',
  'project_state',
  'project_zip',
  'service_task_ids',
  'taxonomy_version',
] as const;

export const CONTACT_EVENT_FIELDS = [
  'external_contact_event_id',
  'external_project_id',
  'external_lead_id',
  'actor_party',
  'pro_scope',
  'channel',
  'event_type',
  'occurred_at',
  'disposition',
  'contains_pro_personal_contact',
  'dialed_phone_e164',
  'issuer',
  'custodian',
  'extraction_method',
  'source_locator',
  'artifact_id',
  'captured_at',
] as const;

export const SETTINGS_SNAPSHOT_FIELDS = [
  'external_setting_observation_id',
  'setting_type',
  'normalized_value',
  'valid_from',
  'valid_to',
  'observed_at',
  'completeness',
  'issuer',
  'custodian',
  'extraction_method',
  'source_locator',
  'artifact_id',
  'captured_at',
] as const;

export const COMPETITION_INSIGHT_FIELDS = [
  'external_insight_id',
  'external_project_id',
  'window_start_at',
  'window_end_at',
  'contacted_pro_count',
  'covers_all_contacted_pros',
  'any_customer_reply_within_window',
  'first_customer_reply_at',
  'completeness',
  'issuer',
  'custodian',
  'extraction_method',
  'source_locator',
  'artifact_id',
  'captured_at',
] as const;

export const FINANCIAL_TRANSACTION_FIELDS = [
  'external_transaction_id',
  'transaction_kind',
  'direction',
  'occurred_at',
  'amount_minor',
  'currency',
  'expires_at',
  'external_reverses_transaction_id',
  'applies_to_external_fee_id',
] as const;

export const CANONICAL_FIELDS: Record<IngestKind, readonly string[]> = {
  charges: CHARGE_FIELDS,
  leads: LEAD_FIELDS,
  contact_events: CONTACT_EVENT_FIELDS,
  settings_snapshots: SETTINGS_SNAPSHOT_FIELDS,
  competition_insights: COMPETITION_INSIGHT_FIELDS,
  financial_transactions: FINANCIAL_TRANSACTION_FIELDS,
};

// ---------------------------------------------------------------------------
// FROZEN VALUE DOMAINS USED BY THE FORMATS
// ---------------------------------------------------------------------------

export const FEE_STATUS = ['CHARGED', 'FREE', 'VOID'] as const;
export type FeeStatus = (typeof FEE_STATUS)[number];

export const LEAD_SOURCE_TYPE = [
  'AUTOMATIC_DELIVERY',
  'OPPORTUNITY',
  'SEARCH',
  'SMART_MATCH',
  'UNKNOWN',
] as const;
export type LeadSourceType = (typeof LEAD_SOURCE_TYPE)[number];

export const ACTOR_PARTY = ['PRO', 'CUSTOMER', 'MARKETPLACE'] as const;
export type ActorParty = (typeof ACTOR_PARTY)[number];

export const PRO_SCOPE = ['THIS_PRO', 'ANY_PRO'] as const;
export type ProScope = (typeof PRO_SCOPE)[number];

export const CONTACT_CHANNEL = ['PHONE', 'SMS', 'MESSENGER', 'EMAIL'] as const;
export type ContactChannel = (typeof CONTACT_CHANNEL)[number];

export const CONTACT_EVENT_TYPE = [
  'OUTBOUND_CALL_ATTEMPT',
  'OUTBOUND_MESSAGE',
  'INBOUND_CALL',
  'INBOUND_MESSAGE',
  'CALL_ANSWERED_BY_CUSTOMER',
] as const;
export type ContactEventType = (typeof CONTACT_EVENT_TYPE)[number];

export const DISPOSITION = [
  'INVALID_NUMBER',
  'DISCONNECTED',
  'SIT_TONE',
  'NO_ANSWER',
  'VOICEMAIL',
  'ANSWERED',
  'RELAY_FAILURE',
] as const;
export type Disposition = (typeof DISPOSITION)[number];

/** Dispositions that a carrier record can assert as proof the number itself is bad. */
export const CARRIER_INVALID_DISPOSITIONS: readonly Disposition[] = [
  'INVALID_NUMBER',
  'DISCONNECTED',
  'SIT_TONE',
];

export const SETTING_TYPE = [
  'ENABLED_ZIPS',
  'ENABLED_SERVICES',
  'LEAD_FLOW_PAUSED',
  'CALENDAR_BLOCKED',
  'TRAVEL_AREA',
  'ACCOUNT_STANDING',
  'SUBSCRIPTION_PLAN',
] as const;
export type SettingType = (typeof SETTING_TYPE)[number];

export const ACCOUNT_STANDING = ['GOOD', 'AT_RISK', 'SUSPENDED'] as const;
export type AccountStanding = (typeof ACCOUNT_STANDING)[number];

export const SUBSCRIPTION_PLAN = ['ANNUAL', 'PAY_PER_LEAD', 'UNKNOWN'] as const;
export type SubscriptionPlan = (typeof SUBSCRIPTION_PLAN)[number];

export const EXTRACTION_METHOD = [
  'MARKETPLACE_EXPORT',
  'CARRIER_RECORD',
  'OPERATOR_SELECTION',
  'LEADPROOF_CAPTURE',
] as const;
export type ExtractionMethod = (typeof EXTRACTION_METHOD)[number];

export const ISSUER_VALUES: readonly Issuer[] = [
  'MARKETPLACE',
  'CARRIER',
  'CUSTOMER',
  'PRO',
  'LEADPROOF',
];
export const CUSTODIAN_VALUES: readonly Custodian[] = [
  'MARKETPLACE',
  'CARRIER',
  'USER_UPLOAD',
  'LEADPROOF_CAPTURE',
];
export const COMPLETENESS_VALUES: readonly Completeness[] = [
  'COMPLETE_FOR_PREDICATE',
  'PARTIAL',
  'UNKNOWN',
];
export const FUNDING_KIND_VALUES: readonly FundingKind[] = [
  'CARD',
  'BALANCE',
  'PREPAID_PACKAGE',
  'PROMOTIONAL',
  'COURTESY',
];
export const TRANSACTION_KIND_VALUES: readonly TransactionKind[] = [
  'LEAD_FEE',
  'REFUND_CREDIT',
  'COURTESY_CREDIT',
  'CASHOUT',
  'REVERSAL',
  'PACKAGE_PURCHASE',
  'CREDIT_EXPIRY',
];
export const DIRECTION_VALUES = ['DEBIT', 'CREDIT'] as const;
export type TransactionDirection = (typeof DIRECTION_VALUES)[number];

/** `extractor_version` must satisfy the synthetic allowlist, so it is an enum-shaped token. */
export const EXTRACTOR_VERSION = 'INGEST_V1';

// ---------------------------------------------------------------------------
// NORMALIZED PAYLOADS
// ---------------------------------------------------------------------------

/**
 * Customer identity carried alongside a lead. The evaluator's `LeadInput` deliberately has no
 * identity fields; location, service and duplicate predicates read this instead.
 */
export interface LeadIdentity {
  readonly persona_id: string;
  readonly display_name: string;
  readonly phone_e164: string;
  readonly street_address: string | null;
  readonly city: string | null;
  readonly state: string | null;
  readonly zip: string;
  readonly service_task_ids: readonly string[];
  readonly taxonomy_version: string;
}

export interface NormalizedChargeRow {
  readonly marketplace_account_id: string;
  readonly fee: LeadFeeInput;
  readonly funding: readonly FeeFundingAllocationInput[];
  /** Present only when the billing export itself names the lead. Drives deterministic matching. */
  readonly external_lead_id: string | null;
  readonly external_project_id: string | null;
  /** Billing-export identity hints. NEVER auto-confirm a match; they may only PROPOSE. */
  readonly customer_display_name: string | null;
  readonly customer_phone_e164: string | null;
}

export interface NormalizedLeadRow {
  readonly marketplace_account_id: string;
  readonly lead: LeadInput;
  readonly project: CustomerProjectInput;
  readonly identity: LeadIdentity;
  readonly external_lead_id: string;
  readonly external_project_id: string;
}

export interface NormalizedContactEventRow {
  readonly contact_event: ContactEventInput;
  readonly fact: EvidenceFact;
  readonly external_project_id: string;
  readonly external_lead_id: string | null;
  readonly dialed_phone_e164: string | null;
}

export interface NormalizedSettingRow {
  readonly marketplace_account_id: string;
  readonly observation: SettingObservationInput;
  readonly fact: EvidenceFact;
  readonly completeness: Completeness;
}

/**
 * The project-keyed artifact that CONTRACT.md §3d requires before
 * `NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H` may PASS. This pro's own empty thread is not enough.
 */
export interface CompetitionInsight {
  readonly competition_insight_id: string;
  readonly customer_project_id: string;
  readonly external_project_id: string;
  readonly window_start_at: Instant;
  readonly window_end_at: Instant;
  readonly captured_at: Instant;
  readonly contacted_pro_count: number;
  readonly covers_all_contacted_pros: boolean;
  readonly any_customer_reply_within_window: boolean;
  readonly first_customer_reply_at: Instant | null;
  readonly completeness: Completeness;
}

export interface NormalizedCompetitionInsightRow {
  readonly insight: CompetitionInsight;
  readonly fact: EvidenceFact;
}

export interface NormalizedFinancialTransactionRow {
  readonly marketplace_account_id: string;
  readonly transaction: FinancialTransactionInput;
  readonly external_transaction_id: string;
  readonly applies_to_external_fee_id: string | null;
  readonly applies_to_lead_fee_id: string | null;
}

export interface NormalizedPayloadByKind {
  readonly charges: NormalizedChargeRow;
  readonly leads: NormalizedLeadRow;
  readonly contact_events: NormalizedContactEventRow;
  readonly settings_snapshots: NormalizedSettingRow;
  readonly competition_insights: NormalizedCompetitionInsightRow;
  readonly financial_transactions: NormalizedFinancialTransactionRow;
}

// ---------------------------------------------------------------------------
// BATCH SHAPES
// ---------------------------------------------------------------------------

export interface BatchContext {
  readonly tenant_id: string;
  readonly marketplace_account_id: string;
  readonly artifact_id: string;
  readonly batch_id: string;
  readonly clock_at: Instant;
}

export type RowParser<T> = (raw: Record<string, unknown>, ctx: BatchContext) => T;

export interface AcceptedRow<T> {
  readonly row_number: number;
  readonly status: 'ACCEPTED';
  readonly content_sha256: string;
  readonly raw_payload: Record<string, unknown>;
  readonly normalized_payload: T;
}

export interface RejectedRow {
  readonly row_number: number;
  readonly status: 'REJECTED';
  readonly error_code: IngestErrorCode;
  readonly error_path: string;
  readonly content_sha256: string | null;
  readonly raw_payload: unknown;
}

export interface SkippedRow {
  readonly row_number: number;
  readonly status: 'SKIPPED';
  readonly error_code: 'DUPLICATE_ROW_IN_BATCH' | 'ALREADY_IMPORTED';
  readonly content_sha256: string;
  readonly raw_payload: unknown;
}

export interface IngestBatchRecord {
  readonly batch_id: string;
  readonly tenant_id: string;
  readonly marketplace_account_id: string;
  readonly ingest_kind: IngestKind;
  readonly artifact_id: string;
  readonly started_at: Instant;
  readonly completed_at: Instant;
  readonly status: 'COMPLETED' | 'COMPLETED_WITH_REJECTS';
  readonly row_count: number;
  readonly accepted_count: number;
  readonly rejected_count: number;
  readonly skipped_count: number;
  /** CONTRACT.md §0.2 — every money/outcome payload says so in the payload. */
  readonly simulation: true;
}

export interface IngestBatchRequest {
  readonly batch_id: string;
  readonly tenant_id: string;
  readonly marketplace_account_id: string;
  readonly artifact_id: string;
  /** The injected clock. NEVER Date.now(). */
  readonly clock_at: Instant;
  readonly rows: readonly unknown[];
  /** Content hashes already committed by earlier batches. Re-importing them is a no-op. */
  readonly known_content_hashes?: readonly string[];
}

export interface IngestResult<T> {
  readonly batch: IngestBatchRecord;
  readonly accepted: readonly AcceptedRow<T>[];
  readonly rejected: readonly RejectedRow[];
  readonly skipped: readonly SkippedRow[];
}
