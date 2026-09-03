/**
 * LEADPROOF — recorded Angi evaluation runs (Agent 8).
 * Engine output carried verbatim. No result on this page is derived by the UI.
 */

import type { CaseRecord, MarketplaceAccountInput } from '../view-model';
import { CLOCK, ev, factsFor, ground, gate, na, POLICY_ANGI, pred, refusals, usd, ZERO } from './build';
import { action, mkRun } from './mk';

export const ANGI_ACCOUNT: MarketplaceAccountInput = {
  marketplace_account_id: 'acct-angi-0001',
  marketplace: 'ANGI',
  iana_timezone: 'America/New_York',
  connected_at: '2026-06-14T00:00:00.000Z',
  disconnected_at: null,
  subscription_plan: 'PAY_PER_LEAD',
};

// ===========================================================================
// case-a-0001 — invalid contact, SUPPORTED and submission-ready
// ===========================================================================

const A1_DELIVERED = '2026-08-19T13:20:00.000Z';
const A1_FEE_AT = '2026-08-19T13:20:31.000Z';

const caseA1: CaseRecord = {
  claim_case_id: 'case-a-0001',
  workflow_state: 'STAGED',
  suppression_state: 'ACTIVE',
  marketplace: 'ANGI',
  account: ANGI_ACCOUNT,
  fee: {
    lead_fee_id: 'fee-a-0001',
    external_fee_id: 'ANGI-FEE-4471',
    lead_id: 'lead-a-0001',
    fee_incurred_at: A1_FEE_AT,
    amount: usd(8500),
    fee_status: 'CHARGED',
  },
  lead: {
    lead_id: 'lead-a-0001',
    external_lead_id: 'ANGI-LEAD-4471',
    customer_project_id: 'proj-a-0001',
    source_type: 'AUTOMATIC_DELIVERY',
    lead_delivered_at: A1_DELIVERED,
    lead_accepted_at: null,
    has_marketplace_number: false,
  },
  project: {
    customer_project_id: 'proj-a-0001',
    external_project_id: 'ANGI-PROJ-2210',
    customer_request_submitted_at: '2026-08-19T13:12:00.000Z',
    project_timezone: 'America/New_York',
  },
  project_summary: {
    customer_display_name: 'Vera Z.',
    city: 'Fairhaven',
    state: 'OH',
    zip: '43001',
    service_task_id: 'svc.roof.repair',
    requested_date: null,
    date_flexible: null,
    source_channel: 'AUTOMATIC_DELIVERY',
  },
  funding: [
    {
      fee_funding_allocation_id: 'alloc-a1-card',
      lead_fee_id: 'fee-a-0001',
      funding_kind: 'CARD',
      amount: usd(8500),
      created_at: A1_FEE_AT,
    },
  ],
  facts: factsFor(['fact-a1-lead-detail', 'fact-a1-call-cdr', 'fact-a1-standing', 'fact-a1-plan']),
  run: mkRun({
    run_id: 'run-a-0001',
    claim_case_id: 'case-a-0001',
    lead_fee_id: 'fee-a-0001',
    filing_window_state: 'OPEN',
    filing_window_deadline_at: '2026-10-03T13:20:00.000Z',
    match_state: 'CONFIRMED',
    submission_ready: true,
    submission_ready_ground_code: 'ANGI_INVALID_CONTACT',
    policy_versions: [POLICY_ANGI],
    prerequisites: [
      gate('ANGI_LEAD_AGE', 'PASS', 'WINDOW_OPEN', 'LEAD_DELIVERED_AT', A1_DELIVERED),
      gate('ANGI_CALL_WITHIN_24H', 'PASS', 'CALL_WITHIN_24H', 'LEAD_DELIVERED_AT', A1_DELIVERED),
      gate('ANGI_GOOD_STANDING', 'PASS', 'STANDING_PROVEN_AT_SUBMISSION', 'CLAIM_SUBMITTED_AT', CLOCK),
      gate('ANGI_NOT_ANNUAL_SUBSCRIPTION', 'PASS', 'PLAN_IS_PAY_PER_LEAD', 'LEAD_DELIVERED_AT', A1_DELIVERED),
    ],
    grounds: [
      ground({
        ground_code: 'ANGI_INVALID_CONTACT',
        resolution_path: 'REFUND_REQUEST',
        policy_basis: 'NAMED_GROUND',
        policy: POLICY_ANGI,
        policy_state: 'CURRENT',
        result: 'SUPPORTED',
        predicates: [
          pred('LEAD_PHONE_KNOWN', 'PASS', 'FACT_ON_RECORD', 'LEAD_DELIVERED_AT', A1_DELIVERED, {
            evidence: [ev('fact-a1-lead-detail', { temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
          pred('CALL_ATTEMPTED_TO_LEAD_PHONE', 'PASS', 'CALL_LOGGED_TO_LEAD_NUMBER', 'LEAD_DELIVERED_AT', A1_DELIVERED, {
            evidence: [ev('fact-a1-call-cdr', { temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
          pred('CARRIER_INVALID_RESULT', 'PASS', 'CARRIER_DISPOSITION_DISCONNECTED', 'LEAD_DELIVERED_AT', A1_DELIVERED, {
            disjunction_group: 'invalidity',
            evidence: [ev('fact-a1-call-cdr', { temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
          pred('WRONG_OWNER_STATEMENT', 'UNPROVEN', 'NO_ARTIFACT_HELD', 'LEAD_DELIVERED_AT', A1_DELIVERED, {
            disjunction_group: 'invalidity',
          }),
        ],
      }),
      ground({
        ground_code: 'ANGI_WRONG_LOCATION',
        resolution_path: 'REFUND_REQUEST',
        policy_basis: 'NAMED_GROUND',
        policy: POLICY_ANGI,
        policy_state: 'CURRENT',
        result: 'FAILED',
        predicates: [
          pred('PROJECT_ZIP_KNOWN', 'PASS', 'FACT_ON_RECORD', 'LEAD_DELIVERED_AT', A1_DELIVERED),
          pred('ZIP_SET_COVERS_ANCHOR', 'PASS', 'SETTINGS_SNAPSHOT_COVERS_ANCHOR', 'LEAD_DELIVERED_AT', A1_DELIVERED),
          pred('PROJECT_ZIP_NOT_IN_SET', 'FAIL', 'ZIP_PRESENT_IN_SET', 'LEAD_DELIVERED_AT', A1_DELIVERED),
        ],
      }),
      na('ANGI_SERVICE_MISMATCH', 'REFUND_REQUEST', POLICY_ANGI, 'LEAD_SERVICE_IDS_KNOWN', 'SERVICE_PRESENT_IN_SET', A1_DELIVERED),
      na('ANGI_DUPLICATE', 'REFUND_REQUEST', POLICY_ANGI, 'COMPARATOR_FEE_IDENTIFIED', 'NO_COMPARATOR_FEE', A1_DELIVERED),
      na('ANGI_PAUSED_LEADS', 'REFUND_REQUEST', POLICY_ANGI, 'PAUSE_INTERVAL_KNOWN', 'NO_PAUSE_RECORDED', A1_DELIVERED),
      na('ANGI_UNLISTED_EXCEPTION', 'REFUND_REQUEST', POLICY_ANGI, 'REASON_EXPLICITLY_INELIGIBLE', 'REASON_IS_LISTED', A1_DELIVERED),
      ...refusals(POLICY_ANGI, A1_DELIVERED),
    ],
    recommended_actions: [action('STAGE_SUBMISSION', 1, { ground_code: 'ANGI_INVALID_CONTACT', due_at: '2026-10-03T13:20:00.000Z' })],
    prevention: { outcome: 'PLATFORM_CONTROL_FAILURE', setting_type: null, rationale_code: 'NO_SETTING_CONTROLS_LEAD_PHONE_VALIDITY' },
  }),
  draft: {
    draft_version_id: 'draft-a-0001-v2',
    evaluation_run_id: 'run-a-0001',
    ground_code: 'ANGI_INVALID_CONTACT',
    resolution_path: 'REFUND_REQUEST',
    submission_channel_label: 'Angi Pro app → Leads → this lead → Request credit',
    submission_fields: [
      { field_label: 'Lead ID', field_value: 'ANGI-LEAD-4471', source_code: 'FEE_RECORD' },
      { field_label: 'Project ID', field_value: 'ANGI-PROJ-2210', source_code: 'FEE_RECORD' },
      { field_label: 'Charge date', field_value: '2026-08-19', source_code: 'FEE_RECORD' },
      { field_label: 'Charge amount', field_value: '$85.00', source_code: 'FEE_RECORD' },
      { field_label: 'Credit reason (Angi’s own list)', field_value: 'Invalid contact information', source_code: 'POLICY_ANGI_2026_07' },
      { field_label: 'Date you called', field_value: '2026-08-19 15:05Z', source_code: 'FACT_CARRIER_CDR' },
      { field_label: 'Carrier result', field_value: 'DISCONNECTED', source_code: 'FACT_CARRIER_CDR' },
    ],
    sentences: [
      {
        sentence_id: 's1',
        text: 'On 19 August 2026 this account was charged $85.00 for lead ANGI-LEAD-4471 on project ANGI-PROJ-2210.',
        provenance: [{ kind: 'FEE_RECORD', predicate_code: null, fact_id: null, policy_version_code: null }],
      },
      {
        sentence_id: 's2',
        text: 'The lead was delivered with a customer phone number attached, recorded in the Angi lead export captured one minute after delivery.',
        provenance: [{ kind: 'PREDICATE', predicate_code: 'LEAD_PHONE_KNOWN', fact_id: 'fact-a1-lead-detail', policy_version_code: null }],
      },
      {
        sentence_id: 's3',
        text: 'We called that number at 15:05 UTC on 19 August 2026, one hour and forty-five minutes after delivery.',
        provenance: [{ kind: 'PREDICATE', predicate_code: 'CALL_ATTEMPTED_TO_LEAD_PHONE', fact_id: 'fact-a1-call-cdr', policy_version_code: null }],
      },
      {
        sentence_id: 's4',
        text: 'The carrier returned a DISCONNECTED disposition for that number, which is a carrier-issued record rather than a no-answer or a voicemail.',
        provenance: [{ kind: 'PREDICATE', predicate_code: 'CARRIER_INVALID_RESULT', fact_id: 'fact-a1-call-cdr', policy_version_code: null }],
      },
      {
        sentence_id: 's5',
        text: 'Angi’s published lead-credit policy lists invalid contact information among the reasons it credits.',
        provenance: [{ kind: 'POLICY', predicate_code: null, fact_id: null, policy_version_code: 'ANGI_LEAD_CREDIT_2026_08' }],
      },
      {
        sentence_id: 's6',
        text: 'We are requesting a credit on that ground. Angi retains sole discretion over the outcome.',
        provenance: [{ kind: 'POLICY', predicate_code: null, fact_id: null, policy_version_code: 'ANGI_LEAD_CREDIT_2026_08' }],
      },
    ],
    attachments: [
      { artifact_id: 'art-a1-cdr', label: 'Carrier call detail record, 19 Aug 2026', sha256: 'b1', required: true, held: true },
      { artifact_id: 'art-a1-lead-export', label: 'Angi lead export row for ANGI-LEAD-4471', sha256: 'b2', required: true, held: true },
      { artifact_id: 'art-a1-standing', label: 'Account standing snapshot, 02 Sep 2026', sha256: 'b3', required: false, held: true },
    ],
    payload_hash: 'h-a1',
    simulated: true,
  },
  evidence_requests: [],
  recovery: {
    charged: usd(8500),
    recovered: ZERO,
    cashable: ZERO,
    account_credit: ZERO,
    credit_expires_at: null,
    funding_mix: [{ funding_kind: 'CARD', amount: usd(8500) }],
    recoverable_if_approved: usd(8500),
    cashable_if_approved: usd(8500),
  },
  operator_notes: [
    { case_event_id: 'evt-a1-1', note_code: 'EVIDENCE_REQUESTED_FROM_CLIENT', occurred_at: '2026-08-20T09:00:00.000Z', actor_label: 'Operator' },
  ],
  best_ground_code: 'ANGI_INVALID_CONTACT',
  evidentiary_strength: 92,
  simulated: true,
};

// ===========================================================================
// case-a-0002 — wrong location, UNPROVEN because the snapshot is too late
// ===========================================================================

const A2_DELIVERED = '2026-08-27T09:40:00.000Z';

const caseA2: CaseRecord = {
  claim_case_id: 'case-a-0002',
  workflow_state: 'OPEN',
  suppression_state: 'ACTIVE',
  marketplace: 'ANGI',
  account: ANGI_ACCOUNT,
  fee: {
    lead_fee_id: 'fee-a-0002',
    external_fee_id: 'ANGI-FEE-4630',
    lead_id: 'lead-a-0002',
    fee_incurred_at: '2026-08-27T09:40:24.000Z',
    amount: usd(7500),
    fee_status: 'CHARGED',
  },
  lead: {
    lead_id: 'lead-a-0002',
    external_lead_id: 'ANGI-LEAD-4630',
    customer_project_id: 'proj-a-0002',
    source_type: 'AUTOMATIC_DELIVERY',
    lead_delivered_at: A2_DELIVERED,
    lead_accepted_at: null,
    has_marketplace_number: false,
  },
  project: {
    customer_project_id: 'proj-a-0002',
    external_project_id: 'ANGI-PROJ-2277',
    customer_request_submitted_at: '2026-08-27T09:31:00.000Z',
    project_timezone: 'America/New_York',
  },
  project_summary: {
    customer_display_name: 'Marta O.',
    city: 'Farcastle',
    state: 'OH',
    zip: '45901',
    service_task_id: 'svc.roof.replacement',
    requested_date: null,
    date_flexible: null,
    source_channel: 'AUTOMATIC_DELIVERY',
  },
  funding: [
    { fee_funding_allocation_id: 'alloc-a2-card', lead_fee_id: 'fee-a-0002', funding_kind: 'CARD', amount: usd(7500), created_at: '2026-08-27T09:40:24.000Z' },
  ],
  facts: factsFor(['fact-a2-project-zip', 'fact-a2-zipset-late', 'fact-a1-standing', 'fact-a1-plan']),
  run: mkRun({
    run_id: 'run-a-0002',
    claim_case_id: 'case-a-0002',
    lead_fee_id: 'fee-a-0002',
    filing_window_state: 'OPEN',
    filing_window_deadline_at: '2026-10-11T09:40:00.000Z',
    match_state: 'CONFIRMED',
    submission_ready: false,
    policy_versions: [POLICY_ANGI],
    prerequisites: [
      gate('ANGI_LEAD_AGE', 'PASS', 'WINDOW_OPEN', 'LEAD_DELIVERED_AT', A2_DELIVERED),
      gate('ANGI_CALL_WITHIN_24H', 'PASS', 'CALL_WITHIN_24H', 'LEAD_DELIVERED_AT', A2_DELIVERED),
      gate('ANGI_GOOD_STANDING', 'PASS', 'STANDING_PROVEN_AT_SUBMISSION', 'CLAIM_SUBMITTED_AT', CLOCK),
      gate('ANGI_NOT_ANNUAL_SUBSCRIPTION', 'PASS', 'PLAN_IS_PAY_PER_LEAD', 'LEAD_DELIVERED_AT', A2_DELIVERED),
    ],
    grounds: [
      ground({
        ground_code: 'ANGI_WRONG_LOCATION',
        resolution_path: 'REFUND_REQUEST',
        policy_basis: 'NAMED_GROUND',
        policy: POLICY_ANGI,
        policy_state: 'CURRENT',
        result: 'UNPROVEN',
        missing: ['ZIP_SET_COVERS_ANCHOR', 'PROJECT_ZIP_NOT_IN_SET'],
        predicates: [
          pred('PROJECT_ZIP_KNOWN', 'PASS', 'FACT_ON_RECORD', 'LEAD_DELIVERED_AT', A2_DELIVERED, {
            evidence: [ev('fact-a2-project-zip', { temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
          pred('ZIP_SET_COVERS_ANCHOR', 'UNPROVEN', 'SNAPSHOT_CAPTURED_AFTER_ANCHOR', 'LEAD_DELIVERED_AT', A2_DELIVERED, {
            evidence: [ev('fact-a2-zipset-late', { temporal_fit: 'AFTER_ONLY', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
          pred('PROJECT_ZIP_NOT_IN_SET', 'UNPROVEN', 'STREAM_INCOMPLETE_FOR_NEGATIVE', 'LEAD_DELIVERED_AT', A2_DELIVERED, {
            evidence: [ev('fact-a2-zipset-late', { temporal_fit: 'AFTER_ONLY', completeness: 'PARTIAL', directness: 'DERIVED' })],
          }),
        ],
      }),
      na('ANGI_INVALID_CONTACT', 'REFUND_REQUEST', POLICY_ANGI, 'CALL_ATTEMPTED_TO_LEAD_PHONE', 'NOT_APPLICABLE_NO_SIGNAL', A2_DELIVERED),
      na('ANGI_SERVICE_MISMATCH', 'REFUND_REQUEST', POLICY_ANGI, 'LEAD_SERVICE_IDS_KNOWN', 'SERVICE_PRESENT_IN_SET', A2_DELIVERED),
      na('ANGI_DUPLICATE', 'REFUND_REQUEST', POLICY_ANGI, 'COMPARATOR_FEE_IDENTIFIED', 'NO_COMPARATOR_FEE', A2_DELIVERED),
      na('ANGI_PAUSED_LEADS', 'REFUND_REQUEST', POLICY_ANGI, 'PAUSE_INTERVAL_KNOWN', 'NO_PAUSE_RECORDED', A2_DELIVERED),
      na('ANGI_UNLISTED_EXCEPTION', 'REFUND_REQUEST', POLICY_ANGI, 'REASON_EXPLICITLY_INELIGIBLE', 'REASON_IS_LISTED', A2_DELIVERED),
      ...refusals(POLICY_ANGI, A2_DELIVERED),
    ],
    recommended_actions: [
      action('COLLECT_EVIDENCE', 1, {
        ground_code: 'ANGI_WRONG_LOCATION',
        blocked_by: ['ZIP_SET_COVERS_ANCHOR', 'PROJECT_ZIP_NOT_IN_SET'],
        due_at: '2026-10-11T09:40:00.000Z',
      }),
    ],
    prevention: { outcome: 'SETTING_ALREADY_CORRECT', setting_type: 'ENABLED_ZIPS', rationale_code: 'ZIP_WAS_NEVER_ENABLED' },
  }),
  draft: null,
  evidence_requests: [
    {
      predicate_code: 'ZIP_SET_COVERS_ANCHOR',
      ground_code: 'ANGI_WRONG_LOCATION',
      artifact_label: 'An Angi service-area export whose validity interval contains 27 Aug 2026 09:40 UTC',
      required_issuer: 'MARKETPLACE',
      required_custodian: 'MARKETPLACE',
      blocked_reason_code: 'SNAPSHOT_CAPTURED_AFTER_ANCHOR',
      resolves_to: 'PASS',
    },
    {
      predicate_code: 'PROJECT_ZIP_NOT_IN_SET',
      ground_code: 'ANGI_WRONG_LOCATION',
      artifact_label: 'The same export, complete for the ZIP set rather than truncated',
      required_issuer: 'MARKETPLACE',
      required_custodian: 'MARKETPLACE',
      blocked_reason_code: 'STREAM_INCOMPLETE_FOR_NEGATIVE',
      resolves_to: 'PASS',
    },
  ],
  recovery: {
    charged: usd(7500),
    recovered: ZERO,
    cashable: ZERO,
    account_credit: ZERO,
    credit_expires_at: null,
    funding_mix: [{ funding_kind: 'CARD', amount: usd(7500) }],
    recoverable_if_approved: usd(7500),
    cashable_if_approved: usd(7500),
  },
  operator_notes: [],
  best_ground_code: 'ANGI_WRONG_LOCATION',
  evidentiary_strength: 54,
  simulated: true,
};

// ===========================================================================
// case-a-0003 — service mismatch is SUPPORTED, but the window closed
// ===========================================================================

const A3_DELIVERED = '2026-07-05T16:10:00.000Z';

const caseA3: CaseRecord = {
  claim_case_id: 'case-a-0003',
  workflow_state: 'OPEN',
  suppression_state: 'ACTIVE',
  marketplace: 'ANGI',
  account: ANGI_ACCOUNT,
  fee: {
    lead_fee_id: 'fee-a-0003',
    external_fee_id: 'ANGI-FEE-3902',
    lead_id: 'lead-a-0003',
    fee_incurred_at: '2026-07-05T16:10:18.000Z',
    amount: usd(9000),
    fee_status: 'CHARGED',
  },
  lead: {
    lead_id: 'lead-a-0003',
    external_lead_id: 'ANGI-LEAD-3902',
    customer_project_id: 'proj-a-0003',
    source_type: 'AUTOMATIC_DELIVERY',
    lead_delivered_at: A3_DELIVERED,
    lead_accepted_at: null,
    has_marketplace_number: false,
  },
  project: {
    customer_project_id: 'proj-a-0003',
    external_project_id: 'ANGI-PROJ-1980',
    customer_request_submitted_at: '2026-07-05T16:02:00.000Z',
    project_timezone: 'America/New_York',
  },
  project_summary: {
    customer_display_name: 'Louise K.',
    city: 'Fairhaven',
    state: 'OH',
    zip: '43003',
    service_task_id: 'svc.solar.install',
    requested_date: null,
    date_flexible: null,
    source_channel: 'AUTOMATIC_DELIVERY',
  },
  funding: [
    { fee_funding_allocation_id: 'alloc-a3-card', lead_fee_id: 'fee-a-0003', funding_kind: 'CARD', amount: usd(5000), created_at: '2026-07-05T16:10:18.000Z' },
    { fee_funding_allocation_id: 'alloc-a3-pkg', lead_fee_id: 'fee-a-0003', funding_kind: 'PREPAID_PACKAGE', amount: usd(4000), created_at: '2026-07-05T16:10:19.000Z' },
  ],
  facts: factsFor(['fact-a3-lead-services', 'fact-a3-enabled-services', 'fact-a3-taxonomy']),
  run: mkRun({
    run_id: 'run-a-0003',
    claim_case_id: 'case-a-0003',
    lead_fee_id: 'fee-a-0003',
    filing_window_state: 'EXPIRED',
    filing_window_deadline_at: '2026-08-19T16:10:00.000Z',
    filing_window_days_late: 14,
    match_state: 'CONFIRMED',
    submission_ready: false,
    policy_versions: [POLICY_ANGI],
    prerequisites: [
      gate('ANGI_LEAD_AGE', 'FAIL', 'WINDOW_ELAPSED', 'LEAD_DELIVERED_AT', A3_DELIVERED),
      gate('ANGI_CALL_WITHIN_24H', 'PASS', 'CALL_WITHIN_24H', 'LEAD_DELIVERED_AT', A3_DELIVERED),
      gate('ANGI_GOOD_STANDING', 'PASS', 'STANDING_PROVEN_AT_SUBMISSION', 'CLAIM_SUBMITTED_AT', CLOCK),
      gate('ANGI_NOT_ANNUAL_SUBSCRIPTION', 'PASS', 'PLAN_IS_PAY_PER_LEAD', 'LEAD_DELIVERED_AT', A3_DELIVERED),
    ],
    grounds: [
      ground({
        ground_code: 'ANGI_SERVICE_MISMATCH',
        resolution_path: 'REFUND_REQUEST',
        policy_basis: 'NAMED_GROUND',
        policy: POLICY_ANGI,
        policy_state: 'CURRENT',
        result: 'SUPPORTED',
        predicates: [
          pred('LEAD_SERVICE_IDS_KNOWN', 'PASS', 'FACT_ON_RECORD', 'LEAD_DELIVERED_AT', A3_DELIVERED, {
            evidence: [ev('fact-a3-lead-services', { temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
          pred('TAXONOMY_VERSION_KNOWN', 'PASS', 'FACT_ON_RECORD', 'LEAD_DELIVERED_AT', A3_DELIVERED, {
            evidence: [ev('fact-a3-taxonomy', { temporal_fit: 'COVERS_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
          pred('ENABLED_SERVICES_COVER_ANCHOR', 'PASS', 'SETTINGS_SNAPSHOT_COVERS_ANCHOR', 'LEAD_DELIVERED_AT', A3_DELIVERED, {
            evidence: [ev('fact-a3-enabled-services', { temporal_fit: 'COVERS_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
          pred('LEAD_SERVICE_NOT_IN_ENABLED_SET', 'PASS', 'SERVICE_ABSENT_FROM_COMPLETE_SET', 'LEAD_DELIVERED_AT', A3_DELIVERED, {
            evidence: [ev('fact-a3-enabled-services', { temporal_fit: 'COVERS_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE', directness: 'DERIVED' })],
          }),
        ],
      }),
      na('ANGI_INVALID_CONTACT', 'REFUND_REQUEST', POLICY_ANGI, 'CALL_ATTEMPTED_TO_LEAD_PHONE', 'NOT_APPLICABLE_NO_SIGNAL', A3_DELIVERED),
      na('ANGI_WRONG_LOCATION', 'REFUND_REQUEST', POLICY_ANGI, 'PROJECT_ZIP_KNOWN', 'ZIP_PRESENT_IN_SET', A3_DELIVERED),
      na('ANGI_DUPLICATE', 'REFUND_REQUEST', POLICY_ANGI, 'COMPARATOR_FEE_IDENTIFIED', 'NO_COMPARATOR_FEE', A3_DELIVERED),
      na('ANGI_PAUSED_LEADS', 'REFUND_REQUEST', POLICY_ANGI, 'PAUSE_INTERVAL_KNOWN', 'NO_PAUSE_RECORDED', A3_DELIVERED),
      na('ANGI_UNLISTED_EXCEPTION', 'REFUND_REQUEST', POLICY_ANGI, 'REASON_EXPLICITLY_INELIGIBLE', 'REASON_IS_LISTED', A3_DELIVERED),
      ...refusals(POLICY_ANGI, A3_DELIVERED),
    ],
    recommended_actions: [],
    prevention: { outcome: 'CHANGE_SETTING', setting_type: 'ENABLED_SERVICES', rationale_code: 'DISABLE_SOLAR_TASK_TO_STOP_REPEAT' },
  }),
  draft: null,
  evidence_requests: [],
  recovery: {
    charged: usd(9000),
    recovered: ZERO,
    cashable: ZERO,
    account_credit: ZERO,
    credit_expires_at: null,
    funding_mix: [
      { funding_kind: 'CARD', amount: usd(5000) },
      { funding_kind: 'PREPAID_PACKAGE', amount: usd(4000) },
    ],
    recoverable_if_approved: ZERO,
    cashable_if_approved: ZERO,
  },
  operator_notes: [],
  best_ground_code: 'ANGI_SERVICE_MISMATCH',
  evidentiary_strength: 88,
  simulated: true,
};

// ===========================================================================
// case-a-0004 — duplicate is SUPPORTED, but the 24h call gate failed
// ===========================================================================

const A4_DELIVERED = '2026-08-24T11:00:00.000Z';

const caseA4: CaseRecord = {
  claim_case_id: 'case-a-0004',
  workflow_state: 'OPEN',
  suppression_state: 'ACTIVE',
  marketplace: 'ANGI',
  account: ANGI_ACCOUNT,
  fee: {
    lead_fee_id: 'fee-a-0004',
    external_fee_id: 'ANGI-FEE-4588',
    lead_id: 'lead-a-0004',
    fee_incurred_at: '2026-08-24T11:00:42.000Z',
    amount: usd(8500),
    fee_status: 'CHARGED',
  },
  lead: {
    lead_id: 'lead-a-0004',
    external_lead_id: 'ANGI-LEAD-4588',
    customer_project_id: 'proj-a-0004',
    source_type: 'AUTOMATIC_DELIVERY',
    lead_delivered_at: A4_DELIVERED,
    lead_accepted_at: null,
    has_marketplace_number: false,
  },
  project: {
    customer_project_id: 'proj-a-0004',
    external_project_id: 'ANGI-PROJ-2251',
    customer_request_submitted_at: '2026-08-24T10:51:00.000Z',
    project_timezone: 'America/New_York',
  },
  project_summary: {
    customer_display_name: 'Marcus T.',
    city: 'Fairhaven',
    state: 'OH',
    zip: '43001',
    service_task_id: 'svc.roof.replacement',
    requested_date: null,
    date_flexible: null,
    source_channel: 'AUTOMATIC_DELIVERY',
  },
  funding: [
    { fee_funding_allocation_id: 'alloc-a4-card', lead_fee_id: 'fee-a-0004', funding_kind: 'CARD', amount: usd(8500), created_at: '2026-08-24T11:00:42.000Z' },
  ],
  facts: factsFor(['fact-a4-comparator', 'fact-a4-identity', 'fact-a4-message', 'fact-a4-late-call']),
  run: mkRun({
    run_id: 'run-a-0004',
    claim_case_id: 'case-a-0004',
    lead_fee_id: 'fee-a-0004',
    filing_window_state: 'OPEN',
    filing_window_deadline_at: '2026-10-08T11:00:00.000Z',
    match_state: 'CONFIRMED',
    submission_ready: false,
    policy_versions: [POLICY_ANGI],
    prerequisites: [
      gate('ANGI_LEAD_AGE', 'PASS', 'WINDOW_OPEN', 'LEAD_DELIVERED_AT', A4_DELIVERED),
      gate('ANGI_CALL_WITHIN_24H', 'FAIL', 'CALL_AFTER_24H', 'LEAD_DELIVERED_AT', A4_DELIVERED),
      gate('ANGI_GOOD_STANDING', 'PASS', 'STANDING_PROVEN_AT_SUBMISSION', 'CLAIM_SUBMITTED_AT', CLOCK),
      gate('ANGI_NOT_ANNUAL_SUBSCRIPTION', 'PASS', 'PLAN_IS_PAY_PER_LEAD', 'LEAD_DELIVERED_AT', A4_DELIVERED),
    ],
    grounds: [
      ground({
        ground_code: 'ANGI_DUPLICATE',
        resolution_path: 'REFUND_REQUEST',
        policy_basis: 'NAMED_GROUND',
        policy: POLICY_ANGI,
        policy_state: 'CURRENT',
        result: 'SUPPORTED',
        predicates: [
          pred('COMPARATOR_FEE_IDENTIFIED', 'PASS', 'COMPARATOR_MATCHED_BY_IDENTITY', 'LEAD_DELIVERED_AT', A4_DELIVERED, {
            evidence: [ev('fact-a4-comparator', { temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
          pred('SAME_CUSTOMER_IDENTITY', 'PASS', 'COMPARATOR_MATCHED_BY_IDENTITY', 'LEAD_DELIVERED_AT', A4_DELIVERED, {
            evidence: [ev('fact-a4-identity', { temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
          pred('SAME_LEAD_OR_HOMEOWNER', 'PASS', 'COMPARATOR_MATCHED_BY_IDENTITY', 'LEAD_DELIVERED_AT', A4_DELIVERED, {
            evidence: [ev('fact-a4-identity', { temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE', directness: 'DERIVED' })],
          }),
          pred('DUPLICATE_INTERVAL_WITHIN_45D', 'PASS', 'INTERVAL_WITHIN_45D', 'LEAD_DELIVERED_AT', A4_DELIVERED, {
            evidence: [ev('fact-a4-comparator', { temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE', directness: 'DERIVED' })],
          }),
        ],
      }),
      ground({
        ground_code: 'ANGI_INVALID_CONTACT',
        resolution_path: 'REFUND_REQUEST',
        policy_basis: 'NAMED_GROUND',
        policy: POLICY_ANGI,
        policy_state: 'CURRENT',
        result: 'FAILED',
        predicates: [
          pred('LEAD_PHONE_KNOWN', 'PASS', 'FACT_ON_RECORD', 'LEAD_DELIVERED_AT', A4_DELIVERED),
          pred('CALL_ATTEMPTED_TO_LEAD_PHONE', 'PASS', 'CALL_LOGGED_TO_LEAD_NUMBER', 'LEAD_DELIVERED_AT', A4_DELIVERED, {
            evidence: [ev('fact-a4-late-call', { temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
          pred('CARRIER_INVALID_RESULT', 'FAIL', 'CARRIER_DISPOSITION_NO_ANSWER', 'LEAD_DELIVERED_AT', A4_DELIVERED, {
            disjunction_group: 'invalidity',
            evidence: [ev('fact-a4-late-call', { temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
          pred('WRONG_OWNER_STATEMENT', 'FAIL', 'NO_ARTIFACT_HELD', 'LEAD_DELIVERED_AT', A4_DELIVERED, {
            disjunction_group: 'invalidity',
          }),
        ],
      }),
      na('ANGI_WRONG_LOCATION', 'REFUND_REQUEST', POLICY_ANGI, 'PROJECT_ZIP_KNOWN', 'ZIP_PRESENT_IN_SET', A4_DELIVERED),
      na('ANGI_SERVICE_MISMATCH', 'REFUND_REQUEST', POLICY_ANGI, 'LEAD_SERVICE_IDS_KNOWN', 'SERVICE_PRESENT_IN_SET', A4_DELIVERED),
      na('ANGI_PAUSED_LEADS', 'REFUND_REQUEST', POLICY_ANGI, 'PAUSE_INTERVAL_KNOWN', 'NO_PAUSE_RECORDED', A4_DELIVERED),
      na('ANGI_UNLISTED_EXCEPTION', 'REFUND_REQUEST', POLICY_ANGI, 'REASON_EXPLICITLY_INELIGIBLE', 'REASON_IS_LISTED', A4_DELIVERED),
      ...refusals(POLICY_ANGI, A4_DELIVERED),
    ],
    recommended_actions: [
      action('MANUAL_REVIEW', 1, { ground_code: 'ANGI_DUPLICATE' }),
    ],
    prevention: { outcome: 'PLATFORM_CONTROL_FAILURE', setting_type: null, rationale_code: 'DUPLICATE_SUPPRESSION_IS_MARKETPLACE_SIDE' },
  }),
  draft: null,
  evidence_requests: [],
  recovery: {
    charged: usd(8500),
    recovered: ZERO,
    cashable: ZERO,
    account_credit: ZERO,
    credit_expires_at: null,
    funding_mix: [{ funding_kind: 'CARD', amount: usd(8500) }],
    recoverable_if_approved: usd(8500),
    cashable_if_approved: usd(8500),
  },
  operator_notes: [
    { case_event_id: 'evt-a4-1', note_code: 'DUPLICATE_CONFIRMED_BY_OPERATOR', occurred_at: '2026-08-26T10:00:00.000Z', actor_label: 'Operator' },
  ],
  best_ground_code: 'ANGI_DUPLICATE',
  evidentiary_strength: 71,
  simulated: true,
};

// ===========================================================================
// case-a-0005 — reason not in Angi's published set
// ===========================================================================

const A5_DELIVERED = '2026-08-29T08:15:00.000Z';

const caseA5: CaseRecord = {
  claim_case_id: 'case-a-0005',
  workflow_state: 'OPEN',
  suppression_state: 'ACTIVE',
  marketplace: 'ANGI',
  account: ANGI_ACCOUNT,
  fee: {
    lead_fee_id: 'fee-a-0005',
    external_fee_id: 'ANGI-FEE-4712',
    lead_id: 'lead-a-0005',
    fee_incurred_at: '2026-08-29T08:15:11.000Z',
    amount: usd(4500),
    fee_status: 'CHARGED',
  },
  lead: {
    lead_id: 'lead-a-0005',
    external_lead_id: 'ANGI-LEAD-4712',
    customer_project_id: 'proj-a-0005',
    source_type: 'AUTOMATIC_DELIVERY',
    lead_delivered_at: A5_DELIVERED,
    lead_accepted_at: null,
    has_marketplace_number: false,
  },
  project: {
    customer_project_id: 'proj-a-0005',
    external_project_id: 'ANGI-PROJ-2299',
    customer_request_submitted_at: '2026-08-29T08:06:00.000Z',
    project_timezone: 'America/New_York',
  },
  project_summary: {
    customer_display_name: 'Desmond A.',
    city: 'Northgate',
    state: 'OH',
    zip: '43101',
    service_task_id: 'svc.roof.inspection',
    requested_date: null,
    date_flexible: null,
    source_channel: 'AUTOMATIC_DELIVERY',
  },
  funding: [
    { fee_funding_allocation_id: 'alloc-a5-card', lead_fee_id: 'fee-a-0005', funding_kind: 'CARD', amount: usd(4500), created_at: '2026-08-29T08:15:11.000Z' },
  ],
  facts: factsFor(['fact-a5-billing-anomaly']),
  run: mkRun({
    run_id: 'run-a-0005',
    claim_case_id: 'case-a-0005',
    lead_fee_id: 'fee-a-0005',
    filing_window_state: 'OPEN',
    filing_window_deadline_at: '2026-10-13T08:15:00.000Z',
    match_state: 'CONFIRMED',
    submission_ready: false,
    policy_versions: [POLICY_ANGI],
    prerequisites: [
      gate('ANGI_LEAD_AGE', 'PASS', 'WINDOW_OPEN', 'LEAD_DELIVERED_AT', A5_DELIVERED),
      gate('ANGI_CALL_WITHIN_24H', 'UNPROVEN', 'NO_ARTIFACT_HELD', 'LEAD_DELIVERED_AT', A5_DELIVERED),
      gate('ANGI_GOOD_STANDING', 'PASS', 'STANDING_PROVEN_AT_SUBMISSION', 'CLAIM_SUBMITTED_AT', CLOCK),
      gate('ANGI_NOT_ANNUAL_SUBSCRIPTION', 'PASS', 'PLAN_IS_PAY_PER_LEAD', 'LEAD_DELIVERED_AT', A5_DELIVERED),
    ],
    grounds: [
      ground({
        ground_code: 'ANGI_UNLISTED_EXCEPTION',
        resolution_path: 'REFUND_REQUEST',
        policy_basis: 'UNLISTED_DISCRETIONARY',
        policy: POLICY_ANGI,
        policy_state: 'CURRENT',
        result: 'UNPROVEN',
        predicates: [
          pred('REASON_EXPLICITLY_INELIGIBLE', 'NOT_APPLICABLE', 'REASON_NOT_IN_PUBLISHED_SET', 'LEAD_DELIVERED_AT', A5_DELIVERED, {
            mandatory: false,
            evidence: [ev('fact-a5-billing-anomaly', { temporal_fit: 'AT_ANCHOR', completeness: 'PARTIAL', integrity: 'UNVERIFIED' })],
          }),
        ],
      }),
      na('ANGI_INVALID_CONTACT', 'REFUND_REQUEST', POLICY_ANGI, 'CALL_ATTEMPTED_TO_LEAD_PHONE', 'NOT_APPLICABLE_NO_SIGNAL', A5_DELIVERED),
      na('ANGI_WRONG_LOCATION', 'REFUND_REQUEST', POLICY_ANGI, 'PROJECT_ZIP_KNOWN', 'ZIP_PRESENT_IN_SET', A5_DELIVERED),
      na('ANGI_SERVICE_MISMATCH', 'REFUND_REQUEST', POLICY_ANGI, 'LEAD_SERVICE_IDS_KNOWN', 'SERVICE_PRESENT_IN_SET', A5_DELIVERED),
      na('ANGI_DUPLICATE', 'REFUND_REQUEST', POLICY_ANGI, 'COMPARATOR_FEE_IDENTIFIED', 'NO_COMPARATOR_FEE', A5_DELIVERED),
      na('ANGI_PAUSED_LEADS', 'REFUND_REQUEST', POLICY_ANGI, 'PAUSE_INTERVAL_KNOWN', 'NO_PAUSE_RECORDED', A5_DELIVERED),
      ...refusals(POLICY_ANGI, A5_DELIVERED),
    ],
    recommended_actions: [action('MANUAL_REVIEW', 1, { ground_code: 'ANGI_UNLISTED_EXCEPTION' })],
    prevention: { outcome: 'NO_PREVENTABLE_SETTING', setting_type: null, rationale_code: 'RATE_CARD_IS_MARKETPLACE_SIDE' },
  }),
  draft: null,
  evidence_requests: [],
  recovery: {
    charged: usd(4500),
    recovered: ZERO,
    cashable: ZERO,
    account_credit: ZERO,
    credit_expires_at: null,
    funding_mix: [{ funding_kind: 'CARD', amount: usd(4500) }],
    recoverable_if_approved: usd(1300),
    cashable_if_approved: usd(1300),
  },
  operator_notes: [],
  best_ground_code: 'ANGI_UNLISTED_EXCEPTION',
  evidentiary_strength: 38,
  simulated: true,
};

export const ANGI_CASES: readonly CaseRecord[] = [caseA1, caseA2, caseA3, caseA4, caseA5];
