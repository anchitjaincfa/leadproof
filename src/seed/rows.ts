/**
 * LEADPROOF — SEED -> CANONICAL IMPORT ROWS
 *
 * OWNER: Agent 5.
 *
 * The seed is not a pile of pre-built objects. It is expressed as the SAME six canonical import
 * formats a real marketplace export would arrive in, and it is loaded by running it through the
 * same `ingest()` the product uses. If the seed stops importing cleanly, the import format broke.
 */

import type { CoverageInterval, Instant, MarketplaceAccountInput } from '@/contracts/evaluation';
import type { Marketplace } from '@/contracts/enums';
import {
  DEMO_TENANT,
  ENABLED_SERVICE_TASKS,
  ENABLED_ZIPS,
  MARKETPLACE_ACCOUNTS,
  PERSONAS,
  TAXONOMY_VERSION,
  type Persona,
} from '@/contracts/personas';
import type { IngestKind } from '@/engine/ingest/types';
import { atHours } from './anchor';
import { SEED_CASES, type SeedCaseSpec } from './cases';

export interface SeedAccount {
  readonly marketplace: Marketplace;
  readonly marketplace_account_id: string;
  readonly external_account_id: string;
  readonly iana_timezone: string;
  /** The token used in every simulated external id for this marketplace. */
  readonly id_prefix: 'ANGI' | 'TT';
  /** The lowercase slug used in artifact ids. */
  readonly slug: 'angi' | 'tt';
}

export const SEED_ACCOUNTS: readonly SeedAccount[] = [
  {
    marketplace: 'ANGI',
    marketplace_account_id: MARKETPLACE_ACCOUNTS.ANGI.marketplace_account_id,
    external_account_id: MARKETPLACE_ACCOUNTS.ANGI.external_account_id,
    iana_timezone: MARKETPLACE_ACCOUNTS.ANGI.iana_timezone,
    id_prefix: 'ANGI',
    slug: 'angi',
  },
  {
    marketplace: 'THUMBTACK',
    marketplace_account_id: MARKETPLACE_ACCOUNTS.THUMBTACK.marketplace_account_id,
    external_account_id: MARKETPLACE_ACCOUNTS.THUMBTACK.external_account_id,
    iana_timezone: MARKETPLACE_ACCOUNTS.THUMBTACK.iana_timezone,
    id_prefix: 'TT',
    slug: 'tt',
  },
];

export const SEED_TENANT_ID = DEMO_TENANT.tenant_id;

export function accountFor(marketplace: Marketplace): SeedAccount {
  const account = SEED_ACCOUNTS.find((candidate) => candidate.marketplace === marketplace);
  if (account === undefined) throw new Error('SEED_UNKNOWN_MARKETPLACE');
  return account;
}

export const SEED_MARKETPLACE_ACCOUNTS: readonly MarketplaceAccountInput[] = SEED_ACCOUNTS.map(
  (account) => ({
    marketplace_account_id: account.marketplace_account_id,
    marketplace: account.marketplace,
    iana_timezone: account.iana_timezone,
    connected_at: atHours(-1440),
    disconnected_at: null,
    subscription_plan: 'PAY_PER_LEAD' as const,
  }),
);

/**
 * Coverage is per (marketplace_account, stream), never per tenant (CONTRACT.md §4c).
 * The Angi settings connector was added 20 days ago and Thumbtack's 40 days ago, which is what
 * makes A11 a genuine pre-coverage case rather than a manufactured one.
 */
export const SEED_COVERAGE: readonly CoverageInterval[] = [
  // --- Angi
  { marketplace_account_id: 'acct-angi-0001', stream: 'BILLING', starts_at: atHours(-1440), ends_at: null, status: 'COMPLETE', gap_reason: null },
  { marketplace_account_id: 'acct-angi-0001', stream: 'LEADS', starts_at: atHours(-1440), ends_at: null, status: 'COMPLETE', gap_reason: null },
  { marketplace_account_id: 'acct-angi-0001', stream: 'SETTINGS', starts_at: atHours(-1440), ends_at: atHours(-480), status: 'GAP', gap_reason: 'SETTINGS_CONNECTOR_ADDED_LATER' },
  { marketplace_account_id: 'acct-angi-0001', stream: 'SETTINGS', starts_at: atHours(-480), ends_at: null, status: 'COMPLETE', gap_reason: null },
  { marketplace_account_id: 'acct-angi-0001', stream: 'OWN_MESSAGES', starts_at: atHours(-1440), ends_at: null, status: 'COMPLETE', gap_reason: null },
  { marketplace_account_id: 'acct-angi-0001', stream: 'PROJECT_RESPONSE_STATUS', starts_at: atHours(-1440), ends_at: null, status: 'UNSUPPORTED', gap_reason: 'STREAM_NOT_OFFERED_BY_MARKETPLACE' },
  { marketplace_account_id: 'acct-angi-0001', stream: 'TELEPHONY', starts_at: atHours(-1440), ends_at: null, status: 'PARTIAL', gap_reason: 'CARRIER_RECORDS_ON_REQUEST_ONLY' },
  // --- Thumbtack
  { marketplace_account_id: 'acct-tt-0001', stream: 'BILLING', starts_at: atHours(-1440), ends_at: null, status: 'COMPLETE', gap_reason: null },
  { marketplace_account_id: 'acct-tt-0001', stream: 'LEADS', starts_at: atHours(-1440), ends_at: null, status: 'COMPLETE', gap_reason: null },
  { marketplace_account_id: 'acct-tt-0001', stream: 'SETTINGS', starts_at: atHours(-1440), ends_at: atHours(-960), status: 'GAP', gap_reason: 'SETTINGS_CONNECTOR_ADDED_LATER' },
  { marketplace_account_id: 'acct-tt-0001', stream: 'SETTINGS', starts_at: atHours(-960), ends_at: null, status: 'COMPLETE', gap_reason: null },
  { marketplace_account_id: 'acct-tt-0001', stream: 'OWN_MESSAGES', starts_at: atHours(-1440), ends_at: null, status: 'COMPLETE', gap_reason: null },
  { marketplace_account_id: 'acct-tt-0001', stream: 'PROJECT_RESPONSE_STATUS', starts_at: atHours(-1440), ends_at: null, status: 'PARTIAL', gap_reason: 'INSIGHT_ONLY_AFTER_WINDOW_CLOSES' },
  { marketplace_account_id: 'acct-tt-0001', stream: 'TELEPHONY', starts_at: atHours(-1440), ends_at: null, status: 'PARTIAL', gap_reason: 'CARRIER_RECORDS_ON_REQUEST_ONLY' },
];

// ---------------------------------------------------------------------------
// external id helpers
// ---------------------------------------------------------------------------

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function feeExternalId(spec: SeedCaseSpec): string {
  return `${accountFor(spec.marketplace).id_prefix}-FEE-${spec.case_code}`;
}

export function leadExternalId(spec: SeedCaseSpec): string {
  return `${accountFor(spec.marketplace).id_prefix}-LEAD-${spec.case_code}`;
}

export function projectExternalId(spec: SeedCaseSpec): string {
  return `${accountFor(spec.marketplace).id_prefix}-PROJ-${spec.case_code}`;
}

function personaFor(spec: SeedCaseSpec): Persona | null {
  if (spec.persona_id === null) return null;
  const persona = PERSONAS.find((candidate) => candidate.persona_id === spec.persona_id);
  if (persona === undefined) throw new Error('SEED_UNKNOWN_PERSONA');
  return persona;
}

function artifactId(slug: string, kind: string): string {
  return `art-${slug}-${kind}-01`;
}

function sourceLocator(slug: string, kind: string, row: number): string {
  return `art-${slug}-${kind}-01-row-${row}`;
}

// ---------------------------------------------------------------------------
// row builders — one per canonical format
// ---------------------------------------------------------------------------

export type SeedRow = Record<string, unknown>;

/**
 * Every fee carries a COMPLETE funding set. CONTRACT.md §5 invariant 4 is an equality checked at
 * commit, so there are no unfunded and no partially funded fees in the seed. Persisters must write
 * a fee's `funding` array as ONE batch call (`record_fee_funding_set`), never one slot at a time:
 * over PostgREST each RPC is its own transaction and a per-slot write would fail the equality
 * mid-way. Nothing here seeds a recovery split — the depletion order
 * CARD -> BALANCE -> PREPAID_PACKAGE -> PROMOTIONAL -> COURTESY is computed by the recovery RPC
 * itself, which rejects a caller-supplied split.
 */
function buildChargeRows(account: SeedAccount, specs: readonly SeedCaseSpec[]): SeedRow[] {
  return specs.map((spec) => {
    const persona = personaFor(spec);
    const linked = spec.charge_names_lead && persona !== null;
    return {
      external_fee_id: `${account.id_prefix}-FEE-${spec.case_code}`,
      external_lead_id: linked ? `${account.id_prefix}-LEAD-${spec.case_code}` : null,
      external_project_id: linked ? `${account.id_prefix}-PROJ-${spec.case_code}` : null,
      fee_incurred_at: atHours(spec.fee_h),
      amount_minor: spec.amount_minor,
      currency: 'USD',
      fee_status: spec.fee_status,
      customer_display_name: persona === null ? null : persona.display_name,
      customer_phone_e164: persona === null ? null : persona.phone_e164,
      funding: spec.funding.map((entry) => ({
        funding_kind: entry.funding_kind,
        amount_minor: entry.amount_minor,
        currency: 'USD',
        created_at: atHours(spec.fee_h),
      })),
    };
  });
}

function buildLeadRows(account: SeedAccount, specs: readonly SeedCaseSpec[]): SeedRow[] {
  const rows: SeedRow[] = [];
  for (const spec of specs) {
    const persona = personaFor(spec);
    if (persona === null) continue;
    rows.push({
      external_lead_id: leadExternalId(spec),
      external_project_id: projectExternalId(spec),
      source_type: spec.source_type,
      lead_delivered_at: atHours(spec.delivered_h),
      lead_accepted_at: spec.accepted_h === null ? null : atHours(spec.accepted_h),
      has_marketplace_number: spec.has_marketplace_number,
      customer_request_submitted_at: spec.request_h === null ? null : atHours(spec.request_h),
      project_timezone: account.iana_timezone,
      customer_persona_id: persona.persona_id,
      customer_display_name: persona.display_name,
      customer_phone_e164: persona.phone_e164,
      project_street_address: persona.street_address,
      project_city: persona.city,
      project_state: persona.state,
      project_zip: persona.zip,
      service_task_ids: [...spec.service_task_ids],
      taxonomy_version: TAXONOMY_VERSION,
    });
  }
  return rows;
}

function buildContactEventRows(account: SeedAccount, specs: readonly SeedCaseSpec[]): SeedRow[] {
  const rows: SeedRow[] = [];
  let rowNumber = 0;
  for (const spec of specs) {
    const persona = personaFor(spec);
    if (persona === null) continue;
    spec.events.forEach((event, index) => {
      rowNumber += 1;
      rows.push({
        external_contact_event_id: `${account.id_prefix}-SIM-EV-${spec.case_code}-${pad2(index + 1)}`,
        external_project_id: projectExternalId(spec),
        external_lead_id: leadExternalId(spec),
        actor_party: event.actor_party,
        pro_scope: event.pro_scope,
        channel: event.channel,
        event_type: event.event_type,
        occurred_at: atHours(event.at_h),
        disposition: event.disposition,
        contains_pro_personal_contact: event.contains_pro_personal_contact,
        dialed_phone_e164: event.dials_customer ? persona.phone_e164 : null,
        issuer: event.issuer,
        custodian: event.custodian,
        extraction_method: event.extraction_method,
        source_locator: sourceLocator(account.slug, 'contact', rowNumber),
        artifact_id: artifactId(account.slug, 'contact'),
        captured_at: atHours(-1),
      });
    });
  }
  return rows;
}

interface SettingSpec {
  readonly ordinal: number;
  readonly setting_type: string;
  readonly normalized_value: unknown;
  readonly valid_from_h: number;
  readonly valid_to_h: number | null;
  readonly observed_h: number;
  readonly completeness: string;
}

const ANGI_SETTINGS: readonly SettingSpec[] = [
  { ordinal: 1, setting_type: 'ENABLED_ZIPS', normalized_value: { zips: [...ENABLED_ZIPS] }, valid_from_h: -480, valid_to_h: null, observed_h: -480, completeness: 'COMPLETE_FOR_PREDICATE' },
  { ordinal: 2, setting_type: 'ENABLED_SERVICES', normalized_value: { taxonomy_version: TAXONOMY_VERSION, service_task_ids: [...ENABLED_SERVICE_TASKS] }, valid_from_h: -480, valid_to_h: null, observed_h: -480, completeness: 'COMPLETE_FOR_PREDICATE' },
  // The pause that A03 and A04 turn on: 09:00-12:00 local, three days into the six-week window.
  { ordinal: 3, setting_type: 'LEAD_FLOW_PAUSED', normalized_value: { paused: false }, valid_from_h: -480, valid_to_h: -239, observed_h: -480, completeness: 'COMPLETE_FOR_PREDICATE' },
  { ordinal: 4, setting_type: 'LEAD_FLOW_PAUSED', normalized_value: { paused: true }, valid_from_h: -239, valid_to_h: -236, observed_h: -239, completeness: 'COMPLETE_FOR_PREDICATE' },
  { ordinal: 5, setting_type: 'LEAD_FLOW_PAUSED', normalized_value: { paused: false }, valid_from_h: -236, valid_to_h: null, observed_h: -236, completeness: 'COMPLETE_FOR_PREDICATE' },
  // Observed an hour before the anchor, so it can still speak to a claim staged today.
  { ordinal: 6, setting_type: 'ACCOUNT_STANDING', normalized_value: { standing: 'GOOD', overdue_balance_minor: 0 }, valid_from_h: -480, valid_to_h: null, observed_h: -2, completeness: 'COMPLETE_FOR_PREDICATE' },
  { ordinal: 7, setting_type: 'SUBSCRIPTION_PLAN', normalized_value: { plan: 'PAY_PER_LEAD' }, valid_from_h: -480, valid_to_h: null, observed_h: -480, completeness: 'COMPLETE_FOR_PREDICATE' },
  { ordinal: 8, setting_type: 'TRAVEL_AREA', normalized_value: { radius_miles: 25 }, valid_from_h: -480, valid_to_h: null, observed_h: -480, completeness: 'PARTIAL' },
];

const THUMBTACK_SETTINGS: readonly SettingSpec[] = [
  { ordinal: 1, setting_type: 'ACCOUNT_STANDING', normalized_value: { standing: 'GOOD', overdue_balance_minor: 0 }, valid_from_h: -960, valid_to_h: null, observed_h: -2, completeness: 'COMPLETE_FOR_PREDICATE' },
  { ordinal: 2, setting_type: 'SUBSCRIPTION_PLAN', normalized_value: { plan: 'PAY_PER_LEAD' }, valid_from_h: -960, valid_to_h: null, observed_h: -960, completeness: 'COMPLETE_FOR_PREDICATE' },
  // T11: captured BEFORE the lead landed, and its validity covers the delivery instant.
  { ordinal: 3, setting_type: 'CALENDAR_BLOCKED', normalized_value: { blocked: true }, valid_from_h: -168, valid_to_h: -120, observed_h: -170, completeness: 'COMPLETE_FOR_PREDICATE' },
  // T12: today's snapshot. It is AFTER_ONLY relative to a lead delivered five days ago.
  { ordinal: 4, setting_type: 'CALENDAR_BLOCKED', normalized_value: { blocked: true }, valid_from_h: -24, valid_to_h: null, observed_h: -24, completeness: 'COMPLETE_FOR_PREDICATE' },
  { ordinal: 5, setting_type: 'TRAVEL_AREA', normalized_value: { radius_miles: 30 }, valid_from_h: -960, valid_to_h: null, observed_h: -960, completeness: 'PARTIAL' },
  { ordinal: 6, setting_type: 'ENABLED_SERVICES', normalized_value: { taxonomy_version: TAXONOMY_VERSION, service_task_ids: [...ENABLED_SERVICE_TASKS] }, valid_from_h: -960, valid_to_h: null, observed_h: -960, completeness: 'COMPLETE_FOR_PREDICATE' },
  { ordinal: 7, setting_type: 'ENABLED_ZIPS', normalized_value: { zips: [...ENABLED_ZIPS] }, valid_from_h: -960, valid_to_h: null, observed_h: -960, completeness: 'COMPLETE_FOR_PREDICATE' },
];

function buildSettingRows(account: SeedAccount): SeedRow[] {
  const specs = account.marketplace === 'ANGI' ? ANGI_SETTINGS : THUMBTACK_SETTINGS;
  return specs.map((spec) => ({
    external_setting_observation_id: `${account.id_prefix}-SIM-SET-${pad2(spec.ordinal)}`,
    setting_type: spec.setting_type,
    normalized_value: spec.normalized_value,
    valid_from: atHours(spec.valid_from_h),
    valid_to: spec.valid_to_h === null ? null : atHours(spec.valid_to_h),
    observed_at: atHours(spec.observed_h),
    completeness: spec.completeness,
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    extraction_method: 'MARKETPLACE_EXPORT',
    source_locator: sourceLocator(account.slug, 'settings', spec.ordinal),
    artifact_id: artifactId(account.slug, 'settings'),
    // A settings snapshot is captured when it is observed. Capturing later would make it
    // AFTER_ONLY, which is exactly the trap T12 exists to demonstrate.
    captured_at: atHours(spec.observed_h),
  }));
}

function buildCompetitionInsightRows(
  account: SeedAccount,
  specs: readonly SeedCaseSpec[],
): SeedRow[] {
  const rows: SeedRow[] = [];
  let rowNumber = 0;
  for (const spec of specs) {
    if (spec.insight === null) continue;
    rowNumber += 1;
    const insight = spec.insight;
    rows.push({
      external_insight_id: `${account.id_prefix}-SIM-INS-${spec.case_code}`,
      external_project_id: projectExternalId(spec),
      window_start_at: atHours(insight.window_start_h),
      window_end_at: atHours(insight.window_end_h),
      contacted_pro_count: insight.contacted_pro_count,
      covers_all_contacted_pros: insight.covers_all_contacted_pros,
      any_customer_reply_within_window: insight.any_customer_reply_within_window,
      first_customer_reply_at:
        insight.first_customer_reply_h === null ? null : atHours(insight.first_customer_reply_h),
      completeness: insight.completeness,
      issuer: 'MARKETPLACE',
      custodian: 'MARKETPLACE',
      extraction_method: 'MARKETPLACE_EXPORT',
      source_locator: sourceLocator(account.slug, 'insights', rowNumber),
      artifact_id: artifactId(account.slug, 'insights'),
      captured_at: atHours(insight.captured_h),
    });
  }
  return rows;
}

function buildFinancialTransactionRows(
  account: SeedAccount,
  specs: readonly SeedCaseSpec[],
): SeedRow[] {
  const rows: SeedRow[] = [];
  for (const spec of specs) {
    if (spec.fee_status === 'CHARGED') {
      rows.push({
        external_transaction_id: `${account.id_prefix}-TXN-${spec.case_code}`,
        transaction_kind: 'LEAD_FEE',
        direction: 'DEBIT',
        occurred_at: atHours(spec.fee_h),
        amount_minor: spec.amount_minor,
        currency: 'USD',
        expires_at: null,
        external_reverses_transaction_id: null,
        applies_to_external_fee_id: feeExternalId(spec),
      });
    }
    if (spec.refund_credit_h !== null) {
      rows.push({
        external_transaction_id: `${account.id_prefix}-TXN-${spec.case_code}R`,
        transaction_kind: 'REFUND_CREDIT',
        direction: 'CREDIT',
        occurred_at: atHours(spec.refund_credit_h),
        amount_minor: spec.amount_minor,
        currency: 'USD',
        expires_at: null,
        external_reverses_transaction_id: null,
        applies_to_external_fee_id: feeExternalId(spec),
      });
    }
  }
  return rows;
}

// ---------------------------------------------------------------------------
// batch plan
// ---------------------------------------------------------------------------

export interface SeedBatchPlan {
  readonly marketplace: Marketplace;
  readonly marketplace_account_id: string;
  readonly ingest_kind: IngestKind;
  readonly batch_id: string;
  readonly artifact_id: string;
  readonly clock_at: Instant;
  readonly rows: readonly SeedRow[];
}

export function casesFor(marketplace: Marketplace): readonly SeedCaseSpec[] {
  return SEED_CASES.filter((spec) => spec.marketplace === marketplace);
}

/** Twelve batches: six canonical formats per marketplace account. */
export function buildSeedBatches(clock_at: Instant): readonly SeedBatchPlan[] {
  const plans: SeedBatchPlan[] = [];
  for (const account of SEED_ACCOUNTS) {
    const specs = casesFor(account.marketplace);
    const kinds: readonly { kind: IngestKind; artifactKind: string; rows: SeedRow[] }[] = [
      { kind: 'leads', artifactKind: 'leads', rows: buildLeadRows(account, specs) },
      { kind: 'charges', artifactKind: 'charges', rows: buildChargeRows(account, specs) },
      { kind: 'contact_events', artifactKind: 'contact', rows: buildContactEventRows(account, specs) },
      { kind: 'settings_snapshots', artifactKind: 'settings', rows: buildSettingRows(account) },
      { kind: 'competition_insights', artifactKind: 'insights', rows: buildCompetitionInsightRows(account, specs) },
      { kind: 'financial_transactions', artifactKind: 'finance', rows: buildFinancialTransactionRows(account, specs) },
    ];
    for (const entry of kinds) {
      plans.push({
        marketplace: account.marketplace,
        marketplace_account_id: account.marketplace_account_id,
        ingest_kind: entry.kind,
        batch_id: `run-${account.slug}-${entry.artifactKind}-01`,
        artifact_id: artifactId(account.slug, entry.artifactKind),
        clock_at,
        rows: entry.rows,
      });
    }
  }
  return plans;
}
