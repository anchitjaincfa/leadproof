/**
 * Test factories for the Thumbtack rule suites. Agent 3.
 *
 * Every value is synthetic and every instant is a literal — no `Date.now()` anywhere.
 *
 * THE BASELINE SCENARIO is a clean Thumbtack Numbers auto-refund:
 *   customer request 08:30 EDT · lead delivered 09:00 EDT · accepted 09:30 · pro replied 09:20 ·
 *   four-business-hour deadline 12:30 EDT (measured from THE REQUEST, not from delivery) ·
 *   nothing shared off-platform · complete OWN_MESSAGES coverage · project-wide competition
 *   insights captured at the 72h deadline reporting zero replying pros.
 * Each test then breaks exactly one thing.
 */

import type {
  ContactEventInput,
  CoverageInterval,
  CustomerProjectInput,
  EvaluationInput,
  EvidenceFact,
  FinancialTransactionInput,
  GroundEvaluationDraft,
  Instant,
  LeadFeeInput,
  LeadInput,
  MarketplaceAccountInput,
  PredicateEvaluation,
  SettingObservationInput,
} from '@/contracts/evaluation';
import type { PredicateCode } from '@/contracts/enums';
import { THUMBTACK_POLICY_V2026_09 } from '@/policy/thumbtack/policy';
import type { ThumbtackContext } from '@/policy/thumbtack/support';

export const ACCOUNT_TZ = 'America/New_York';
/** Deliberately different from the account zone — business hours must ignore it. */
export const PROJECT_TZ = 'America/Los_Angeles';

export const ACCOUNT_ID = '00000000-0000-4000-8000-00000000a001';
export const TENANT_ID = '00000000-0000-4000-8000-000000000001';
export const CLAIM_CASE_ID = '00000000-0000-4000-8000-00000000c001';
export const PROJECT_ID = '00000000-0000-4000-8000-00000000p001';
export const LEAD_ID = '00000000-0000-4000-8000-00000000l001';
export const FEE_ID = '00000000-0000-4000-8000-00000000f001';

export const EXTERNAL_PROJECT_ID = 'tt-project-0001';
export const EXTERNAL_LEAD_ID = 'tt-lead-0001';
export const EXTERNAL_FEE_ID = 'tt-fee-0001';

/** 08:30 EDT. */
export const REQUEST_AT: Instant = '2026-06-01T12:30:00.000Z';
/** 09:00 EDT. */
export const DELIVERED_AT: Instant = '2026-06-01T13:00:00.000Z';
/** 09:30 EDT. */
export const ACCEPTED_AT: Instant = '2026-06-01T13:30:00.000Z';
export const FEE_AT: Instant = '2026-06-01T13:05:00.000Z';
/**
 * `addBusinessHours(REQUEST_AT, 4, ACCOUNT_TZ)` — 12:30 EDT.
 *
 * THE deadline is anchored to the CUSTOMER'S REQUEST, not to delivery: "you accepted the lead and
 * sent a response within four business hours OF THE REQUEST". Delivery is 30 minutes later than
 * the request in this fixture precisely so a delivery-anchored regression is visible — it would
 * land on 17:00:00Z instead.
 */
export const DEADLINE_4BH: Instant = '2026-06-01T16:30:00.000Z';
/** What the deadline WOULD be if it were (wrongly) anchored to delivery. Never expected to pass. */
export const DEADLINE_4BH_IF_DELIVERY_ANCHORED: Instant = '2026-06-01T17:00:00.000Z';
/** `REQUEST_AT + 72h`. */
export const DEADLINE_72H: Instant = '2026-06-04T12:30:00.000Z';
export const CLOCK: Instant = '2026-06-05T12:00:00.000Z';

export function account(over: Partial<MarketplaceAccountInput> = {}): MarketplaceAccountInput {
  return {
    marketplace_account_id: ACCOUNT_ID,
    marketplace: 'THUMBTACK',
    iana_timezone: ACCOUNT_TZ,
    connected_at: '2026-01-01T00:00:00.000Z',
    disconnected_at: null,
    subscription_plan: 'PAY_PER_LEAD',
    ...over,
  };
}

export function project(over: Partial<CustomerProjectInput> = {}): CustomerProjectInput {
  return {
    customer_project_id: PROJECT_ID,
    external_project_id: EXTERNAL_PROJECT_ID,
    customer_request_submitted_at: REQUEST_AT,
    project_timezone: PROJECT_TZ,
    ...over,
  };
}

export function lead(over: Partial<LeadInput> = {}): LeadInput {
  return {
    lead_id: LEAD_ID,
    external_lead_id: EXTERNAL_LEAD_ID,
    customer_project_id: PROJECT_ID,
    source_type: 'AUTOMATIC_DELIVERY',
    lead_delivered_at: DELIVERED_AT,
    lead_accepted_at: ACCEPTED_AT,
    has_marketplace_number: true,
    ...over,
  };
}

export function fee(over: Partial<LeadFeeInput> = {}): LeadFeeInput {
  return {
    lead_fee_id: FEE_ID,
    external_fee_id: EXTERNAL_FEE_ID,
    lead_id: LEAD_ID,
    fee_incurred_at: FEE_AT,
    amount: { amount_minor: 8000, currency: 'USD' },
    fee_status: 'CHARGED',
    ...over,
  };
}

export function fact(
  over: Partial<EvidenceFact> & Pick<EvidenceFact, 'fact_id' | 'fact_type'>,
): EvidenceFact {
  return {
    artifact_id: `artifact-${over.fact_id}`,
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    source_locator: `locator/${over.fact_id}`,
    event_at: null,
    valid_from: null,
    valid_to: null,
    captured_at: CLOCK,
    extraction_method: 'MARKETPLACE_EXPORT',
    extractor_version: '1.0.0',
    raw_value: null,
    normalized_value: null,
    supersedes_fact_id: null,
    ...over,
  };
}

export function contactEvent(
  over: Partial<ContactEventInput> & Pick<ContactEventInput, 'contact_event_id'>,
): ContactEventInput {
  return {
    customer_project_id: PROJECT_ID,
    lead_id: LEAD_ID,
    fact_id: `fact-${over.contact_event_id}`,
    actor_party: 'PRO',
    pro_scope: 'THIS_PRO',
    channel: 'MESSENGER',
    event_type: 'OUTBOUND_MESSAGE',
    occurred_at: DELIVERED_AT,
    disposition: null,
    contains_pro_personal_contact: false,
    ...over,
  };
}

export function setting(
  over: Partial<SettingObservationInput> &
    Pick<SettingObservationInput, 'setting_observation_id' | 'setting_type'>,
): SettingObservationInput {
  return {
    marketplace_account_id: ACCOUNT_ID,
    fact_id: `fact-${over.setting_observation_id}`,
    normalized_value: null,
    valid_from: '2026-01-01T00:00:00.000Z',
    valid_to: null,
    observed_at: '2026-01-01T00:00:00.000Z',
    ...over,
  };
}

export function coverage(over: Partial<CoverageInterval> = {}): CoverageInterval {
  return {
    marketplace_account_id: ACCOUNT_ID,
    stream: 'OWN_MESSAGES',
    starts_at: '2026-01-01T00:00:00.000Z',
    ends_at: null,
    status: 'COMPLETE',
    gap_reason: null,
    ...over,
  };
}

export function transaction(
  over: Partial<FinancialTransactionInput> &
    Pick<FinancialTransactionInput, 'financial_transaction_id'>,
): FinancialTransactionInput {
  return {
    transaction_kind: 'REFUND_CREDIT',
    direction: 'CREDIT',
    occurred_at: CLOCK,
    amount: { amount_minor: 8000, currency: 'USD' },
    expires_at: null,
    reverses_transaction_id: null,
    ...over,
  };
}

/** The pro's own on-platform reply, 20 minutes after delivery — comfortably inside 4bh. */
export function proRepliedFast(): ContactEventInput {
  return contactEvent({
    contact_event_id: 'ce-pro-reply',
    occurred_at: '2026-06-01T13:20:00.000Z',
  });
}

/** The project-wide fact — the ONLY thing that may PASS the 72h negative predicate. */
export function competitionInsights(
  over: {
    readonly captured_at?: Instant;
    readonly external_project_id?: string;
    readonly completeness?: 'COMPLETE_FOR_PREDICATE' | 'PARTIAL' | 'UNKNOWN';
    readonly covers_all_contacted_pros?: boolean;
    readonly contacted_pro_count?: number;
    readonly replied_pro_count?: number;
  } = {},
): EvidenceFact {
  return fact({
    fact_id: 'fact-competition-insights',
    fact_type: 'COMPETITION_INSIGHTS',
    captured_at: over.captured_at ?? DEADLINE_72H,
    normalized_value: {
      external_project_id: over.external_project_id ?? EXTERNAL_PROJECT_ID,
      completeness: over.completeness ?? 'COMPLETE_FOR_PREDICATE',
      covers_all_contacted_pros: over.covers_all_contacted_pros ?? true,
      contacted_pro_count: over.contacted_pro_count ?? 3,
      replied_pro_count: over.replied_pro_count ?? 0,
    },
  });
}

export function makeInput(over: Partial<EvaluationInput> = {}): EvaluationInput {
  return {
    tenant_id: TENANT_ID,
    claim_case_id: CLAIM_CASE_ID,
    account: account(),
    fee: fee(),
    lead: lead(),
    project: project(),
    match_state: 'CONFIRMED',
    funding: [],
    contact_events: [proRepliedFast()],
    settings: [],
    facts: [competitionInsights()],
    coverage: [coverage()],
    transactions: [],
    comparator_fees: [],
    comparator_leads: [],
    claim_staged_at: null,
    claim_submitted_at: null,
    prior_submission_count: 0,
    ...over,
  };
}

export function makeContext(over: Partial<EvaluationInput> = {}, clock: Instant = CLOCK): ThumbtackContext {
  return { input: makeInput(over), clock, version: THUMBTACK_POLICY_V2026_09 };
}

export function predicateOf(
  draft: GroundEvaluationDraft,
  code: PredicateCode,
): PredicateEvaluation {
  const found = draft.predicates.find((p) => p.predicate_code === code);
  if (found === undefined) throw new Error(`predicate ${code} not emitted on ${draft.ground_code}`);
  return found;
}

export function resultOf(draft: GroundEvaluationDraft, code: PredicateCode): string {
  return predicateOf(draft, code).result;
}
