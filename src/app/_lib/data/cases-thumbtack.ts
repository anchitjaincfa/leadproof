/**
 * LEADPROOF — recorded Thumbtack evaluation runs (Agent 8).
 * Engine output carried verbatim. No result on this page is derived by the UI.
 */

import type { CaseRecord, MarketplaceAccountInput } from '../view-model';
import { ev, factsFor, gate, ground, na, POLICY_TT, pred, refusals, usd, ZERO } from './build';
import { action, mkRun } from './mk';

export const TT_ACCOUNT: MarketplaceAccountInput = {
  marketplace_account_id: 'acct-tt-0001',
  marketplace: 'THUMBTACK',
  iana_timezone: 'America/New_York',
  connected_at: '2026-07-01T00:00:00.000Z',
  disconnected_at: null,
  subscription_plan: 'PAY_PER_LEAD',
};

function ttGates(feeAt: string, opts: { window?: 'PASS' | 'FAIL'; charged?: 'PASS' | 'FAIL' } = {}) {
  return [
    gate('TT_FILING_WINDOW', opts.window ?? 'PASS', opts.window === 'FAIL' ? 'WINDOW_ELAPSED' : 'WINDOW_OPEN', 'FEE_INCURRED_AT', feeAt),
    gate('TT_FEE_IS_CHARGED', opts.charged ?? 'PASS', opts.charged === 'FAIL' ? 'FEE_NOT_CHARGED' : 'FEE_CHARGED', 'FEE_INCURRED_AT', feeAt),
    gate('TT_NOT_ALREADY_REFUNDED', 'PASS', 'NO_PRIOR_REFUND', 'FEE_INCURRED_AT', feeAt),
  ];
}

/** The TT grounds that this charge does not engage. Kept explicit so nothing is hidden. */
function ttNotApplicable(
  exclude: readonly string[],
  deliveredAt: string | null,
  feeAt: string,
  reasons: Partial<Record<string, string>> = {},
) {
  const all = [
    { code: 'TT_NUMBERS_UNRESPONSIVE', path: 'AUTOMATIC', app: 'LEAD_HAS_TT_NUMBER', anchor: 'CUSTOMER_REQUEST_SUBMITTED_AT', at: deliveredAt, reason: 'NOT_APPLICABLE_NO_TT_NUMBER' },
    { code: 'TT_TS_FLAGGED', path: 'AUTOMATIC', app: 'MARKETPLACE_FLAGGED_TRUST_AND_SAFETY', anchor: 'LEAD_DELIVERED_AT', at: deliveredAt, reason: 'NO_MARKETPLACE_FLAG' },
    { code: 'TT_DECLINED_SMART_MATCH', path: 'AUTOMATIC', app: 'MARKETPLACE_RECORDED_SMART_MATCH_DECLINE', anchor: 'LEAD_DELIVERED_AT', at: deliveredAt, reason: 'NO_SMART_MATCH_DECLINE' },
    { code: 'TT_JOB_CHANGED', path: 'REFUND_REQUEST', app: 'CHANGED_FIELD_VALUES_KNOWN', anchor: 'FEE_INCURRED_AT', at: feeAt, reason: 'CHANGE_NOT_RECORDED' },
    { code: 'TT_FIRST_CONTACT_NO_THANKS', path: 'REFUND_REQUEST', app: 'SOURCE_CHANNEL_IS_OPPORTUNITY', anchor: 'FEE_INCURRED_AT', at: feeAt, reason: 'SOURCE_CHANNEL_IS_SEARCH' },
    { code: 'TT_CALENDAR_UNAVAILABLE', path: 'REFUND_REQUEST', app: 'REQUESTED_DATE_SPECIFIC', anchor: 'FEE_INCURRED_AT', at: feeAt, reason: 'NO_SPECIFIC_DATE' },
    { code: 'TT_INVALID_PHONE', path: 'REFUND_REQUEST', app: 'CALL_ATTEMPTED_TO_LEAD_PHONE', anchor: 'FEE_INCURRED_AT', at: feeAt, reason: 'NOT_APPLICABLE_NO_SIGNAL' },
    { code: 'TT_DUPLICATE', path: 'REFUND_REQUEST', app: 'COMPARATOR_FEE_IDENTIFIED', anchor: 'FEE_INCURRED_AT', at: feeAt, reason: 'NO_COMPARATOR_FEE' },
    { code: 'TT_TOS_VIOLATION', path: 'T_AND_S_REPORT', app: 'VIOLATING_CONTENT_IDENTIFIED', anchor: 'LEAD_DELIVERED_AT', at: deliveredAt, reason: 'NO_VIOLATING_CONTENT' },
  ] as const;
  return all
    .filter((g) => !exclude.includes(g.code))
    .map((g) =>
      na(
        g.code,
        g.path,
        POLICY_TT,
        g.app,
        reasons[g.code] ?? g.reason,
        g.at,
        g.anchor,
      ),
    );
}

// ===========================================================================
// case-t-0001 — Thumbtack Numbers, project-wide silence proven
// ===========================================================================

const T1_REQUEST = '2026-08-30T14:00:00.000Z';
const T1_DELIVERED = '2026-08-30T14:02:00.000Z';
const T1_FEE = '2026-08-30T14:02:40.000Z';

const caseT1: CaseRecord = {
  claim_case_id: 'case-t-0001',
  workflow_state: 'OPEN',
  suppression_state: 'ACTIVE',
  marketplace: 'THUMBTACK',
  account: TT_ACCOUNT,
  fee: { lead_fee_id: 'fee-t-0001', external_fee_id: 'TT-FEE-9001', lead_id: 'lead-t-0001', fee_incurred_at: T1_FEE, amount: usd(6800), fee_status: 'CHARGED' },
  lead: {
    lead_id: 'lead-t-0001',
    external_lead_id: 'TT-LEAD-9001',
    customer_project_id: 'proj-t-0001',
    source_type: 'AUTOMATIC_DELIVERY',
    lead_delivered_at: T1_DELIVERED,
    lead_accepted_at: '2026-08-30T15:10:00.000Z',
    has_marketplace_number: true,
  },
  project: { customer_project_id: 'proj-t-0001', external_project_id: 'TT-PROJ-9001', customer_request_submitted_at: T1_REQUEST, project_timezone: 'America/New_York' },
  project_summary: {
    customer_display_name: 'Ingrid S.',
    city: 'Northgate',
    state: 'OH',
    zip: '43101',
    service_task_id: 'svc.roof.replacement',
    requested_date: null,
    date_flexible: null,
    source_channel: 'AUTOMATIC_DELIVERY',
  },
  funding: [{ fee_funding_allocation_id: 'alloc-t1-card', lead_fee_id: 'fee-t-0001', funding_kind: 'CARD', amount: usd(6800), created_at: T1_FEE }],
  facts: factsFor(['t1-lead-number', 't1-accept', 't1-response', 't1-insights']),
  run: mkRun({
    run_id: 'run-t-0001',
    claim_case_id: 'case-t-0001',
    lead_fee_id: 'fee-t-0001',
    filing_window_state: 'OPEN',
    filing_window_deadline_at: '2026-10-14T14:02:40.000Z',
    match_state: 'CONFIRMED',
    submission_ready: false,
    policy_versions: [POLICY_TT],
    prerequisites: ttGates(T1_FEE),
    grounds: [
      ground({
        ground_code: 'TT_NUMBERS_UNRESPONSIVE',
        resolution_path: 'AUTOMATIC',
        policy_basis: 'NAMED_GROUND',
        policy: POLICY_TT,
        policy_state: 'CURRENT',
        result: 'SUPPORTED',
        predicates: [
          pred('LEAD_HAS_TT_NUMBER', 'PASS', 'LEAD_NUMBER_IS_MARKETPLACE_RELAY', 'LEAD_DELIVERED_AT', T1_DELIVERED, {
            applicability: true,
            evidence: [ev('t1-lead-number', { temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
          pred('PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS', 'PASS', 'ACCEPTED_BEFORE_DEADLINE', 'LEAD_DELIVERED_AT', T1_DELIVERED, {
            evidence: [ev('t1-accept', { temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
          pred('PRO_RESPONDED_WITHIN_4_BUSINESS_HOURS', 'PASS', 'RESPONDED_BEFORE_DEADLINE', 'LEAD_DELIVERED_AT', T1_DELIVERED, {
            evidence: [ev('t1-response', { temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
          pred('NO_PERSONAL_CONTACT_SHARED', 'PASS', 'NO_PERSONAL_CONTACT_IN_THREAD', 'LEAD_DELIVERED_AT', T1_DELIVERED, {
            evidence: [ev('t1-response', { temporal_fit: 'COVERS_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
          pred('NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H', 'PASS', 'PROJECT_WIDE_SILENCE_PROVEN', 'CUSTOMER_REQUEST_SUBMITTED_AT', T1_REQUEST, {
            evidence: [ev('t1-insights', { temporal_fit: 'COVERS_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
        ],
      }),
      ...ttNotApplicable(['TT_NUMBERS_UNRESPONSIVE'], T1_DELIVERED, T1_FEE),
      ...refusals(POLICY_TT, T1_DELIVERED),
    ],
    recommended_actions: [
      action('WAIT_AUTO_REFUND', 1, { ground_code: 'TT_NUMBERS_UNRESPONSIVE', due_at: '2026-09-04T14:00:00.000Z' }),
    ],
    prevention: { outcome: 'NO_PREVENTABLE_SETTING', setting_type: null, rationale_code: 'CUSTOMER_SILENCE_IS_NOT_A_SETTING' },
  }),
  draft: null,
  evidence_requests: [],
  recovery: {
    charged: usd(6800),
    recovered: ZERO,
    cashable: ZERO,
    account_credit: ZERO,
    credit_expires_at: null,
    funding_mix: [{ funding_kind: 'CARD', amount: usd(6800) }],
    recoverable_if_approved: usd(6800),
    cashable_if_approved: usd(6800),
  },
  operator_notes: [],
  best_ground_code: 'TT_NUMBERS_UNRESPONSIVE',
  evidentiary_strength: 90,
  simulated: true,
};

// ===========================================================================
// case-t-0002 — another pro was answered; invalid phone unproven
// ===========================================================================

const T2_REQUEST = '2026-08-25T10:00:00.000Z';
const T2_DELIVERED = '2026-08-25T10:05:00.000Z';
const T2_FEE = '2026-08-25T10:05:36.000Z';

const caseT2: CaseRecord = {
  claim_case_id: 'case-t-0002',
  workflow_state: 'OPEN',
  suppression_state: 'ACTIVE',
  marketplace: 'THUMBTACK',
  account: TT_ACCOUNT,
  fee: { lead_fee_id: 'fee-t-0002', external_fee_id: 'TT-FEE-9014', lead_id: 'lead-t-0002', fee_incurred_at: T2_FEE, amount: usd(5200), fee_status: 'CHARGED' },
  lead: {
    lead_id: 'lead-t-0002',
    external_lead_id: 'TT-LEAD-9014',
    customer_project_id: 'proj-t-0002',
    source_type: 'AUTOMATIC_DELIVERY',
    lead_delivered_at: T2_DELIVERED,
    lead_accepted_at: '2026-08-25T11:00:00.000Z',
    has_marketplace_number: true,
  },
  project: { customer_project_id: 'proj-t-0002', external_project_id: 'TT-PROJ-9014', customer_request_submitted_at: T2_REQUEST, project_timezone: 'America/New_York' },
  project_summary: {
    customer_display_name: 'Renata C.',
    city: 'Northgate',
    state: 'OH',
    zip: '43102',
    service_task_id: 'svc.gutter.install',
    requested_date: null,
    date_flexible: null,
    source_channel: 'AUTOMATIC_DELIVERY',
  },
  funding: [{ fee_funding_allocation_id: 'alloc-t2-card', lead_fee_id: 'fee-t-0002', funding_kind: 'CARD', amount: usd(5200), created_at: T2_FEE }],
  facts: factsFor(['t2-insights-reply', 't2-voicemail', 't2-lead-phone']),
  run: mkRun({
    run_id: 'run-t-0002',
    claim_case_id: 'case-t-0002',
    lead_fee_id: 'fee-t-0002',
    filing_window_state: 'OPEN',
    filing_window_deadline_at: '2026-10-09T10:05:36.000Z',
    match_state: 'CONFIRMED',
    submission_ready: false,
    policy_versions: [POLICY_TT],
    prerequisites: ttGates(T2_FEE),
    grounds: [
      ground({
        ground_code: 'TT_NUMBERS_UNRESPONSIVE',
        resolution_path: 'AUTOMATIC',
        policy_basis: 'NAMED_GROUND',
        policy: POLICY_TT,
        policy_state: 'CURRENT',
        result: 'FAILED',
        predicates: [
          pred('LEAD_HAS_TT_NUMBER', 'PASS', 'LEAD_NUMBER_IS_MARKETPLACE_RELAY', 'LEAD_DELIVERED_AT', T2_DELIVERED, { applicability: true }),
          pred('PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS', 'PASS', 'ACCEPTED_BEFORE_DEADLINE', 'LEAD_DELIVERED_AT', T2_DELIVERED),
          pred('PRO_RESPONDED_WITHIN_4_BUSINESS_HOURS', 'PASS', 'RESPONDED_BEFORE_DEADLINE', 'LEAD_DELIVERED_AT', T2_DELIVERED),
          pred('NO_PERSONAL_CONTACT_SHARED', 'PASS', 'NO_PERSONAL_CONTACT_IN_THREAD', 'LEAD_DELIVERED_AT', T2_DELIVERED),
          pred('NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H', 'FAIL', 'REPLY_TO_ANOTHER_PRO_WITHIN_72H', 'CUSTOMER_REQUEST_SUBMITTED_AT', T2_REQUEST, {
            evidence: [ev('t2-insights-reply', { temporal_fit: 'COVERS_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
        ],
      }),
      ground({
        ground_code: 'TT_INVALID_PHONE',
        resolution_path: 'REFUND_REQUEST',
        policy_basis: 'NAMED_GROUND',
        policy: POLICY_TT,
        policy_state: 'CURRENT',
        result: 'UNPROVEN',
        missing: ['CARRIER_INVALID_RESULT'],
        predicates: [
          pred('LEAD_PHONE_KNOWN', 'PASS', 'FACT_ON_RECORD', 'FEE_INCURRED_AT', T2_FEE, {
            evidence: [ev('t2-lead-phone', { temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
          pred('CALL_ATTEMPTED_TO_LEAD_PHONE', 'PASS', 'CALL_LOGGED_TO_LEAD_NUMBER', 'FEE_INCURRED_AT', T2_FEE, {
            evidence: [ev('t2-voicemail', { temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
          pred('CARRIER_INVALID_RESULT', 'UNPROVEN', 'CARRIER_DISPOSITION_VOICEMAIL', 'FEE_INCURRED_AT', T2_FEE, {
            disjunction_group: 'invalidity',
            evidence: [ev('t2-voicemail', { temporal_fit: 'AT_ANCHOR', completeness: 'PARTIAL' })],
          }),
          pred('WRONG_OWNER_STATEMENT', 'UNPROVEN', 'NO_ARTIFACT_HELD', 'FEE_INCURRED_AT', T2_FEE, { disjunction_group: 'invalidity' }),
          pred('RELAY_FAILURE_EXCLUDED', 'PASS', 'RELAY_FAILURE_RULED_OUT', 'FEE_INCURRED_AT', T2_FEE, {
            evidence: [ev('t2-voicemail', { temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE', directness: 'DERIVED' })],
          }),
        ],
      }),
      ...ttNotApplicable(['TT_NUMBERS_UNRESPONSIVE', 'TT_INVALID_PHONE'], T2_DELIVERED, T2_FEE),
      ...refusals(POLICY_TT, T2_DELIVERED),
    ],
    recommended_actions: [
      action('COLLECT_EVIDENCE', 1, { ground_code: 'TT_INVALID_PHONE', blocked_by: ['CARRIER_INVALID_RESULT'], due_at: '2026-10-09T10:05:36.000Z' }),
    ],
    prevention: { outcome: 'NO_PREVENTABLE_SETTING', setting_type: null, rationale_code: 'CUSTOMER_CHOICE_IS_NOT_A_SETTING' },
  }),
  draft: null,
  evidence_requests: [
    {
      predicate_code: 'CARRIER_INVALID_RESULT',
      ground_code: 'TT_INVALID_PHONE',
      artifact_label: 'A carrier call detail record showing INVALID_NUMBER, DISCONNECTED or SIT_TONE for +1 555 010 0109',
      required_issuer: 'CARRIER',
      required_custodian: 'CARRIER',
      blocked_reason_code: 'CARRIER_DISPOSITION_VOICEMAIL',
      resolves_to: 'PASS',
    },
  ],
  recovery: {
    charged: usd(5200),
    recovered: ZERO,
    cashable: ZERO,
    account_credit: ZERO,
    credit_expires_at: null,
    funding_mix: [{ funding_kind: 'CARD', amount: usd(5200) }],
    recoverable_if_approved: usd(5200),
    cashable_if_approved: usd(5200),
  },
  operator_notes: [],
  best_ground_code: 'TT_INVALID_PHONE',
  evidentiary_strength: 41,
  simulated: true,
};

// ===========================================================================
// case-t-0003 — calendar snapshot captured after delivery
// ===========================================================================

const T3_DELIVERED = '2026-08-28T17:30:00.000Z';
const T3_FEE = '2026-08-28T17:30:22.000Z';

const caseT3: CaseRecord = {
  claim_case_id: 'case-t-0003',
  workflow_state: 'OPEN',
  suppression_state: 'ACTIVE',
  marketplace: 'THUMBTACK',
  account: TT_ACCOUNT,
  fee: { lead_fee_id: 'fee-t-0003', external_fee_id: 'TT-FEE-9031', lead_id: 'lead-t-0003', fee_incurred_at: T3_FEE, amount: usd(4800), fee_status: 'CHARGED' },
  lead: {
    lead_id: 'lead-t-0003',
    external_lead_id: 'TT-LEAD-9031',
    customer_project_id: 'proj-t-0003',
    source_type: 'OPPORTUNITY',
    lead_delivered_at: T3_DELIVERED,
    lead_accepted_at: '2026-08-28T17:55:00.000Z',
    has_marketplace_number: false,
  },
  project: { customer_project_id: 'proj-t-0003', external_project_id: 'TT-PROJ-9031', customer_request_submitted_at: '2026-08-28T17:20:00.000Z', project_timezone: 'America/New_York' },
  project_summary: {
    customer_display_name: 'Aiko F.',
    city: 'Westridge',
    state: 'OH',
    zip: '43202',
    service_task_id: 'svc.roof.repair',
    requested_date: '2026-09-12',
    date_flexible: false,
    source_channel: 'OPPORTUNITY',
  },
  funding: [{ fee_funding_allocation_id: 'alloc-t3-card', lead_fee_id: 'fee-t-0003', funding_kind: 'CARD', amount: usd(4800), created_at: T3_FEE }],
  facts: factsFor(['t3-requested-date', 't3-calendar-late']),
  run: mkRun({
    run_id: 'run-t-0003',
    claim_case_id: 'case-t-0003',
    lead_fee_id: 'fee-t-0003',
    filing_window_state: 'OPEN',
    filing_window_deadline_at: '2026-10-12T17:30:22.000Z',
    match_state: 'CONFIRMED',
    submission_ready: false,
    policy_versions: [POLICY_TT],
    prerequisites: ttGates(T3_FEE),
    grounds: [
      ground({
        ground_code: 'TT_CALENDAR_UNAVAILABLE',
        resolution_path: 'REFUND_REQUEST',
        policy_basis: 'NAMED_GROUND',
        policy: POLICY_TT,
        policy_state: 'CURRENT',
        result: 'UNPROVEN',
        missing: ['CALENDAR_BLOCK_COVERS_ANCHOR'],
        predicates: [
          pred('REQUESTED_DATE_SPECIFIC', 'PASS', 'REQUESTED_DATE_ON_RECORD', 'FEE_INCURRED_AT', T3_FEE, {
            applicability: true,
            evidence: [ev('t3-requested-date', { temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
          pred('REQUESTED_DATE_NOT_FLEXIBLE', 'PASS', 'NOT_FLEXIBLE_ON_RECORD', 'FEE_INCURRED_AT', T3_FEE, {
            evidence: [ev('t3-requested-date', { temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
          pred('CALENDAR_BLOCK_COVERS_ANCHOR', 'UNPROVEN', 'SNAPSHOT_CAPTURED_AFTER_ANCHOR', 'LEAD_DELIVERED_AT', T3_DELIVERED, {
            evidence: [ev('t3-calendar-late', { temporal_fit: 'AFTER_ONLY', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
        ],
      }),
      ...ttNotApplicable(['TT_CALENDAR_UNAVAILABLE'], T3_DELIVERED, T3_FEE, {
        TT_FIRST_CONTACT_NO_THANKS: 'NO_DECLINE_MESSAGE',
      }),
      ...refusals(POLICY_TT, T3_DELIVERED),
    ],
    recommended_actions: [
      action('COLLECT_EVIDENCE', 1, { ground_code: 'TT_CALENDAR_UNAVAILABLE', blocked_by: ['CALENDAR_BLOCK_COVERS_ANCHOR'], due_at: '2026-10-12T17:30:22.000Z' }),
    ],
    prevention: { outcome: 'PLATFORM_CONTROL_FAILURE', setting_type: 'CALENDAR_BLOCKED', rationale_code: 'CALENDAR_BLOCK_DID_NOT_SUPPRESS_DELIVERY' },
  }),
  draft: null,
  evidence_requests: [
    {
      predicate_code: 'CALENDAR_BLOCK_COVERS_ANCHOR',
      ground_code: 'TT_CALENDAR_UNAVAILABLE',
      artifact_label: 'A calendar export whose validity interval starts at or before 28 Aug 2026 17:30 UTC and already contains the 12 Sep block',
      required_issuer: 'MARKETPLACE',
      required_custodian: 'MARKETPLACE',
      blocked_reason_code: 'SNAPSHOT_CAPTURED_AFTER_ANCHOR',
      resolves_to: 'PASS',
    },
  ],
  recovery: {
    charged: usd(4800),
    recovered: ZERO,
    cashable: ZERO,
    account_credit: ZERO,
    credit_expires_at: null,
    funding_mix: [{ funding_kind: 'CARD', amount: usd(4800) }],
    recoverable_if_approved: usd(4800),
    cashable_if_approved: usd(4800),
  },
  operator_notes: [],
  best_ground_code: 'TT_CALENDAR_UNAVAILABLE',
  evidentiary_strength: 47,
  simulated: true,
};

// ===========================================================================
// case-t-0004 — first-party policy conflict, out of preference, no change
// ===========================================================================

const T4_DELIVERED = '2026-08-26T13:00:00.000Z';
const T4_FEE = '2026-08-26T13:00:31.000Z';

const caseT4: CaseRecord = {
  claim_case_id: 'case-t-0004',
  workflow_state: 'OPEN',
  suppression_state: 'ACTIVE',
  marketplace: 'THUMBTACK',
  account: TT_ACCOUNT,
  fee: { lead_fee_id: 'fee-t-0004', external_fee_id: 'TT-FEE-9044', lead_id: 'lead-t-0004', fee_incurred_at: T4_FEE, amount: usd(9500), fee_status: 'CHARGED' },
  lead: {
    lead_id: 'lead-t-0004',
    external_lead_id: 'TT-LEAD-9044',
    customer_project_id: 'proj-t-0004',
    source_type: 'AUTOMATIC_DELIVERY',
    lead_delivered_at: T4_DELIVERED,
    lead_accepted_at: '2026-08-26T13:40:00.000Z',
    has_marketplace_number: false,
  },
  project: { customer_project_id: 'proj-t-0004', external_project_id: 'TT-PROJ-9044', customer_request_submitted_at: '2026-08-26T12:52:00.000Z', project_timezone: 'America/New_York' },
  project_summary: {
    customer_display_name: 'Theo Q.',
    city: 'Farcastle',
    state: 'OH',
    zip: '45902',
    service_task_id: 'svc.roof.replacement',
    requested_date: null,
    date_flexible: null,
    source_channel: 'AUTOMATIC_DELIVERY',
  },
  funding: [{ fee_funding_allocation_id: 'alloc-t4-card', lead_fee_id: 'fee-t-0004', funding_kind: 'CARD', amount: usd(9500), created_at: T4_FEE }],
  facts: factsFor(['t4-preference', 't4-project-zip']),
  run: mkRun({
    run_id: 'run-t-0004',
    claim_case_id: 'case-t-0004',
    lead_fee_id: 'fee-t-0004',
    filing_window_state: 'OPEN',
    filing_window_deadline_at: '2026-10-10T13:00:31.000Z',
    match_state: 'CONFIRMED',
    submission_ready: false,
    policy_versions: [POLICY_TT],
    prerequisites: ttGates(T4_FEE),
    grounds: [
      ground({
        ground_code: 'TT_JOB_CHANGED',
        resolution_path: 'REFUND_REQUEST',
        policy_basis: 'POLICY_CONFLICT',
        policy: POLICY_TT,
        policy_state: 'CONFLICT',
        result: 'CONFLICT',
        predicates: [
          pred('ORIGINAL_FIELD_VALUES_KNOWN', 'PASS', 'FACT_ON_RECORD', 'FEE_INCURRED_AT', T4_FEE, {
            evidence: [ev('t4-project-zip', { temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
          pred('CHANGED_FIELD_VALUES_KNOWN', 'FAIL', 'CHANGE_NOT_RECORDED', 'FEE_INCURRED_AT', T4_FEE),
          pred('CHANGE_AUTHORED_BY_CUSTOMER', 'NOT_APPLICABLE', 'CHANGE_NOT_RECORDED', 'FEE_INCURRED_AT', T4_FEE, { mandatory: false }),
          pred('CHANGE_OCCURRED_AFTER_PURCHASE', 'NOT_APPLICABLE', 'CHANGE_NOT_RECORDED', 'FEE_INCURRED_AT', T4_FEE, { mandatory: false }),
          pred('CHANGE_MATERIAL_TO_PREFERENCES', 'CONFLICT', 'SOURCES_DISAGREE', 'FEE_INCURRED_AT', T4_FEE, {
            evidence: [
              ev('t4-preference', { temporal_fit: 'COVERS_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE', conflict: 'UNRESOLVED' }),
              ev('t4-project-zip', { role: 'CONTRADICTING', temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE', conflict: 'UNRESOLVED' }),
            ],
          }),
        ],
      }),
      ...ttNotApplicable(['TT_JOB_CHANGED'], T4_DELIVERED, T4_FEE),
      ...refusals(POLICY_TT, T4_DELIVERED),
    ],
    recommended_actions: [action('MANUAL_REVIEW', 1, { ground_code: 'TT_JOB_CHANGED' })],
    prevention: { outcome: 'SETTING_ALREADY_CORRECT', setting_type: 'TRAVEL_AREA', rationale_code: 'TRAVEL_AREA_EXCLUDED_THIS_ZIP_AT_DELIVERY' },
  }),
  draft: null,
  evidence_requests: [],
  recovery: {
    charged: usd(9500),
    recovered: ZERO,
    cashable: ZERO,
    account_credit: ZERO,
    credit_expires_at: null,
    funding_mix: [{ funding_kind: 'CARD', amount: usd(9500) }],
    recoverable_if_approved: usd(9500),
    cashable_if_approved: usd(9500),
  },
  operator_notes: [
    { case_event_id: 'evt-t4-1', note_code: 'AWAITING_MARKETPLACE_RESPONSE', occurred_at: '2026-08-28T12:00:00.000Z', actor_label: 'Operator' },
  ],
  best_ground_code: 'TT_JOB_CHANGED',
  evidentiary_strength: 44,
  simulated: true,
};

// ===========================================================================
// case-t-0005 — unmatched charge. A first-class queue, not a hidden one.
// ===========================================================================

const T5_FEE = '2026-08-31T07:44:00.000Z';

const caseT5: CaseRecord = {
  claim_case_id: 'case-t-0005',
  workflow_state: 'OPEN',
  suppression_state: 'ACTIVE',
  marketplace: 'THUMBTACK',
  account: TT_ACCOUNT,
  fee: { lead_fee_id: 'fee-t-0005', external_fee_id: 'TT-FEE-9052', lead_id: null, fee_incurred_at: T5_FEE, amount: usd(7200), fee_status: 'CHARGED' },
  lead: null,
  project: null,
  project_summary: null,
  funding: [{ fee_funding_allocation_id: 'alloc-t5-card', lead_fee_id: 'fee-t-0005', funding_kind: 'CARD', amount: usd(7200), created_at: T5_FEE }],
  facts: [],
  run: mkRun({
    run_id: 'run-t-0005',
    claim_case_id: 'case-t-0005',
    lead_fee_id: 'fee-t-0005',
    filing_window_state: 'OPEN',
    filing_window_deadline_at: '2026-10-15T07:44:00.000Z',
    match_state: 'UNMATCHED',
    submission_ready: false,
    policy_versions: [POLICY_TT],
    prerequisites: ttGates(T5_FEE),
    grounds: [
      ...ttNotApplicable([], null, T5_FEE, {
        TT_NUMBERS_UNRESPONSIVE: 'MATCH_NOT_CONFIRMED',
        TT_TS_FLAGGED: 'MATCH_NOT_CONFIRMED',
        TT_DECLINED_SMART_MATCH: 'MATCH_NOT_CONFIRMED',
        TT_JOB_CHANGED: 'MATCH_NOT_CONFIRMED',
        TT_FIRST_CONTACT_NO_THANKS: 'MATCH_NOT_CONFIRMED',
        TT_CALENDAR_UNAVAILABLE: 'MATCH_NOT_CONFIRMED',
        TT_INVALID_PHONE: 'MATCH_NOT_CONFIRMED',
        TT_DUPLICATE: 'MATCH_NOT_CONFIRMED',
        TT_TOS_VIOLATION: 'MATCH_NOT_CONFIRMED',
      }),
      ...refusals(POLICY_TT, null),
    ],
    recommended_actions: [
      action('COLLECT_EVIDENCE', 1, { blocked_by: [], due_at: '2026-10-15T07:44:00.000Z' }),
      action('MANUAL_REVIEW', 2),
    ],
    prevention: null,
  }),
  draft: null,
  evidence_requests: [],
  recovery: {
    charged: usd(7200),
    recovered: ZERO,
    cashable: ZERO,
    account_credit: ZERO,
    credit_expires_at: null,
    funding_mix: [{ funding_kind: 'CARD', amount: usd(7200) }],
    recoverable_if_approved: ZERO,
    cashable_if_approved: ZERO,
  },
  operator_notes: [],
  best_ground_code: null,
  evidentiary_strength: 5,
  simulated: true,
};

// ===========================================================================
// case-t-0006 — job changed, SUPPORTED, but the fee was promo-funded
// ===========================================================================

const T6_DELIVERED = '2026-08-21T12:00:00.000Z';
const T6_FEE = '2026-08-21T12:00:29.000Z';

const caseT6: CaseRecord = {
  claim_case_id: 'case-t-0006',
  workflow_state: 'STAGED',
  suppression_state: 'ACTIVE',
  marketplace: 'THUMBTACK',
  account: TT_ACCOUNT,
  fee: { lead_fee_id: 'fee-t-0006', external_fee_id: 'TT-FEE-9055', lead_id: 'lead-t-0006', fee_incurred_at: T6_FEE, amount: usd(8000), fee_status: 'CHARGED' },
  lead: {
    lead_id: 'lead-t-0006',
    external_lead_id: 'TT-LEAD-9055',
    customer_project_id: 'proj-t-0006',
    source_type: 'AUTOMATIC_DELIVERY',
    lead_delivered_at: T6_DELIVERED,
    lead_accepted_at: '2026-08-21T12:35:00.000Z',
    has_marketplace_number: false,
  },
  project: { customer_project_id: 'proj-t-0006', external_project_id: 'TT-PROJ-9055', customer_request_submitted_at: '2026-08-21T11:50:00.000Z', project_timezone: 'America/New_York' },
  project_summary: {
    customer_display_name: 'Ottilie G.',
    city: 'Eastmoor',
    state: 'OH',
    zip: '43302',
    service_task_id: 'svc.roof.replacement',
    requested_date: null,
    date_flexible: null,
    source_channel: 'AUTOMATIC_DELIVERY',
  },
  funding: [{ fee_funding_allocation_id: 'alloc-t6-promo', lead_fee_id: 'fee-t-0006', funding_kind: 'PROMOTIONAL', amount: usd(8000), created_at: T6_FEE }],
  facts: factsFor(['t6-original', 't6-changed', 't6-preferences']),
  run: mkRun({
    run_id: 'run-t-0006',
    claim_case_id: 'case-t-0006',
    lead_fee_id: 'fee-t-0006',
    filing_window_state: 'OPEN',
    filing_window_deadline_at: '2026-10-05T12:00:29.000Z',
    match_state: 'CONFIRMED',
    submission_ready: true,
    submission_ready_ground_code: 'TT_JOB_CHANGED',
    policy_versions: [POLICY_TT],
    prerequisites: ttGates(T6_FEE),
    grounds: [
      ground({
        ground_code: 'TT_JOB_CHANGED',
        resolution_path: 'REFUND_REQUEST',
        policy_basis: 'NAMED_GROUND',
        policy: POLICY_TT,
        policy_state: 'CURRENT',
        result: 'SUPPORTED',
        predicates: [
          pred('ORIGINAL_FIELD_VALUES_KNOWN', 'PASS', 'FACT_ON_RECORD', 'FEE_INCURRED_AT', T6_FEE, {
            evidence: [ev('t6-original', { temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
          pred('CHANGED_FIELD_VALUES_KNOWN', 'PASS', 'FACT_ON_RECORD', 'FEE_INCURRED_AT', T6_FEE, {
            evidence: [ev('t6-changed', { temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
          pred('CHANGE_AUTHORED_BY_CUSTOMER', 'PASS', 'CHANGE_AUTHOR_IS_CUSTOMER', 'FEE_INCURRED_AT', T6_FEE, {
            evidence: [ev('t6-changed', { temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
          pred('CHANGE_OCCURRED_AFTER_PURCHASE', 'PASS', 'CHANGE_RECORDED_AFTER_FEE', 'FEE_INCURRED_AT', T6_FEE, {
            evidence: [ev('t6-changed', { temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE', directness: 'DERIVED' })],
          }),
          pred('CHANGE_MATERIAL_TO_PREFERENCES', 'PASS', 'CHANGE_CROSSES_STATED_PREFERENCE', 'FEE_INCURRED_AT', T6_FEE, {
            evidence: [ev('t6-preferences', { temporal_fit: 'COVERS_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE', directness: 'DERIVED' })],
          }),
        ],
      }),
      ...ttNotApplicable(['TT_JOB_CHANGED'], T6_DELIVERED, T6_FEE),
      ...refusals(POLICY_TT, T6_DELIVERED),
    ],
    recommended_actions: [action('STAGE_SUBMISSION', 1, { ground_code: 'TT_JOB_CHANGED', due_at: '2026-10-05T12:00:29.000Z' })],
    prevention: { outcome: 'NO_PREVENTABLE_SETTING', setting_type: null, rationale_code: 'CUSTOMER_MOVED_THE_JOB_AFTER_PURCHASE' },
  }),
  draft: {
    draft_version_id: 'draft-t-0006-v1',
    evaluation_run_id: 'run-t-0006',
    ground_code: 'TT_JOB_CHANGED',
    resolution_path: 'REFUND_REQUEST',
    submission_channel_label: 'Thumbtack Pro app → Leads → this lead → Get help → Request a refund',
    submission_fields: [
      { field_label: 'Lead ID', field_value: 'TT-LEAD-9055', source_code: 'FEE_RECORD' },
      { field_label: 'Project ID', field_value: 'TT-PROJ-9055', source_code: 'FEE_RECORD' },
      { field_label: 'Charge date', field_value: '2026-08-21', source_code: 'FEE_RECORD' },
      { field_label: 'Charge amount', field_value: '$80.00', source_code: 'FEE_RECORD' },
      { field_label: 'Refund reason (Thumbtack’s own list)', field_value: 'The customer changed the job significantly', source_code: 'POLICY_TT_2026_07' },
      { field_label: 'Field that changed', field_value: 'Project ZIP', source_code: 'FACT_CHANGE_LOG' },
      { field_label: 'Changed at', field_value: '2026-08-23 18:44Z', source_code: 'FACT_CHANGE_LOG' },
    ],
    sentences: [
      {
        sentence_id: 's1',
        text: 'On 21 August 2026 this account was charged $80.00 for lead TT-LEAD-9055 on project TT-PROJ-9055.',
        provenance: [{ kind: 'FEE_RECORD', predicate_code: null, fact_id: null, policy_version_code: null }],
      },
      {
        sentence_id: 's2',
        text: 'At purchase the project was recorded in ZIP 43302, which is inside the travel area set on this account.',
        provenance: [{ kind: 'PREDICATE', predicate_code: 'ORIGINAL_FIELD_VALUES_KNOWN', fact_id: 't6-original', policy_version_code: null }],
      },
      {
        sentence_id: 's3',
        text: 'On 23 August 2026 at 18:44 UTC — two days after the charge — the customer changed the project ZIP to 45901.',
        provenance: [{ kind: 'PREDICATE', predicate_code: 'CHANGE_OCCURRED_AFTER_PURCHASE', fact_id: 't6-changed', policy_version_code: null }],
      },
      {
        sentence_id: 's4',
        text: 'The change log records the customer as the author of that change.',
        provenance: [{ kind: 'PREDICATE', predicate_code: 'CHANGE_AUTHORED_BY_CUSTOMER', fact_id: 't6-changed', policy_version_code: null }],
      },
      {
        sentence_id: 's5',
        text: 'ZIP 45901 falls outside the travel area recorded on this account at the time of purchase, so the change is material to the preferences the lead was sold against.',
        provenance: [{ kind: 'PREDICATE', predicate_code: 'CHANGE_MATERIAL_TO_PREFERENCES', fact_id: 't6-preferences', policy_version_code: null }],
      },
      {
        sentence_id: 's6',
        text: 'Thumbtack’s published refund policy lists a significant post-purchase change to the job as a reason it refunds. Thumbtack retains sole discretion over the outcome.',
        provenance: [{ kind: 'POLICY', predicate_code: null, fact_id: null, policy_version_code: 'TT_LEAD_REFUND_2026_09' }],
      },
    ],
    attachments: [
      { artifact_id: 'art-t6-change-log', label: 'Project change log for TT-PROJ-9055', sha256: 'c1', required: true, held: true },
      { artifact_id: 'art-t6-lead-export', label: 'Lead export row at purchase', sha256: 'c2', required: true, held: true },
      { artifact_id: 'art-t6-settings', label: 'Travel-area settings export valid at purchase', sha256: 'c3', required: true, held: true },
    ],
    payload_hash: 'h-t6',
    simulated: true,
  },
  evidence_requests: [],
  recovery: {
    charged: usd(8000),
    recovered: ZERO,
    cashable: ZERO,
    account_credit: ZERO,
    credit_expires_at: null,
    funding_mix: [{ funding_kind: 'PROMOTIONAL', amount: usd(8000) }],
    recoverable_if_approved: usd(8000),
    cashable_if_approved: ZERO,
  },
  operator_notes: [],
  best_ground_code: 'TT_JOB_CHANGED',
  evidentiary_strength: 86,
  simulated: true,
};

// ===========================================================================
// case-t-0007 — Trust & Safety report. No refund is asserted.
// ===========================================================================

const T7_DELIVERED = '2026-08-31T10:00:00.000Z';
const T7_FEE = '2026-08-31T10:00:19.000Z';

const caseT7: CaseRecord = {
  claim_case_id: 'case-t-0007',
  workflow_state: 'OPEN',
  suppression_state: 'ACTIVE',
  marketplace: 'THUMBTACK',
  account: TT_ACCOUNT,
  fee: { lead_fee_id: 'fee-t-0007', external_fee_id: 'TT-FEE-9071', lead_id: 'lead-t-0007', fee_incurred_at: T7_FEE, amount: usd(5500), fee_status: 'CHARGED' },
  lead: {
    lead_id: 'lead-t-0007',
    external_lead_id: 'TT-LEAD-9071',
    customer_project_id: 'proj-t-0007',
    source_type: 'OPPORTUNITY',
    lead_delivered_at: T7_DELIVERED,
    lead_accepted_at: '2026-08-31T10:30:00.000Z',
    has_marketplace_number: true,
  },
  project: { customer_project_id: 'proj-t-0007', external_project_id: 'TT-PROJ-9071', customer_request_submitted_at: '2026-08-31T09:52:00.000Z', project_timezone: 'America/New_York' },
  project_summary: {
    customer_display_name: 'Sylvie M.',
    city: 'Westridge',
    state: 'OH',
    zip: '43201',
    service_task_id: 'svc.siding.install',
    requested_date: null,
    date_flexible: null,
    source_channel: 'OPPORTUNITY',
  },
  funding: [{ fee_funding_allocation_id: 'alloc-t7-card', lead_fee_id: 'fee-t-0007', funding_kind: 'CARD', amount: usd(5500), created_at: T7_FEE }],
  facts: factsFor(['t7-content', 't7-tos']),
  run: mkRun({
    run_id: 'run-t-0007',
    claim_case_id: 'case-t-0007',
    lead_fee_id: 'fee-t-0007',
    filing_window_state: 'OPEN',
    filing_window_deadline_at: '2026-10-15T10:00:19.000Z',
    match_state: 'CONFIRMED',
    submission_ready: false,
    policy_versions: [POLICY_TT],
    prerequisites: ttGates(T7_FEE),
    grounds: [
      ground({
        ground_code: 'TT_TOS_VIOLATION',
        resolution_path: 'T_AND_S_REPORT',
        policy_basis: 'NAMED_GROUND',
        policy: POLICY_TT,
        policy_state: 'CURRENT',
        result: 'SUPPORTED',
        predicates: [
          pred('VIOLATING_CONTENT_IDENTIFIED', 'PASS', 'CONTENT_ARTIFACT_ON_RECORD', 'LEAD_DELIVERED_AT', T7_DELIVERED, {
            applicability: true,
            evidence: [ev('t7-content', { temporal_fit: 'AT_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
          pred('TOS_CLAUSE_CITED', 'PASS', 'TOS_CLAUSE_ON_RECORD', 'LEAD_DELIVERED_AT', T7_DELIVERED, {
            evidence: [ev('t7-tos', { temporal_fit: 'COVERS_ANCHOR', completeness: 'COMPLETE_FOR_PREDICATE' })],
          }),
        ],
      }),
      ...ttNotApplicable(['TT_TOS_VIOLATION'], T7_DELIVERED, T7_FEE, {
        TT_FIRST_CONTACT_NO_THANKS: 'NO_DECLINE_MESSAGE',
      }),
      ...refusals(POLICY_TT, T7_DELIVERED),
    ],
    recommended_actions: [action('ROUTE_TO_T_AND_S', 1, { ground_code: 'TT_TOS_VIOLATION' })],
    prevention: { outcome: 'NO_PREVENTABLE_SETTING', setting_type: null, rationale_code: 'CONTENT_MODERATION_IS_MARKETPLACE_SIDE' },
  }),
  draft: null,
  evidence_requests: [],
  recovery: {
    charged: usd(5500),
    recovered: ZERO,
    cashable: ZERO,
    account_credit: ZERO,
    credit_expires_at: null,
    funding_mix: [{ funding_kind: 'CARD', amount: usd(5500) }],
    recoverable_if_approved: ZERO,
    cashable_if_approved: ZERO,
  },
  operator_notes: [],
  best_ground_code: 'TT_TOS_VIOLATION',
  evidentiary_strength: 79,
  simulated: true,
};

export const TT_CASES: readonly CaseRecord[] = [caseT1, caseT2, caseT3, caseT4, caseT5, caseT6, caseT7];
