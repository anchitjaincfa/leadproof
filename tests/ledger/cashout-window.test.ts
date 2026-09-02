import { describe, expect, it } from 'vitest';
import {
  addBusinessDays,
  assessCashouts,
  businessDaysBetween,
  cashoutDeadline,
  dayOfWeek,
  deriveLedgerTasks,
  wallClockIn,
} from '@/engine/ledger';
import { TZ, bookRecovery, cashout, credit, fee, funding, snapshot } from './helpers';

/** Monday 2026-08-03, 11:00 America/New_York. */
const APPROVED = '2026-08-03T15:00:00.000Z';
const DEADLINE = '2026-08-17T15:00:00.000Z';
const CARD = 'card-fp-1';

function base() {
  return bookRecovery(
    snapshot({
      fees: [fee('f1', 8000, '2026-07-20T00:00:00.000Z')],
      funding: [funding('fa1', 'f1', 'CARD', 8000, '2026-07-20T00:00:00.000Z')],
      transactions: [credit('c1', 8000, APPROVED, { refund_approved_at: APPROVED })],
    }),
    { recovery_allocation_id: 'r1', financial_transaction_id: 'c1', lead_fee_id: 'f1', amount_minor: 8000 },
  );
}

describe('funding-recovery: cash-out window', () => {
  it('counts 10 business days, skipping weekends, in the account timezone', () => {
    expect(cashoutDeadline(APPROVED, TZ)).toBe(DEADLINE);
    expect(businessDaysBetween(APPROVED, DEADLINE, TZ)).toBe(10);
    expect(dayOfWeek(wallClockIn(DEADLINE, TZ))).toBe(1);
    // Friday + 1 business day is Monday.
    expect(addBusinessDays('2026-08-07T15:00:00.000Z', 1, TZ)).toBe('2026-08-10T15:00:00.000Z');
  });

  it('is OPEN at exactly 10 business days and EXPIRED one millisecond later', () => {
    const atDeadline = assessCashouts(base(), { clock: DEADLINE, original_card_fingerprint: CARD })[0];
    expect(atDeadline.window_state).toBe('OPEN');
    expect(atDeadline.eligible).toBe(true);
    expect(atDeadline.requestable_minor).toBe(8000);
    expect(atDeadline.destination).toBe('ORIGINAL_CARD');

    const justAfter = assessCashouts(base(), {
      clock: '2026-08-17T15:00:00.001Z',
      original_card_fingerprint: CARD,
    })[0];
    expect(justAfter.window_state).toBe('EXPIRED');
    expect(justAfter.eligible).toBe(false);
    expect(justAfter.block_codes).toContain('WINDOW_EXPIRED');
    expect(justAfter.requestable_minor).toBe(0);
  });

  it('blocks a cash-out when the marketplace balance is zero or negative', () => {
    const consumed = {
      ...base(),
      fees: [...base().fees, fee('f2', 9000, '2026-08-05T00:00:00.000Z')],
      funding: [...base().funding, funding('fa2', 'f2', 'BALANCE', 9000, '2026-08-05T00:00:00.000Z')],
    };
    const assessment = assessCashouts(consumed, { clock: '2026-08-06T00:00:00.000Z', original_card_fingerprint: CARD })[0];
    expect(assessment.credit_balance_minor).toBe(-1000);
    expect(assessment.block_codes).toContain('BALANCE_ZERO_OR_NEGATIVE');
    expect(assessment.eligible).toBe(false);
  });

  it('blocks a cash-out with no original card on file', () => {
    const assessment = assessCashouts(base(), { clock: APPROVED, original_card_fingerprint: null })[0];
    expect(assessment.block_codes).toContain('NO_ORIGINAL_CARD_ON_FILE');
    expect(assessment.eligible).toBe(false);
  });

  it('blocks a second cash-out once the cashable amount is already taken', () => {
    const s = cashout(base(), {
      cashout_request_id: 'co1',
      requested_at: '2026-08-05T00:00:00.000Z',
      deadline_at: DEADLINE,
      lines: [{ recovery_transaction_id: 'c1', amount_minor: 8000 }],
    });
    const assessment = assessCashouts(s, { clock: '2026-08-06T00:00:00.000Z', original_card_fingerprint: CARD })[0];
    expect(assessment.cashable_remaining_minor).toBe(0);
    expect(assessment.block_codes).toContain('ALREADY_CASHED_OUT');
  });

  it('emits REQUEST_CASHOUT with CASHOUT_WINDOW_CLOSING inside the last three business days', () => {
    const early = deriveLedgerTasks(base(), { clock: APPROVED, original_card_fingerprint: CARD });
    const earlyTask = early.find((t) => t.task_type === 'REQUEST_CASHOUT');
    expect(earlyTask?.note_code).toBe('NO_NOTE');
    expect(earlyTask?.due_at).toBe(DEADLINE);

    const late = deriveLedgerTasks(base(), { clock: '2026-08-14T15:00:00.000Z', original_card_fingerprint: CARD });
    expect(late.find((t) => t.task_type === 'REQUEST_CASHOUT')?.note_code).toBe('CASHOUT_WINDOW_CLOSING');
  });

  it('a promo-funded recovery is never cash-outable', () => {
    const s = bookRecovery(
      snapshot({
        fees: [fee('f1', 8000, '2026-07-20T00:00:00.000Z')],
        funding: [funding('fa1', 'f1', 'PROMOTIONAL', 8000, '2026-07-20T00:00:00.000Z')],
        transactions: [credit('c1', 8000, APPROVED, { refund_approved_at: APPROVED })],
      }),
      { recovery_allocation_id: 'r1', financial_transaction_id: 'c1', lead_fee_id: 'f1', amount_minor: 8000 },
    );
    const assessment = assessCashouts(s, { clock: APPROVED, original_card_fingerprint: CARD })[0];
    expect(assessment.cashable_minor).toBe(0);
    expect(assessment.block_codes).toContain('NO_CASHABLE_AMOUNT');
    expect(assessment.eligible).toBe(false);
  });
});
