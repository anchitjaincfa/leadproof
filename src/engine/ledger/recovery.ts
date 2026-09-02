/**
 * LEADPROOF — DERIVED RECOVERY TOTALS (CONTRACT.md §5, P0-4)
 *
 * OWNER: Agent 7.
 *
 * Recovery totals are DERIVED from transactions and allocations. There is NO scalar
 * `recovery_state` column, so there is nothing to drift.
 *
 *   - A REVERSAL is a separate transaction that SUBTRACTS. A reversed credit never appears in
 *     recovered totals.
 *   - A CREDIT_EXPIRY that voids a specific credit subtracts the same way; the two causes are
 *     reported separately so the UI can say WHY a credit is gone.
 *   - `cashable_minor` is the CARD-linked portion and nothing else.
 *   - `cashable_minor + non_cashable_minor === recovered_minor`, always.
 */

import type { FundingKind } from '@/contracts/enums';
import type { Currency, Instant, Minor } from '@/contracts/evaluation';
import {
  cashableOfSplits,
  emptyFundingTotals,
  isCashableKind,
  orderFundingForDepletion,
  totalsByFundingKind,
  unwindSplits,
  type FundingConsumption,
  type RecoveryFundingSplit,
} from './funding';
import { addMinor, clampNonNegative, minMinor, subMinor, sumMinor } from './money';
import type {
  FeeFundingAllocationRow,
  FinancialTransactionRow,
  LeadFeeRow,
  LedgerSnapshot,
  RecoveryAllocationRow,
} from './rows';
import { compareInstants, toEpochMs } from './time';

export type LedgerIssueCode =
  | 'CONSERVATION_VIOLATED'
  | 'RECOVERY_EXCEEDS_FEE'
  | 'RECOVERY_EXCEEDS_TRANSACTION'
  | 'FUNDING_DOES_NOT_SUM_TO_FEE'
  | 'CASHOUT_EXCEEDS_CASHABLE'
  | 'CURRENCY_MISMATCH'
  | 'FOREIGN_FEE_FUNDING_LINK'
  | 'UNKNOWN_FUNDING_ALLOCATION';

export interface LedgerIssue {
  readonly code: LedgerIssueCode;
  readonly lead_fee_id: string | null;
  readonly financial_transaction_id: string | null;
  readonly recovery_allocation_id: string | null;
  readonly amount_minor: Minor | null;
}

/** One recovery allocation, resolved to its surviving funding links. */
export interface ResolvedRecoveryAllocation {
  readonly recovery_allocation_id: string;
  readonly financial_transaction_id: string;
  readonly lead_fee_id: string;
  readonly currency: Currency;
  readonly gross_minor: Minor;
  readonly reversed_minor: Minor;
  readonly expired_minor: Minor;
  /** gross - reversed - expired. */
  readonly net_minor: Minor;
  /** Splits after unwinding, i.e. what still stands. */
  readonly splits: readonly RecoveryFundingSplit[];
  readonly cashable_minor: Minor;
  readonly non_cashable_minor: Minor;
  readonly verified: boolean;
  readonly occurred_at: Instant;
  readonly conservation_ok: boolean;
}

export interface FeeRecoveryTotals {
  readonly lead_fee_id: string;
  readonly external_fee_id: string;
  readonly currency: Currency;
  readonly fee_amount_minor: Minor;
  readonly funded_by_kind: Readonly<Record<FundingKind, Minor>>;
  /** Sum of every recovery allocation ever booked against this fee. */
  readonly recovered_gross_minor: Minor;
  readonly reversed_minor: Minor;
  readonly expired_minor: Minor;
  /** THE recovered number: gross - reversed - expired. */
  readonly recovered_minor: Minor;
  /** CARD-linked portion of `recovered_minor`. Never promo, courtesy or package. */
  readonly cashable_minor: Minor;
  /** recovered_minor - cashable_minor. */
  readonly non_cashable_minor: Minor;
  readonly recovered_by_funding_kind: Readonly<Record<FundingKind, Minor>>;
  /** Recovered against a transaction imported from a marketplace statement. */
  readonly verified_recovered_minor: Minor;
  readonly self_reported_recovered_minor: Minor;
  readonly outstanding_minor: Minor;
  readonly over_allocated: boolean;
  readonly conservation_ok: boolean;
  readonly allocations: readonly ResolvedRecoveryAllocation[];
}

export interface CreditPosition {
  readonly financial_transaction_id: string;
  readonly external_transaction_id: string | null;
  readonly issued_at: Instant;
  readonly expires_at: Instant | null;
  readonly refund_approved_at: Instant | null;
  readonly currency: Currency;
  readonly issued_minor: Minor;
  readonly reversed_minor: Minor;
  readonly expired_minor: Minor;
  readonly net_minor: Minor;
  readonly cashable_minor: Minor;
  readonly cashed_out_minor: Minor;
  readonly cashable_remaining_minor: Minor;
  readonly verified: boolean;
}

export interface AccountRecoveryTotals {
  readonly marketplace_account_id: string;
  readonly currency: Currency;
  readonly fee_total_minor: Minor;
  readonly recovered_gross_minor: Minor;
  readonly reversed_minor: Minor;
  readonly expired_minor: Minor;
  readonly recovered_minor: Minor;
  readonly cashable_minor: Minor;
  readonly non_cashable_minor: Minor;
  readonly verified_recovered_minor: Minor;
  readonly self_reported_recovered_minor: Minor;
  readonly cashed_out_minor: Minor;
  /** cashable - cashed_out. NEGATIVE means a reversal landed after a cash-out. */
  readonly cashable_remaining_minor: Minor;
  readonly credit_balance_minor: Minor;
  readonly fees: readonly FeeRecoveryTotals[];
  readonly credits: readonly CreditPosition[];
  readonly issues: readonly LedgerIssue[];
  readonly simulated: true;
}

const RECOVERY_KINDS: readonly string[] = ['REFUND_CREDIT', 'COURTESY_CREDIT'];

function isRecoveryTransaction(tx: FinancialTransactionRow): boolean {
  return RECOVERY_KINDS.includes(tx.transaction_kind) && tx.direction === 'CREDIT';
}

function sortAllocations(rows: readonly RecoveryAllocationRow[]): readonly RecoveryAllocationRow[] {
  return [...rows].sort((a, b) => {
    if (a.lead_fee_id !== b.lead_fee_id) return a.lead_fee_id < b.lead_fee_id ? -1 : 1;
    if (a.recovery_allocation_id !== b.recovery_allocation_id) {
      return a.recovery_allocation_id < b.recovery_allocation_id ? -1 : 1;
    }
    return 0;
  });
}

export interface Reduction {
  readonly reversed_minor: Minor;
  readonly expired_minor: Minor;
}

/**
 * Reductions targeted at each credit transaction. Both REVERSAL and a credit-scoped
 * CREDIT_EXPIRY reduce; the causes stay distinguishable.
 */
export function reductionsByTransaction(
  transactions: readonly FinancialTransactionRow[],
): ReadonlyMap<string, Reduction> {
  const byId = new Map<string, FinancialTransactionRow>();
  for (const tx of transactions) byId.set(tx.financial_transaction_id, tx);

  const acc = new Map<string, { reversed_minor: Minor; expired_minor: Minor }>();
  const ordered = [...transactions].sort((a, b) => {
    const byTime = toEpochMs(a.occurred_at) - toEpochMs(b.occurred_at);
    if (byTime !== 0) return byTime;
    return a.financial_transaction_id < b.financial_transaction_id ? -1 : 1;
  });

  for (const tx of ordered) {
    if (tx.reverses_transaction_id === null) continue;
    if (tx.transaction_kind !== 'REVERSAL' && tx.transaction_kind !== 'CREDIT_EXPIRY') continue;
    const target = byId.get(tx.reverses_transaction_id);
    if (target === undefined) continue;
    const current = acc.get(target.financial_transaction_id) ?? { reversed_minor: 0, expired_minor: 0 };
    const alreadyReduced = addMinor(current.reversed_minor, current.expired_minor);
    const headroom = clampNonNegative(subMinor(target.amount_minor, alreadyReduced));
    const applied = minMinor(headroom, tx.amount_minor);
    acc.set(target.financial_transaction_id, {
      reversed_minor:
        tx.transaction_kind === 'REVERSAL' ? addMinor(current.reversed_minor, applied) : current.reversed_minor,
      expired_minor:
        tx.transaction_kind === 'CREDIT_EXPIRY' ? addMinor(current.expired_minor, applied) : current.expired_minor,
    });
  }
  return acc;
}

/**
 * Resolve every recovery allocation to its surviving funding links.
 *
 * When a credit is partly reduced, the reduction is applied across that credit's allocations in
 * (lead_fee_id ASC, recovery_allocation_id ASC) order — a frozen, deterministic rule, so one
 * credit spread over three fees can never be double counted or split two ways.
 */
export function resolveRecoveryAllocations(snapshot: LedgerSnapshot): {
  readonly resolved: readonly ResolvedRecoveryAllocation[];
  readonly issues: readonly LedgerIssue[];
} {
  const issues: LedgerIssue[] = [];
  const txById = new Map<string, FinancialTransactionRow>();
  for (const tx of snapshot.transactions) txById.set(tx.financial_transaction_id, tx);

  const fundingById = new Map<string, FeeFundingAllocationRow>();
  for (const f of snapshot.funding) fundingById.set(f.fee_funding_allocation_id, f);

  const splitsByAllocation = new Map<string, RecoveryFundingSplit[]>();
  for (const link of snapshot.recovery_funding_allocations) {
    const fundingRow = fundingById.get(link.fee_funding_allocation_id);
    if (fundingRow === undefined) {
      issues.push({
        code: 'UNKNOWN_FUNDING_ALLOCATION',
        lead_fee_id: null,
        financial_transaction_id: null,
        recovery_allocation_id: link.recovery_allocation_id,
        amount_minor: link.amount_minor,
      });
      continue;
    }
    const bucket = splitsByAllocation.get(link.recovery_allocation_id) ?? [];
    bucket.push({
      fee_funding_allocation_id: link.fee_funding_allocation_id,
      funding_kind: fundingRow.funding_kind,
      amount_minor: link.amount_minor,
      currency: link.currency,
      cashable: isCashableKind(fundingRow.funding_kind),
    });
    splitsByAllocation.set(link.recovery_allocation_id, bucket);
  }

  const reductions = reductionsByTransaction(snapshot.transactions);

  const byTransaction = new Map<string, RecoveryAllocationRow[]>();
  for (const alloc of snapshot.recovery_allocations) {
    const bucket = byTransaction.get(alloc.financial_transaction_id) ?? [];
    bucket.push(alloc);
    byTransaction.set(alloc.financial_transaction_id, bucket);
  }

  const resolved: ResolvedRecoveryAllocation[] = [];

  for (const [transactionId, allocations] of byTransaction) {
    const tx = txById.get(transactionId);
    if (tx === undefined) continue;

    const ordered = sortAllocations(allocations);
    const allocatedTotal = sumMinor(ordered.map((a) => a.amount_minor));
    if (allocatedTotal > tx.amount_minor) {
      issues.push({
        code: 'RECOVERY_EXCEEDS_TRANSACTION',
        lead_fee_id: null,
        financial_transaction_id: transactionId,
        recovery_allocation_id: null,
        amount_minor: subMinor(allocatedTotal, tx.amount_minor),
      });
    }

    const reduction = reductions.get(transactionId) ?? { reversed_minor: 0, expired_minor: 0 };
    let reversalBudget = reduction.reversed_minor;
    let expiryBudget = reduction.expired_minor;

    for (const alloc of ordered) {
      if (alloc.currency !== tx.currency) {
        issues.push({
          code: 'CURRENCY_MISMATCH',
          lead_fee_id: alloc.lead_fee_id,
          financial_transaction_id: transactionId,
          recovery_allocation_id: alloc.recovery_allocation_id,
          amount_minor: null,
        });
      }
      const reversedHere = minMinor(reversalBudget, alloc.amount_minor);
      reversalBudget = subMinor(reversalBudget, reversedHere);
      const expiryHeadroom = subMinor(alloc.amount_minor, reversedHere);
      const expiredHere = minMinor(expiryBudget, expiryHeadroom);
      expiryBudget = subMinor(expiryBudget, expiredHere);

      const storedSplits = splitsByAllocation.get(alloc.recovery_allocation_id) ?? [];
      const storedTotal = sumMinor(storedSplits.map((s) => s.amount_minor));
      const conservationOk = storedTotal === alloc.amount_minor;
      if (!conservationOk) {
        issues.push({
          code: 'CONSERVATION_VIOLATED',
          lead_fee_id: alloc.lead_fee_id,
          financial_transaction_id: transactionId,
          recovery_allocation_id: alloc.recovery_allocation_id,
          amount_minor: subMinor(alloc.amount_minor, storedTotal),
        });
      }
      for (const split of storedSplits) {
        const fundingRow = fundingById.get(split.fee_funding_allocation_id);
        if (fundingRow !== undefined && fundingRow.lead_fee_id !== alloc.lead_fee_id) {
          issues.push({
            code: 'FOREIGN_FEE_FUNDING_LINK',
            lead_fee_id: alloc.lead_fee_id,
            financial_transaction_id: transactionId,
            recovery_allocation_id: alloc.recovery_allocation_id,
            amount_minor: split.amount_minor,
          });
        }
      }

      const netMinor = subMinor(subMinor(alloc.amount_minor, reversedHere), expiredHere);
      const survivingSplits = unwindSplits(storedSplits, addMinor(reversedHere, expiredHere));
      const cashable = cashableOfSplits(survivingSplits);
      resolved.push({
        recovery_allocation_id: alloc.recovery_allocation_id,
        financial_transaction_id: transactionId,
        lead_fee_id: alloc.lead_fee_id,
        currency: alloc.currency,
        gross_minor: alloc.amount_minor,
        reversed_minor: reversedHere,
        expired_minor: expiredHere,
        net_minor: netMinor,
        splits: survivingSplits,
        cashable_minor: cashable,
        non_cashable_minor: clampNonNegative(subMinor(netMinor, cashable)),
        verified: tx.source === 'IMPORTED_STATEMENT',
        occurred_at: tx.occurred_at,
        conservation_ok: conservationOk,
      });
    }
  }

  resolved.sort((a, b) => (a.recovery_allocation_id < b.recovery_allocation_id ? -1 : 1));
  return { resolved, issues };
}

/** Net funding consumption per funding allocation, for planning the NEXT recovery. */
export function fundingConsumption(snapshot: LedgerSnapshot, lead_fee_id: string): readonly FundingConsumption[] {
  const { resolved } = resolveRecoveryAllocations(snapshot);
  const consumed = new Map<string, Minor>();
  for (const allocation of resolved) {
    if (allocation.lead_fee_id !== lead_fee_id) continue;
    for (const split of allocation.splits) {
      consumed.set(
        split.fee_funding_allocation_id,
        addMinor(consumed.get(split.fee_funding_allocation_id) ?? 0, split.amount_minor),
      );
    }
  }
  return [...consumed.entries()].map(([fee_funding_allocation_id, consumed_minor]) => ({
    fee_funding_allocation_id,
    consumed_minor,
  }));
}

function feeTotals(
  fee: LeadFeeRow,
  funding: readonly FeeFundingAllocationRow[],
  allocations: readonly ResolvedRecoveryAllocation[],
  issues: LedgerIssue[],
): FeeRecoveryTotals {
  const feeFunding = orderFundingForDepletion(funding.filter((f) => f.lead_fee_id === fee.lead_fee_id));
  const fundedTotal = sumMinor(feeFunding.map((f) => f.amount_minor));
  if (feeFunding.length > 0 && fundedTotal !== fee.amount_minor) {
    issues.push({
      code: 'FUNDING_DOES_NOT_SUM_TO_FEE',
      lead_fee_id: fee.lead_fee_id,
      financial_transaction_id: null,
      recovery_allocation_id: null,
      amount_minor: subMinor(fee.amount_minor, fundedTotal),
    });
  }

  const mine = allocations.filter((a) => a.lead_fee_id === fee.lead_fee_id);
  const gross = sumMinor(mine.map((a) => a.gross_minor));
  const reversed = sumMinor(mine.map((a) => a.reversed_minor));
  const expired = sumMinor(mine.map((a) => a.expired_minor));
  const net = sumMinor(mine.map((a) => a.net_minor));
  const cashable = sumMinor(mine.map((a) => a.cashable_minor));

  const byKind = emptyFundingTotals();
  for (const allocation of mine) {
    for (const split of allocation.splits) {
      byKind[split.funding_kind] = addMinor(byKind[split.funding_kind], split.amount_minor);
    }
  }

  const verified = sumMinor(mine.filter((a) => a.verified).map((a) => a.net_minor));
  const overAllocated = net > fee.amount_minor;
  if (overAllocated) {
    issues.push({
      code: 'RECOVERY_EXCEEDS_FEE',
      lead_fee_id: fee.lead_fee_id,
      financial_transaction_id: null,
      recovery_allocation_id: null,
      amount_minor: subMinor(net, fee.amount_minor),
    });
  }

  return {
    lead_fee_id: fee.lead_fee_id,
    external_fee_id: fee.external_fee_id,
    currency: fee.currency,
    fee_amount_minor: fee.amount_minor,
    funded_by_kind: totalsByFundingKind(feeFunding),
    recovered_gross_minor: gross,
    reversed_minor: reversed,
    expired_minor: expired,
    recovered_minor: net,
    cashable_minor: cashable,
    non_cashable_minor: subMinor(net, cashable),
    recovered_by_funding_kind: byKind,
    verified_recovered_minor: verified,
    self_reported_recovered_minor: subMinor(net, verified),
    outstanding_minor: clampNonNegative(subMinor(fee.amount_minor, net)),
    over_allocated: overAllocated,
    conservation_ok: mine.every((a) => a.conservation_ok),
    allocations: mine,
  };
}

function creditPositions(
  snapshot: LedgerSnapshot,
  resolved: readonly ResolvedRecoveryAllocation[],
): readonly CreditPosition[] {
  const reductions = reductionsByTransaction(snapshot.transactions);
  const cashedOut = new Map<string, Minor>();
  for (const request of snapshot.cashout_requests) {
    if (request.status === 'REJECTED' || request.status === 'CANCELLED') continue;
    for (const allocation of snapshot.cashout_allocations) {
      if (allocation.cashout_request_id !== request.cashout_request_id) continue;
      cashedOut.set(
        allocation.recovery_transaction_id,
        addMinor(cashedOut.get(allocation.recovery_transaction_id) ?? 0, allocation.amount_minor),
      );
    }
  }

  return snapshot.transactions
    .filter(isRecoveryTransaction)
    .map((tx): CreditPosition => {
      const reduction = reductions.get(tx.financial_transaction_id) ?? { reversed_minor: 0, expired_minor: 0 };
      const net = subMinor(subMinor(tx.amount_minor, reduction.reversed_minor), reduction.expired_minor);
      const cashable = sumMinor(
        resolved.filter((r) => r.financial_transaction_id === tx.financial_transaction_id).map((r) => r.cashable_minor),
      );
      const out = cashedOut.get(tx.financial_transaction_id) ?? 0;
      return {
        financial_transaction_id: tx.financial_transaction_id,
        external_transaction_id: tx.external_transaction_id,
        issued_at: tx.occurred_at,
        expires_at: tx.expires_at,
        refund_approved_at: tx.refund_approved_at,
        currency: tx.currency,
        issued_minor: tx.amount_minor,
        reversed_minor: reduction.reversed_minor,
        expired_minor: reduction.expired_minor,
        net_minor: net,
        cashable_minor: cashable,
        cashed_out_minor: out,
        cashable_remaining_minor: subMinor(cashable, out),
        verified: tx.source === 'IMPORTED_STATEMENT',
      };
    })
    .sort((a, b) => compareInstants(a.issued_at, b.issued_at) || (a.financial_transaction_id < b.financial_transaction_id ? -1 : 1));
}

/**
 * Marketplace credit balance = credits issued, less reversals and expiries, less amounts already
 * cashed out, less credit consumed to pay later lead fees (funding_kind = BALANCE).
 * A cash-out is blocked when this is zero or negative.
 */
export function creditBalanceMinor(snapshot: LedgerSnapshot): Minor {
  const reductions = reductionsByTransaction(snapshot.transactions);
  let balance = 0;
  for (const tx of snapshot.transactions) {
    if (!isRecoveryTransaction(tx)) continue;
    const reduction = reductions.get(tx.financial_transaction_id) ?? { reversed_minor: 0, expired_minor: 0 };
    balance = addMinor(balance, subMinor(subMinor(tx.amount_minor, reduction.reversed_minor), reduction.expired_minor));
  }
  for (const request of snapshot.cashout_requests) {
    if (request.status === 'REJECTED' || request.status === 'CANCELLED') continue;
    for (const allocation of snapshot.cashout_allocations) {
      if (allocation.cashout_request_id !== request.cashout_request_id) continue;
      balance = subMinor(balance, allocation.amount_minor);
    }
  }
  for (const funding of snapshot.funding) {
    if (funding.funding_kind !== 'BALANCE') continue;
    balance = subMinor(balance, funding.amount_minor);
  }
  return balance;
}

export function computeRecoveryTotals(snapshot: LedgerSnapshot): AccountRecoveryTotals {
  const { resolved, issues: resolveIssues } = resolveRecoveryAllocations(snapshot);
  const issues: LedgerIssue[] = [...resolveIssues];

  const fees = [...snapshot.fees]
    .sort((a, b) => compareInstants(a.fee_incurred_at, b.fee_incurred_at) || (a.lead_fee_id < b.lead_fee_id ? -1 : 1))
    .map((fee) => feeTotals(fee, snapshot.funding, resolved, issues));

  const credits = creditPositions(snapshot, resolved);
  const cashedOut = sumMinor(credits.map((c) => c.cashed_out_minor));
  const cashable = sumMinor(fees.map((f) => f.cashable_minor));
  const recovered = sumMinor(fees.map((f) => f.recovered_minor));
  const cashableRemaining = subMinor(cashable, cashedOut);
  if (cashableRemaining < 0) {
    issues.push({
      code: 'CASHOUT_EXCEEDS_CASHABLE',
      lead_fee_id: null,
      financial_transaction_id: null,
      recovery_allocation_id: null,
      amount_minor: Math.abs(cashableRemaining),
    });
  }

  return {
    marketplace_account_id: snapshot.marketplace_account_id,
    currency: snapshot.currency,
    fee_total_minor: sumMinor(fees.map((f) => f.fee_amount_minor)),
    recovered_gross_minor: sumMinor(fees.map((f) => f.recovered_gross_minor)),
    reversed_minor: sumMinor(fees.map((f) => f.reversed_minor)),
    expired_minor: sumMinor(fees.map((f) => f.expired_minor)),
    recovered_minor: recovered,
    cashable_minor: cashable,
    non_cashable_minor: subMinor(recovered, cashable),
    verified_recovered_minor: sumMinor(fees.map((f) => f.verified_recovered_minor)),
    self_reported_recovered_minor: sumMinor(fees.map((f) => f.self_reported_recovered_minor)),
    cashed_out_minor: cashedOut,
    cashable_remaining_minor: cashableRemaining,
    credit_balance_minor: creditBalanceMinor(snapshot),
    fees,
    credits,
    issues,
    simulated: true,
  };
}
