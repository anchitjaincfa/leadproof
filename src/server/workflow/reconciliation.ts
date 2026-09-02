/**
 * LEADPROOF — OUTCOME RECONCILIATION (CONTRACT.md §0.2, §5)
 *
 * OWNER: Agent 7.
 *
 * An outcome comes from an IMPORTED STATEMENT matched by EXACT external id, plus explicit manual
 * allocation for what is left over. It is never a checkbox: there is no function here that marks
 * a case recovered on an operator's say-so, and a manual allocation demands an amount, a fee and
 * a `note_code`.
 */

import type { NoteCode } from '@/contracts/enums';
import type { Currency, Instant, Minor } from '@/contracts/evaluation';
import { canonicalize } from '@/engine/draft/canonical';
import type { FinancialTransactionRow, TransactionSource } from '@/engine/ledger/rows';
import type { AuditEvent, CaseEvent, WorkflowContext } from './types';

export interface StatementLine {
  readonly statement_line_id: string;
  readonly external_transaction_id: string;
  readonly transaction_kind: FinancialTransactionRow['transaction_kind'];
  readonly direction: 'DEBIT' | 'CREDIT';
  readonly occurred_at: Instant;
  readonly amount_minor: Minor;
  readonly currency: Currency;
  readonly external_fee_id: string | null;
  readonly refund_approved_at: Instant | null;
  readonly source: TransactionSource;
}

export type MatchBasis = 'EXACT_EXTERNAL_TRANSACTION_ID' | 'MANUAL_ALLOCATION';

export type UnmatchedReasonCode =
  | 'NO_EXACT_EXTERNAL_ID_MATCH'
  | 'AMBIGUOUS_EXTERNAL_ID'
  | 'AMOUNT_DISAGREES'
  | 'CURRENCY_DISAGREES'
  | 'NOT_IMPORTED_FROM_STATEMENT';

export interface StatementMatch {
  readonly statement_line_id: string;
  readonly financial_transaction_id: string;
  readonly match_basis: MatchBasis;
  readonly amount_minor: Minor;
  readonly currency: Currency;
}

export interface UnmatchedStatementLine {
  readonly statement_line_id: string;
  readonly reason_code: UnmatchedReasonCode;
}

export interface ReconciliationResult {
  readonly matched: readonly StatementMatch[];
  readonly unmatched: readonly UnmatchedStatementLine[];
  /** Existing transactions no statement line accounted for. */
  readonly unaccounted_transaction_ids: readonly string[];
}

/**
 * Exact external id only. A near-match on amount or date is NOT a match; it becomes an unmatched
 * line a human allocates deliberately.
 */
export function reconcileStatement(args: {
  readonly lines: readonly StatementLine[];
  readonly transactions: readonly FinancialTransactionRow[];
}): ReconciliationResult {
  const byExternalId = new Map<string, FinancialTransactionRow[]>();
  for (const tx of args.transactions) {
    if (tx.external_transaction_id === null) continue;
    const bucket = byExternalId.get(tx.external_transaction_id) ?? [];
    bucket.push(tx);
    byExternalId.set(tx.external_transaction_id, bucket);
  }

  const matched: StatementMatch[] = [];
  const unmatched: UnmatchedStatementLine[] = [];
  const consumed = new Set<string>();

  for (const line of [...args.lines].sort((a, b) =>
    a.statement_line_id < b.statement_line_id ? -1 : a.statement_line_id > b.statement_line_id ? 1 : 0,
  )) {
    if (line.source !== 'IMPORTED_STATEMENT') {
      unmatched.push({ statement_line_id: line.statement_line_id, reason_code: 'NOT_IMPORTED_FROM_STATEMENT' });
      continue;
    }
    const candidates = byExternalId.get(line.external_transaction_id) ?? [];
    if (candidates.length === 0) {
      unmatched.push({ statement_line_id: line.statement_line_id, reason_code: 'NO_EXACT_EXTERNAL_ID_MATCH' });
      continue;
    }
    if (candidates.length > 1) {
      unmatched.push({ statement_line_id: line.statement_line_id, reason_code: 'AMBIGUOUS_EXTERNAL_ID' });
      continue;
    }
    const tx = candidates[0];
    if (tx.currency !== line.currency) {
      unmatched.push({ statement_line_id: line.statement_line_id, reason_code: 'CURRENCY_DISAGREES' });
      continue;
    }
    if (tx.amount_minor !== line.amount_minor) {
      unmatched.push({ statement_line_id: line.statement_line_id, reason_code: 'AMOUNT_DISAGREES' });
      continue;
    }
    consumed.add(tx.financial_transaction_id);
    matched.push({
      statement_line_id: line.statement_line_id,
      financial_transaction_id: tx.financial_transaction_id,
      match_basis: 'EXACT_EXTERNAL_TRANSACTION_ID',
      amount_minor: line.amount_minor,
      currency: line.currency,
    });
  }

  const unaccounted = args.transactions
    .filter((tx) => !consumed.has(tx.financial_transaction_id))
    .map((tx) => tx.financial_transaction_id)
    .sort();

  return { matched, unmatched, unaccounted_transaction_ids: unaccounted };
}

export interface ManualAllocation {
  readonly recovery_allocation_id: string;
  readonly tenant_id: string;
  readonly financial_transaction_id: string;
  readonly lead_fee_id: string;
  readonly amount_minor: Minor;
  readonly currency: Currency;
  readonly note_code: NoteCode;
  readonly actor_id: string;
  readonly created_at: Instant;
  readonly match_basis: 'MANUAL_ALLOCATION';
  readonly simulated: true;
}

export type ManualAllocationErrorCode =
  | 'NOTE_CODE_REQUIRED'
  | 'NON_POSITIVE_AMOUNT'
  | 'CURRENCY_MISMATCH'
  | 'TRANSACTION_NOT_FOUND';

export type ManualAllocationResult =
  | {
      readonly ok: true;
      readonly allocation: ManualAllocation;
      readonly events: readonly CaseEvent[];
      readonly audit: readonly AuditEvent[];
    }
  | { readonly ok: false; readonly error_code: ManualAllocationErrorCode };

/**
 * The leftover path. It requires a specific transaction, a specific fee, an explicit amount and a
 * note_code — never a tick box saying "yes I got my money".
 */
export function recordManualAllocation(input: {
  readonly recovery_allocation_id: string;
  readonly tenant_id: string;
  readonly claim_case_id: string;
  readonly transaction: FinancialTransactionRow | undefined;
  readonly lead_fee_id: string;
  readonly amount_minor: Minor;
  readonly currency: Currency;
  readonly note_code: NoteCode;
  readonly context: WorkflowContext;
}): ManualAllocationResult {
  if (input.transaction === undefined) return { ok: false, error_code: 'TRANSACTION_NOT_FOUND' };
  if (input.note_code === 'NO_NOTE') return { ok: false, error_code: 'NOTE_CODE_REQUIRED' };
  if (!Number.isSafeInteger(input.amount_minor) || input.amount_minor <= 0) {
    return { ok: false, error_code: 'NON_POSITIVE_AMOUNT' };
  }
  if (input.transaction.currency !== input.currency) return { ok: false, error_code: 'CURRENCY_MISMATCH' };

  const allocation: ManualAllocation = {
    recovery_allocation_id: input.recovery_allocation_id,
    tenant_id: input.tenant_id,
    financial_transaction_id: input.transaction.financial_transaction_id,
    lead_fee_id: input.lead_fee_id,
    amount_minor: input.amount_minor,
    currency: input.currency,
    note_code: input.note_code,
    actor_id: input.context.actor_id,
    created_at: input.context.clock,
    match_basis: 'MANUAL_ALLOCATION',
    simulated: true,
  };

  return {
    ok: true,
    allocation,
    events: [
      {
        tenant_id: input.tenant_id,
        claim_case_id: input.claim_case_id,
        event_type: 'MANUAL_ALLOCATION_RECORDED',
        note_code: input.note_code,
        occurred_at: input.context.clock,
        actor_id: input.context.actor_id,
        payload: canonicalize({
          financial_transaction_id: input.transaction.financial_transaction_id,
          lead_fee_id: input.lead_fee_id,
          amount_minor: input.amount_minor,
          currency: input.currency,
        }),
      },
    ],
    audit: [
      {
        tenant_id: input.tenant_id,
        actor_id: input.context.actor_id,
        entity_type: 'RECOVERY_ALLOCATION',
        entity_id: input.recovery_allocation_id,
        action: 'MANUAL_ALLOCATION',
        reason: input.note_code,
        before_value: null,
        after_value: canonicalize({ amount_minor: input.amount_minor, currency: input.currency }),
        request_id: input.context.request_id,
        created_at: input.context.clock,
      },
    ],
  };
}

/** Statement-matched credits are the ONLY verified recoveries. */
export function matchedTransactionIds(result: ReconciliationResult): readonly string[] {
  return result.matched.map((m) => m.financial_transaction_id).sort();
}
