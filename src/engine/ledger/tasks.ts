/**
 * LEADPROOF — LEDGER TASKS (CONTRACT.md §1 task_type, §5 invariant 5)
 *
 * OWNER: Agent 7.
 *
 * Tasks are DERIVED from the ledger and the injected clock. They carry a `note_code` from the
 * closed enum — there is no free text anywhere in the product.
 */

import type { NoteCode, TaskType } from '@/contracts/enums';
import type { Currency, Instant, Minor } from '@/contracts/evaluation';
import { assessCashouts, cashoutOverAllocation, CASHOUT_WARNING_BUSINESS_DAYS, type CashoutContext } from './cashout';
import { assessCreditExpiry } from './expiry';
import { computeRecoveryTotals, type AccountRecoveryTotals } from './recovery';
import type { LedgerSnapshot } from './rows';

export interface LedgerTask {
  readonly task_type: TaskType;
  readonly note_code: NoteCode;
  readonly marketplace_account_id: string;
  readonly claim_case_id: string | null;
  readonly lead_fee_id: string | null;
  readonly financial_transaction_id: string | null;
  readonly due_at: Instant | null;
  readonly amount_minor: Minor | null;
  readonly currency: Currency;
}

export interface LedgerTaskContext extends CashoutContext {
  /** lead_fee_id -> claim_case_id, so a task can be attached to the case it belongs to. */
  readonly case_by_fee?: Readonly<Record<string, string>>;
}

/**
 * Emits CREDIT_EXPIRY_WARNING, REQUEST_CASHOUT and RECOVERY_OVER_ALLOCATED.
 *
 * A reversal is ALWAYS insertable. When one drives cashable below what was already cashed out,
 * the answer is a RECOVERY_OVER_ALLOCATED task and manual review — never a rejected reversal and
 * never a corrupted total (CONTRACT.md §5).
 */
export function deriveLedgerTasks(snapshot: LedgerSnapshot, context: LedgerTaskContext): readonly LedgerTask[] {
  const totals: AccountRecoveryTotals = context.totals ?? computeRecoveryTotals(snapshot);
  const tasks: LedgerTask[] = [];
  const caseByFee = context.case_by_fee ?? {};

  for (const credit of totals.credits) {
    const expiry = assessCreditExpiry(credit, snapshot.marketplace, context.clock);
    if (expiry.state === 'EXPIRING_SOON' && expiry.at_risk_minor > 0) {
      tasks.push({
        task_type: 'CREDIT_EXPIRY_WARNING',
        note_code: 'CREDIT_EXPIRING_SOON',
        marketplace_account_id: snapshot.marketplace_account_id,
        claim_case_id: null,
        lead_fee_id: null,
        financial_transaction_id: credit.financial_transaction_id,
        due_at: expiry.expires_at,
        amount_minor: expiry.at_risk_minor,
        currency: credit.currency,
      });
    }
  }

  for (const assessment of assessCashouts(snapshot, { ...context, totals })) {
    if (!assessment.eligible) continue;
    const closing =
      assessment.business_days_remaining !== null &&
      assessment.business_days_remaining <= CASHOUT_WARNING_BUSINESS_DAYS;
    tasks.push({
      task_type: 'REQUEST_CASHOUT',
      note_code: closing ? 'CASHOUT_WINDOW_CLOSING' : 'NO_NOTE',
      marketplace_account_id: snapshot.marketplace_account_id,
      claim_case_id: null,
      lead_fee_id: null,
      financial_transaction_id: assessment.financial_transaction_id,
      due_at: assessment.deadline_at,
      amount_minor: assessment.requestable_minor,
      currency: assessment.currency,
    });
  }

  const overCashedOut = cashoutOverAllocation(totals);
  if (overCashedOut > 0) {
    tasks.push({
      task_type: 'RECOVERY_OVER_ALLOCATED',
      note_code: 'RECOVERY_OVER_ALLOCATED',
      marketplace_account_id: snapshot.marketplace_account_id,
      claim_case_id: null,
      lead_fee_id: null,
      financial_transaction_id: null,
      due_at: null,
      amount_minor: overCashedOut,
      currency: totals.currency,
    });
  }

  for (const fee of totals.fees) {
    if (!fee.over_allocated && fee.conservation_ok) continue;
    tasks.push({
      task_type: 'RECOVERY_OVER_ALLOCATED',
      note_code: 'RECOVERY_OVER_ALLOCATED',
      marketplace_account_id: snapshot.marketplace_account_id,
      claim_case_id: caseByFee[fee.lead_fee_id] ?? null,
      lead_fee_id: fee.lead_fee_id,
      financial_transaction_id: null,
      due_at: null,
      amount_minor: fee.over_allocated ? fee.recovered_minor - fee.fee_amount_minor : null,
      currency: fee.currency,
    });
  }

  return tasks.sort((a, b) => {
    if (a.task_type !== b.task_type) return a.task_type < b.task_type ? -1 : 1;
    const aKey = `${a.financial_transaction_id ?? ''}|${a.lead_fee_id ?? ''}`;
    const bKey = `${b.financial_transaction_id ?? ''}|${b.lead_fee_id ?? ''}`;
    return aKey < bKey ? -1 : aKey > bKey ? 1 : 0;
  });
}
