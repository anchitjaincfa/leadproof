/**
 * LEADPROOF — CANONICAL IMPORT FORMAT: `financial_transactions`
 *
 * OWNER: Agent 5.
 *
 * One row per ledger movement. ALL AMOUNTS ARE POSITIVE (CONTRACT.md §5 P0-4): a reversal is its
 * own row with `transaction_kind = REVERSAL` and `external_reverses_transaction_id` set. There are
 * no negative rows anywhere. Fields:
 *
 *   external_transaction_id           "TT-TXN-T05R"
 *   transaction_kind                  LEAD_FEE | REFUND_CREDIT | COURTESY_CREDIT | CASHOUT |
 *                                     REVERSAL | PACKAGE_PURCHASE | CREDIT_EXPIRY
 *   direction                         DEBIT | CREDIT
 *   occurred_at                       Instant
 *   amount_minor                      integer > 0
 *   currency                          "USD"
 *   expires_at                        Instant | null   (Angi credits expire 6 months out)
 *   external_reverses_transaction_id  string | null
 *   applies_to_external_fee_id        string | null    which fee this movement concerns
 *
 * Ingest records the movement. It does NOT create `recovery_allocation` /
 * `recovery_funding_allocation` rows — those go through Agent 7's SECURITY DEFINER RPC, which
 * computes the CARD -> BALANCE -> PREPAID_PACKAGE -> PROMOTIONAL -> COURTESY split itself.
 */

import type { FinancialTransactionInput } from '@/contracts/evaluation';
import { IngestRowError } from './errors';
import { internalId } from './ids';
import {
  assertCanonicalFields,
  optExternalId,
  optInstant,
  reqCurrency,
  reqEnum,
  reqExternalId,
  reqInstant,
  reqMinor,
} from './validators';
import {
  DIRECTION_VALUES,
  FINANCIAL_TRANSACTION_FIELDS,
  TRANSACTION_KIND_VALUES,
  type BatchContext,
  type NormalizedFinancialTransactionRow,
} from './types';

export function parseFinancialTransactionRow(
  raw: Record<string, unknown>,
  ctx: BatchContext,
): NormalizedFinancialTransactionRow {
  assertCanonicalFields(raw, FINANCIAL_TRANSACTION_FIELDS, '$');

  const external_transaction_id = reqExternalId(raw, 'external_transaction_id', '$');
  const transaction_kind = reqEnum(raw, 'transaction_kind', '$', TRANSACTION_KIND_VALUES);
  const direction = reqEnum(raw, 'direction', '$', DIRECTION_VALUES);
  const occurred_at = reqInstant(raw, 'occurred_at', '$');
  const amount_minor = reqMinor(raw, 'amount_minor', '$', 1);
  const currency = reqCurrency(raw, 'currency', '$');
  const expires_at = optInstant(raw, 'expires_at', '$');
  const external_reverses_transaction_id = optExternalId(raw, 'external_reverses_transaction_id', '$');
  const applies_to_external_fee_id = optExternalId(raw, 'applies_to_external_fee_id', '$');

  if (transaction_kind === 'REVERSAL' && external_reverses_transaction_id === null) {
    throw new IngestRowError('INCONSISTENT_ROW', '$.external_reverses_transaction_id');
  }
  if (transaction_kind !== 'REVERSAL' && external_reverses_transaction_id !== null) {
    throw new IngestRowError('INCONSISTENT_ROW', '$.external_reverses_transaction_id');
  }
  if (external_reverses_transaction_id === external_transaction_id) {
    throw new IngestRowError('INCONSISTENT_ROW', '$.external_reverses_transaction_id');
  }
  if (expires_at !== null && Date.parse(expires_at) <= Date.parse(occurred_at)) {
    throw new IngestRowError('INCONSISTENT_ROW', '$.expires_at');
  }

  const transaction: FinancialTransactionInput = {
    financial_transaction_id: internalId('txn', external_transaction_id),
    transaction_kind,
    direction,
    occurred_at,
    amount: { amount_minor, currency },
    expires_at,
    reverses_transaction_id:
      external_reverses_transaction_id === null
        ? null
        : internalId('txn', external_reverses_transaction_id),
  };

  return {
    marketplace_account_id: ctx.marketplace_account_id,
    transaction,
    external_transaction_id,
    applies_to_external_fee_id,
    applies_to_lead_fee_id:
      applies_to_external_fee_id === null ? null : internalId('fee', applies_to_external_fee_id),
  };
}
