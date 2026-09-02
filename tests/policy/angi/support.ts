/**
 * LEADPROOF — ANGI TEST SUPPORT
 *
 * Builders only. No assertions live here, and vitest does not collect this file (the suite glob
 * is `tests/**\/*.test.ts`). Every identifier is drawn from the closed persona registry or the
 * structural allowlist in CONTRACT.md §0.3, so fixtures stay synthetic by construction.
 */

import type { GroundCode, PredicateCode } from '@/contracts/enums';
import type {
  ContactEventInput,
  CoverageInterval,
  CustomerProjectInput,
  EvaluationInput,
  EvidenceFact,
  GroundEvaluation,
  Instant,
  LeadFeeInput,
  LeadInput,
  MarketplaceAccountInput,
  PredicateEvaluation,
  SettingObservationInput,
} from '@/contracts/evaluation';
import { DEMO_TENANT, ENABLED_ZIPS, TAXONOMY_VERSION } from '@/contracts/personas';

export const DELIVERED_AT: Instant = '2026-08-01T10:00:00.000Z';
export const FEE_AT: Instant = '2026-08-01T13:00:00.000Z';
export const MS_HOUR = 3_600_000;
export const MS_DAY = 86_400_000;

export function shift(instant: Instant, ms: number): Instant {
  return new Date(Date.parse(instant) + ms).toISOString();
}

export const ANGI_ACCOUNT: MarketplaceAccountInput = {
  marketplace_account_id: 'acct-angi-0001',
  marketplace: 'ANGI',
  iana_timezone: 'America/New_York',
  connected_at: '2026-01-01T00:00:00.000Z',
  disconnected_at: null,
  subscription_plan: 'PAY_PER_LEAD',
};

export const ANGI_PROJECT: CustomerProjectInput = {
  customer_project_id: 'proj-0001',
  external_project_id: 'ANGI-PROJ-0001',
  customer_request_submitted_at: null,
  project_timezone: null,
};

export function lead(overrides: Partial<LeadInput> = {}): LeadInput {
  return {
    lead_id: 'lead-0001',
    external_lead_id: 'ANGI-LEAD-0001',
    customer_project_id: 'proj-0001',
    source_type: 'AUTOMATIC_DELIVERY',
    lead_delivered_at: DELIVERED_AT,
    lead_accepted_at: null,
    has_marketplace_number: null,
    ...overrides,
  };
}

export function fee(overrides: Partial<LeadFeeInput> = {}): LeadFeeInput {
  return {
    lead_fee_id: 'fee-0001',
    external_fee_id: 'ANGI-FEE-0001',
    lead_id: 'lead-0001',
    fee_incurred_at: FEE_AT,
    amount: { amount_minor: 8000, currency: 'USD' },
    fee_status: 'CHARGED',
    ...overrides,
  };
}

export function fact(overrides: Partial<EvidenceFact> = {}): EvidenceFact {
  return {
    fact_id: 'fact-0001',
    artifact_id: 'art-0001',
    fact_type: 'LEAD_PHONE',
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    source_locator: 'ANGI-SIM-88120',
    event_at: DELIVERED_AT,
    valid_from: null,
    valid_to: null,
    captured_at: DELIVERED_AT,
    extraction_method: 'MARKETPLACE_EXPORT',
    extractor_version: '1',
    raw_value: null,
    normalized_value: null,
    supersedes_fact_id: null,
    ...overrides,
  };
}

export function call(overrides: Partial<ContactEventInput> = {}): ContactEventInput {
  return {
    contact_event_id: 'evt-0001',
    customer_project_id: 'proj-0001',
    lead_id: 'lead-0001',
    fact_id: 'fact-call-0001',
    actor_party: 'PRO',
    pro_scope: 'THIS_PRO',
    channel: 'PHONE',
    event_type: 'OUTBOUND_CALL_ATTEMPT',
    occurred_at: shift(DELIVERED_AT, MS_HOUR),
    disposition: 'NO_ANSWER',
    contains_pro_personal_contact: null,
    ...overrides,
  };
}

export function message(overrides: Partial<ContactEventInput> = {}): ContactEventInput {
  return call({
    contact_event_id: 'evt-msg-0001',
    fact_id: 'fact-msg-0001',
    channel: 'MESSENGER',
    event_type: 'OUTBOUND_MESSAGE',
    disposition: null,
    ...overrides,
  });
}

export function setting(
  overrides: Partial<SettingObservationInput> = {},
): SettingObservationInput {
  return {
    setting_observation_id: 'evt-setting-0001',
    marketplace_account_id: 'acct-angi-0001',
    fact_id: 'fact-setting-0001',
    setting_type: 'ENABLED_ZIPS',
    normalized_value: { zips: [...ENABLED_ZIPS], taxonomy_version: TAXONOMY_VERSION },
    valid_from: '2026-07-01T00:00:00.000Z',
    valid_to: null,
    observed_at: '2026-07-01T00:00:00.000Z',
    ...overrides,
  };
}

export function coverage(overrides: Partial<CoverageInterval> = {}): CoverageInterval {
  return {
    marketplace_account_id: 'acct-angi-0001',
    stream: 'SETTINGS',
    starts_at: '2026-01-01T00:00:00.000Z',
    ends_at: null,
    status: 'COMPLETE',
    gap_reason: null,
    ...overrides,
  };
}

export function input(overrides: Partial<EvaluationInput> = {}): EvaluationInput {
  return {
    tenant_id: DEMO_TENANT.tenant_id,
    claim_case_id: 'case-0001',
    account: ANGI_ACCOUNT,
    fee: fee(),
    lead: lead(),
    project: ANGI_PROJECT,
    match_state: 'CONFIRMED',
    funding: [],
    contact_events: [],
    settings: [],
    facts: [],
    coverage: [],
    transactions: [],
    comparator_fees: [],
    comparator_leads: [],
    claim_staged_at: null,
    claim_submitted_at: null,
    prior_submission_count: 0,
    ...overrides,
  };
}

export function groundOf(
  grounds: readonly GroundEvaluation[],
  code: GroundCode,
): GroundEvaluation {
  const found = grounds.find((g) => g.ground_code === code);
  if (found === undefined) throw new Error(`ground not emitted: ${code}`);
  return found;
}

/** Accepts a GroundEvaluation or a pre-roll-up draft — it only ever reads `predicates`. */
export function predicateOf(
  ground: Pick<GroundEvaluation, 'predicates'>,
  code: PredicateCode,
): PredicateEvaluation {
  const found = ground.predicates.find((p) => p.predicate_code === code);
  if (found === undefined) throw new Error(`predicate not emitted: ${code}`);
  return found;
}
