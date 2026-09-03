/**
 * CI suite: `policy-golden` (CONTRACT.md §3c, §4a).
 *
 * The Thumbtack prerequisite gates. A gate NEVER alters a ground_result; it acts only through
 * `submission_ready` and `recommended_actions`, so these tests assert the gate verdicts and the
 * `applies_to_path` scoping, nothing else.
 */

import { describe, expect, it } from 'vitest';
import {
  evaluateFeeIsCharged,
  evaluateFilingWindow,
  evaluateNotAlreadyRefunded,
  evaluateThumbtackPrerequisites,
  filingWindowDeadline,
} from '@/policy/thumbtack/prerequisites';
import { FEE_AT, fee, makeContext, transaction } from './_factories';

/** FEE_AT + 45 * 24h. */
const FILING_DEADLINE = '2026-07-16T13:05:00.000Z';

describe('TT_FILING_WINDOW — now <= fee_incurred_at + 45d (INCLUSIVE)', () => {
  it('anchors to FEE_INCURRED_AT, not to delivery', () => {
    const gate = evaluateFilingWindow(makeContext());
    expect(gate.anchor_kind).toBe('FEE_INCURRED_AT');
    expect(gate.anchor_at).toBe(FEE_AT);
    expect(filingWindowDeadline(makeContext())).toBe(FILING_DEADLINE);
  });

  it('is OPEN one second before the deadline', () => {
    expect(evaluateFilingWindow(makeContext({}, '2026-07-16T13:04:59.000Z')).result).toBe('PASS');
  });

  it('is OPEN at exactly +45d — only ">45 days" is a stated denial', () => {
    expect(evaluateFilingWindow(makeContext({}, FILING_DEADLINE)).result).toBe('PASS');
  });

  it('is EXPIRED one second later', () => {
    const gate = evaluateFilingWindow(makeContext({}, '2026-07-16T13:05:01.000Z'));
    expect(gate.result).toBe('FAIL');
    expect(gate.reason_code).toBe('TT_FILING_WINDOW_EXPIRED');
  });

  it('gates the REFUND_REQUEST path only — the AUTOMATIC lane is not gated by it', () => {
    expect(evaluateFilingWindow(makeContext()).applies_to_path).toBe('REFUND_REQUEST');
  });
});

describe('TT_FEE_IS_CHARGED — a free lead is a stated denial reason', () => {
  it('passes on a charged, positive fee', () => {
    expect(evaluateFeeIsCharged(makeContext()).result).toBe('PASS');
  });

  it('fails on a free lead', () => {
    const gate = evaluateFeeIsCharged(makeContext({ fee: fee({ fee_status: 'FREE' }) }));
    expect(gate.result).toBe('FAIL');
    expect(gate.reason_code).toBe('TT_FEE_IS_FREE_LEAD');
  });

  it('fails on a zero amount', () => {
    const gate = evaluateFeeIsCharged(
      makeContext({ fee: fee({ amount: { amount_minor: 0, currency: 'USD' } }) }),
    );
    expect(gate.result).toBe('FAIL');
    expect(gate.reason_code).toBe('TT_FEE_AMOUNT_NOT_POSITIVE');
  });

  it('fails on a VOID fee even though the amount is POSITIVE — it was never collected', () => {
    // The amount alone is not the test. A VOID fee carries a positive amount but no money ever
    // moved, so there is nothing to refund and the gate must not open.
    const voided = fee({ fee_status: 'VOID', amount: { amount_minor: 8000, currency: 'USD' } });
    expect(voided.amount.amount_minor).toBeGreaterThan(0);
    const gate = evaluateFeeIsCharged(makeContext({ fee: voided }));
    expect(gate.result).toBe('FAIL');
  });

  it('passes ONLY on fee_status CHARGED', () => {
    const resultFor = (fee_status: 'CHARGED' | 'FREE' | 'VOID'): string =>
      evaluateFeeIsCharged(makeContext({ fee: fee({ fee_status }) })).result;
    expect(resultFor('CHARGED')).toBe('PASS');
    expect(resultFor('FREE')).toBe('FAIL');
    expect(resultFor('VOID')).toBe('FAIL');
  });
});

describe('TT_NOT_ALREADY_REFUNDED', () => {
  it('passes when no refund credit is on file', () => {
    expect(evaluateNotAlreadyRefunded(makeContext()).result).toBe('PASS');
  });

  it('fails once a refund credit has posted', () => {
    const gate = evaluateNotAlreadyRefunded(
      makeContext({ transactions: [transaction({ financial_transaction_id: 'tx-credit' })] }),
    );
    expect(gate.result).toBe('FAIL');
    expect(gate.reason_code).toBe('TT_ALREADY_REFUNDED');
  });

  it('passes again once that credit is REVERSED', () => {
    const gate = evaluateNotAlreadyRefunded(
      makeContext({
        transactions: [
          transaction({ financial_transaction_id: 'tx-credit' }),
          transaction({
            financial_transaction_id: 'tx-reversal',
            transaction_kind: 'REVERSAL',
            direction: 'DEBIT',
            reverses_transaction_id: 'tx-credit',
          }),
        ],
      }),
    );
    expect(gate.result).toBe('PASS');
  });

  it('a COURTESY_CREDIT is not a refund and does not block one', () => {
    const gate = evaluateNotAlreadyRefunded(
      makeContext({
        transactions: [
          transaction({
            financial_transaction_id: 'tx-courtesy',
            transaction_kind: 'COURTESY_CREDIT',
          }),
        ],
      }),
    );
    expect(gate.result).toBe('PASS');
  });
});

describe('the gate set', () => {
  it('is exactly the three gates in §3c, all scoped to REFUND_REQUEST', () => {
    const gates = evaluateThumbtackPrerequisites(makeContext());
    expect(gates.map((g) => g.gate_code)).toEqual([
      'TT_FILING_WINDOW',
      'TT_FEE_IS_CHARGED',
      'TT_NOT_ALREADY_REFUNDED',
    ]);
    expect(gates.every((g) => g.applies_to_path === 'REFUND_REQUEST')).toBe(true);
  });

  it('emits no Angi gate', () => {
    const gates = evaluateThumbtackPrerequisites(makeContext());
    expect(gates.some((g) => g.gate_code.startsWith('ANGI_'))).toBe(false);
  });
});
