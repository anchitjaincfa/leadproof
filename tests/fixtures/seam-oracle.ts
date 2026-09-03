/**
 * LEADPROOF — THE SEAM ORACLE (CONTRACT.md §7 "First hour")
 *
 * OWNER: Agent 1 (contracts / integration) ONLY. Every other agent CODES AGAINST this file and
 * must not edit it — if your reading of CONTRACT.md disagrees with a value here, raise it with
 * Agent 1 rather than changing the oracle to match your implementation. That is the whole point.
 *
 * ONE complete, executable golden fixture: the Thumbtack Numbers 72-hour case (fixture T1a).
 * A $80 Thumbtack lead on a project the customer submitted 24 hours ago. The pro accepted in
 * 30 minutes and replied in 45 minutes, shared no personal contact details, and the customer has
 * said nothing. The 72-hour auto-refund window is STILL OPEN, so the honest answer is not
 * "supported" — it is "wait, and here is exactly what is still unproven".
 *
 * Every instant below is derived from SEED_ANCHOR, so this fixture means the same thing forever.
 *
 * TWO expectation vectors are exported:
 *   - BASELINE — what evaluate() produces with EMPTY_RULESET, i.e. TODAY, before Agents 3 and 4
 *     land. Green immediately. It still proves the refusal grounds, the shape and the invariants.
 *   - TARGET   — what evaluate() MUST produce once the Thumbtack rule set is registered. This is
 *     the normative oracle for Agent 3.
 */

import type { GoldenFixture, ExpectedOutputVector } from './schema';
import type {
  ContactEventInput,
  CoverageInterval,
  EvaluationInput,
  EvidenceFact,
  Instant,
} from '@/contracts/evaluation';
import { DEMO_TENANT, MARKETPLACE_ACCOUNTS, PERSONAS, SERVICE_TASKS } from '@/contracts/personas';
import { REFUSAL_POLICY_VERSION_CODE } from '@/engine/evaluate';
import { SEED_ANCHOR, addDays, addHours, addMinutes } from '@/engine/clock';

/**
 * The policy version code Agent 3's Thumbtack pack actually publishes for this anchor window.
 *
 * PENDING RENAME — the coordinator has ratified SCREAMING_SNAKE version codes (Agent 4 ships
 * `ANGI_LEAD_CREDIT_2026_08`) precisely because `assertSynthetic`'s structural allowlist is
 * `^[A-Z][A-Z0-9_]*$`, and a dotted/dashed code passes review then fails the `synthetic-only`
 * suite the moment a version code travels inside an API payload. The pack has since been
 * in that allowlist. This constant tracks what Agent 3 emits TODAY so the seam stays green and
 * visible; it changes to the SCREAMING_SNAKE form the moment Agent 3 renames.
 */
export const TT_POLICY_VERSION_CODE = 'TT_LEAD_REFUND_2026_09';

const CUSTOMER = PERSONAS[0]!;

// --- the timeline, all relative to the seed anchor -----------------------------------------
export const SEAM_CLOCK_AT: Instant = SEED_ANCHOR;
/** The customer submitted the request 24h ago; the 72h window therefore has 48h left. */
export const REQUEST_SUBMITTED_AT: Instant = addHours(SEED_ANCHOR, -24);
export const LEAD_DELIVERED_AT: Instant = REQUEST_SUBMITTED_AT;
export const LEAD_ACCEPTED_AT: Instant = addMinutes(LEAD_DELIVERED_AT, 30);
export const PRO_RESPONDED_AT: Instant = addMinutes(LEAD_DELIVERED_AT, 45);
export const FEE_INCURRED_AT: Instant = LEAD_DELIVERED_AT;
export const ACCOUNT_CONNECTED_AT: Instant = addDays(SEED_ANCHOR, -120);
/** CONTRACT.md §2 — a reply AT or before +72h defeats the refund. */
export const AUTO_REFUND_DEADLINE_AT: Instant = addHours(REQUEST_SUBMITTED_AT, 72);
/** CONTRACT.md §3c — Thumbtack filing window is `now <= fee_incurred_at + 45d`. */
export const FILING_DEADLINE_AT: Instant = addDays(FEE_INCURRED_AT, 45);

const COVERAGE: readonly CoverageInterval[] = [
  {
    marketplace_account_id: MARKETPLACE_ACCOUNTS.THUMBTACK.marketplace_account_id,
    stream: 'BILLING',
    starts_at: ACCOUNT_CONNECTED_AT,
    ends_at: null,
    status: 'COMPLETE',
    gap_reason: null,
  },
  {
    marketplace_account_id: MARKETPLACE_ACCOUNTS.THUMBTACK.marketplace_account_id,
    stream: 'LEADS',
    starts_at: ACCOUNT_CONNECTED_AT,
    ends_at: null,
    status: 'COMPLETE',
    gap_reason: null,
  },
  {
    // Complete OWN_MESSAGES is what lets NO_PERSONAL_CONTACT_SHARED (a negative predicate) PASS.
    marketplace_account_id: MARKETPLACE_ACCOUNTS.THUMBTACK.marketplace_account_id,
    stream: 'OWN_MESSAGES',
    starts_at: ACCOUNT_CONNECTED_AT,
    ends_at: null,
    status: 'COMPLETE',
    gap_reason: null,
  },
  {
    // Present and complete, and STILL not enough: the project-wide reply predicate needs a
    // competition_insights capture at or after the 72h deadline, which cannot exist yet.
    marketplace_account_id: MARKETPLACE_ACCOUNTS.THUMBTACK.marketplace_account_id,
    stream: 'PROJECT_RESPONSE_STATUS',
    starts_at: ACCOUNT_CONNECTED_AT,
    ends_at: null,
    status: 'COMPLETE',
    gap_reason: null,
  },
  // TELEPHONY is deliberately absent: no call records, so CALL_ATTEMPTED_TO_LEAD_PHONE is
  // UNPROVEN rather than FAIL. Absence of evidence is never a refusal (CONTRACT.md §4c).
];

const FACTS: readonly EvidenceFact[] = [
  {
    fact_id: 'fact-tt-0001',
    artifact_id: 'art-tt-0001',
    fact_type: 'LEAD_DELIVERY_RECORD',
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    source_locator: 'MARKETPLACE_EXPORT_ROW_1',
    event_at: LEAD_DELIVERED_AT,
    valid_from: null,
    valid_to: null,
    captured_at: SEED_ANCHOR,
    extraction_method: 'MARKETPLACE_EXPORT',
    extractor_version: 'EXTRACTOR_V1',
    raw_value: { has_marketplace_number: true },
    normalized_value: { has_marketplace_number: true },
    supersedes_fact_id: null,
  },
  {
    fact_id: 'fact-tt-0002',
    artifact_id: 'art-tt-0002',
    fact_type: 'PRO_OUTBOUND_MESSAGE',
    issuer: 'PRO',
    custodian: 'MARKETPLACE',
    source_locator: 'MARKETPLACE_EXPORT_ROW_2',
    event_at: PRO_RESPONDED_AT,
    valid_from: null,
    valid_to: null,
    captured_at: SEED_ANCHOR,
    extraction_method: 'MARKETPLACE_EXPORT',
    extractor_version: 'EXTRACTOR_V1',
    raw_value: { contains_pro_personal_contact: false },
    normalized_value: { contains_pro_personal_contact: false },
    supersedes_fact_id: null,
  },
];

const CONTACT_EVENTS: readonly ContactEventInput[] = [
  {
    contact_event_id: 'evt-tt-0001',
    customer_project_id: 'proj-tt-0001',
    lead_id: 'lead-tt-0001',
    fact_id: 'fact-tt-0002',
    actor_party: 'PRO',
    pro_scope: 'THIS_PRO',
    channel: 'MESSENGER',
    event_type: 'OUTBOUND_MESSAGE',
    occurred_at: PRO_RESPONDED_AT,
    disposition: null,
    contains_pro_personal_contact: false,
  },
];

/** The input every agent drives through the public evaluator. 100% registry-sourced. */
export const TT_NUMBERS_72H_INPUT: EvaluationInput = {
  tenant_id: DEMO_TENANT.tenant_id,
  claim_case_id: 'case-tt-0001',
  account: {
    marketplace_account_id: MARKETPLACE_ACCOUNTS.THUMBTACK.marketplace_account_id,
    marketplace: 'THUMBTACK',
    iana_timezone: MARKETPLACE_ACCOUNTS.THUMBTACK.iana_timezone,
    connected_at: ACCOUNT_CONNECTED_AT,
    disconnected_at: null,
    subscription_plan: 'PAY_PER_LEAD',
  },
  fee: {
    lead_fee_id: 'fee-tt-0001',
    external_fee_id: 'TT-FEE-000001',
    lead_id: 'lead-tt-0001',
    fee_incurred_at: FEE_INCURRED_AT,
    amount: { amount_minor: 8000, currency: 'USD' },
    fee_status: 'CHARGED',
  },
  lead: {
    lead_id: 'lead-tt-0001',
    external_lead_id: 'TT-LEAD-000001',
    customer_project_id: 'proj-tt-0001',
    source_type: 'OPPORTUNITY',
    lead_delivered_at: LEAD_DELIVERED_AT,
    lead_accepted_at: LEAD_ACCEPTED_AT,
    has_marketplace_number: true,
  },
  project: {
    customer_project_id: 'proj-tt-0001',
    external_project_id: 'TT-PROJ-000001',
    customer_request_submitted_at: REQUEST_SUBMITTED_AT,
    project_timezone: MARKETPLACE_ACCOUNTS.THUMBTACK.iana_timezone,
  },
  match_state: 'CONFIRMED',
  funding: [
    {
      fee_funding_allocation_id: 'alloc-tt-0001',
      lead_fee_id: 'fee-tt-0001',
      funding_kind: 'CARD',
      amount: { amount_minor: 8000, currency: 'USD' },
      created_at: FEE_INCURRED_AT,
    },
  ],
  contact_events: CONTACT_EVENTS,
  settings: [],
  facts: FACTS,
  coverage: COVERAGE,
  transactions: [],
  comparator_fees: [],
  comparator_leads: [],
  claim_staged_at: null,
  claim_submitted_at: null,
  prior_submission_count: 0,
};

// ---------------------------------------------------------------------------
// BASELINE — evaluate() with EMPTY_RULESET, i.e. before Agents 3 and 4 land.
// ---------------------------------------------------------------------------

/**
 * With no policy pack the engine knows nothing, and says so: an UNPROVEN filing window, no gates,
 * no marketplace grounds — and the five refusal grounds, which are appended on EVERY fee whatever
 * the marketplace, because naming the refusal is the product's whole point (CONTRACT.md §4a).
 */
export const TT_NUMBERS_72H_BASELINE_EXPECT: ExpectedOutputVector = {
  filing_window_state: 'UNPROVEN',
  filing_window_deadline_at: null,
  filing_window_days_late: null,
  match_state: 'CONFIRMED',
  prerequisite_results: {},
  ground_results: {
    CUSTOMER_UNRESPONSIVE: 'FAILED',
    HIRED_ANOTHER_PRO: 'FAILED',
    DECIDED_NOT_TO_PROCEED: 'FAILED',
    COMPARING_QUOTES: 'FAILED',
    LOST_THE_BID: 'FAILED',
  },
  predicate_results: {
    CUSTOMER_UNRESPONSIVE: { REASON_EXPLICITLY_INELIGIBLE: 'PASS' },
    HIRED_ANOTHER_PRO: { REASON_EXPLICITLY_INELIGIBLE: 'PASS' },
    DECIDED_NOT_TO_PROCEED: { REASON_EXPLICITLY_INELIGIBLE: 'PASS' },
    COMPARING_QUOTES: { REASON_EXPLICITLY_INELIGIBLE: 'PASS' },
    LOST_THE_BID: { REASON_EXPLICITLY_INELIGIBLE: 'PASS' },
  },
  missing_predicate_codes: {},
  recommended_actions: [],
  submission_ready: false,
  submission_ready_ground_code: null,
  policy_version_codes: [REFUSAL_POLICY_VERSION_CODE],
};

export const TT_NUMBERS_72H_BASELINE: GoldenFixture = {
  id: 'SEAM-T1a-BASELINE',
  title: 'Thumbtack Numbers, 72h window open — with no policy pack loaded',
  description:
    'Proves the orchestration seam alone: refusal grounds on every fee, an UNPROVEN filing window, '
    + 'no staging, a deterministic output hash. Green before Agents 3 and 4 land.',
  input: TT_NUMBERS_72H_INPUT,
  clock_at: SEAM_CLOCK_AT,
  expect: TT_NUMBERS_72H_BASELINE_EXPECT,
};

// ---------------------------------------------------------------------------
// TARGET — normative for Agent 3 (Thumbtack).
// ---------------------------------------------------------------------------

/**
 * NORMATIVE FOR AGENT 3. Reading, ground by ground:
 *
 *  - grounds() returns ONE draft for EVERY Thumbtack ground on every fee. Grounds are evaluated
 *    independently so no information is lost (CONTRACT.md §4a).
 *  - Absence of evidence is UNPROVEN, never FAIL. Only contradicted predicates FAIL.
 *  - TT_NUMBERS_UNRESPONSIVE is UNPROVEN, not SUPPORTED: NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H
 *    may only PASS on a project-keyed competition_insights fact captured AT OR AFTER the 72h
 *    deadline (P0/D9). At clock = +24h no such capture can exist. This pro's own empty thread is
 *    never proof.
 *  - TT_FIRST_CONTACT_NO_THANKS is UNPROVEN, not FAILED: the thread is complete, but a thread with
 *    zero customer messages leaves nothing to classify as a decline. The contract refuses on
 *    contradiction, never on absence.
 *  - TT_INVALID_PHONE is UNPROVEN, not FAILED: there is no TELEPHONY coverage, so we cannot say
 *    whether a call was attempted.
 *  - missing_predicate_codes names every mandatory predicate the rule set could not prove, in the
 *    ground's own declaration order. It is the GROUND-level view of what is missing; the
 *    ACTION-level view is recommended_actions[].blocked_by_predicate_codes (sorted).
 *  - The action list is plural and ranked: the automatic lane OUTRANKS but never suppresses.
 *    WAIT_AUTO_REFUND is first because the window is still open; no COLLECT_EVIDENCE is emitted
 *    for that ground, because waiting IS the action.
 */
export const TT_NUMBERS_72H_TARGET_EXPECT: ExpectedOutputVector = {
  filing_window_state: 'OPEN',
  filing_window_deadline_at: FILING_DEADLINE_AT,
  filing_window_days_late: null,
  match_state: 'CONFIRMED',
  prerequisite_results: {
    TT_FILING_WINDOW: 'PASS',
    TT_FEE_IS_CHARGED: 'PASS',
    TT_NOT_ALREADY_REFUNDED: 'PASS',
  },
  ground_results: {
    TT_NUMBERS_UNRESPONSIVE: 'UNPROVEN',
    TT_TS_FLAGGED: 'UNPROVEN',
    TT_DECLINED_SMART_MATCH: 'UNPROVEN',
    TT_JOB_CHANGED: 'UNPROVEN',
    TT_FIRST_CONTACT_NO_THANKS: 'UNPROVEN',
    TT_CALENDAR_UNAVAILABLE: 'UNPROVEN',
    TT_INVALID_PHONE: 'UNPROVEN',
    TT_DUPLICATE: 'UNPROVEN',
    TT_TOS_VIOLATION: 'UNPROVEN',
    CUSTOMER_UNRESPONSIVE: 'FAILED',
    HIRED_ANOTHER_PRO: 'FAILED',
    DECIDED_NOT_TO_PROCEED: 'FAILED',
    COMPARING_QUOTES: 'FAILED',
    LOST_THE_BID: 'FAILED',
  },
  predicate_results: {
    TT_NUMBERS_UNRESPONSIVE: {
      LEAD_HAS_TT_NUMBER: 'PASS',
      PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS: 'PASS',
      PRO_RESPONDED_WITHIN_4_BUSINESS_HOURS: 'PASS',
      NO_PERSONAL_CONTACT_SHARED: 'PASS',
      NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H: 'UNPROVEN',
    },
    TT_TS_FLAGGED: { MARKETPLACE_FLAGGED_TRUST_AND_SAFETY: 'UNPROVEN' },
    TT_DECLINED_SMART_MATCH: { MARKETPLACE_RECORDED_SMART_MATCH_DECLINE: 'UNPROVEN' },
    TT_JOB_CHANGED: {
      ORIGINAL_FIELD_VALUES_KNOWN: 'UNPROVEN',
      CHANGED_FIELD_VALUES_KNOWN: 'UNPROVEN',
      CHANGE_AUTHORED_BY_CUSTOMER: 'UNPROVEN',
      CHANGE_OCCURRED_AFTER_PURCHASE: 'UNPROVEN',
      CHANGE_MATERIAL_TO_PREFERENCES: 'UNPROVEN',
    },
    TT_FIRST_CONTACT_NO_THANKS: {
      SOURCE_CHANNEL_IS_OPPORTUNITY: 'PASS',
      ORDERED_THREAD_COMPLETE: 'PASS',
      // A complete thread with zero customer messages leaves nothing to classify as a decline.
      // UNPROVEN, not FAIL: the contract refuses on contradiction, never on absence.
      FIRST_CUSTOMER_MESSAGE_IS_DECLINE: 'UNPROVEN',
    },
    TT_CALENDAR_UNAVAILABLE: {
      REQUESTED_DATE_SPECIFIC: 'UNPROVEN',
      REQUESTED_DATE_NOT_FLEXIBLE: 'UNPROVEN',
      CALENDAR_BLOCK_COVERS_ANCHOR: 'UNPROVEN',
    },
    TT_INVALID_PHONE: {
      // No phone fact and no call attempt is in this input, so the customer's number is not
      // known to us. EvaluationInput carries no phone field: a persona in the registry is not
      // evidence until a fact puts it in the record.
      LEAD_PHONE_KNOWN: 'UNPROVEN',
      CALL_ATTEMPTED_TO_LEAD_PHONE: 'UNPROVEN',
      CARRIER_INVALID_RESULT: 'UNPROVEN',
      WRONG_OWNER_STATEMENT: 'UNPROVEN',
      // Vacuously excluded: there are no call attempts, so none of them was a relay failure.
      RELAY_FAILURE_EXCLUDED: 'PASS',
    },
    TT_DUPLICATE: {
      COMPARATOR_FEE_IDENTIFIED: 'UNPROVEN',
      SAME_CUSTOMER_IDENTITY: 'UNPROVEN',
      JOB_FIELDS_IDENTICAL: 'UNPROVEN',
      DUPLICATE_INTERVAL_WITHIN_45D: 'UNPROVEN',
    },
    TT_TOS_VIOLATION: {
      VIOLATING_CONTENT_IDENTIFIED: 'UNPROVEN',
      TOS_CLAUSE_CITED: 'UNPROVEN',
    },
    CUSTOMER_UNRESPONSIVE: { REASON_EXPLICITLY_INELIGIBLE: 'PASS' },
    HIRED_ANOTHER_PRO: { REASON_EXPLICITLY_INELIGIBLE: 'PASS' },
    DECIDED_NOT_TO_PROCEED: { REASON_EXPLICITLY_INELIGIBLE: 'PASS' },
    COMPARING_QUOTES: { REASON_EXPLICITLY_INELIGIBLE: 'PASS' },
    LOST_THE_BID: { REASON_EXPLICITLY_INELIGIBLE: 'PASS' },
  },
  missing_predicate_codes: {
    TT_NUMBERS_UNRESPONSIVE: ['NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H'],
    TT_TS_FLAGGED: ['MARKETPLACE_FLAGGED_TRUST_AND_SAFETY'],
    TT_DECLINED_SMART_MATCH: ['MARKETPLACE_RECORDED_SMART_MATCH_DECLINE'],
    TT_JOB_CHANGED: [
      'ORIGINAL_FIELD_VALUES_KNOWN',
      'CHANGED_FIELD_VALUES_KNOWN',
      'CHANGE_AUTHORED_BY_CUSTOMER',
      'CHANGE_OCCURRED_AFTER_PURCHASE',
      'CHANGE_MATERIAL_TO_PREFERENCES',
    ],
    TT_FIRST_CONTACT_NO_THANKS: ['FIRST_CUSTOMER_MESSAGE_IS_DECLINE'],
    TT_CALENDAR_UNAVAILABLE: [
      'REQUESTED_DATE_SPECIFIC',
      'REQUESTED_DATE_NOT_FLEXIBLE',
      'CALENDAR_BLOCK_COVERS_ANCHOR',
    ],
    TT_INVALID_PHONE: [
      'LEAD_PHONE_KNOWN',
      'CALL_ATTEMPTED_TO_LEAD_PHONE',
      'CARRIER_INVALID_RESULT',
      'WRONG_OWNER_STATEMENT',
    ],
    TT_DUPLICATE: [
      'COMPARATOR_FEE_IDENTIFIED',
      'SAME_CUSTOMER_IDENTITY',
      'JOB_FIELDS_IDENTICAL',
      'DUPLICATE_INTERVAL_WITHIN_45D',
    ],
    TT_TOS_VIOLATION: ['VIOLATING_CONTENT_IDENTIFIED', 'TOS_CLAUSE_CITED'],
  },
  recommended_actions: [
    {
      action_code: 'WAIT_AUTO_REFUND',
      ground_code: 'TT_NUMBERS_UNRESPONSIVE',
      blocked_by_predicate_codes: [],
      due_at: AUTO_REFUND_DEADLINE_AT,
    },
    { action_code: 'COLLECT_EVIDENCE', ground_code: 'TT_CALENDAR_UNAVAILABLE' },
    { action_code: 'COLLECT_EVIDENCE', ground_code: 'TT_DECLINED_SMART_MATCH' },
    { action_code: 'COLLECT_EVIDENCE', ground_code: 'TT_DUPLICATE' },
    { action_code: 'COLLECT_EVIDENCE', ground_code: 'TT_FIRST_CONTACT_NO_THANKS' },
    { action_code: 'COLLECT_EVIDENCE', ground_code: 'TT_INVALID_PHONE' },
    { action_code: 'COLLECT_EVIDENCE', ground_code: 'TT_JOB_CHANGED' },
    { action_code: 'COLLECT_EVIDENCE', ground_code: 'TT_TOS_VIOLATION' },
    { action_code: 'COLLECT_EVIDENCE', ground_code: 'TT_TS_FLAGGED' },
  ],
  submission_ready: false,
  submission_ready_ground_code: null,
  policy_version_codes: [REFUSAL_POLICY_VERSION_CODE, TT_POLICY_VERSION_CODE],
};

export const TT_NUMBERS_72H_TARGET: GoldenFixture = {
  id: 'SEAM-T1a-TARGET',
  title: 'Thumbtack Numbers, 72h window open (CONTRACT.md §6 fixture T1a)',
  description:
    'Customer requested 24h ago; pro accepted in 30m and replied in 45m with no personal contact '
    + 'shared. The 72h window is still open, so the answer is WAIT_AUTO_REFUND plus an honest list '
    + 'of what is still unproven — never a claim of entitlement.',
  input: TT_NUMBERS_72H_INPUT,
  clock_at: SEAM_CLOCK_AT,
  expect: TT_NUMBERS_72H_TARGET_EXPECT,
};

/** Only the customer's identity is used; exported so other fixtures reuse the same persona. */
export const SEAM_CUSTOMER = CUSTOMER;
export const SEAM_SERVICE_TASK = SERVICE_TASKS.ROOF_REPAIR;
