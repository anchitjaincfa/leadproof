/**
 * Fixture builders for the funding-recovery suite. Synthetic ids only.
 */

import type { FundingKind, Marketplace } from '@/contracts/enums';
import type { Currency, Instant, Minor } from '@/contracts/evaluation';
import { fundingConsumption, planRecoverySplit } from '@/engine/ledger';
import type {
  CashoutAllocationRow,
  CashoutRequestRow,
  FeeFundingAllocationRow,
  FinancialTransactionRow,
  LeadFeeRow,
  LedgerSnapshot,
  RecoveryAllocationRow,
  RecoveryFundingAllocationRow,
  TransactionSource,
} from '@/engine/ledger';

export const USD: Currency = 'USD';
export const ACCOUNT = 'acct-1';
export const TZ = 'America/New_York';

export function fee(lead_fee_id: string, amount_minor: Minor, fee_incurred_at: Instant): LeadFeeRow {
  return {
    lead_fee_id,
    marketplace_account_id: ACCOUNT,
    external_fee_id: `ext-${lead_fee_id}`,
    fee_incurred_at,
    amount_minor,
    currency: USD,
    fee_status: 'CHARGED',
  };
}

export function funding(
  fee_funding_allocation_id: string,
  lead_fee_id: string,
  funding_kind: FundingKind,
  amount_minor: Minor,
  created_at: Instant,
): FeeFundingAllocationRow {
  return { fee_funding_allocation_id, lead_fee_id, funding_kind, amount_minor, currency: USD, created_at };
}

export function credit(
  financial_transaction_id: string,
  amount_minor: Minor,
  occurred_at: Instant,
  options: {
    readonly source?: TransactionSource;
    readonly refund_approved_at?: Instant | null;
    readonly expires_at?: Instant | null;
    readonly external_transaction_id?: string | null;
  } = {},
): FinancialTransactionRow {
  return {
    financial_transaction_id,
    marketplace_account_id: ACCOUNT,
    external_transaction_id: options.external_transaction_id ?? `tx-${financial_transaction_id}`,
    transaction_kind: 'REFUND_CREDIT',
    direction: 'CREDIT',
    occurred_at,
    amount_minor,
    currency: USD,
    artifact_id: null,
    expires_at: options.expires_at ?? null,
    reverses_transaction_id: null,
    source: options.source ?? 'IMPORTED_STATEMENT',
    refund_approved_at: options.refund_approved_at ?? occurred_at,
  };
}

export function reversal(
  financial_transaction_id: string,
  reverses_transaction_id: string,
  amount_minor: Minor,
  occurred_at: Instant,
): FinancialTransactionRow {
  return {
    financial_transaction_id,
    marketplace_account_id: ACCOUNT,
    external_transaction_id: `tx-${financial_transaction_id}`,
    transaction_kind: 'REVERSAL',
    direction: 'DEBIT',
    occurred_at,
    amount_minor,
    currency: USD,
    artifact_id: null,
    expires_at: null,
    reverses_transaction_id,
    source: 'IMPORTED_STATEMENT',
    refund_approved_at: null,
  };
}

export function expiryTransaction(
  financial_transaction_id: string,
  reverses_transaction_id: string,
  amount_minor: Minor,
  occurred_at: Instant,
): FinancialTransactionRow {
  return {
    ...reversal(financial_transaction_id, reverses_transaction_id, amount_minor, occurred_at),
    transaction_kind: 'CREDIT_EXPIRY',
  };
}

export interface SnapshotParts {
  readonly marketplace?: Marketplace;
  readonly fees?: readonly LeadFeeRow[];
  readonly funding?: readonly FeeFundingAllocationRow[];
  readonly transactions?: readonly FinancialTransactionRow[];
  readonly recovery_allocations?: readonly RecoveryAllocationRow[];
  readonly recovery_funding_allocations?: readonly RecoveryFundingAllocationRow[];
  readonly cashout_requests?: readonly CashoutRequestRow[];
  readonly cashout_allocations?: readonly CashoutAllocationRow[];
}

export function snapshot(parts: SnapshotParts): LedgerSnapshot {
  return {
    marketplace_account_id: ACCOUNT,
    marketplace: parts.marketplace ?? 'THUMBTACK',
    currency: USD,
    iana_timezone: TZ,
    fees: parts.fees ?? [],
    funding: parts.funding ?? [],
    transactions: parts.transactions ?? [],
    recovery_allocations: parts.recovery_allocations ?? [],
    recovery_funding_allocations: parts.recovery_funding_allocations ?? [],
    cashout_requests: parts.cashout_requests ?? [],
    cashout_allocations: parts.cashout_allocations ?? [],
  };
}

/**
 * Books a recovery the way the RPC would: the split is COMPUTED from the fee's remaining funding
 * in the frozen depletion order, never supplied by the caller.
 */
export function bookRecovery(
  base: LedgerSnapshot,
  args: {
    readonly recovery_allocation_id: string;
    readonly financial_transaction_id: string;
    readonly lead_fee_id: string;
    readonly amount_minor: Minor;
  },
): LedgerSnapshot {
  const feeRow = base.fees.find((f) => f.lead_fee_id === args.lead_fee_id);
  if (feeRow === undefined) throw new Error(`unknown fee ${args.lead_fee_id}`);
  const plan = planRecoverySplit({
    lead_fee_id: args.lead_fee_id,
    currency: base.currency,
    recovery_amount_minor: args.amount_minor,
    funding: base.funding.filter((f) => f.lead_fee_id === args.lead_fee_id),
    already_consumed: fundingConsumption(base, args.lead_fee_id),
  });
  if (!plan.ok) throw new Error(`plan failed: ${plan.error_code}`);

  const allocation: RecoveryAllocationRow = {
    recovery_allocation_id: args.recovery_allocation_id,
    financial_transaction_id: args.financial_transaction_id,
    lead_fee_id: args.lead_fee_id,
    amount_minor: args.amount_minor,
    currency: base.currency,
  };
  const links: RecoveryFundingAllocationRow[] = plan.splits.map((split, i) => ({
    recovery_funding_allocation_id: `${args.recovery_allocation_id}-l${String(i)}`,
    recovery_allocation_id: args.recovery_allocation_id,
    fee_funding_allocation_id: split.fee_funding_allocation_id,
    amount_minor: split.amount_minor,
    currency: base.currency,
  }));

  return {
    ...base,
    recovery_allocations: [...base.recovery_allocations, allocation],
    recovery_funding_allocations: [...base.recovery_funding_allocations, ...links],
  };
}

export function cashout(
  base: LedgerSnapshot,
  args: {
    readonly cashout_request_id: string;
    readonly requested_at: Instant;
    readonly deadline_at: Instant;
    readonly lines: readonly { readonly recovery_transaction_id: string; readonly amount_minor: Minor }[];
  },
): LedgerSnapshot {
  const request: CashoutRequestRow = {
    cashout_request_id: args.cashout_request_id,
    marketplace_account_id: ACCOUNT,
    requested_at: args.requested_at,
    deadline_at: args.deadline_at,
    requested_amount_minor: args.lines.reduce((sum, l) => sum + l.amount_minor, 0),
    currency: USD,
    destination_fingerprint: 'card-fp-1',
    status: 'PAID',
  };
  const allocations: CashoutAllocationRow[] = args.lines.map((line, i) => ({
    cashout_allocation_id: `${args.cashout_request_id}-a${String(i)}`,
    cashout_request_id: args.cashout_request_id,
    recovery_transaction_id: line.recovery_transaction_id,
    amount_minor: line.amount_minor,
    currency: USD,
  }));
  return {
    ...base,
    cashout_requests: [...base.cashout_requests, request],
    cashout_allocations: [...base.cashout_allocations, ...allocations],
  };
}
