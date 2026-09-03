/**
 * LEADPROOF — DIRECTNESS REGISTRY
 *
 * OWNER: Agent 6 (evidence / provenance / coverage).
 *
 * `directness` is DIRECT when the fact STATES the predicate's subject, and DERIVED when the
 * predicate's subject is inferred from it. That is a relationship, not a property of the artifact:
 * one `enabled_zips` observation is DIRECT for `ZIP_SET_COVERS_ANCHOR` and DERIVED for
 * `CHANGE_MATERIAL_TO_PREFERENCES`, which only reasons about it.
 *
 * Agents 3 and 4 may override per call via `AssessEvidenceOptions.direct_fact_types`; this table
 * is the shared default so the same fact does not get classified two ways by two evaluators.
 * A `fact_type` that equals the predicate code (case-insensitively) is also treated as DIRECT,
 * so an evaluator using its own naming still degrades to DERIVED rather than to a wrong answer.
 */

import type { PredicateCode } from '@/contracts/enums';

export const PREDICATE_DIRECT_FACT_TYPES: Record<PredicateCode, readonly string[]> = {
  // shared contact / phone
  LEAD_PHONE_KNOWN: ['lead_phone'],
  CALL_ATTEMPTED_TO_LEAD_PHONE: ['call_attempt'],
  CARRIER_INVALID_RESULT: ['carrier_disposition'],
  WRONG_OWNER_STATEMENT: ['counterparty_statement'],
  RELAY_FAILURE_EXCLUDED: ['carrier_disposition', 'relay_status'],
  // angi location / service
  PROJECT_ZIP_KNOWN: ['project_zip'],
  ZIP_SET_COVERS_ANCHOR: ['enabled_zips'],
  PROJECT_ZIP_NOT_IN_SET: ['enabled_zips', 'project_zip'],
  LEAD_SERVICE_IDS_KNOWN: ['lead_service_ids'],
  TAXONOMY_VERSION_KNOWN: ['taxonomy_version'],
  ENABLED_SERVICES_COVER_ANCHOR: ['enabled_services'],
  LEAD_SERVICE_NOT_IN_ENABLED_SET: ['enabled_services', 'lead_service_ids'],
  // duplicates
  COMPARATOR_FEE_IDENTIFIED: ['lead_fee'],
  SAME_CUSTOMER_IDENTITY: ['customer_identity'],
  SAME_LEAD_OR_HOMEOWNER: ['customer_identity', 'lead_identity'],
  JOB_FIELDS_IDENTICAL: ['job_fields'],
  DUPLICATE_INTERVAL_WITHIN_45D: ['lead_delivered_at'],
  // angi pause
  PAUSE_INTERVAL_KNOWN: ['lead_flow_paused'],
  LEAD_DELIVERED_DURING_PAUSE: ['lead_flow_paused', 'lead_delivered_at'],
  LEAD_AUTOMATICALLY_DELIVERED: ['lead_source_type'],
  // thumbtack numbers auto-refund
  LEAD_HAS_TT_NUMBER: ['lead_marketplace_number'],
  PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS: ['lead_accepted_at'],
  PRO_RESPONDED_WITHIN_4_BUSINESS_HOURS: ['pro_message'],
  NO_PERSONAL_CONTACT_SHARED: ['pro_message', 'own_message_thread'],
  NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H: ['competition_insights'],
  // thumbtack job changed
  ORIGINAL_FIELD_VALUES_KNOWN: ['job_fields'],
  CHANGED_FIELD_VALUES_KNOWN: ['job_fields'],
  CHANGE_AUTHORED_BY_CUSTOMER: ['job_field_change'],
  CHANGE_OCCURRED_AFTER_PURCHASE: ['job_field_change'],
  CHANGE_MATERIAL_TO_PREFERENCES: ['job_field_change'],
  // thumbtack opportunities decline
  SOURCE_CHANNEL_IS_OPPORTUNITY: ['lead_source_type'],
  ORDERED_THREAD_COMPLETE: ['message_thread'],
  FIRST_CUSTOMER_MESSAGE_IS_DECLINE: ['customer_message'],
  // thumbtack calendar
  REQUESTED_DATE_SPECIFIC: ['requested_date'],
  REQUESTED_DATE_NOT_FLEXIBLE: ['requested_date'],
  CALENDAR_BLOCK_COVERS_ANCHOR: ['calendar_blocked'],
  UNLISTED_REASON_DOCUMENTED: ['documented_anomaly', 'marketplace_billing_anomaly'],
  // t&s
  VIOLATING_CONTENT_IDENTIFIED: ['customer_message'],
  TOS_CLAUSE_CITED: ['policy_clause'],
  // marketplace-issued automatic facts
  MARKETPLACE_FLAGGED_TRUST_AND_SAFETY: ['marketplace_ts_flag'],
  MARKETPLACE_RECORDED_SMART_MATCH_DECLINE: ['marketplace_smart_match_decline'],
  // refusal
  REASON_EXPLICITLY_INELIGIBLE: ['policy_clause'],
};

export function directFactTypesFor(code: PredicateCode): readonly string[] {
  return PREDICATE_DIRECT_FACT_TYPES[code];
}
