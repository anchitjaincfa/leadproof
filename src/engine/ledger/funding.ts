/**
 * LEADPROOF — FUNDING DEPLETION AND CASHABILITY (CONTRACT.md §5, P0-4)
 *
 * OWNER: Agent 7.
 *
 * A recovery is allocated against the fee's SPECIFIC funding allocations, most-cashable first:
 *
 *     CARD -> BALANCE -> PREPAID_PACKAGE -> PROMOTIONAL -> COURTESY
 *
 * Tie-break inside one funding_kind is (created_at ASC, id ASC), so two implementations cannot
 * split a mixed fee differently.
 *
 * `cashable_minor` is the portion linked to CARD funding ONLY. PROMOTIONAL, COURTESY and
 * PREPAID_PACKAGE are NEVER cashable. Rendering an $80 promo-funded credit as "$80 cash
 * recovered" is structurally impossible here: the cashable figure can only be produced by
 * summing CARD-linked splits.
 */

import { CASHABLE_FUNDING_KINDS, FUNDING_KIND, type FundingKind } from '@/contracts/enums';
import type { Currency, Minor } from '@/contracts/evaluation';
import { addMinor, assertPositiveMinor, clampNonNegative, minMinor, subMinor, sumMinor } from './money';
import type { FeeFundingAllocationRow } from './rows';
import { toEpochMs } from './time';

/** Frozen. Identical to `FUNDING_KIND`, which is declared most-cashable first. */
export const FUNDING_DEPLETION_ORDER: readonly FundingKind[] = FUNDING_KIND;

export function isCashableKind(kind: FundingKind): boolean {
  return CASHABLE_FUNDING_KINDS.includes(kind);
}

export function fundingRank(kind: FundingKind): number {
  const index = FUNDING_DEPLETION_ORDER.indexOf(kind);
  if (index === -1) throw new RangeError(`unknown funding_kind: ${kind}`);
  return index;
}

/** Frozen deterministic order: (funding_kind rank ASC, created_at ASC, id ASC). */
export function orderFundingForDepletion(
  rows: readonly FeeFundingAllocationRow[],
): readonly FeeFundingAllocationRow[] {
  return [...rows].sort((a, b) => {
    const byKind = fundingRank(a.funding_kind) - fundingRank(b.funding_kind);
    if (byKind !== 0) return byKind;
    const byCreated = toEpochMs(a.created_at) - toEpochMs(b.created_at);
    if (byCreated !== 0) return byCreated;
    if (a.fee_funding_allocation_id < b.fee_funding_allocation_id) return -1;
    if (a.fee_funding_allocation_id > b.fee_funding_allocation_id) return 1;
    return 0;
  });
}

export function emptyFundingTotals(): Record<FundingKind, Minor> {
  return { CARD: 0, BALANCE: 0, PREPAID_PACKAGE: 0, PROMOTIONAL: 0, COURTESY: 0 };
}

export function totalsByFundingKind(
  rows: readonly FeeFundingAllocationRow[],
): Readonly<Record<FundingKind, Minor>> {
  const totals = emptyFundingTotals();
  for (const row of rows) totals[row.funding_kind] = addMinor(totals[row.funding_kind], row.amount_minor);
  return totals;
}

export interface FundingConsumption {
  readonly fee_funding_allocation_id: string;
  readonly consumed_minor: Minor;
}

/** One link row: this much of the recovery is attributed to this funding allocation. */
export interface RecoveryFundingSplit {
  readonly fee_funding_allocation_id: string;
  readonly funding_kind: FundingKind;
  readonly amount_minor: Minor;
  readonly currency: Currency;
  readonly cashable: boolean;
}

export type FundingPlanErrorCode =
  | 'NON_POSITIVE_RECOVERY'
  | 'CURRENCY_MISMATCH'
  | 'FOREIGN_FEE_FUNDING'
  | 'FUNDING_EMPTY'
  | 'RECOVERY_EXCEEDS_REMAINING_FUNDING';

export type FundingPlanResult =
  | {
      readonly ok: true;
      readonly splits: readonly RecoveryFundingSplit[];
      readonly cashable_minor: Minor;
      readonly non_cashable_minor: Minor;
    }
  | { readonly ok: false; readonly error_code: FundingPlanErrorCode };

export interface FundingPlanInput {
  readonly lead_fee_id: string;
  readonly currency: Currency;
  readonly recovery_amount_minor: Minor;
  readonly funding: readonly FeeFundingAllocationRow[];
  /** Already-linked amounts per funding allocation, from prior unreversed recoveries. */
  readonly already_consumed: readonly FundingConsumption[];
}

/**
 * The split is COMPUTED here from the fee's remaining funding balances. It is never supplied by
 * a caller, so a caller cannot claim more cash than the card actually paid.
 *
 * Conservation (§5 invariant 3a): the returned splits always sum to exactly
 * `recovery_amount_minor`, so cashable + non-cashable reconstructs the whole recovery.
 */
export function planRecoverySplit(input: FundingPlanInput): FundingPlanResult {
  const { lead_fee_id, currency, recovery_amount_minor, funding, already_consumed } = input;

  if (!Number.isSafeInteger(recovery_amount_minor) || recovery_amount_minor <= 0) {
    return { ok: false, error_code: 'NON_POSITIVE_RECOVERY' };
  }
  if (funding.length === 0) return { ok: false, error_code: 'FUNDING_EMPTY' };
  for (const row of funding) {
    if (row.lead_fee_id !== lead_fee_id) return { ok: false, error_code: 'FOREIGN_FEE_FUNDING' };
    if (row.currency !== currency) return { ok: false, error_code: 'CURRENCY_MISMATCH' };
  }

  const consumed = new Map<string, Minor>();
  for (const c of already_consumed) {
    consumed.set(c.fee_funding_allocation_id, addMinor(consumed.get(c.fee_funding_allocation_id) ?? 0, c.consumed_minor));
  }

  const ordered = orderFundingForDepletion(funding);
  const remainingTotal = sumMinor(
    ordered.map((row) => clampNonNegative(subMinor(row.amount_minor, consumed.get(row.fee_funding_allocation_id) ?? 0))),
  );
  if (recovery_amount_minor > remainingTotal) {
    return { ok: false, error_code: 'RECOVERY_EXCEEDS_REMAINING_FUNDING' };
  }

  const splits: RecoveryFundingSplit[] = [];
  let outstanding = recovery_amount_minor;
  for (const row of ordered) {
    if (outstanding === 0) break;
    const available = clampNonNegative(subMinor(row.amount_minor, consumed.get(row.fee_funding_allocation_id) ?? 0));
    if (available === 0) continue;
    const take = minMinor(available, outstanding);
    splits.push({
      fee_funding_allocation_id: row.fee_funding_allocation_id,
      funding_kind: row.funding_kind,
      amount_minor: take,
      currency,
      cashable: isCashableKind(row.funding_kind),
    });
    outstanding = subMinor(outstanding, take);
  }

  // Unreachable given the remaining-total guard, but never emit a non-conserving plan.
  if (outstanding !== 0) return { ok: false, error_code: 'RECOVERY_EXCEEDS_REMAINING_FUNDING' };

  const cashable = sumMinor(splits.filter((s) => s.cashable).map((s) => s.amount_minor));
  return {
    ok: true,
    splits,
    cashable_minor: cashable,
    non_cashable_minor: subMinor(recovery_amount_minor, cashable),
  };
}

/**
 * Depletion-order enforcement (§5 invariant 3c): a lower-priority kind may not be consumed while
 * a higher-priority kind on the same fee still has unallocated balance.
 */
export function violatesDepletionOrder(
  funding: readonly FeeFundingAllocationRow[],
  consumption: readonly FundingConsumption[],
): boolean {
  const consumed = new Map<string, Minor>();
  for (const c of consumption) {
    consumed.set(c.fee_funding_allocation_id, addMinor(consumed.get(c.fee_funding_allocation_id) ?? 0, c.consumed_minor));
  }
  const ordered = orderFundingForDepletion(funding);
  let sawUnexhausted = false;
  for (const row of ordered) {
    const used = consumed.get(row.fee_funding_allocation_id) ?? 0;
    if (used > 0 && sawUnexhausted) return true;
    if (used < row.amount_minor) sawUnexhausted = true;
  }
  return false;
}

/**
 * Unwinding a reversal is the exact inverse of the depletion order: the LEAST cashable link is
 * released first. This guarantees that what survives a partial reversal is identical to a fresh
 * plan for the net amount, so a partly-clawed-back recovery can never overstate cash.
 */
export function unwindSplits(
  splits: readonly RecoveryFundingSplit[],
  reversed_minor: Minor,
): readonly RecoveryFundingSplit[] {
  if (reversed_minor <= 0) return splits;
  const leastCashableFirst = [...splits].sort((a, b) => {
    const byKind = fundingRank(b.funding_kind) - fundingRank(a.funding_kind);
    if (byKind !== 0) return byKind;
    if (a.fee_funding_allocation_id < b.fee_funding_allocation_id) return 1;
    if (a.fee_funding_allocation_id > b.fee_funding_allocation_id) return -1;
    return 0;
  });
  let toRelease = reversed_minor;
  const survivors = new Map<string, RecoveryFundingSplit>();
  for (const split of leastCashableFirst) {
    if (toRelease <= 0) {
      survivors.set(split.fee_funding_allocation_id, split);
      continue;
    }
    const release = minMinor(split.amount_minor, toRelease);
    toRelease = subMinor(toRelease, release);
    const kept = subMinor(split.amount_minor, release);
    if (kept > 0) survivors.set(split.fee_funding_allocation_id, { ...split, amount_minor: kept });
  }
  return splits.flatMap((s) => {
    const kept = survivors.get(s.fee_funding_allocation_id);
    return kept === undefined ? [] : [kept];
  });
}

export function cashableOfSplits(splits: readonly RecoveryFundingSplit[]): Minor {
  return sumMinor(splits.filter((s) => s.cashable).map((s) => s.amount_minor));
}

export function assertConservation(
  splits: readonly RecoveryFundingSplit[],
  recovery_amount_minor: Minor,
): void {
  assertPositiveMinor(recovery_amount_minor, 'recovery_amount_minor');
  const total = sumMinor(splits.map((s) => s.amount_minor));
  if (total !== recovery_amount_minor) {
    throw new RangeError(
      `conservation violated: splits sum to ${String(total)}, recovery is ${String(recovery_amount_minor)}`,
    );
  }
}
