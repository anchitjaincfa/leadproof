/**
 * LEADPROOF — FROZEN ENUMS (CONTRACT.md §1)
 *
 * OWNER: Agent 1 (contracts) ONLY. No other agent may edit this file.
 * Every value here is normative. Adding, renaming or removing a member is a contract change.
 */

export const RESOLUTION_PATH = ['AUTOMATIC', 'REFUND_REQUEST', 'T_AND_S_REPORT'] as const;
export type ResolutionPath = (typeof RESOLUTION_PATH)[number];

export const POLICY_BASIS = [
  'NAMED_GROUND',
  'EXPLICITLY_INELIGIBLE',
  'UNLISTED_DISCRETIONARY',
  'POLICY_CONFLICT',
] as const;
export type PolicyBasis = (typeof POLICY_BASIS)[number];

export const PREDICATE_RESULT = ['PASS', 'FAIL', 'UNPROVEN', 'CONFLICT', 'NOT_APPLICABLE'] as const;
export type PredicateResult = (typeof PREDICATE_RESULT)[number];

export const GROUND_RESULT = ['SUPPORTED', 'FAILED', 'UNPROVEN', 'CONFLICT', 'NOT_APPLICABLE'] as const;
export type GroundResult = (typeof GROUND_RESULT)[number];

export const PREREQUISITE_RESULT = ['PASS', 'FAIL', 'UNPROVEN', 'NOT_APPLICABLE'] as const;
export type PrerequisiteResult = (typeof PREREQUISITE_RESULT)[number];

export const WORKFLOW_STATE = ['OPEN', 'STAGED', 'SUBMITTED', 'PENDING_REVIEW', 'RESOLVED'] as const;
export type WorkflowState = (typeof WORKFLOW_STATE)[number];

export const FILING_WINDOW_STATE = ['OPEN', 'EXPIRED', 'NOT_APPLICABLE', 'UNPROVEN'] as const;
export type FilingWindowState = (typeof FILING_WINDOW_STATE)[number];

export const SUPPRESSION_STATE = ['ACTIVE', 'SUPPRESSED'] as const;
export type SuppressionState = (typeof SUPPRESSION_STATE)[number];

export const MATCH_STATE = ['UNMATCHED', 'PROPOSED', 'CONFIRMED'] as const;
export type MatchState = (typeof MATCH_STATE)[number];

export const POLICY_STATE = ['CURRENT', 'STALE', 'UNSUPPORTED', 'CONFLICT'] as const;
export type PolicyState = (typeof POLICY_STATE)[number];

export const ACTION_CODE = [
  'STAGE_SUBMISSION',
  'COLLECT_EVIDENCE',
  'WAIT_AUTO_REFUND',
  'RECONCILE_EXPECTED_AUTO_REFUND',
  'ROUTE_TO_T_AND_S',
  'MANUAL_REVIEW',
  'REQUEST_CASHOUT',
  'NO_PREVENTABLE_ACTION',
] as const;
export type ActionCode = (typeof ACTION_CODE)[number];

export const ISSUER = ['MARKETPLACE', 'CARRIER', 'CUSTOMER', 'PRO', 'LEADPROOF'] as const;
export type Issuer = (typeof ISSUER)[number];

export const CUSTODIAN = ['MARKETPLACE', 'CARRIER', 'USER_UPLOAD', 'LEADPROOF_CAPTURE'] as const;
export type Custodian = (typeof CUSTODIAN)[number];

export const DIRECTNESS = ['DIRECT', 'DERIVED'] as const;
export type Directness = (typeof DIRECTNESS)[number];

export const TEMPORAL_FIT = ['AT_ANCHOR', 'COVERS_ANCHOR', 'BEFORE_ONLY', 'AFTER_ONLY', 'UNKNOWN'] as const;
export type TemporalFit = (typeof TEMPORAL_FIT)[number];

export const INTEGRITY = ['SOURCE_VERIFIED', 'HASH_VERIFIED', 'UNVERIFIED', 'FAILED'] as const;
export type Integrity = (typeof INTEGRITY)[number];

export const COMPLETENESS = ['COMPLETE_FOR_PREDICATE', 'PARTIAL', 'UNKNOWN'] as const;
export type Completeness = (typeof COMPLETENESS)[number];

export const CONFLICT_STATE = ['NONE', 'RESOLVED', 'UNRESOLVED'] as const;
export type ConflictState = (typeof CONFLICT_STATE)[number];

export const COVERAGE_STREAM = [
  'BILLING',
  'LEADS',
  'SETTINGS',
  'OWN_MESSAGES',
  'PROJECT_RESPONSE_STATUS',
  'TELEPHONY',
] as const;
export type CoverageStream = (typeof COVERAGE_STREAM)[number];

export const COVERAGE_STATUS = ['COMPLETE', 'PARTIAL', 'GAP', 'UNSUPPORTED'] as const;
export type CoverageStatus = (typeof COVERAGE_STATUS)[number];

export const PREVENTION_OUTCOME = [
  'CHANGE_SETTING',
  'SETTING_ALREADY_CORRECT',
  'PLATFORM_CONTROL_FAILURE',
  'NO_PREVENTABLE_SETTING',
] as const;
export type PreventionOutcome = (typeof PREVENTION_OUTCOME)[number];

/** Most-cashable first. Depletion order is frozen (CONTRACT.md §5 invariant 3c). */
export const FUNDING_KIND = ['CARD', 'BALANCE', 'PREPAID_PACKAGE', 'PROMOTIONAL', 'COURTESY'] as const;
export type FundingKind = (typeof FUNDING_KIND)[number];

/** Only CARD-funded recovery is cashable. */
export const CASHABLE_FUNDING_KINDS: readonly FundingKind[] = ['CARD'];

export const TRANSACTION_KIND = [
  'LEAD_FEE',
  'REFUND_CREDIT',
  'COURTESY_CREDIT',
  'CASHOUT',
  'REVERSAL',
  'PACKAGE_PURCHASE',
  'CREDIT_EXPIRY',
] as const;
export type TransactionKind = (typeof TRANSACTION_KIND)[number];

export const ANCHOR_KIND = [
  'CUSTOMER_REQUEST_SUBMITTED_AT',
  'LEAD_DELIVERED_AT',
  'LEAD_ACCEPTED_AT',
  'FEE_INCURRED_AT',
  'CLAIM_STAGED_AT',
  'CLAIM_SUBMITTED_AT',
  'REFUND_APPROVED_AT',
  'CREDIT_ISSUED_AT',
  'CASHOUT_REQUESTED_AT',
] as const;
export type AnchorKind = (typeof ANCHOR_KIND)[number];

export const INTERPRETATION = ['SOURCED', 'INTERPRETED'] as const;
export type Interpretation = (typeof INTERPRETATION)[number];

/**
 * note_code is the ONLY note mechanism in the product.
 * There is NO free-text input anywhere (CONTRACT.md §0.3).
 */
export const NOTE_CODE = [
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
] as const;
export type NoteCode = (typeof NOTE_CODE)[number];

export const TASK_TYPE = [
  'COLLECT_EVIDENCE',
  'REQUEST_CASHOUT',
  'RECONCILE_AUTO_REFUND',
  'RECOVERY_OVER_ALLOCATED',
  'CREDIT_EXPIRY_WARNING',
  'REVIEW_POLICY_CONFLICT',
] as const;
export type TaskType = (typeof TASK_TYPE)[number];

export const MARKETPLACE = ['ANGI', 'THUMBTACK'] as const;
export type Marketplace = (typeof MARKETPLACE)[number];

// ---------------------------------------------------------------------------
// GROUND CODES (CONTRACT.md §1)
// ---------------------------------------------------------------------------

export const ANGI_GROUNDS = [
  'ANGI_INVALID_CONTACT',
  'ANGI_WRONG_LOCATION',
  'ANGI_SERVICE_MISMATCH',
  'ANGI_DUPLICATE',
  'ANGI_PAUSED_LEADS',
  'ANGI_UNLISTED_EXCEPTION',
] as const;

export const TT_AUTOMATIC_GROUNDS = [
  'TT_NUMBERS_UNRESPONSIVE',
  'TT_TS_FLAGGED',
  'TT_DECLINED_SMART_MATCH',
] as const;

export const TT_REQUEST_GROUNDS = [
  'TT_JOB_CHANGED',
  'TT_FIRST_CONTACT_NO_THANKS',
  'TT_CALENDAR_UNAVAILABLE',
  'TT_INVALID_PHONE',
  'TT_DUPLICATE',
] as const;

export const TT_REPORT_GROUNDS = ['TT_TOS_VIOLATION'] as const;

/** Evaluated on EVERY fee so the refusal is always visible. Always FAILED. */
export const REFUSAL_GROUNDS = [
  'CUSTOMER_UNRESPONSIVE',
  'HIRED_ANOTHER_PRO',
  'DECIDED_NOT_TO_PROCEED',
  'COMPARING_QUOTES',
  'LOST_THE_BID',
] as const;

export const GROUND_CODE = [
  ...ANGI_GROUNDS,
  ...TT_AUTOMATIC_GROUNDS,
  ...TT_REQUEST_GROUNDS,
  ...TT_REPORT_GROUNDS,
  ...REFUSAL_GROUNDS,
] as const;
export type GroundCode = (typeof GROUND_CODE)[number];

export const PREREQUISITE_GATE = [
  'ANGI_LEAD_AGE',
  'ANGI_CALL_WITHIN_24H',
  'ANGI_GOOD_STANDING',
  'ANGI_NOT_ANNUAL_SUBSCRIPTION',
  'TT_FILING_WINDOW',
  'TT_FEE_IS_CHARGED',
  'TT_NOT_ALREADY_REFUNDED',
] as const;
export type PrerequisiteGate = (typeof PREREQUISITE_GATE)[number];

/**
 * PRIMARY POLICY ANCHOR — complete for EVERY ground (CONTRACT.md §4b).
 * Used to select the applicable policy_version. Exhaustive by construction.
 */
export const GROUND_PRIMARY_ANCHOR: Record<GroundCode, AnchorKind> = {
  ANGI_INVALID_CONTACT: 'LEAD_DELIVERED_AT',
  ANGI_WRONG_LOCATION: 'LEAD_DELIVERED_AT',
  ANGI_SERVICE_MISMATCH: 'LEAD_DELIVERED_AT',
  ANGI_DUPLICATE: 'LEAD_DELIVERED_AT',
  ANGI_PAUSED_LEADS: 'LEAD_DELIVERED_AT',
  ANGI_UNLISTED_EXCEPTION: 'LEAD_DELIVERED_AT',
  TT_NUMBERS_UNRESPONSIVE: 'CUSTOMER_REQUEST_SUBMITTED_AT',
  TT_TS_FLAGGED: 'LEAD_DELIVERED_AT',
  TT_DECLINED_SMART_MATCH: 'LEAD_DELIVERED_AT',
  TT_JOB_CHANGED: 'FEE_INCURRED_AT',
  TT_FIRST_CONTACT_NO_THANKS: 'FEE_INCURRED_AT',
  TT_CALENDAR_UNAVAILABLE: 'FEE_INCURRED_AT',
  TT_INVALID_PHONE: 'FEE_INCURRED_AT',
  TT_DUPLICATE: 'FEE_INCURRED_AT',
  TT_TOS_VIOLATION: 'LEAD_DELIVERED_AT',
  CUSTOMER_UNRESPONSIVE: 'LEAD_DELIVERED_AT',
  HIRED_ANOTHER_PRO: 'LEAD_DELIVERED_AT',
  DECIDED_NOT_TO_PROCEED: 'LEAD_DELIVERED_AT',
  COMPARING_QUOTES: 'LEAD_DELIVERED_AT',
  LOST_THE_BID: 'LEAD_DELIVERED_AT',
};

export const GROUND_RESOLUTION_PATH: Record<GroundCode, ResolutionPath> = {
  ANGI_INVALID_CONTACT: 'REFUND_REQUEST',
  ANGI_WRONG_LOCATION: 'REFUND_REQUEST',
  ANGI_SERVICE_MISMATCH: 'REFUND_REQUEST',
  ANGI_DUPLICATE: 'REFUND_REQUEST',
  ANGI_PAUSED_LEADS: 'REFUND_REQUEST',
  ANGI_UNLISTED_EXCEPTION: 'REFUND_REQUEST',
  TT_NUMBERS_UNRESPONSIVE: 'AUTOMATIC',
  TT_TS_FLAGGED: 'AUTOMATIC',
  TT_DECLINED_SMART_MATCH: 'AUTOMATIC',
  TT_JOB_CHANGED: 'REFUND_REQUEST',
  TT_FIRST_CONTACT_NO_THANKS: 'REFUND_REQUEST',
  TT_CALENDAR_UNAVAILABLE: 'REFUND_REQUEST',
  TT_INVALID_PHONE: 'REFUND_REQUEST',
  TT_DUPLICATE: 'REFUND_REQUEST',
  TT_TOS_VIOLATION: 'T_AND_S_REPORT',
  CUSTOMER_UNRESPONSIVE: 'REFUND_REQUEST',
  HIRED_ANOTHER_PRO: 'REFUND_REQUEST',
  DECIDED_NOT_TO_PROCEED: 'REFUND_REQUEST',
  COMPARING_QUOTES: 'REFUND_REQUEST',
  LOST_THE_BID: 'REFUND_REQUEST',
};

export const GROUND_MARKETPLACE: Record<GroundCode, Marketplace | 'BOTH'> = {
  ANGI_INVALID_CONTACT: 'ANGI',
  ANGI_WRONG_LOCATION: 'ANGI',
  ANGI_SERVICE_MISMATCH: 'ANGI',
  ANGI_DUPLICATE: 'ANGI',
  ANGI_PAUSED_LEADS: 'ANGI',
  ANGI_UNLISTED_EXCEPTION: 'ANGI',
  TT_NUMBERS_UNRESPONSIVE: 'THUMBTACK',
  TT_TS_FLAGGED: 'THUMBTACK',
  TT_DECLINED_SMART_MATCH: 'THUMBTACK',
  TT_JOB_CHANGED: 'THUMBTACK',
  TT_FIRST_CONTACT_NO_THANKS: 'THUMBTACK',
  TT_CALENDAR_UNAVAILABLE: 'THUMBTACK',
  TT_INVALID_PHONE: 'THUMBTACK',
  TT_DUPLICATE: 'THUMBTACK',
  TT_TOS_VIOLATION: 'THUMBTACK',
  CUSTOMER_UNRESPONSIVE: 'BOTH',
  HIRED_ANOTHER_PRO: 'BOTH',
  DECIDED_NOT_TO_PROCEED: 'BOTH',
  COMPARING_QUOTES: 'BOTH',
  LOST_THE_BID: 'BOTH',
};

export const PREDICATE_CODE = [
  // shared contact / phone
  'LEAD_PHONE_KNOWN',
  'CALL_ATTEMPTED_TO_LEAD_PHONE',
  'CARRIER_INVALID_RESULT',
  'WRONG_OWNER_STATEMENT',
  'RELAY_FAILURE_EXCLUDED',
  // angi location / service
  'PROJECT_ZIP_KNOWN',
  'ZIP_SET_COVERS_ANCHOR',
  'PROJECT_ZIP_NOT_IN_SET',
  'LEAD_SERVICE_IDS_KNOWN',
  'TAXONOMY_VERSION_KNOWN',
  'ENABLED_SERVICES_COVER_ANCHOR',
  'LEAD_SERVICE_NOT_IN_ENABLED_SET',
  // duplicates
  'COMPARATOR_FEE_IDENTIFIED',
  'SAME_CUSTOMER_IDENTITY',
  'SAME_LEAD_OR_HOMEOWNER',
  'JOB_FIELDS_IDENTICAL',
  'DUPLICATE_INTERVAL_WITHIN_45D',
  // angi pause
  'PAUSE_INTERVAL_KNOWN',
  'LEAD_DELIVERED_DURING_PAUSE',
  'LEAD_AUTOMATICALLY_DELIVERED',
  // thumbtack numbers auto-refund
  'LEAD_HAS_TT_NUMBER',
  'PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS',
  'PRO_RESPONDED_WITHIN_4_BUSINESS_HOURS',
  'NO_PERSONAL_CONTACT_SHARED',
  'NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H',
  // thumbtack job changed
  'ORIGINAL_FIELD_VALUES_KNOWN',
  'CHANGED_FIELD_VALUES_KNOWN',
  'CHANGE_AUTHORED_BY_CUSTOMER',
  'CHANGE_OCCURRED_AFTER_PURCHASE',
  'CHANGE_MATERIAL_TO_PREFERENCES',
  // thumbtack opportunities decline
  'SOURCE_CHANNEL_IS_OPPORTUNITY',
  'ORDERED_THREAD_COMPLETE',
  'FIRST_CUSTOMER_MESSAGE_IS_DECLINE',
  // thumbtack calendar
  'REQUESTED_DATE_SPECIFIC',
  'REQUESTED_DATE_NOT_FLEXIBLE',
  'CALENDAR_BLOCK_COVERS_ANCHOR',
  // angi unlisted exception (CONTRACT.md §3b) — the APPLICABILITY predicate for that ground.
  // NOT_APPLICABLE when no anomaly is documented (the ordinary case, so the ground stays silent),
  // PASS when one is, which is the only time ANGI_UNLISTED_EXCEPTION should reach a queue.
  'UNLISTED_REASON_DOCUMENTED',
  // t&s
  'VIOLATING_CONTENT_IDENTIFIED',
  'TOS_CLAUSE_CITED',
  // marketplace-issued automatic facts
  'MARKETPLACE_FLAGGED_TRUST_AND_SAFETY',
  'MARKETPLACE_RECORDED_SMART_MATCH_DECLINE',
  // refusal
  'REASON_EXPLICITLY_INELIGIBLE',
] as const;
export type PredicateCode = (typeof PREDICATE_CODE)[number];
