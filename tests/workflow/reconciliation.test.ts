import { describe, expect, it } from 'vitest';
import type { FinancialTransactionRow } from '@/engine/ledger';
import {
  matchedTransactionIds,
  recordManualAllocation,
  recordOverride,
  reconcileStatement,
  type StatementLine,
} from '@/server/workflow';
import { context } from './helpers';

function tx(id: string, external: string | null, amount_minor: number): FinancialTransactionRow {
  return {
    financial_transaction_id: id,
    marketplace_account_id: 'acct-1',
    external_transaction_id: external,
    transaction_kind: 'REFUND_CREDIT',
    direction: 'CREDIT',
    occurred_at: '2026-08-10T00:00:00.000Z',
    amount_minor,
    currency: 'USD',
    artifact_id: null,
    expires_at: null,
    reverses_transaction_id: null,
    source: 'IMPORTED_STATEMENT',
    refund_approved_at: '2026-08-10T00:00:00.000Z',
  };
}

function line(id: string, external: string, amount_minor: number): StatementLine {
  return {
    statement_line_id: id,
    external_transaction_id: external,
    transaction_kind: 'REFUND_CREDIT',
    direction: 'CREDIT',
    occurred_at: '2026-08-10T00:00:00.000Z',
    amount_minor,
    currency: 'USD',
    external_fee_id: null,
    refund_approved_at: '2026-08-10T00:00:00.000Z',
    source: 'IMPORTED_STATEMENT',
  };
}

describe('state-projection: outcome reconciliation', () => {
  it('matches only on an exact external transaction id', () => {
    const result = reconcileStatement({
      lines: [line('sl-1', 'EXT-1', 5000), line('sl-2', 'EXT-MISSING', 5000)],
      transactions: [tx('c1', 'EXT-1', 5000), tx('c2', 'EXT-2', 5000)],
    });
    expect(result.matched).toEqual([
      {
        statement_line_id: 'sl-1',
        financial_transaction_id: 'c1',
        match_basis: 'EXACT_EXTERNAL_TRANSACTION_ID',
        amount_minor: 5000,
        currency: 'USD',
      },
    ]);
    expect(result.unmatched).toEqual([{ statement_line_id: 'sl-2', reason_code: 'NO_EXACT_EXTERNAL_ID_MATCH' }]);
    expect(result.unaccounted_transaction_ids).toEqual(['c2']);
    expect(matchedTransactionIds(result)).toEqual(['c1']);
  });

  it('refuses a near match on amount or currency', () => {
    const result = reconcileStatement({
      lines: [line('sl-1', 'EXT-1', 4999)],
      transactions: [tx('c1', 'EXT-1', 5000)],
    });
    expect(result.matched).toHaveLength(0);
    expect(result.unmatched[0].reason_code).toBe('AMOUNT_DISAGREES');
  });

  it('refuses an ambiguous external id rather than guessing', () => {
    const result = reconcileStatement({
      lines: [line('sl-1', 'EXT-1', 5000)],
      transactions: [tx('c1', 'EXT-1', 5000), tx('c2', 'EXT-1', 5000)],
    });
    expect(result.unmatched[0].reason_code).toBe('AMBIGUOUS_EXTERNAL_ID');
  });

  it('will not treat an operator-entered line as a statement match', () => {
    const result = reconcileStatement({
      lines: [{ ...line('sl-1', 'EXT-1', 5000), source: 'OPERATOR_RECORDED' }],
      transactions: [tx('c1', 'EXT-1', 5000)],
    });
    expect(result.unmatched[0].reason_code).toBe('NOT_IMPORTED_FROM_STATEMENT');
  });

  it('a manual allocation demands an amount, a fee and a note_code — never a checkbox', () => {
    const base = {
      recovery_allocation_id: 'ra-1',
      tenant_id: 'tenant-1',
      claim_case_id: 'case-1',
      transaction: tx('c1', 'EXT-1', 5000),
      lead_fee_id: 'fee-1',
      currency: 'USD' as const,
      context: context(),
    };
    expect(recordManualAllocation({ ...base, amount_minor: 5000, note_code: 'NO_NOTE' })).toEqual({
      ok: false,
      error_code: 'NOTE_CODE_REQUIRED',
    });
    expect(
      recordManualAllocation({ ...base, amount_minor: 0, note_code: 'MATCH_CONFIRMED_BY_OPERATOR' }),
    ).toEqual({ ok: false, error_code: 'NON_POSITIVE_AMOUNT' });
    expect(
      recordManualAllocation({ ...base, transaction: undefined, amount_minor: 5000, note_code: 'MATCH_CONFIRMED_BY_OPERATOR' }),
    ).toEqual({ ok: false, error_code: 'TRANSACTION_NOT_FOUND' });

    const ok = recordManualAllocation({ ...base, amount_minor: 5000, note_code: 'MATCH_CONFIRMED_BY_OPERATOR' });
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect(ok.allocation.match_basis).toBe('MANUAL_ALLOCATION');
    expect(ok.allocation.note_code).toBe('MATCH_CONFIRMED_BY_OPERATOR');
    expect(ok.audit[0].reason).toBe('MATCH_CONFIRMED_BY_OPERATOR');
    expect(ok.events[0].event_type).toBe('MANUAL_ALLOCATION_RECORDED');
  });
});

describe('state-projection: audited override', () => {
  const base = {
    decision_override_id: 'do-1',
    tenant_id: 'tenant-1',
    claim_case_id: 'case-1',
    evaluation_run_id: 'run-1',
    predicate_code: 'CARRIER_INVALID_RESULT' as const,
    previous_result: 'UNPROVEN' as const,
    overridden_result: 'PASS' as const,
    context: context(),
  };

  it('demands a real note_code', () => {
    expect(recordOverride({ ...base, note_code: 'NO_NOTE' })).toEqual({ ok: false, error_code: 'NOTE_CODE_REQUIRED' });
  });

  it('refuses an override that changes nothing', () => {
    expect(
      recordOverride({ ...base, overridden_result: 'UNPROVEN', note_code: 'OPERATOR_DISAGREES_WITH_ENGINE' }),
    ).toEqual({ ok: false, error_code: 'RESULT_UNCHANGED' });
  });

  it('records the override with an audit row and never rewrites the run', () => {
    const result = recordOverride({ ...base, note_code: 'OPERATOR_DISAGREES_WITH_ENGINE' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.override.evaluation_run_id).toBe('run-1');
    expect(result.override.previous_result).toBe('UNPROVEN');
    expect(result.override.overridden_result).toBe('PASS');
    expect(result.override.simulated).toBe(true);
    expect(result.audit[0].entity_type).toBe('DECISION_OVERRIDE');
    expect(result.audit[0].reason).toBe('OPERATOR_DISAGREES_WITH_ENGINE');
    expect(result.events[0].note_code).toBe('OPERATOR_DISAGREES_WITH_ENGINE');
  });
});
