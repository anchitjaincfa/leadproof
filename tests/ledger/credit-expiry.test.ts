import { describe, expect, it } from 'vitest';
import { addMonthsUtc, assessCreditExpiry, computeRecoveryTotals, deriveLedgerTasks } from '@/engine/ledger';
import { bookRecovery, credit, expiryTransaction, fee, funding, snapshot } from './helpers';

const ISSUED = '2026-03-31T12:00:00.000Z';
const EXPIRES = '2026-09-30T12:00:00.000Z';

function angiSnapshot() {
  return bookRecovery(
    snapshot({
      marketplace: 'ANGI',
      fees: [fee('f1', 8000, '2026-03-01T00:00:00.000Z')],
      funding: [funding('fa1', 'f1', 'CARD', 8000, '2026-03-01T00:00:00.000Z')],
      transactions: [credit('c1', 8000, ISSUED, { refund_approved_at: ISSUED })],
    }),
    { recovery_allocation_id: 'r1', financial_transaction_id: 'c1', lead_fee_id: 'f1', amount_minor: 8000 },
  );
}

describe('funding-recovery: Angi credit expiry', () => {
  it('adds six calendar months and clamps the end of the month', () => {
    expect(addMonthsUtc(ISSUED, 6)).toBe(EXPIRES);
    expect(addMonthsUtc('2026-08-31T00:00:00.000Z', 6)).toBe('2027-02-28T00:00:00.000Z');
    expect(addMonthsUtc('2027-08-31T00:00:00.000Z', 6)).toBe('2028-02-29T00:00:00.000Z');
  });

  it('is ACTIVE, then EXPIRING_SOON, then EXPIRED at the exact boundary', () => {
    const totals = computeRecoveryTotals(angiSnapshot());
    const position = totals.credits[0];

    expect(assessCreditExpiry(position, 'ANGI', '2026-06-01T00:00:00.000Z').state).toBe('ACTIVE');
    expect(assessCreditExpiry(position, 'ANGI', '2026-09-15T00:00:00.000Z').state).toBe('EXPIRING_SOON');
    // One millisecond before the boundary the credit still stands.
    expect(assessCreditExpiry(position, 'ANGI', '2026-09-30T11:59:59.999Z').state).toBe('EXPIRING_SOON');
    // At exactly credit_issued_at + 6 months it is gone.
    const atBoundary = assessCreditExpiry(position, 'ANGI', EXPIRES);
    expect(atBoundary.state).toBe('EXPIRED');
    expect(atBoundary.expires_at).toBe(EXPIRES);
  });

  it('does not apply an Angi expiry to a Thumbtack credit', () => {
    const totals = computeRecoveryTotals(angiSnapshot());
    expect(assessCreditExpiry(totals.credits[0], 'THUMBTACK', EXPIRES).state).toBe('NOT_APPLICABLE');
  });

  it('emits CREDIT_EXPIRY_WARNING inside the warning window and not before it', () => {
    const early = deriveLedgerTasks(angiSnapshot(), {
      clock: '2026-06-01T00:00:00.000Z',
      original_card_fingerprint: 'card-fp-1',
    });
    expect(early.some((t) => t.task_type === 'CREDIT_EXPIRY_WARNING')).toBe(false);

    const late = deriveLedgerTasks(angiSnapshot(), {
      clock: '2026-09-15T00:00:00.000Z',
      original_card_fingerprint: 'card-fp-1',
    });
    const warning = late.find((t) => t.task_type === 'CREDIT_EXPIRY_WARNING');
    expect(warning?.note_code).toBe('CREDIT_EXPIRING_SOON');
    expect(warning?.amount_minor).toBe(8000);
    expect(warning?.due_at).toBe(EXPIRES);
  });

  it('an expiry transaction removes the credit from recovered totals', () => {
    const s = angiSnapshot();
    const expired = {
      ...s,
      transactions: [...s.transactions, expiryTransaction('exp1', 'c1', 8000, EXPIRES)],
    };
    const totals = computeRecoveryTotals(expired);
    expect(totals.expired_minor).toBe(8000);
    expect(totals.recovered_minor).toBe(0);
    expect(totals.cashable_minor).toBe(0);
    expect(totals.credit_balance_minor).toBe(0);
  });
});
