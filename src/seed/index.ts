/**
 * LEADPROOF — SEED DATASET ASSEMBLY
 *
 * OWNER: Agent 5 (`src/seed/**`).
 *
 * `buildSeedDataset(clock)` runs the twenty-eight-fee fixture through the REAL `ingest()` and the
 * REAL matcher. Nothing is hand-assembled, so a break in either shows up here first.
 *
 * Pure. The clock is injected; `SEED_ANCHOR` is the value the demo uses.
 */

import type { CoverageInterval, ContactEventInput, Instant, MarketplaceAccountInput } from '@/contracts/evaluation';
import type { Marketplace } from '@/contracts/enums';
import { ingest } from '@/engine/ingest';
import type {
  IngestBatchRecord,
  IngestKind,
  NormalizedChargeRow,
  NormalizedCompetitionInsightRow,
  NormalizedContactEventRow,
  NormalizedFinancialTransactionRow,
  NormalizedLeadRow,
  NormalizedPayloadByKind,
  NormalizedSettingRow,
  RejectedRow,
} from '@/engine/ingest/types';
import { deriveContactAggregate, groupEventsByProject, matchFeesToLeads } from '@/engine/match';
import type { ContactAggregate, FeeMatchAggregate } from '@/engine/match';
import { SEED_ANCHOR, atHours } from './anchor';
import { SEED_CASES, type SeedCaseSpec, type SeedExpectation } from './cases';
import {
  SEED_COVERAGE,
  SEED_MARKETPLACE_ACCOUNTS,
  SEED_TENANT_ID,
  buildSeedBatches,
  feeExternalId,
  type SeedBatchPlan,
} from './rows';

export * from './anchor';
export * from './cases';
export * from './rows';

export interface SeedDataset {
  readonly tenant_id: string;
  readonly clock_at: Instant;
  readonly accounts: readonly MarketplaceAccountInput[];
  readonly coverage: readonly CoverageInterval[];
  readonly charges: readonly NormalizedChargeRow[];
  readonly leads: readonly NormalizedLeadRow[];
  readonly contact_events: readonly NormalizedContactEventRow[];
  readonly settings: readonly NormalizedSettingRow[];
  readonly insights: readonly NormalizedCompetitionInsightRow[];
  readonly transactions: readonly NormalizedFinancialTransactionRow[];
  readonly matches: readonly FeeMatchAggregate[];
  readonly contact_aggregates: ReadonlyMap<string, ContactAggregate>;
  readonly batches: readonly IngestBatchRecord[];
  /** MUST be empty. A non-empty list means the seed drifted from the canonical format. */
  readonly rejected: readonly RejectedRow[];
  readonly content_hashes: readonly string[];
}

interface RunAccumulator {
  readonly batches: IngestBatchRecord[];
  readonly rejected: RejectedRow[];
  readonly content_hashes: string[];
}

function runKind<K extends IngestKind>(
  kind: K,
  plans: readonly SeedBatchPlan[],
  acc: RunAccumulator,
): NormalizedPayloadByKind[K][] {
  const collected: NormalizedPayloadByKind[K][] = [];
  for (const plan of plans) {
    if (plan.ingest_kind !== kind) continue;
    const result = ingest(kind, {
      batch_id: plan.batch_id,
      tenant_id: SEED_TENANT_ID,
      marketplace_account_id: plan.marketplace_account_id,
      artifact_id: plan.artifact_id,
      clock_at: plan.clock_at,
      rows: plan.rows,
    });
    acc.batches.push(result.batch);
    acc.rejected.push(...result.rejected);
    for (const row of result.accepted) {
      acc.content_hashes.push(row.content_sha256);
      collected.push(row.normalized_payload);
    }
  }
  return collected;
}

export function buildSeedDataset(clock_at: Instant = SEED_ANCHOR): SeedDataset {
  const plans = buildSeedBatches(clock_at);
  const acc: RunAccumulator = { batches: [], rejected: [], content_hashes: [] };

  const leads = runKind('leads', plans, acc);
  const charges = runKind('charges', plans, acc);
  const contact_events = runKind('contact_events', plans, acc);
  const settings = runKind('settings_snapshots', plans, acc);
  const insights = runKind('competition_insights', plans, acc);
  const transactions = runKind('financial_transactions', plans, acc);

  const matches = matchFeesToLeads({ charges, leads, proposed_at: clock_at });

  const events: ContactEventInput[] = contact_events.map((row) => row.contact_event);
  const contact_aggregates = new Map<string, ContactAggregate>();
  for (const [customer_project_id, grouped] of groupEventsByProject(events)) {
    contact_aggregates.set(customer_project_id, deriveContactAggregate(grouped));
  }

  return {
    tenant_id: SEED_TENANT_ID,
    clock_at,
    accounts: SEED_MARKETPLACE_ACCOUNTS,
    coverage: SEED_COVERAGE,
    charges,
    leads,
    contact_events,
    settings,
    insights,
    transactions,
    matches,
    contact_aggregates,
    batches: acc.batches,
    rejected: acc.rejected,
    content_hashes: acc.content_hashes,
  };
}

// ---------------------------------------------------------------------------
// inventory — what the demo can point at
// ---------------------------------------------------------------------------

export interface SeedInventoryEntry {
  readonly case_code: string;
  readonly marketplace: Marketplace;
  readonly external_fee_id: string;
  readonly narrative: string;
  readonly expectation: SeedExpectation;
  readonly amount_minor: number;
}

export const SEED_INVENTORY: readonly SeedInventoryEntry[] = SEED_CASES.map(
  (spec: SeedCaseSpec): SeedInventoryEntry => ({
    case_code: spec.case_code,
    marketplace: spec.marketplace,
    external_fee_id: feeExternalId(spec),
    narrative: spec.narrative,
    expectation: spec.expectation,
    amount_minor: spec.amount_minor,
  }),
);

export const SEED_FEE_COUNT = SEED_CASES.length;

export function inventoryFor(case_code: string): SeedInventoryEntry {
  const entry = SEED_INVENTORY.find((candidate) => candidate.case_code === case_code);
  if (entry === undefined) throw new Error('SEED_UNKNOWN_CASE');
  return entry;
}

/** Convenience for demo scripting: the instant a given case's fee posted. */
export function feeIncurredAt(case_code: string): Instant {
  const spec = SEED_CASES.find((candidate) => candidate.case_code === case_code);
  if (spec === undefined) throw new Error('SEED_UNKNOWN_CASE');
  return atHours(spec.fee_h);
}
