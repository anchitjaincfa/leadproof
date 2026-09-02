/**
 * LEADPROOF — HAND-AUTHORED DATABASE TYPES (CONTRACT.md §5)
 *
 * OWNER: Agent 2 (database / security).
 *
 * Every enum type is IMPORTED from `@/contracts/enums`, never redeclared. That is the whole
 * point: if Agent 1 changes a frozen enum, the mirror below stops compiling or the
 * `persistence-roundtrip` suite fails — drift becomes a build error instead of a runtime
 * surprise three agents downstream.
 *
 * Money is always `amount_minor: number` (integer minor units) + `currency: string`
 * (ISO-4217, three uppercase letters). There is no float and no decimal type anywhere.
 */

import type {
  ActionCode,
  AnchorKind,
  Completeness,
  ConflictState,
  CoverageStatus,
  CoverageStream,
  Custodian,
  Directness,
  FilingWindowState,
  FundingKind,
  GroundCode,
  GroundResult,
  Integrity,
  Issuer,
  Marketplace,
  MatchState,
  NoteCode,
  PolicyBasis,
  PolicyState,
  PredicateCode,
  PredicateResult,
  PrerequisiteGate,
  PrerequisiteResult,
  PreventionOutcome,
  ResolutionPath,
  SuppressionState,
  TaskType,
  TemporalFit,
  TransactionKind,
  WorkflowState,
} from '@/contracts/enums';

/** ISO-8601 UTC instant, exactly as `src/contracts/evaluation.ts` defines it. */
export type Instant = string;
/** Integer minor units. NEVER a float. */
export type Minor = number;
export type Uuid = string;

export const DB_SCHEMA = 'leadproof' as const;
export const DB_PUBLIC_SCHEMA = 'leadproof_public' as const;

// ---------------------------------------------------------------------------------------
// POSTGRES ENUM MIRROR
//
// The literal member lists of every enum type in the `leadproof` schema, in declaration
// order. Read straight out of pg_enum (ordered by enumsortorder) after 0001 was applied.
// `tests/db/persistence-roundtrip.test.ts` asserts these are element-for-element equal to
// the TypeScript arrays in `@/contracts/enums`, with NO live database required.
// ---------------------------------------------------------------------------------------

/** Enum types that correspond 1:1 to a CONTRACT.md §1 frozen enum. */
export const PG_ENUM_MEMBERS = {
  resolution_path: ['AUTOMATIC', 'REFUND_REQUEST', 'T_AND_S_REPORT'],
  policy_basis: ['NAMED_GROUND', 'EXPLICITLY_INELIGIBLE', 'UNLISTED_DISCRETIONARY', 'POLICY_CONFLICT'],
  predicate_result: ['PASS', 'FAIL', 'UNPROVEN', 'CONFLICT', 'NOT_APPLICABLE'],
  ground_result: ['SUPPORTED', 'FAILED', 'UNPROVEN', 'CONFLICT', 'NOT_APPLICABLE'],
  prerequisite_result: ['PASS', 'FAIL', 'UNPROVEN', 'NOT_APPLICABLE'],
  workflow_state: ['OPEN', 'STAGED', 'SUBMITTED', 'PENDING_REVIEW', 'RESOLVED'],
  filing_window_state: ['OPEN', 'EXPIRED', 'NOT_APPLICABLE', 'UNPROVEN'],
  suppression_state: ['ACTIVE', 'SUPPRESSED'],
  match_state: ['UNMATCHED', 'PROPOSED', 'CONFIRMED'],
  policy_state: ['CURRENT', 'STALE', 'UNSUPPORTED', 'CONFLICT'],
  action_code: [
    'STAGE_SUBMISSION',
    'COLLECT_EVIDENCE',
    'WAIT_AUTO_REFUND',
    'RECONCILE_EXPECTED_AUTO_REFUND',
    'ROUTE_TO_T_AND_S',
    'MANUAL_REVIEW',
    'REQUEST_CASHOUT',
    'NO_PREVENTABLE_ACTION',
  ],
  issuer: ['MARKETPLACE', 'CARRIER', 'CUSTOMER', 'PRO', 'LEADPROOF'],
  custodian: ['MARKETPLACE', 'CARRIER', 'USER_UPLOAD', 'LEADPROOF_CAPTURE'],
  directness: ['DIRECT', 'DERIVED'],
  temporal_fit: ['AT_ANCHOR', 'COVERS_ANCHOR', 'BEFORE_ONLY', 'AFTER_ONLY', 'UNKNOWN'],
  integrity: ['SOURCE_VERIFIED', 'HASH_VERIFIED', 'UNVERIFIED', 'FAILED'],
  completeness: ['COMPLETE_FOR_PREDICATE', 'PARTIAL', 'UNKNOWN'],
  conflict_state: ['NONE', 'RESOLVED', 'UNRESOLVED'],
  coverage_stream: ['BILLING', 'LEADS', 'SETTINGS', 'OWN_MESSAGES', 'PROJECT_RESPONSE_STATUS', 'TELEPHONY'],
  coverage_status: ['COMPLETE', 'PARTIAL', 'GAP', 'UNSUPPORTED'],
  prevention_outcome: [
    'CHANGE_SETTING',
    'SETTING_ALREADY_CORRECT',
    'PLATFORM_CONTROL_FAILURE',
    'NO_PREVENTABLE_SETTING',
  ],
  // Declaration order IS the depletion order (CONTRACT.md §5 invariant 3c). The allocation
  // RPC orders by enum ordinality, so re-ordering these members silently changes the split.
  funding_kind: ['CARD', 'BALANCE', 'PREPAID_PACKAGE', 'PROMOTIONAL', 'COURTESY'],
  transaction_kind: [
    'LEAD_FEE',
    'REFUND_CREDIT',
    'COURTESY_CREDIT',
    'CASHOUT',
    'REVERSAL',
    'PACKAGE_PURCHASE',
    'CREDIT_EXPIRY',
  ],
  anchor_kind: [
    'CUSTOMER_REQUEST_SUBMITTED_AT',
    'LEAD_DELIVERED_AT',
    'LEAD_ACCEPTED_AT',
    'FEE_INCURRED_AT',
    'CLAIM_STAGED_AT',
    'CLAIM_SUBMITTED_AT',
    'REFUND_APPROVED_AT',
    'CREDIT_ISSUED_AT',
    'CASHOUT_REQUESTED_AT',
  ],
  interpretation: ['SOURCED', 'INTERPRETED'],
  note_code: [
    'EVIDENCE_REQUESTED_FROM_CLIENT',
    'CUSTOMER_CONFIRMED_WRONG_ZIP',
    'CUSTOMER_CONFIRMED_WRONG_SERVICE',
    'AWAITING_MARKETPLACE_RESPONSE',
    'MARKETPLACE_RESPONSE_RECORDED',
    'OPERATOR_DISAGREES_WITH_ENGINE',
    'EVIDENCE_SUPERSEDED',
    'DUPLICATE_CONFIRMED_BY_OPERATOR',
    'MATCH_CONFIRMED_BY_OPERATOR',
    'MATCH_REJECTED_BY_OPERATOR',
    'CLIENT_DECLINED_TO_FILE',
    'POLICY_STALE_HELD',
    'RECOVERY_OVER_ALLOCATED',
    'CASHOUT_WINDOW_CLOSING',
    'CREDIT_EXPIRING_SOON',
    'NO_NOTE',
  ],
  task_type: [
    'COLLECT_EVIDENCE',
    'REQUEST_CASHOUT',
    'RECONCILE_AUTO_REFUND',
    'RECOVERY_OVER_ALLOCATED',
    'CREDIT_EXPIRY_WARNING',
    'REVIEW_POLICY_CONFLICT',
  ],
  marketplace: ['ANGI', 'THUMBTACK'],
  ground_code: [
    'ANGI_INVALID_CONTACT',
    'ANGI_WRONG_LOCATION',
    'ANGI_SERVICE_MISMATCH',
    'ANGI_DUPLICATE',
    'ANGI_PAUSED_LEADS',
    'ANGI_UNLISTED_EXCEPTION',
    'TT_NUMBERS_UNRESPONSIVE',
    'TT_TS_FLAGGED',
    'TT_DECLINED_SMART_MATCH',
    'TT_JOB_CHANGED',
    'TT_FIRST_CONTACT_NO_THANKS',
    'TT_CALENDAR_UNAVAILABLE',
    'TT_INVALID_PHONE',
    'TT_DUPLICATE',
    'TT_TOS_VIOLATION',
    'CUSTOMER_UNRESPONSIVE',
    'HIRED_ANOTHER_PRO',
    'DECIDED_NOT_TO_PROCEED',
    'COMPARING_QUOTES',
    'LOST_THE_BID',
  ],
  prerequisite_gate: [
    'ANGI_LEAD_AGE',
    'ANGI_CALL_WITHIN_24H',
    'ANGI_GOOD_STANDING',
    'ANGI_NOT_ANNUAL_SUBSCRIPTION',
    'TT_FILING_WINDOW',
    'TT_FEE_IS_CHARGED',
    'TT_NOT_ALREADY_REFUNDED',
  ],
  predicate_code: [
    'LEAD_PHONE_KNOWN',
    'CALL_ATTEMPTED_TO_LEAD_PHONE',
    'CARRIER_INVALID_RESULT',
    'WRONG_OWNER_STATEMENT',
    'RELAY_FAILURE_EXCLUDED',
    'PROJECT_ZIP_KNOWN',
    'ZIP_SET_COVERS_ANCHOR',
    'PROJECT_ZIP_NOT_IN_SET',
    'LEAD_SERVICE_IDS_KNOWN',
    'TAXONOMY_VERSION_KNOWN',
    'ENABLED_SERVICES_COVER_ANCHOR',
    'LEAD_SERVICE_NOT_IN_ENABLED_SET',
    'COMPARATOR_FEE_IDENTIFIED',
    'SAME_CUSTOMER_IDENTITY',
    'SAME_LEAD_OR_HOMEOWNER',
    'JOB_FIELDS_IDENTICAL',
    'DUPLICATE_INTERVAL_WITHIN_45D',
    'PAUSE_INTERVAL_KNOWN',
    'LEAD_DELIVERED_DURING_PAUSE',
    'LEAD_AUTOMATICALLY_DELIVERED',
    'LEAD_HAS_TT_NUMBER',
    'PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS',
    'PRO_RESPONDED_WITHIN_4_BUSINESS_HOURS',
    'NO_PERSONAL_CONTACT_SHARED',
    'NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H',
    'ORIGINAL_FIELD_VALUES_KNOWN',
    'CHANGED_FIELD_VALUES_KNOWN',
    'CHANGE_AUTHORED_BY_CUSTOMER',
    'CHANGE_OCCURRED_AFTER_PURCHASE',
    'CHANGE_MATERIAL_TO_PREFERENCES',
    'SOURCE_CHANNEL_IS_OPPORTUNITY',
    'ORDERED_THREAD_COMPLETE',
    'FIRST_CUSTOMER_MESSAGE_IS_DECLINE',
    'REQUESTED_DATE_SPECIFIC',
    'REQUESTED_DATE_NOT_FLEXIBLE',
    'CALENDAR_BLOCK_COVERS_ANCHOR',
    'UNLISTED_REASON_DOCUMENTED',
    'VIOLATING_CONTENT_IDENTIFIED',
    'TOS_CLAUSE_CITED',
    'MARKETPLACE_FLAGGED_TRUST_AND_SAFETY',
    'MARKETPLACE_RECORDED_SMART_MATCH_DECLINE',
    'REASON_EXPLICITLY_INELIGIBLE',
  ],
} as const satisfies Record<string, readonly string[]>;

/**
 * The exported name in `@/contracts/enums` -> the Postgres type name in schema `leadproof`.
 * Every frozen enum in CONTRACT.md §1 appears here exactly once.
 */
export const CONTRACT_ENUM_TO_PG_TYPE = {
  RESOLUTION_PATH: 'resolution_path',
  POLICY_BASIS: 'policy_basis',
  PREDICATE_RESULT: 'predicate_result',
  GROUND_RESULT: 'ground_result',
  PREREQUISITE_RESULT: 'prerequisite_result',
  WORKFLOW_STATE: 'workflow_state',
  FILING_WINDOW_STATE: 'filing_window_state',
  SUPPRESSION_STATE: 'suppression_state',
  MATCH_STATE: 'match_state',
  POLICY_STATE: 'policy_state',
  ACTION_CODE: 'action_code',
  ISSUER: 'issuer',
  CUSTODIAN: 'custodian',
  DIRECTNESS: 'directness',
  TEMPORAL_FIT: 'temporal_fit',
  INTEGRITY: 'integrity',
  COMPLETENESS: 'completeness',
  CONFLICT_STATE: 'conflict_state',
  COVERAGE_STREAM: 'coverage_stream',
  COVERAGE_STATUS: 'coverage_status',
  PREVENTION_OUTCOME: 'prevention_outcome',
  FUNDING_KIND: 'funding_kind',
  TRANSACTION_KIND: 'transaction_kind',
  ANCHOR_KIND: 'anchor_kind',
  INTERPRETATION: 'interpretation',
  NOTE_CODE: 'note_code',
  TASK_TYPE: 'task_type',
  MARKETPLACE: 'marketplace',
  GROUND_CODE: 'ground_code',
  PREREQUISITE_GATE: 'prerequisite_gate',
  PREDICATE_CODE: 'predicate_code',
} as const satisfies Record<string, keyof typeof PG_ENUM_MEMBERS>;

/**
 * Exported arrays in `@/contracts/enums` that are deliberately NOT standalone Postgres
 * types: they are components spliced into a larger enum, or derived subsets. The drift test
 * uses this allowlist so that a NEW contract enum with no Postgres counterpart fails CI.
 */
export const CONTRACT_COMPONENT_ARRAYS = [
  'ANGI_GROUNDS',
  'TT_AUTOMATIC_GROUNDS',
  'TT_REQUEST_GROUNDS',
  'TT_REPORT_GROUNDS',
  'REFUSAL_GROUNDS',
  'CASHABLE_FUNDING_KINDS',
] as const;

/**
 * Supporting enums: every closed literal union that crosses the persistence boundary in
 * `src/contracts/evaluation.ts`, plus the operational vocabularies the schema needs. Not
 * part of CONTRACT.md §1, so not part of the frozen roundtrip — but still closed sets, so
 * that no column in the schema is an open string.
 */
export const PG_SUPPORTING_ENUM_MEMBERS = {
  membership_role: ['OWNER', 'OPERATOR', 'VIEWER'],
  subscription_plan: ['ANNUAL', 'PAY_PER_LEAD', 'UNKNOWN'],
  lead_source_type: ['AUTOMATIC_DELIVERY', 'OPPORTUNITY', 'SEARCH', 'SMART_MATCH', 'UNKNOWN'],
  fee_status: ['CHARGED', 'FREE', 'VOID'],
  actor_party: ['PRO', 'CUSTOMER', 'MARKETPLACE'],
  pro_scope: ['THIS_PRO', 'ANY_PRO'],
  contact_channel: ['PHONE', 'SMS', 'MESSENGER', 'EMAIL'],
  contact_event_type: [
    'OUTBOUND_CALL_ATTEMPT',
    'OUTBOUND_MESSAGE',
    'INBOUND_CALL',
    'INBOUND_MESSAGE',
    'CALL_ANSWERED_BY_CUSTOMER',
  ],
  contact_disposition: [
    'INVALID_NUMBER',
    'DISCONNECTED',
    'SIT_TONE',
    'NO_ANSWER',
    'VOICEMAIL',
    'ANSWERED',
    'RELAY_FAILURE',
  ],
  setting_type: [
    'ENABLED_ZIPS',
    'ENABLED_SERVICES',
    'LEAD_FLOW_PAUSED',
    'CALENDAR_BLOCKED',
    'TRAVEL_AREA',
    'ACCOUNT_STANDING',
    'SUBSCRIPTION_PLAN',
  ],
  transaction_direction: ['DEBIT', 'CREDIT'],
  extraction_method: ['MARKETPLACE_EXPORT', 'CARRIER_RECORD', 'OPERATOR_SELECTION', 'LEADPROOF_CAPTURE'],
  evidence_role: ['PRIMARY', 'CORROBORATING', 'CONTRADICTING'],
  policy_version_status: ['DRAFT', 'ACTIVE', 'SUPERSEDED', 'WITHDRAWN'],
  policy_source_role: ['PRIMARY', 'CORROBORATING', 'CONFLICTING'],
  artifact_kind: [
    'BILLING_EXPORT',
    'LEAD_EXPORT',
    'SETTINGS_SNAPSHOT',
    'MESSAGE_THREAD',
    'CALL_RECORD',
    'CARRIER_LOOKUP',
    'POLICY_CAPTURE',
    'COMPETITION_INSIGHTS',
    'MARKETPLACE_NOTICE',
    'OPERATOR_SELECTION',
  ],
  ingest_kind: ['BILLING', 'LEADS', 'SETTINGS', 'MESSAGES', 'TELEPHONY', 'PROJECT_RESPONSE_STATUS', 'POLICY'],
  ingest_status: ['PENDING', 'RUNNING', 'COMPLETED', 'COMPLETED_WITH_ERRORS', 'FAILED'],
  ingest_row_status: ['ACCEPTED', 'REJECTED', 'SKIPPED'],
  ingest_error_code: [
    'NON_SYNTHETIC_INPUT',
    'SCHEMA_MISMATCH',
    'UNKNOWN_ENUM_MEMBER',
    'DUPLICATE_EXTERNAL_ID',
    'MISSING_REQUIRED_FIELD',
    'CURRENCY_MISMATCH',
  ],
  match_basis: ['EXTERNAL_ID', 'AMOUNT_AND_TIME', 'PROJECT_AND_TIME', 'OPERATOR_SELECTION'],
  match_decision_result: ['CONFIRMED', 'REJECTED'],
  duplicate_result: ['QUALIFIES', 'FAILS', 'UNPROVEN'],
  coverage_gap_reason: [
    'NOT_CONNECTED',
    'CONNECTOR_ERROR',
    'STREAM_UNSUPPORTED',
    'RETENTION_LIMIT',
    'AWAITING_FIRST_SNAPSHOT',
    'NO_GAP',
  ],
  case_event_type: [
    'CASE_OPENED',
    'EVALUATION_RECORDED',
    'DRAFT_CREATED',
    'RECORDED_AS_SUBMITTED',
    'MARKETPLACE_RESPONSE_RECORDED',
    'OVERRIDE_RECORDED',
    'NOTE_RECORDED',
    'CASE_RESOLVED',
    'CASE_SUPPRESSED',
  ],
  review_event_type: [
    'REFUND_APPROVED',
    'REFUND_DENIED',
    'PARTIAL_APPROVAL',
    'AWAITING_RESPONSE',
    'ESCALATED_TO_T_AND_S',
    'NO_RESPONSE_RECORDED',
  ],
  submission_channel: ['MARKETPLACE_FORM', 'MARKETPLACE_CHAT', 'EMAIL', 'PHONE', 'IN_APP'],
  task_status: ['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED'],
  cashout_status: ['REQUESTED', 'RECORDED_AS_PAID', 'DENIED', 'EXPIRED'],
  audit_action: ['INSERT', 'UPDATE', 'DELETE', 'READ', 'AUTHORIZE_DENIED', 'RPC_INVOKED'],
  entity_type: [
    'TENANT',
    'MARKETPLACE_ACCOUNT',
    'LEAD_FEE',
    'CLAIM_CASE',
    'EVALUATION_RUN',
    'DRAFT_VERSION',
    'SUBMISSION_ATTEMPT',
    'FINANCIAL_TRANSACTION',
    'RECOVERY_ALLOCATION',
    'CASHOUT_REQUEST',
    'DECISION_OVERRIDE',
    'TASK',
    'INGEST_BATCH',
  ],
  fact_subject_type: ['MARKETPLACE_ACCOUNT', 'CUSTOMER_PROJECT', 'LEAD', 'LEAD_FEE', 'FINANCIAL_TRANSACTION', 'POLICY'],
} as const satisfies Record<string, readonly string[]>;

export type MembershipRole = (typeof PG_SUPPORTING_ENUM_MEMBERS.membership_role)[number];
export type SubscriptionPlan = (typeof PG_SUPPORTING_ENUM_MEMBERS.subscription_plan)[number];
export type LeadSourceType = (typeof PG_SUPPORTING_ENUM_MEMBERS.lead_source_type)[number];
export type FeeStatus = (typeof PG_SUPPORTING_ENUM_MEMBERS.fee_status)[number];
export type ActorParty = (typeof PG_SUPPORTING_ENUM_MEMBERS.actor_party)[number];
export type ProScope = (typeof PG_SUPPORTING_ENUM_MEMBERS.pro_scope)[number];
export type ContactChannel = (typeof PG_SUPPORTING_ENUM_MEMBERS.contact_channel)[number];
export type ContactEventType = (typeof PG_SUPPORTING_ENUM_MEMBERS.contact_event_type)[number];
export type ContactDisposition = (typeof PG_SUPPORTING_ENUM_MEMBERS.contact_disposition)[number];
export type SettingType = (typeof PG_SUPPORTING_ENUM_MEMBERS.setting_type)[number];
export type TransactionDirection = (typeof PG_SUPPORTING_ENUM_MEMBERS.transaction_direction)[number];
export type ExtractionMethod = (typeof PG_SUPPORTING_ENUM_MEMBERS.extraction_method)[number];
export type EvidenceRole = (typeof PG_SUPPORTING_ENUM_MEMBERS.evidence_role)[number];
export type PolicyVersionStatus = (typeof PG_SUPPORTING_ENUM_MEMBERS.policy_version_status)[number];
export type PolicySourceRole = (typeof PG_SUPPORTING_ENUM_MEMBERS.policy_source_role)[number];
export type ArtifactKind = (typeof PG_SUPPORTING_ENUM_MEMBERS.artifact_kind)[number];
export type IngestKind = (typeof PG_SUPPORTING_ENUM_MEMBERS.ingest_kind)[number];
export type IngestStatus = (typeof PG_SUPPORTING_ENUM_MEMBERS.ingest_status)[number];
export type IngestRowStatus = (typeof PG_SUPPORTING_ENUM_MEMBERS.ingest_row_status)[number];
export type IngestErrorCode = (typeof PG_SUPPORTING_ENUM_MEMBERS.ingest_error_code)[number];
export type MatchBasis = (typeof PG_SUPPORTING_ENUM_MEMBERS.match_basis)[number];
export type MatchDecisionResult = (typeof PG_SUPPORTING_ENUM_MEMBERS.match_decision_result)[number];
export type DuplicateResult = (typeof PG_SUPPORTING_ENUM_MEMBERS.duplicate_result)[number];
export type CoverageGapReason = (typeof PG_SUPPORTING_ENUM_MEMBERS.coverage_gap_reason)[number];
export type CaseEventType = (typeof PG_SUPPORTING_ENUM_MEMBERS.case_event_type)[number];
export type ReviewEventType = (typeof PG_SUPPORTING_ENUM_MEMBERS.review_event_type)[number];
export type SubmissionChannel = (typeof PG_SUPPORTING_ENUM_MEMBERS.submission_channel)[number];
export type TaskStatus = (typeof PG_SUPPORTING_ENUM_MEMBERS.task_status)[number];
export type CashoutStatus = (typeof PG_SUPPORTING_ENUM_MEMBERS.cashout_status)[number];
export type AuditAction = (typeof PG_SUPPORTING_ENUM_MEMBERS.audit_action)[number];
export type EntityType = (typeof PG_SUPPORTING_ENUM_MEMBERS.entity_type)[number];
export type FactSubjectType = (typeof PG_SUPPORTING_ENUM_MEMBERS.fact_subject_type)[number];

// ---------------------------------------------------------------------------------------
// MONEY
// `amount_minor bigint` + `currency char(3)`. There is no float and no decimal anywhere in
// the schema, and no column named `amount` without `_minor`.
// ---------------------------------------------------------------------------------------
export interface MoneyColumns {
  readonly amount_minor: Minor;
  readonly currency: string;
}

// ---------------------------------------------------------------------------------------
// ROWS (CONTRACT.md §5). Every domain table carries tenant_id.
// ---------------------------------------------------------------------------------------

export interface TenantRow {
  readonly id: Uuid;
  readonly name: string;
  readonly created_at: Instant;
}

export interface TenantMembershipRow {
  readonly tenant_id: Uuid;
  readonly user_id: Uuid;
  readonly role: MembershipRole;
  readonly granted_at: Instant;
  /** Non-null means the membership is gone. Revocation takes effect immediately. */
  readonly revoked_at: Instant | null;
}

export interface MarketplaceAccountRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly marketplace: Marketplace;
  readonly external_account_id: string;
  /** Business-hour arithmetic uses THIS zone, not the project's (CONTRACT.md §2). */
  readonly iana_timezone: string;
  readonly connected_at: Instant;
  readonly disconnected_at: Instant | null;
  readonly subscription_plan: SubscriptionPlan;
}

export interface PolicyVersionRow {
  readonly id: Uuid;
  readonly marketplace: Marketplace;
  readonly version_code: string;
  readonly status: PolicyVersionStatus;
  readonly effective_from: Instant;
  readonly effective_to: Instant | null;
  readonly verified_at: Instant | null;
}

export interface PolicySourceRow {
  readonly id: Uuid;
  readonly marketplace: Marketplace;
  readonly url: string;
  readonly artifact_id: Uuid | null;
  readonly captured_at: Instant;
  readonly published_at: Instant | null;
  readonly effective_from: Instant | null;
  readonly effective_to: Instant | null;
  readonly content_sha256: string;
}

export interface PolicyVersionSourceRow {
  readonly tenant_id: Uuid;
  readonly policy_version_id: Uuid;
  readonly policy_source_id: Uuid;
  readonly source_role: PolicySourceRole;
}

export interface CoverageIntervalRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly marketplace_account_id: Uuid;
  readonly stream: CoverageStream;
  readonly starts_at: Instant;
  readonly ends_at: Instant | null;
  readonly status: CoverageStatus;
  readonly gap_reason: CoverageGapReason;
}

export interface IngestBatchRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly marketplace_account_id: Uuid;
  readonly ingest_kind: IngestKind;
  readonly artifact_id: Uuid | null;
  /** CONTRACT.md §0.2 — enforced by a CHECK, not by convention. */
  readonly simulation: true;
  readonly started_at: Instant;
  readonly completed_at: Instant | null;
  readonly status: IngestStatus;
}

export interface IngestRowRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly batch_id: Uuid;
  readonly row_number: number;
  readonly raw_payload: unknown;
  readonly normalized_payload: unknown;
  readonly status: IngestRowStatus;
  /** NON_SYNTHETIC_INPUT rejects one row; valid rows in the same batch still commit. */
  readonly error_code: IngestErrorCode | null;
  readonly error_detail: unknown;
}

export interface ArtifactRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly marketplace_account_id: Uuid | null;
  readonly artifact_kind: ArtifactKind;
  readonly storage_bucket: string;
  readonly storage_path: string;
  readonly sha256: string;
  readonly mime_type: string;
  readonly byte_size: number;
  /** issuer and custodian are independent (CONTRACT.md §4c). */
  readonly issuer: Issuer;
  readonly custodian: Custodian;
  readonly captured_at: Instant;
  readonly observed_from: Instant | null;
  readonly observed_to: Instant | null;
  readonly simulation: true;
}

export interface CustomerProjectRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly marketplace_account_id: Uuid;
  readonly external_project_id: string;
  readonly customer_request_submitted_at: Instant | null;
  readonly project_timezone: string | null;
}

export interface LeadRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly marketplace_account_id: Uuid;
  readonly customer_project_id: Uuid;
  readonly external_lead_id: string;
  readonly source_type: LeadSourceType;
  readonly lead_delivered_at: Instant;
  readonly lead_accepted_at: Instant | null;
  readonly has_marketplace_number: boolean | null;
}

export interface LeadFeeRow extends MoneyColumns {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly marketplace_account_id: Uuid;
  readonly lead_id: Uuid | null;
  readonly external_fee_id: string;
  readonly fee_incurred_at: Instant;
  readonly fee_status: FeeStatus;
}

export interface EvidenceFactRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly artifact_id: Uuid;
  readonly subject_type: FactSubjectType;
  readonly subject_id: Uuid;
  readonly fact_type: string;
  readonly source_locator: string;
  readonly event_at: Instant | null;
  readonly valid_from: Instant | null;
  readonly valid_to: Instant | null;
  readonly raw_value: unknown;
  readonly normalized_value: unknown;
  readonly extraction_method: ExtractionMethod;
  readonly extractor_version: string;
  readonly supersedes_fact_id: Uuid | null;
  readonly created_at: Instant;
}

export interface ContactEventRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly customer_project_id: Uuid;
  readonly lead_id: Uuid | null;
  readonly fact_id: Uuid;
  readonly actor_party: ActorParty;
  readonly pro_scope: ProScope;
  readonly channel: ContactChannel;
  readonly event_type: ContactEventType;
  readonly occurred_at: Instant;
  readonly disposition: ContactDisposition | null;
  readonly contains_pro_personal_contact: boolean | null;
}

export interface SettingObservationRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly marketplace_account_id: Uuid;
  readonly fact_id: Uuid;
  readonly setting_type: SettingType;
  readonly normalized_value: unknown;
  readonly valid_from: Instant;
  readonly valid_to: Instant | null;
  readonly observed_at: Instant;
}

export interface MatchCandidateRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly lead_fee_id: Uuid;
  readonly lead_id: Uuid;
  readonly match_basis: MatchBasis;
  readonly confidence: number;
  readonly proposed_at: Instant;
}

export interface MatchDecisionRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly match_candidate_id: Uuid;
  readonly decision: MatchDecisionResult;
  readonly decided_by: Uuid;
  readonly decided_at: Instant;
  /** A note_code, never prose (CONTRACT.md §0.3). */
  readonly reason: NoteCode;
}

export interface DuplicateEdgeRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly policy_version_id: Uuid;
  /** The target is ALWAYS the later fee. */
  readonly target_fee_id: Uuid;
  readonly comparator_fee_id: Uuid;
  readonly matched_fields: readonly string[];
  readonly interval_start_at: Instant;
  readonly interval_end_at: Instant;
  readonly interval_seconds: number;
  readonly result: DuplicateResult;
  readonly confidence: number;
  readonly evaluated_at: Instant;
}

export interface ClaimCaseRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly lead_fee_id: Uuid;
  readonly workflow_state: WorkflowState;
  readonly suppression_state: SuppressionState;
  readonly opened_at: Instant;
  readonly resolved_at: Instant | null;
}

/** IMMUTABLE. Re-evaluation writes a new row with supersedes_run_id. */
export interface EvaluationRunRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly claim_case_id: Uuid;
  readonly engine_version: string;
  readonly evaluated_at: Instant;
  /** The injected clock. Every rule's `now` (CONTRACT.md §0.8). */
  readonly clock_at: Instant;
  readonly filing_window_state: FilingWindowState;
  readonly filing_window_deadline_at: Instant | null;
  readonly filing_window_days_late: number | null;
  readonly match_state: MatchState;
  readonly submission_ready: boolean;
  readonly submission_ready_ground_code: GroundCode | null;
  readonly output_hash: string;
  readonly supersedes_run_id: Uuid | null;
  readonly simulated: true;
}

export interface PrerequisiteEvaluationRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly evaluation_run_id: Uuid;
  readonly gate_code: PrerequisiteGate;
  readonly result: PrerequisiteResult;
  readonly anchor_kind: AnchorKind;
  readonly anchor_at: Instant | null;
  readonly reason_code: string;
  readonly applies_to_path: ResolutionPath;
}

/** P0-2 FIX: policy_version_id lives HERE, on the ground, never on the run. */
export interface GroundEvaluationRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly evaluation_run_id: Uuid;
  readonly ground_code: GroundCode;
  readonly resolution_path: ResolutionPath;
  readonly policy_basis: PolicyBasis;
  /** Null only when policy_state is UNSUPPORTED (enforced by a CHECK). */
  readonly policy_version_id: Uuid | null;
  readonly policy_state: PolicyState;
  /** Computed ONLY by the §4a truth table. */
  readonly result: GroundResult;
  readonly refusal_explanation_code: string | null;
}

export interface PredicateEvaluationRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly ground_evaluation_id: Uuid;
  readonly predicate_code: PredicateCode;
  readonly result: PredicateResult;
  readonly anchor_kind: AnchorKind;
  readonly anchor_at: Instant | null;
  readonly explanation_code: string;
  readonly mandatory: boolean;
  readonly disjunction_group: string | null;
  readonly is_applicability_predicate: boolean;
}

/** A RELATIONSHIP between a fact and a predicate — never an intrinsic artifact property. */
export interface PredicateEvidenceRow {
  readonly tenant_id: Uuid;
  readonly predicate_evaluation_id: Uuid;
  readonly fact_id: Uuid;
  readonly evidence_role: EvidenceRole;
  readonly issuer: Issuer;
  readonly custodian: Custodian;
  readonly directness: Directness;
  readonly temporal_fit: TemporalFit;
  readonly integrity: Integrity;
  readonly completeness: Completeness;
  readonly conflict_state: ConflictState;
}

export interface RecommendedActionRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly evaluation_run_id: Uuid;
  readonly action_code: ActionCode;
  readonly priority: number;
  readonly ground_code: GroundCode | null;
  readonly due_at: Instant | null;
  readonly blocked_by_predicate_codes: readonly PredicateCode[];
}

export interface PreventionAssessmentRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly evaluation_run_id: Uuid;
  readonly outcome: PreventionOutcome;
  readonly setting_type: SettingType | null;
  readonly rationale_code: string;
}

export interface DraftVersionRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly claim_case_id: Uuid;
  readonly evaluation_run_id: Uuid;
  readonly payload: unknown;
  readonly payload_hash: string;
  readonly created_by: Uuid;
  readonly created_at: Instant;
}

/**
 * Leadproof NEVER files with a marketplace (CONTRACT.md §0.1). This row records that the
 * operator says they filed it.
 */
export interface SubmissionAttemptRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly claim_case_id: Uuid;
  readonly draft_version_id: Uuid;
  readonly attempt_number: number;
  readonly submitted_at: Instant;
  readonly channel: SubmissionChannel;
  readonly external_reference: string | null;
  readonly payload_hash: string;
  readonly evidence_manifest_hash: string;
}

export interface SubmissionAttachmentRow {
  readonly tenant_id: Uuid;
  readonly submission_attempt_id: Uuid;
  readonly artifact_id: Uuid;
  readonly ordinal: number;
  readonly sha256: string;
}

export interface CaseEventRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly claim_case_id: Uuid;
  readonly event_type: CaseEventType;
  /** The ONLY note mechanism in the product. */
  readonly note_code: NoteCode | null;
  readonly occurred_at: Instant;
  readonly actor_id: Uuid | null;
  readonly payload: unknown;
}

export interface ReviewEventRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly claim_case_id: Uuid;
  readonly submission_attempt_id: Uuid | null;
  readonly event_type: ReviewEventType;
  readonly occurred_at: Instant;
  readonly artifact_id: Uuid | null;
  readonly payload: unknown;
}

/** All amounts POSITIVE. A reversal is its own row (CONTRACT.md §5 P0-4). */
export interface FinancialTransactionRow extends MoneyColumns {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly marketplace_account_id: Uuid;
  readonly external_transaction_id: string;
  readonly transaction_kind: TransactionKind;
  readonly direction: TransactionDirection;
  readonly occurred_at: Instant;
  readonly artifact_id: Uuid | null;
  readonly expires_at: Instant | null;
  readonly reverses_transaction_id: Uuid | null;
}

/** How a fee was PAID FOR. Invariant 4: Σ per fee == fee.amount_minor. */
export interface FeeFundingAllocationRow extends MoneyColumns {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly lead_fee_id: Uuid;
  readonly financial_transaction_id: Uuid;
  readonly funding_kind: FundingKind;
  /** Tie-break within one funding_kind is (created_at ASC, id ASC) — §5 3c. */
  readonly created_at: Instant;
}

/** How a recovery credit was APPLIED to a fee. */
export interface RecoveryAllocationRow extends MoneyColumns {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly financial_transaction_id: Uuid;
  readonly lead_fee_id: Uuid;
}

/**
 * THE cashability link. cashable_minor(recovery) = Σ amount_minor where the linked
 * fee_funding_allocation.funding_kind = CARD. Without this row, "cashable" is a guess.
 */
export interface RecoveryFundingAllocationRow extends MoneyColumns {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly recovery_allocation_id: Uuid;
  readonly fee_funding_allocation_id: Uuid;
}

export interface CashoutRequestRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly marketplace_account_id: Uuid;
  readonly requested_at: Instant;
  readonly deadline_at: Instant;
  readonly requested_amount_minor: Minor;
  readonly currency: string;
  readonly destination_fingerprint: string;
  readonly status: CashoutStatus;
}

export interface CashoutAllocationRow extends MoneyColumns {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly cashout_request_id: Uuid;
  readonly recovery_transaction_id: Uuid;
}

export interface DecisionOverrideRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly claim_case_id: Uuid;
  readonly predicate_code: PredicateCode;
  readonly previous_result: PredicateResult;
  readonly overridden_result: PredicateResult;
  /** A closed code, never free text (CONTRACT.md §0.3). */
  readonly note_code: NoteCode;
  readonly actor_id: Uuid;
  readonly created_at: Instant;
}

export interface TaskRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly claim_case_id: Uuid | null;
  readonly task_type: TaskType;
  readonly note_code: NoteCode | null;
  readonly due_at: Instant | null;
  readonly status: TaskStatus;
  readonly completed_at: Instant | null;
}

export interface AuditEventRow {
  readonly id: Uuid;
  readonly tenant_id: Uuid;
  readonly actor_id: Uuid | null;
  readonly entity_type: EntityType;
  readonly entity_id: Uuid | null;
  readonly action: AuditAction;
  /** A note_code, never prose. */
  readonly reason: NoteCode;
  readonly before_value: unknown;
  readonly after_value: unknown;
  readonly request_id: Uuid | null;
  readonly created_at: Instant;
}

/** Segregated schema, no FK to any domain table (CONTRACT.md §0.3). */
export interface WaitlistRow {
  readonly id: Uuid;
  readonly email: string;
  readonly created_at: Instant;
}

// ---------------------------------------------------------------------------------------
// RPC SURFACE — the only way in or out. There are zero direct table grants.
// ---------------------------------------------------------------------------------------
export const LEADPROOF_RPCS = {
  listMyTenants: 'list_my_tenants',
  listClaimCases: 'list_claim_cases',
  getLatestEvaluationRun: 'get_latest_evaluation_run',
  getFeeRecoveryTotals: 'get_fee_recovery_totals',
  listTasks: 'list_tasks',
  recordEvaluationRun: 'record_evaluation_run',
  recordCaseEvent: 'record_case_event',
  recordDecisionOverride: 'record_decision_override',
  recordDraftVersion: 'record_draft_version',
  recordSubmissionAttempt: 'record_submission_attempt',
  setTaskStatus: 'set_task_status',
  recordFeeFundingSet: 'record_fee_funding_set',
  recordRecoveryAllocation: 'record_recovery_allocation',
  recordCashoutRequest: 'record_cashout_request',
  recordReversal: 'record_reversal',
} as const;

export const LEADPROOF_PUBLIC_RPCS = {
  joinWaitlist: 'join_waitlist',
} as const;

/** Result of leadproof.record_recovery_allocation — the split the RPC computed itself. */
export interface RecoveryAllocationResult {
  readonly simulated: true;
  readonly recovery_allocation_id: Uuid;
  readonly lead_fee_id: Uuid;
  readonly financial_transaction_id: Uuid;
  readonly amount_minor: Minor;
  readonly currency: string;
  readonly cashable_minor: Minor;
  readonly funding_split: readonly {
    readonly fee_funding_allocation_id: Uuid;
    readonly funding_kind: FundingKind;
    readonly amount_minor: Minor;
    readonly cashable: boolean;
  }[];
}

/** Result of leadproof.record_reversal — always succeeds; may raise a task instead. */
export interface ReversalResult {
  readonly simulated: true;
  readonly reversal_transaction_id: Uuid;
  readonly reverses_transaction_id: Uuid;
  readonly cashable_minor_after: Minor;
  readonly already_cashed_out_minor: Minor;
  readonly recovery_over_allocated: boolean;
  readonly task_id: Uuid | null;
}

export interface FeeRecoveryTotals {
  readonly simulated: true;
  readonly lead_fee_id: Uuid;
  readonly fee_amount_minor: Minor;
  readonly currency: string;
  readonly recovered_minor: Minor;
  readonly cashable_minor: Minor;
  readonly non_cashable_minor: Minor;
  readonly funding: readonly {
    readonly fee_funding_allocation_id: Uuid;
    readonly funding_kind: FundingKind;
    readonly amount_minor: Minor;
    readonly consumed_minor: Minor;
  }[];
}
