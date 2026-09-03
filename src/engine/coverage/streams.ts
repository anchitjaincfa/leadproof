/**
 * LEADPROOF — PREDICATE -> COVERAGE STREAM MAP
 *
 * OWNER: Agent 6 (evidence / provenance / coverage).
 *
 * Which observation stream must have watched, in order for a predicate to be answerable at all.
 * `null` means the predicate is answered from POLICY DATA rather than from an account stream
 * (`TOS_CLAUSE_CITED`, `REASON_EXPLICITLY_INELIGIBLE`), so no coverage interval gates it.
 *
 * Exhaustive by construction: `Record<PredicateCode, …>` fails to compile if Agent 1 adds a
 * predicate code and nobody assigns it a stream. That is deliberate.
 */

import type { CoverageStream, PredicateCode } from '@/contracts/enums';

export const PREDICATE_STREAM: Record<PredicateCode, CoverageStream | null> = {
  // shared contact / phone
  LEAD_PHONE_KNOWN: 'LEADS',
  CALL_ATTEMPTED_TO_LEAD_PHONE: 'TELEPHONY',
  CARRIER_INVALID_RESULT: 'TELEPHONY',
  WRONG_OWNER_STATEMENT: 'OWN_MESSAGES',
  RELAY_FAILURE_EXCLUDED: 'TELEPHONY',
  // angi location / service
  PROJECT_ZIP_KNOWN: 'LEADS',
  ZIP_SET_COVERS_ANCHOR: 'SETTINGS',
  PROJECT_ZIP_NOT_IN_SET: 'SETTINGS',
  LEAD_SERVICE_IDS_KNOWN: 'LEADS',
  TAXONOMY_VERSION_KNOWN: 'SETTINGS',
  ENABLED_SERVICES_COVER_ANCHOR: 'SETTINGS',
  LEAD_SERVICE_NOT_IN_ENABLED_SET: 'SETTINGS',
  // duplicates
  COMPARATOR_FEE_IDENTIFIED: 'BILLING',
  SAME_CUSTOMER_IDENTITY: 'LEADS',
  SAME_LEAD_OR_HOMEOWNER: 'LEADS',
  JOB_FIELDS_IDENTICAL: 'LEADS',
  DUPLICATE_INTERVAL_WITHIN_45D: 'LEADS',
  // angi pause
  PAUSE_INTERVAL_KNOWN: 'SETTINGS',
  LEAD_DELIVERED_DURING_PAUSE: 'SETTINGS',
  LEAD_AUTOMATICALLY_DELIVERED: 'LEADS',
  // thumbtack numbers auto-refund
  LEAD_HAS_TT_NUMBER: 'LEADS',
  PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS: 'LEADS',
  PRO_RESPONDED_WITHIN_4_BUSINESS_HOURS: 'OWN_MESSAGES',
  NO_PERSONAL_CONTACT_SHARED: 'OWN_MESSAGES',
  // P0/D9: this pro's own empty thread can never prove a project-wide absence.
  NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H: 'PROJECT_RESPONSE_STATUS',
  // thumbtack job changed
  ORIGINAL_FIELD_VALUES_KNOWN: 'LEADS',
  CHANGED_FIELD_VALUES_KNOWN: 'LEADS',
  CHANGE_AUTHORED_BY_CUSTOMER: 'LEADS',
  CHANGE_OCCURRED_AFTER_PURCHASE: 'LEADS',
  CHANGE_MATERIAL_TO_PREFERENCES: 'SETTINGS',
  // thumbtack opportunities decline
  SOURCE_CHANNEL_IS_OPPORTUNITY: 'LEADS',
  ORDERED_THREAD_COMPLETE: 'OWN_MESSAGES',
  FIRST_CUSTOMER_MESSAGE_IS_DECLINE: 'OWN_MESSAGES',
  // thumbtack calendar
  REQUESTED_DATE_SPECIFIC: 'LEADS',
  REQUESTED_DATE_NOT_FLEXIBLE: 'LEADS',
  CALENDAR_BLOCK_COVERS_ANCHOR: 'SETTINGS',
  // Applicability switch, not a stream observation: it asks whether the operator documented
  // an anomaly at all, never whether a stream was completely observed. Hence null.
  UNLISTED_REASON_DOCUMENTED: null,
  // t&s
  VIOLATING_CONTENT_IDENTIFIED: 'OWN_MESSAGES',
  TOS_CLAUSE_CITED: null,
  // marketplace-issued automatic facts
  MARKETPLACE_FLAGGED_TRUST_AND_SAFETY: 'LEADS',
  MARKETPLACE_RECORDED_SMART_MATCH_DECLINE: 'LEADS',
  // refusal
  REASON_EXPLICITLY_INELIGIBLE: null,
};

export function streamForPredicate(code: PredicateCode): CoverageStream | null {
  return PREDICATE_STREAM[code];
}
