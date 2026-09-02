/**
 * LEADPROOF — recorded recovery ledger (Agent 8, rendering Agent 7 ledger output).
 *
 * Cashability is NOT a property of a credit. It is the sum of the recovery's funding links whose
 * underlying fee_funding_allocation was CARD (CONTRACT.md §5, P0-4). PROMOTIONAL, COURTESY and
 * PREPAID_PACKAGE funded amounts are never cashable, so a promo-funded credit is never shown as
 * cash. Every number below is an engine total; nothing on the ledger page is summed by a component.
 */

import type { LedgerView, LedgerTotals } from '../view-model';
import { CLOCK, usd, ZERO } from './build';

const ANGI_TOTALS: LedgerTotals = {
  charged: usd(214000),
  recovered: usd(25000),
  cashable: usd(13500),
  account_credit: usd(11500),
  credit_expired: ZERO,
  cashed_out: usd(8500),
  pending_expected: ZERO,
  simulated: true,
};

const TT_TOTALS: LedgerTotals = {
  charged: usd(186000),
  recovered: usd(13800),
  cashable: usd(5800),
  account_credit: usd(8000),
  credit_expired: ZERO,
  cashed_out: usd(5200),
  pending_expected: usd(6800),
  simulated: true,
};

export const LEDGER: LedgerView = {
  clock_at: CLOCK,
  simulated: true,
  totals: {
    charged: usd(400000),
    recovered: usd(38800),
    cashable: usd(19300),
    account_credit: usd(19500),
    credit_expired: ZERO,
    cashed_out: usd(13700),
    pending_expected: usd(6800),
    simulated: true,
  },
  by_marketplace: [
    { marketplace: 'ANGI', totals: ANGI_TOTALS },
    { marketplace: 'THUMBTACK', totals: TT_TOTALS },
  ],
  lines: [
    {
      transaction: {
        financial_transaction_id: 'txn-a-r1',
        transaction_kind: 'REFUND_CREDIT',
        direction: 'CREDIT',
        occurred_at: '2026-07-22T16:40:00.000Z',
        amount: usd(8500),
        expires_at: '2027-01-22T16:40:00.000Z',
        reverses_transaction_id: null,
      },
      marketplace: 'ANGI',
      lead_fee_external_id: 'ANGI-FEE-3110',
      cashable: usd(8500),
      non_cashable: ZERO,
      non_cashable_reason_code: null,
      reversed: false,
    },
    {
      transaction: {
        financial_transaction_id: 'txn-a-co1',
        transaction_kind: 'CASHOUT',
        direction: 'DEBIT',
        occurred_at: '2026-07-30T11:05:00.000Z',
        amount: usd(8500),
        expires_at: null,
        reverses_transaction_id: null,
      },
      marketplace: 'ANGI',
      lead_fee_external_id: null,
      cashable: ZERO,
      non_cashable: ZERO,
      non_cashable_reason_code: null,
      reversed: false,
    },
    {
      transaction: {
        financial_transaction_id: 'txn-a-r2',
        transaction_kind: 'REFUND_CREDIT',
        direction: 'CREDIT',
        occurred_at: '2026-08-06T09:12:00.000Z',
        amount: usd(9000),
        expires_at: '2027-02-06T09:12:00.000Z',
        reverses_transaction_id: null,
      },
      marketplace: 'ANGI',
      lead_fee_external_id: 'ANGI-FEE-3455',
      cashable: usd(5000),
      non_cashable: usd(4000),
      non_cashable_reason_code: 'PREPAID_PACKAGE_NOT_CASHABLE',
      reversed: false,
    },
    {
      transaction: {
        financial_transaction_id: 'txn-a-r3',
        transaction_kind: 'COURTESY_CREDIT',
        direction: 'CREDIT',
        occurred_at: '2026-08-15T14:20:00.000Z',
        amount: usd(7500),
        expires_at: '2027-02-15T14:20:00.000Z',
        reverses_transaction_id: null,
      },
      marketplace: 'ANGI',
      lead_fee_external_id: null,
      cashable: ZERO,
      non_cashable: usd(7500),
      non_cashable_reason_code: 'COURTESY_NOT_CASHABLE',
      reversed: false,
    },
    {
      transaction: {
        financial_transaction_id: 'txn-t-r1',
        transaction_kind: 'REFUND_CREDIT',
        direction: 'CREDIT',
        occurred_at: '2026-08-28T13:55:00.000Z',
        amount: usd(5800),
        expires_at: null,
        reverses_transaction_id: null,
      },
      marketplace: 'THUMBTACK',
      lead_fee_external_id: 'TT-FEE-8820',
      cashable: usd(5800),
      non_cashable: ZERO,
      non_cashable_reason_code: null,
      reversed: false,
    },
    {
      transaction: {
        financial_transaction_id: 'txn-t-r2',
        transaction_kind: 'REFUND_CREDIT',
        direction: 'CREDIT',
        occurred_at: '2026-08-19T10:02:00.000Z',
        amount: usd(8000),
        expires_at: null,
        reverses_transaction_id: null,
      },
      marketplace: 'THUMBTACK',
      lead_fee_external_id: 'TT-FEE-8791',
      cashable: ZERO,
      non_cashable: usd(8000),
      non_cashable_reason_code: 'PROMOTIONAL_NOT_CASHABLE',
      reversed: false,
    },
    {
      transaction: {
        financial_transaction_id: 'txn-t-r3',
        transaction_kind: 'REFUND_CREDIT',
        direction: 'CREDIT',
        occurred_at: '2026-08-24T08:31:00.000Z',
        amount: usd(5200),
        expires_at: null,
        reverses_transaction_id: null,
      },
      marketplace: 'THUMBTACK',
      lead_fee_external_id: 'TT-FEE-8804',
      cashable: ZERO,
      non_cashable: ZERO,
      non_cashable_reason_code: 'REVERSED_2026_08_29',
      reversed: true,
    },
    {
      transaction: {
        financial_transaction_id: 'txn-t-co1',
        transaction_kind: 'CASHOUT',
        direction: 'DEBIT',
        occurred_at: '2026-08-26T15:44:00.000Z',
        amount: usd(5200),
        expires_at: null,
        reverses_transaction_id: null,
      },
      marketplace: 'THUMBTACK',
      lead_fee_external_id: null,
      cashable: ZERO,
      non_cashable: ZERO,
      non_cashable_reason_code: null,
      reversed: false,
    },
    {
      transaction: {
        financial_transaction_id: 'txn-t-rev1',
        transaction_kind: 'REVERSAL',
        direction: 'DEBIT',
        occurred_at: '2026-08-29T07:18:00.000Z',
        amount: usd(5200),
        expires_at: null,
        reverses_transaction_id: 'txn-t-r3',
      },
      marketplace: 'THUMBTACK',
      lead_fee_external_id: 'TT-FEE-8804',
      cashable: ZERO,
      non_cashable: ZERO,
      non_cashable_reason_code: null,
      reversed: false,
    },
  ],
  tasks: [
    {
      task_id: 'task-cashout-1',
      task_type: 'REQUEST_CASHOUT',
      marketplace: 'THUMBTACK',
      amount: usd(5800),
      due_at: '2026-09-11T13:55:00.000Z',
      note_code: 'CASHOUT_WINDOW_CLOSING',
      status: 'OPEN',
    },
    {
      task_id: 'task-recon-1',
      task_type: 'RECONCILE_AUTO_REFUND',
      marketplace: 'THUMBTACK',
      amount: usd(6800),
      due_at: '2026-09-04T14:00:00.000Z',
      note_code: 'AWAITING_MARKETPLACE_RESPONSE',
      status: 'OPEN',
    },
    {
      task_id: 'task-over-1',
      task_type: 'RECOVERY_OVER_ALLOCATED',
      marketplace: 'THUMBTACK',
      amount: usd(5200),
      due_at: '2026-09-03T00:00:00.000Z',
      note_code: 'RECOVERY_OVER_ALLOCATED',
      status: 'OPEN',
    },
    {
      task_id: 'task-expiry-1',
      task_type: 'CREDIT_EXPIRY_WARNING',
      marketplace: 'ANGI',
      amount: usd(4000),
      due_at: '2027-02-06T09:12:00.000Z',
      note_code: 'CREDIT_EXPIRING_SOON',
      status: 'OPEN',
    },
  ],
};

export const NON_CASHABLE_REASON_TEXT: Record<string, string> = {
  PREPAID_PACKAGE_NOT_CASHABLE:
    'This part of the fee was paid from a prepaid package. The credit restores package value; it is not cash.',
  PROMOTIONAL_NOT_CASHABLE:
    'The whole fee was paid with promotional credit. A refund restores promotional credit, and promotional credit is never cash.',
  COURTESY_NOT_CASHABLE:
    'A courtesy credit was never funded by a card charge, so there is nothing to cash back out.',
  REVERSED_2026_08_29:
    'This credit was reversed on 29 Aug 2026 after part of it had already been cashed out. The reversal is recorded rather than refused, and the shortfall is a task.',
};

export const TASK_TYPE_TEXT: Record<string, string> = {
  REQUEST_CASHOUT:
    'Cash-out must be requested within 10 business days of approval. After that the value stays on the account as credit.',
  RECONCILE_AUTO_REFUND:
    'An automatic credit was expected on this charge and has not posted. Nothing was filed; this is a reconciliation, not a claim.',
  RECOVERY_OVER_ALLOCATED:
    'A reversal drove cashable value below what had already been cashed out. The reversal was accepted and the shortfall raised for a human — refusing a real reversal to protect an invariant would be the wrong model.',
  CREDIT_EXPIRY_WARNING:
    'Account credit expires. This balance has an expiry date and is not cash.',
};
