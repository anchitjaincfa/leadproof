/**
 * LEADPROOF — LEDGER ROW SHAPES (CONTRACT.md §5)
 *
 * OWNER: Agent 7.
 *
 * These mirror the persisted tables. Every amount is `amount_minor` + `currency`; every row's
 * amount is POSITIVE. A reversal is a separate transaction, never a negative row.
 */

import type { FundingKind, Marketplace, TransactionKind } from '@/contracts/enums';
import type { Currency, Instant, Minor } from '@/contracts/evaluation';

/**
 * How a financial row reached Leadproof. `IMPORTED_STATEMENT` is the ONLY value that makes a
 * recovery VERIFIED; a self-reported outcome can never drive a success fee (CONTRACT.md §0.1).
 */
export type TransactionSource = 'IMPORTED_STATEMENT' | 'OPERATOR_RECORDED';

export interface LeadFeeRow {
  readonly lead_fee_id: string;
  readonly marketplace_account_id: string;
  readonly external_fee_id: string;
  readonly fee_incurred_at: Instant;
  readonly amount_minor: Minor;
  readonly currency: Currency;
  readonly fee_status: 'CHARGED' | 'FREE' | 'VOID';
}

export interface FeeFundingAllocationRow {
  readonly fee_funding_allocation_id: string;
  readonly lead_fee_id: string;
  readonly funding_kind: FundingKind;
  readonly amount_minor: Minor;
  readonly currency: Currency;
  /** Tie-break inside one funding_kind is (created_at ASC, id ASC) — §5 invariant 3c. */
  readonly created_at: Instant;
}

export interface FinancialTransactionRow {
  readonly financial_transaction_id: string;
  readonly marketplace_account_id: string;
  readonly external_transaction_id: string | null;
  readonly transaction_kind: TransactionKind;
  readonly direction: 'DEBIT' | 'CREDIT';
  readonly occurred_at: Instant;
  readonly amount_minor: Minor;
  readonly currency: Currency;
  readonly artifact_id: string | null;
  /** Angi credits expire six months from issue (§2). */
  readonly expires_at: Instant | null;
  /** Set on REVERSAL and on a CREDIT_EXPIRY that voids one specific credit. */
  readonly reverses_transaction_id: string | null;
  readonly source: TransactionSource;
  /** Present on REFUND_CREDIT once the marketplace approval instant is known. */
  readonly refund_approved_at: Instant | null;
}

export interface RecoveryAllocationRow {
  readonly recovery_allocation_id: string;
  readonly financial_transaction_id: string;
  readonly lead_fee_id: string;
  readonly amount_minor: Minor;
  readonly currency: Currency;
}

export interface RecoveryFundingAllocationRow {
  readonly recovery_funding_allocation_id: string;
  readonly recovery_allocation_id: string;
  readonly fee_funding_allocation_id: string;
  readonly amount_minor: Minor;
  readonly currency: Currency;
}

export interface CashoutRequestRow {
  readonly cashout_request_id: string;
  readonly marketplace_account_id: string;
  readonly requested_at: Instant;
  readonly deadline_at: Instant;
  readonly requested_amount_minor: Minor;
  readonly currency: Currency;
  /** The ORIGINAL card only. A fingerprint, never a card number. */
  readonly destination_fingerprint: string;
  readonly status: 'REQUESTED' | 'PAID' | 'REJECTED' | 'CANCELLED';
}

export interface CashoutAllocationRow {
  readonly cashout_allocation_id: string;
  readonly cashout_request_id: string;
  readonly recovery_transaction_id: string;
  readonly amount_minor: Minor;
  readonly currency: Currency;
}

/**
 * Everything the ledger needs for one marketplace account. Totals are DERIVED from this;
 * there is no scalar `recovery_state` column anywhere.
 */
export interface LedgerSnapshot {
  readonly marketplace_account_id: string;
  readonly marketplace: Marketplace;
  readonly currency: Currency;
  /** Business-day arithmetic for the cash-out window uses THIS zone. */
  readonly iana_timezone: string;
  readonly fees: readonly LeadFeeRow[];
  readonly funding: readonly FeeFundingAllocationRow[];
  readonly transactions: readonly FinancialTransactionRow[];
  readonly recovery_allocations: readonly RecoveryAllocationRow[];
  readonly recovery_funding_allocations: readonly RecoveryFundingAllocationRow[];
  readonly cashout_requests: readonly CashoutRequestRow[];
  readonly cashout_allocations: readonly CashoutAllocationRow[];
}

export function emptySnapshot(
  marketplace_account_id: string,
  marketplace: Marketplace,
  currency: Currency,
  iana_timezone: string,
): LedgerSnapshot {
  return {
    marketplace_account_id,
    marketplace,
    currency,
    iana_timezone,
    fees: [],
    funding: [],
    transactions: [],
    recovery_allocations: [],
    recovery_funding_allocations: [],
    cashout_requests: [],
    cashout_allocations: [],
  };
}
