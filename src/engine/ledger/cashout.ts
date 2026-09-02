/**
 * LEADPROOF — CASH-OUT WINDOW (CONTRACT.md §2, §5 invariant 5)
 *
 * OWNER: Agent 7.
 *
 * Thumbtack pays a refund back to the ORIGINAL CARD only, on request, within 10 business days of
 * approval, and only while the marketplace balance is above zero. Leadproof never requests a
 * cash-out itself; it produces the assessment a human acts on.
 */

import type { Currency, Instant, Minor } from '@/contracts/evaluation';
import { clampNonNegative, minMinor, subMinor } from './money';
import { computeRecoveryTotals, creditBalanceMinor, type AccountRecoveryTotals, type CreditPosition } from './recovery';
import type { LedgerSnapshot } from './rows';
import { addBusinessDays, businessDaysBetween, isAtOrBefore } from './time';

export const CASHOUT_WINDOW_BUSINESS_DAYS = 10;
export const CASHOUT_WARNING_BUSINESS_DAYS = 3;

export type CashoutBlockCode =
  | 'APPROVAL_TIMESTAMP_UNKNOWN'
  | 'WINDOW_EXPIRED'
  | 'NO_CASHABLE_AMOUNT'
  | 'BALANCE_ZERO_OR_NEGATIVE'
  | 'NO_ORIGINAL_CARD_ON_FILE'
  | 'ALREADY_CASHED_OUT'
  | 'CURRENCY_MISMATCH';

export type CashoutWindowState = 'OPEN' | 'EXPIRED' | 'UNKNOWN';

export interface CashoutAssessment {
  readonly financial_transaction_id: string;
  readonly external_transaction_id: string | null;
  readonly currency: Currency;
  readonly refund_approved_at: Instant | null;
  readonly deadline_at: Instant | null;
  readonly window_state: CashoutWindowState;
  readonly business_days_remaining: number | null;
  readonly cashable_minor: Minor;
  readonly cashed_out_minor: Minor;
  readonly cashable_remaining_minor: Minor;
  readonly credit_balance_minor: Minor;
  /** What a human could actually request right now. */
  readonly requestable_minor: Minor;
  readonly destination: 'ORIGINAL_CARD';
  readonly eligible: boolean;
  readonly block_codes: readonly CashoutBlockCode[];
}

export function cashoutDeadline(
  refund_approved_at: Instant,
  iana_timezone: string,
): Instant {
  return addBusinessDays(refund_approved_at, CASHOUT_WINDOW_BUSINESS_DAYS, iana_timezone);
}

export interface CashoutContext {
  readonly clock: Instant;
  /** Null when no original card is on file; cash-out is then impossible. */
  readonly original_card_fingerprint: string | null;
  readonly totals?: AccountRecoveryTotals;
}

export function assessCashouts(snapshot: LedgerSnapshot, context: CashoutContext): readonly CashoutAssessment[] {
  const totals = context.totals ?? computeRecoveryTotals(snapshot);
  const balance = creditBalanceMinor(snapshot);
  return totals.credits.map((credit) => assessOneCashout(credit, snapshot, context, balance));
}

function assessOneCashout(
  credit: CreditPosition,
  snapshot: LedgerSnapshot,
  context: CashoutContext,
  credit_balance_minor: Minor,
): CashoutAssessment {
  const blocks: CashoutBlockCode[] = [];
  const approvedAt = credit.refund_approved_at;
  let deadline: Instant | null = null;
  let windowState: CashoutWindowState = 'UNKNOWN';
  let daysRemaining: number | null = null;

  if (approvedAt === null) {
    blocks.push('APPROVAL_TIMESTAMP_UNKNOWN');
  } else {
    deadline = cashoutDeadline(approvedAt, snapshot.iana_timezone);
    const open = isAtOrBefore(context.clock, deadline);
    windowState = open ? 'OPEN' : 'EXPIRED';
    daysRemaining = businessDaysBetween(context.clock, deadline, snapshot.iana_timezone);
    if (!open) blocks.push('WINDOW_EXPIRED');
  }

  if (credit.currency !== snapshot.currency) blocks.push('CURRENCY_MISMATCH');
  if (context.original_card_fingerprint === null) blocks.push('NO_ORIGINAL_CARD_ON_FILE');

  const remaining = credit.cashable_remaining_minor;
  if (credit.cashable_minor <= 0) blocks.push('NO_CASHABLE_AMOUNT');
  else if (remaining <= 0) blocks.push('ALREADY_CASHED_OUT');

  if (credit_balance_minor <= 0) blocks.push('BALANCE_ZERO_OR_NEGATIVE');

  const requestable = blocks.length === 0 ? minMinor(clampNonNegative(remaining), credit_balance_minor) : 0;

  return {
    financial_transaction_id: credit.financial_transaction_id,
    external_transaction_id: credit.external_transaction_id,
    currency: credit.currency,
    refund_approved_at: approvedAt,
    deadline_at: deadline,
    window_state: windowState,
    business_days_remaining: daysRemaining,
    cashable_minor: credit.cashable_minor,
    cashed_out_minor: credit.cashed_out_minor,
    cashable_remaining_minor: remaining,
    credit_balance_minor,
    requestable_minor: requestable,
    destination: 'ORIGINAL_CARD',
    eligible: blocks.length === 0 && requestable > 0,
    block_codes: blocks,
  };
}

/** How much of a cash-out request is no longer backed by cashable recovery (post-reversal). */
export function cashoutOverAllocation(totals: AccountRecoveryTotals): Minor {
  return clampNonNegative(subMinor(totals.cashed_out_minor, totals.cashable_minor));
}
