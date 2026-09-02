-- =====================================================================================
-- LEADPROOF 0001 — schemas + frozen enum types (CONTRACT.md §1)
-- OWNER: Agent 2 (database / security).
--
-- ISOLATION: this database is SHARED with sibling projects. Everything Leadproof owns
-- lives in the `leadproof` schema; the segregated waitlist lives in `leadproof_public`.
-- Nothing in this file touches `public` or any other schema.
--
-- Every enum member below is copied verbatim from src/contracts/enums.ts. Any drift is a
-- contract violation and is caught at CI time by tests/db/persistence-roundtrip.test.ts.
-- =====================================================================================

create schema if not exists leadproof;
create schema if not exists leadproof_public;

comment on schema leadproof is 'Leadproof domain schema. Isolated; shares the database with sibling projects.';
comment on schema leadproof_public is 'Leadproof segregated waitlist schema. No FK to any domain table (CONTRACT.md §0.3).';

-- No implicit access. Every read and write goes through a SECURITY DEFINER RPC.
revoke all on schema leadproof from public;
revoke all on schema leadproof_public from public;
grant usage on schema leadproof to anon, authenticated, service_role;
grant usage on schema leadproof_public to anon, authenticated, service_role;

-- Withhold every future table grant in these schemas up front (belt and braces; the
-- explicit revokes in 0004 cover tables that already exist).
alter default privileges in schema leadproof revoke all on tables from anon, authenticated;
alter default privileges in schema leadproof_public revoke all on tables from anon, authenticated;
alter default privileges in schema leadproof revoke all on sequences from anon, authenticated;
alter default privileges in schema leadproof_public revoke all on sequences from anon, authenticated;
-- Functions are granted one by one in 0004; never wholesale.
alter default privileges in schema leadproof revoke execute on functions from public, anon, authenticated;
alter default privileges in schema leadproof_public revoke execute on functions from public, anon, authenticated;

-- -------------------------------------------------------------------------------------
-- DOMAINS — shapes that make free text impossible to store (CONTRACT.md §0.3).
-- `code` accepts SCREAMING_SNAKE codes only, so no operator prose can ever land in a
-- *_code column. There is NO free-text column anywhere in this schema.
-- -------------------------------------------------------------------------------------
create domain leadproof.code as text
  check (value ~ '^[A-Z][A-Z0-9_]{0,79}$');

create domain leadproof.sha256 as text
  check (value ~ '^[a-f0-9]{64}$');

create domain leadproof.external_id as text
  check (value ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$');

create domain leadproof.iana_zone as text
  check (value ~ '^[A-Za-z][A-Za-z0-9_+-]*(/[A-Za-z0-9_+-]+){1,2}$');

-- =====================================================================================
-- FROZEN ENUMS (CONTRACT.md §1) — spelling is normative.
-- =====================================================================================

create type leadproof.resolution_path as enum (
  'AUTOMATIC', 'REFUND_REQUEST', 'T_AND_S_REPORT');

create type leadproof.policy_basis as enum (
  'NAMED_GROUND', 'EXPLICITLY_INELIGIBLE', 'UNLISTED_DISCRETIONARY', 'POLICY_CONFLICT');

create type leadproof.predicate_result as enum (
  'PASS', 'FAIL', 'UNPROVEN', 'CONFLICT', 'NOT_APPLICABLE');

create type leadproof.ground_result as enum (
  'SUPPORTED', 'FAILED', 'UNPROVEN', 'CONFLICT', 'NOT_APPLICABLE');

create type leadproof.prerequisite_result as enum (
  'PASS', 'FAIL', 'UNPROVEN', 'NOT_APPLICABLE');

create type leadproof.workflow_state as enum (
  'OPEN', 'STAGED', 'SUBMITTED', 'PENDING_REVIEW', 'RESOLVED');

create type leadproof.filing_window_state as enum (
  'OPEN', 'EXPIRED', 'NOT_APPLICABLE', 'UNPROVEN');

create type leadproof.suppression_state as enum (
  'ACTIVE', 'SUPPRESSED');

create type leadproof.match_state as enum (
  'UNMATCHED', 'PROPOSED', 'CONFIRMED');

create type leadproof.policy_state as enum (
  'CURRENT', 'STALE', 'UNSUPPORTED', 'CONFLICT');

create type leadproof.action_code as enum (
  'STAGE_SUBMISSION',
  'COLLECT_EVIDENCE',
  'WAIT_AUTO_REFUND',
  'RECONCILE_EXPECTED_AUTO_REFUND',
  'ROUTE_TO_T_AND_S',
  'MANUAL_REVIEW',
  'REQUEST_CASHOUT',
  'NO_PREVENTABLE_ACTION');

create type leadproof.issuer as enum (
  'MARKETPLACE', 'CARRIER', 'CUSTOMER', 'PRO', 'LEADPROOF');

create type leadproof.custodian as enum (
  'MARKETPLACE', 'CARRIER', 'USER_UPLOAD', 'LEADPROOF_CAPTURE');

create type leadproof.directness as enum (
  'DIRECT', 'DERIVED');

create type leadproof.temporal_fit as enum (
  'AT_ANCHOR', 'COVERS_ANCHOR', 'BEFORE_ONLY', 'AFTER_ONLY', 'UNKNOWN');

create type leadproof.integrity as enum (
  'SOURCE_VERIFIED', 'HASH_VERIFIED', 'UNVERIFIED', 'FAILED');

create type leadproof.completeness as enum (
  'COMPLETE_FOR_PREDICATE', 'PARTIAL', 'UNKNOWN');

create type leadproof.conflict_state as enum (
  'NONE', 'RESOLVED', 'UNRESOLVED');

create type leadproof.coverage_stream as enum (
  'BILLING', 'LEADS', 'SETTINGS', 'OWN_MESSAGES', 'PROJECT_RESPONSE_STATUS', 'TELEPHONY');

create type leadproof.coverage_status as enum (
  'COMPLETE', 'PARTIAL', 'GAP', 'UNSUPPORTED');

create type leadproof.prevention_outcome as enum (
  'CHANGE_SETTING', 'SETTING_ALREADY_CORRECT', 'PLATFORM_CONTROL_FAILURE', 'NO_PREVENTABLE_SETTING');

-- Most-cashable first. The depletion order is frozen (CONTRACT.md §5 invariant 3c) and the
-- allocation RPC in 0003 relies on this declaration order via enum ordinality.
create type leadproof.funding_kind as enum (
  'CARD', 'BALANCE', 'PREPAID_PACKAGE', 'PROMOTIONAL', 'COURTESY');

create type leadproof.transaction_kind as enum (
  'LEAD_FEE', 'REFUND_CREDIT', 'COURTESY_CREDIT', 'CASHOUT', 'REVERSAL',
  'PACKAGE_PURCHASE', 'CREDIT_EXPIRY');

create type leadproof.anchor_kind as enum (
  'CUSTOMER_REQUEST_SUBMITTED_AT',
  'LEAD_DELIVERED_AT',
  'LEAD_ACCEPTED_AT',
  'FEE_INCURRED_AT',
  'CLAIM_STAGED_AT',
  'CLAIM_SUBMITTED_AT',
  'REFUND_APPROVED_AT',
  'CREDIT_ISSUED_AT',
  'CASHOUT_REQUESTED_AT');

create type leadproof.interpretation as enum (
  'SOURCED', 'INTERPRETED');

-- note_code is the ONLY note mechanism in the product (CONTRACT.md §0.3).
create type leadproof.note_code as enum (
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
  'NO_NOTE');

create type leadproof.task_type as enum (
  'COLLECT_EVIDENCE',
  'REQUEST_CASHOUT',
  'RECONCILE_AUTO_REFUND',
  'RECOVERY_OVER_ALLOCATED',
  'CREDIT_EXPIRY_WARNING',
  'REVIEW_POLICY_CONFLICT');

create type leadproof.marketplace as enum (
  'ANGI', 'THUMBTACK');

-- ground_code: ANGI · TT automatic · TT request · TT report · refusals, in contract order.
create type leadproof.ground_code as enum (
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
  'LOST_THE_BID');

create type leadproof.prerequisite_gate as enum (
  'ANGI_LEAD_AGE',
  'ANGI_CALL_WITHIN_24H',
  'ANGI_GOOD_STANDING',
  'ANGI_NOT_ANNUAL_SUBSCRIPTION',
  'TT_FILING_WINDOW',
  'TT_FEE_IS_CHARGED',
  'TT_NOT_ALREADY_REFUNDED');

create type leadproof.predicate_code as enum (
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
  'VIOLATING_CONTENT_IDENTIFIED',
  'TOS_CLAUSE_CITED',
  'MARKETPLACE_FLAGGED_TRUST_AND_SAFETY',
  'MARKETPLACE_RECORDED_SMART_MATCH_DECLINE',
  'REASON_EXPLICITLY_INELIGIBLE');

-- =====================================================================================
-- SUPPORTING ENUMS — every closed literal union that crosses the persistence boundary in
-- src/contracts/evaluation.ts, plus the small operational vocabularies the schema needs.
-- These are NOT in CONTRACT.md §1, so they are not part of the frozen enum roundtrip, but
-- they exist so that no column in this schema is an open string.
-- =====================================================================================

create type leadproof.membership_role as enum (
  'OWNER', 'OPERATOR', 'VIEWER');

create type leadproof.subscription_plan as enum (
  'ANNUAL', 'PAY_PER_LEAD', 'UNKNOWN');

create type leadproof.lead_source_type as enum (
  'AUTOMATIC_DELIVERY', 'OPPORTUNITY', 'SEARCH', 'SMART_MATCH', 'UNKNOWN');

create type leadproof.fee_status as enum (
  'CHARGED', 'FREE', 'VOID');

create type leadproof.actor_party as enum (
  'PRO', 'CUSTOMER', 'MARKETPLACE');

-- THIS_PRO vs ANY_PRO — the 72h rule is project-wide (CONTRACT.md §3d).
create type leadproof.pro_scope as enum (
  'THIS_PRO', 'ANY_PRO');

create type leadproof.contact_channel as enum (
  'PHONE', 'SMS', 'MESSENGER', 'EMAIL');

create type leadproof.contact_event_type as enum (
  'OUTBOUND_CALL_ATTEMPT',
  'OUTBOUND_MESSAGE',
  'INBOUND_CALL',
  'INBOUND_MESSAGE',
  'CALL_ANSWERED_BY_CUSTOMER');

create type leadproof.contact_disposition as enum (
  'INVALID_NUMBER', 'DISCONNECTED', 'SIT_TONE', 'NO_ANSWER', 'VOICEMAIL', 'ANSWERED', 'RELAY_FAILURE');

create type leadproof.setting_type as enum (
  'ENABLED_ZIPS',
  'ENABLED_SERVICES',
  'LEAD_FLOW_PAUSED',
  'CALENDAR_BLOCKED',
  'TRAVEL_AREA',
  'ACCOUNT_STANDING',
  'SUBSCRIPTION_PLAN');

create type leadproof.transaction_direction as enum (
  'DEBIT', 'CREDIT');

create type leadproof.extraction_method as enum (
  'MARKETPLACE_EXPORT', 'CARRIER_RECORD', 'OPERATOR_SELECTION', 'LEADPROOF_CAPTURE');

create type leadproof.evidence_role as enum (
  'PRIMARY', 'CORROBORATING', 'CONTRADICTING');

create type leadproof.policy_version_status as enum (
  'DRAFT', 'ACTIVE', 'SUPERSEDED', 'WITHDRAWN');

create type leadproof.policy_source_role as enum (
  'PRIMARY', 'CORROBORATING', 'CONFLICTING');

create type leadproof.artifact_kind as enum (
  'BILLING_EXPORT',
  'LEAD_EXPORT',
  'SETTINGS_SNAPSHOT',
  'MESSAGE_THREAD',
  'CALL_RECORD',
  'CARRIER_LOOKUP',
  'POLICY_CAPTURE',
  'COMPETITION_INSIGHTS',
  'MARKETPLACE_NOTICE',
  'OPERATOR_SELECTION');

create type leadproof.ingest_kind as enum (
  'BILLING', 'LEADS', 'SETTINGS', 'MESSAGES', 'TELEPHONY', 'PROJECT_RESPONSE_STATUS', 'POLICY');

create type leadproof.ingest_status as enum (
  'PENDING', 'RUNNING', 'COMPLETED', 'COMPLETED_WITH_ERRORS', 'FAILED');

create type leadproof.ingest_row_status as enum (
  'ACCEPTED', 'REJECTED', 'SKIPPED');

-- NON_SYNTHETIC_INPUT is the row-level rejection code required by CONTRACT.md §0.3.
create type leadproof.ingest_error_code as enum (
  'NON_SYNTHETIC_INPUT',
  'SCHEMA_MISMATCH',
  'UNKNOWN_ENUM_MEMBER',
  'DUPLICATE_EXTERNAL_ID',
  'MISSING_REQUIRED_FIELD',
  'CURRENCY_MISMATCH');

create type leadproof.match_basis as enum (
  'EXTERNAL_ID', 'AMOUNT_AND_TIME', 'PROJECT_AND_TIME', 'OPERATOR_SELECTION');

create type leadproof.match_decision_result as enum (
  'CONFIRMED', 'REJECTED');

create type leadproof.duplicate_result as enum (
  'QUALIFIES', 'FAILS', 'UNPROVEN');

create type leadproof.coverage_gap_reason as enum (
  'NOT_CONNECTED',
  'CONNECTOR_ERROR',
  'STREAM_UNSUPPORTED',
  'RETENTION_LIMIT',
  'AWAITING_FIRST_SNAPSHOT',
  'NO_GAP');

create type leadproof.case_event_type as enum (
  'CASE_OPENED',
  'EVALUATION_RECORDED',
  'DRAFT_CREATED',
  'RECORDED_AS_SUBMITTED',
  'MARKETPLACE_RESPONSE_RECORDED',
  'OVERRIDE_RECORDED',
  'NOTE_RECORDED',
  'CASE_RESOLVED',
  'CASE_SUPPRESSED');

create type leadproof.review_event_type as enum (
  'REFUND_APPROVED',
  'REFUND_DENIED',
  'PARTIAL_APPROVAL',
  'AWAITING_RESPONSE',
  'ESCALATED_TO_T_AND_S',
  'NO_RESPONSE_RECORDED');

create type leadproof.submission_channel as enum (
  'MARKETPLACE_FORM', 'MARKETPLACE_CHAT', 'EMAIL', 'PHONE', 'IN_APP');

create type leadproof.task_status as enum (
  'OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED');

create type leadproof.cashout_status as enum (
  'REQUESTED', 'RECORDED_AS_PAID', 'DENIED', 'EXPIRED');

create type leadproof.audit_action as enum (
  'INSERT', 'UPDATE', 'DELETE', 'READ', 'AUTHORIZE_DENIED', 'RPC_INVOKED');

create type leadproof.entity_type as enum (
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
  'INGEST_BATCH');
