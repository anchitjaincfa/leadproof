import { describe, expect, it } from 'vitest';
import {
  computeRecoveryTotals,
  deriveLedgerTasks,
  fundingConsumption,
  planRecoverySplit,
  previewSuccessFee,
} from '@/engine/ledger';
import { ACCOUNT, TZ, USD, bookRecovery, cashout, credit, fee, funding, reversal, snapshot } from './helpers';

const T0 = '2026-08-03T15:00:00.000Z';
const T1 = '2026-08-10T15:00:00.000Z';

describe('funding-recovery', () => {
  it('a fully card-funded $80 fee recovers $80 of cash', () => {
    const base = snapshot({
      fees: [fee('f1', 8000, T0)],
      funding: [funding('fa1', 'f1', 'CARD', 8000, T0)],
      transactions: [credit('c1', 8000, T1)],
    });
    const withRecovery = bookRecovery(base, {
      recovery_allocation_id: 'r1',
      financial_transaction_id: 'c1',
      lead_fee_id: 'f1',
      amount_minor: 8000,
    });
    const totals = computeRecoveryTotals(withRecovery);
    expect(totals.recovered_minor).toBe(8000);
    expect(totals.cashable_minor).toBe(8000);
    expect(totals.non_cashable_minor).toBe(0);
  });

  it('a fully promo-funded $80 fee recovers $80 of credit and ZERO cash', () => {
    const base = snapshot({
      fees: [fee('f1', 8000, T0)],
      funding: [funding('fa1', 'f1', 'PROMOTIONAL', 8000, T0)],
      transactions: [credit('c1', 8000, T1)],
    });
    const totals = computeRecoveryTotals(
      bookRecovery(base, {
        recovery_allocation_id: 'r1',
        financial_transaction_id: 'c1',
        lead_fee_id: 'f1',
        amount_minor: 8000,
      }),
    );
    // The headline failure this shape exists to prevent: $80 promo credit is NOT $80 cash.
    expect(totals.recovered_minor).toBe(8000);
    expect(totals.cashable_minor).toBe(0);
    expect(totals.non_cashable_minor).toBe(8000);
    expect(totals.fees[0].recovered_by_funding_kind.PROMOTIONAL).toBe(8000);
    expect(totals.fees[0].recovered_by_funding_kind.CARD).toBe(0);
  });

  const mixed = () =>
    snapshot({
      fees: [fee('f1', 8000, T0)],
      funding: [funding('fa-card', 'f1', 'CARD', 5000, T0), funding('fa-promo', 'f1', 'PROMOTIONAL', 3000, T0)],
      transactions: [credit('c1', 8000, T1)],
    });

  it('on a $50 card + $30 promo fee, a $40 partial recovery is 100% cashable', () => {
    const totals = computeRecoveryTotals(
      bookRecovery(mixed(), {
        recovery_allocation_id: 'r1',
        financial_transaction_id: 'c1',
        lead_fee_id: 'f1',
        amount_minor: 4000,
      }),
    );
    expect(totals.recovered_minor).toBe(4000);
    expect(totals.cashable_minor).toBe(4000);
    expect(totals.non_cashable_minor).toBe(0);
  });

  it('on the same fee, a $70 recovery is $50 cashable and $20 not', () => {
    const totals = computeRecoveryTotals(
      bookRecovery(mixed(), {
        recovery_allocation_id: 'r1',
        financial_transaction_id: 'c1',
        lead_fee_id: 'f1',
        amount_minor: 7000,
      }),
    );
    expect(totals.recovered_minor).toBe(7000);
    expect(totals.cashable_minor).toBe(5000);
    expect(totals.non_cashable_minor).toBe(2000);
    expect(totals.cashable_minor + totals.non_cashable_minor).toBe(totals.recovered_minor);
  });

  it('depletes CARD before PROMOTIONAL and breaks ties on (created_at, id)', () => {
    const plan = planRecoverySplit({
      lead_fee_id: 'f1',
      currency: USD,
      recovery_amount_minor: 6000,
      funding: [
        funding('fa-z-promo', 'f1', 'PROMOTIONAL', 3000, '2026-08-01T00:00:00.000Z'),
        funding('fa-b-card', 'f1', 'CARD', 2000, '2026-08-02T00:00:00.000Z'),
        funding('fa-a-card', 'f1', 'CARD', 3000, '2026-08-01T00:00:00.000Z'),
      ],
      already_consumed: [],
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.splits.map((s) => s.fee_funding_allocation_id)).toEqual(['fa-a-card', 'fa-b-card', 'fa-z-promo']);
    expect(plan.cashable_minor).toBe(5000);
    expect(plan.non_cashable_minor).toBe(1000);
  });

  it('SEAM with record_recovery_allocation: funding_kind priority outranks the created_at tie-break', () => {
    // Agent 2 verified this exact case against the SQL RPC. If TypeScript and SQL ever disagree
    // on this split, that is a seam bug and this test is where it surfaces.
    // $50 card + $30 promo, $70 recovery, PROMOTIONAL deliberately created EARLIER than CARD.
    const plan = planRecoverySplit({
      lead_fee_id: 'f1',
      currency: USD,
      recovery_amount_minor: 7000,
      funding: [
        funding('fa-promo', 'f1', 'PROMOTIONAL', 3000, '2026-08-01T00:00:00.000Z'),
        funding('fa-card', 'f1', 'CARD', 5000, '2026-08-02T00:00:00.000Z'),
      ],
      already_consumed: [],
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.splits).toEqual([
      { fee_funding_allocation_id: 'fa-card', funding_kind: 'CARD', amount_minor: 5000, currency: USD, cashable: true },
      { fee_funding_allocation_id: 'fa-promo', funding_kind: 'PROMOTIONAL', amount_minor: 2000, currency: USD, cashable: false },
    ]);
    expect(plan.cashable_minor).toBe(5000);
    expect(plan.non_cashable_minor).toBe(2000);
  });

  it('flags a fee whose funding set does not sum to the fee amount', () => {
    const totals = computeRecoveryTotals(
      snapshot({ fees: [fee('f1', 8000, T0)], funding: [funding('fa1', 'f1', 'CARD', 5000, T0)] }),
    );
    expect(totals.issues.map((i) => i.code)).toContain('FUNDING_DOES_NOT_SUM_TO_FEE');
  });

  it('conserves every cent: splits always sum to the recovery amount', () => {
    for (const amount of [1, 2999, 3000, 3001, 5000, 5001, 7999, 8000]) {
      const plan = planRecoverySplit({
        lead_fee_id: 'f1',
        currency: USD,
        recovery_amount_minor: amount,
        funding: [funding('fa-card', 'f1', 'CARD', 5000, T0), funding('fa-promo', 'f1', 'PROMOTIONAL', 3000, T0)],
        already_consumed: [],
      });
      expect(plan.ok).toBe(true);
      if (!plan.ok) continue;
      expect(plan.splits.reduce((s, x) => s + x.amount_minor, 0)).toBe(amount);
      expect(plan.cashable_minor + plan.non_cashable_minor).toBe(amount);
    }
  });

  it('refuses a recovery larger than the fee funding that remains', () => {
    const first = bookRecovery(mixed(), {
      recovery_allocation_id: 'r1',
      financial_transaction_id: 'c1',
      lead_fee_id: 'f1',
      amount_minor: 7000,
    });
    const plan = planRecoverySplit({
      lead_fee_id: 'f1',
      currency: USD,
      recovery_amount_minor: 2000,
      funding: first.funding,
      already_consumed: fundingConsumption(first, 'f1'),
    });
    expect(plan).toEqual({ ok: false, error_code: 'RECOVERY_EXCEEDS_REMAINING_FUNDING' });
  });

  it('a partial approval leaves the rest outstanding', () => {
    const base = snapshot({
      fees: [fee('f1', 10000, T0)],
      funding: [funding('fa1', 'f1', 'CARD', 10000, T0)],
      transactions: [credit('c1', 6000, T1)],
    });
    const totals = computeRecoveryTotals(
      bookRecovery(base, {
        recovery_allocation_id: 'r1',
        financial_transaction_id: 'c1',
        lead_fee_id: 'f1',
        amount_minor: 6000,
      }),
    );
    expect(totals.recovered_minor).toBe(6000);
    expect(totals.fees[0].outstanding_minor).toBe(4000);
    expect(totals.fees[0].over_allocated).toBe(false);
  });

  it('a reversal after a credit subtracts, and never leaves a reversed credit in the total', () => {
    const base = snapshot({
      fees: [fee('f1', 8000, T0)],
      funding: [funding('fa-card', 'f1', 'CARD', 5000, T0), funding('fa-promo', 'f1', 'PROMOTIONAL', 3000, T0)],
      transactions: [credit('c1', 7000, T1), reversal('rev1', 'c1', 2000, '2026-08-12T00:00:00.000Z')],
    });
    const totals = computeRecoveryTotals(
      bookRecovery(base, {
        recovery_allocation_id: 'r1',
        financial_transaction_id: 'c1',
        lead_fee_id: 'f1',
        amount_minor: 7000,
      }),
    );
    expect(totals.recovered_gross_minor).toBe(7000);
    expect(totals.reversed_minor).toBe(2000);
    expect(totals.recovered_minor).toBe(5000);
    // Unwinding releases the LEAST cashable link first, so what survives equals a fresh
    // $50 plan: all card.
    expect(totals.cashable_minor).toBe(5000);
    expect(totals.non_cashable_minor).toBe(0);
  });

  it('a full reversal removes the credit from recovered totals entirely', () => {
    const base = snapshot({
      fees: [fee('f1', 8000, T0)],
      funding: [funding('fa1', 'f1', 'CARD', 8000, T0)],
      transactions: [credit('c1', 8000, T1), reversal('rev1', 'c1', 8000, '2026-08-12T00:00:00.000Z')],
    });
    const totals = computeRecoveryTotals(
      bookRecovery(base, {
        recovery_allocation_id: 'r1',
        financial_transaction_id: 'c1',
        lead_fee_id: 'f1',
        amount_minor: 8000,
      }),
    );
    expect(totals.recovered_minor).toBe(0);
    expect(totals.cashable_minor).toBe(0);
    expect(totals.fees[0].outstanding_minor).toBe(8000);
  });

  it('a reversal AFTER a cash-out is always accepted and raises RECOVERY_OVER_ALLOCATED', () => {
    let s = snapshot({
      fees: [fee('f1', 8000, T0)],
      funding: [funding('fa1', 'f1', 'CARD', 8000, T0)],
      transactions: [credit('c1', 8000, T1)],
    });
    s = bookRecovery(s, {
      recovery_allocation_id: 'r1',
      financial_transaction_id: 'c1',
      lead_fee_id: 'f1',
      amount_minor: 8000,
    });
    s = cashout(s, {
      cashout_request_id: 'co1',
      requested_at: '2026-08-11T00:00:00.000Z',
      deadline_at: '2026-08-24T00:00:00.000Z',
      lines: [{ recovery_transaction_id: 'c1', amount_minor: 8000 }],
    });
    s = { ...s, transactions: [...s.transactions, reversal('rev1', 'c1', 8000, '2026-08-20T00:00:00.000Z')] };

    const totals = computeRecoveryTotals(s);
    expect(totals.cashable_minor).toBe(0);
    expect(totals.cashed_out_minor).toBe(8000);
    expect(totals.cashable_remaining_minor).toBe(-8000);
    expect(totals.issues.map((i) => i.code)).toContain('CASHOUT_EXCEEDS_CASHABLE');

    const tasks = deriveLedgerTasks(s, { clock: '2026-08-21T00:00:00.000Z', original_card_fingerprint: 'card-fp-1' });
    expect(tasks.some((t) => t.task_type === 'RECOVERY_OVER_ALLOCATED')).toBe(true);
  });

  it('three fees reconciled by one credit are counted once each, never doubled', () => {
    let s = snapshot({
      fees: [fee('f1', 5000, T0), fee('f2', 5000, T0), fee('f3', 5000, T0)],
      funding: [
        funding('fa1', 'f1', 'CARD', 5000, T0),
        funding('fa2', 'f2', 'CARD', 5000, T0),
        funding('fa3', 'f3', 'PROMOTIONAL', 5000, T0),
      ],
      transactions: [credit('c1', 15000, T1)],
    });
    for (const id of ['f1', 'f2', 'f3']) {
      s = bookRecovery(s, {
        recovery_allocation_id: `r-${id}`,
        financial_transaction_id: 'c1',
        lead_fee_id: id,
        amount_minor: 5000,
      });
    }
    const totals = computeRecoveryTotals(s);
    expect(totals.recovered_minor).toBe(15000);
    expect(totals.cashable_minor).toBe(10000);
    expect(totals.non_cashable_minor).toBe(5000);
    expect(totals.fees.map((f) => f.recovered_minor)).toEqual([5000, 5000, 5000]);
    expect(totals.credits).toHaveLength(1);
    expect(totals.credits[0].cashable_minor).toBe(10000);
  });

  it('one cash-out can cover multiple refunds', () => {
    let s = snapshot({
      fees: [fee('f1', 5000, T0), fee('f2', 3000, T0)],
      funding: [funding('fa1', 'f1', 'CARD', 5000, T0), funding('fa2', 'f2', 'CARD', 3000, T0)],
      transactions: [credit('c1', 5000, T1), credit('c2', 3000, T1)],
    });
    s = bookRecovery(s, { recovery_allocation_id: 'r1', financial_transaction_id: 'c1', lead_fee_id: 'f1', amount_minor: 5000 });
    s = bookRecovery(s, { recovery_allocation_id: 'r2', financial_transaction_id: 'c2', lead_fee_id: 'f2', amount_minor: 3000 });
    s = cashout(s, {
      cashout_request_id: 'co1',
      requested_at: '2026-08-11T00:00:00.000Z',
      deadline_at: '2026-08-24T00:00:00.000Z',
      lines: [
        { recovery_transaction_id: 'c1', amount_minor: 5000 },
        { recovery_transaction_id: 'c2', amount_minor: 3000 },
      ],
    });
    const totals = computeRecoveryTotals(s);
    expect(totals.cashed_out_minor).toBe(8000);
    expect(totals.cashable_remaining_minor).toBe(0);
    expect(totals.credit_balance_minor).toBe(0);
  });

  it('a credit consumed by a later fee leaves nothing to cash out', () => {
    let s = snapshot({
      fees: [fee('f1', 8000, T0), fee('f2', 8000, '2026-08-15T00:00:00.000Z')],
      funding: [funding('fa1', 'f1', 'CARD', 8000, T0), funding('fa2', 'f2', 'BALANCE', 8000, '2026-08-15T00:00:00.000Z')],
      transactions: [credit('c1', 8000, T1)],
    });
    s = bookRecovery(s, { recovery_allocation_id: 'r1', financial_transaction_id: 'c1', lead_fee_id: 'f1', amount_minor: 8000 });
    const totals = computeRecoveryTotals(s);
    expect(totals.cashable_minor).toBe(8000);
    expect(totals.credit_balance_minor).toBe(0);

    const tasks = deriveLedgerTasks(s, { clock: '2026-08-16T00:00:00.000Z', original_card_fingerprint: 'card-fp-1' });
    expect(tasks.some((t) => t.task_type === 'REQUEST_CASHOUT')).toBe(false);
  });

  it('computes the success fee ONLY on statement-verified recovery, as a preview', () => {
    let s = snapshot({
      fees: [fee('f1', 5000, T0), fee('f2', 5000, T0)],
      funding: [funding('fa1', 'f1', 'CARD', 5000, T0), funding('fa2', 'f2', 'CARD', 5000, T0)],
      transactions: [credit('c1', 5000, T1), credit('c2', 5000, T1, { source: 'OPERATOR_RECORDED' })],
    });
    s = bookRecovery(s, { recovery_allocation_id: 'r1', financial_transaction_id: 'c1', lead_fee_id: 'f1', amount_minor: 5000 });
    s = bookRecovery(s, { recovery_allocation_id: 'r2', financial_transaction_id: 'c2', lead_fee_id: 'f2', amount_minor: 5000 });

    const preview = previewSuccessFee({ snapshot: s, rate_bps: 2500, clock: '2026-08-20T00:00:00.000Z' });
    expect(preview.verified_recovery_minor).toBe(5000);
    expect(preview.self_reported_recovery_minor).toBe(5000);
    expect(preview.fee_minor).toBe(1250);
    expect(preview.is_preview).toBe(true);
    expect(preview.invoiceable).toBe(false);
  });

  it('keeps every total an integer and the account id intact', () => {
    const totals = computeRecoveryTotals(
      snapshot({ fees: [fee('f1', 8000, T0)], funding: [funding('fa1', 'f1', 'CARD', 8000, T0)] }),
    );
    expect(totals.marketplace_account_id).toBe(ACCOUNT);
    expect(Number.isSafeInteger(totals.recovered_minor)).toBe(true);
    expect(Number.isSafeInteger(totals.cashable_minor)).toBe(true);
    expect(totals.simulated).toBe(true);
    expect(TZ).toBe('America/New_York');
  });
});
