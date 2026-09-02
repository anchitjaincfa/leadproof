/**
 * CI SUITE: ingest-partial-failure (CONTRACT.md §8)
 *
 * One bad row never poisons a batch. A NON_SYNTHETIC_INPUT row is rejected on its own, with a
 * visible code, and every valid row in the same batch still commits.
 */

import { describe, expect, it } from 'vitest';
import { ingest } from '@/engine/ingest';
import { SEED_ANCHOR, buildSeedBatches } from '@/seed';
import { chargeRow, request } from './fixtures';

describe('ingest partial failure', () => {
  it('keeps the good rows when one row carries non-synthetic data', () => {
    const result = ingest(
      'charges',
      request([
        chargeRow({ external_fee_id: 'ANGI-FEE-G01' }),
        // A real-looking name is not a member of the closed registry.
        chargeRow({ external_fee_id: 'ANGI-FEE-B01', customer_display_name: 'Jonathan Q Public' }),
        chargeRow({ external_fee_id: 'ANGI-FEE-G02' }),
      ]),
    );

    expect(result.accepted).toHaveLength(2);
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0].row_number).toBe(2);
    expect(result.rejected[0].error_code).toBe('NON_SYNTHETIC_INPUT');
    expect(result.accepted.map((row) => row.normalized_payload.fee.external_fee_id)).toEqual([
      'ANGI-FEE-G01',
      'ANGI-FEE-G02',
    ]);
  });

  it('rejects a non-synthetic phone hiding in a nested field, not the whole batch', () => {
    const result = ingest(
      'charges',
      request([
        chargeRow({ external_fee_id: 'ANGI-FEE-G03' }),
        chargeRow({ external_fee_id: 'ANGI-FEE-B02', customer_phone_e164: '+14155550137' }),
      ]),
    );

    expect(result.accepted).toHaveLength(1);
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0].error_code).toBe('NON_SYNTHETIC_INPUT');
    expect(result.rejected[0].error_path).toBe('$.customer_phone_e164');
  });

  it('reports structural and synthetic failures side by side and still commits the rest', () => {
    const missingField = chargeRow();
    delete missingField.fee_status;

    const result = ingest(
      'charges',
      request([
        chargeRow({ external_fee_id: 'ANGI-FEE-G04' }),
        missingField,
        chargeRow({ external_fee_id: 'ANGI-FEE-B03', customer_display_name: 'Alice Realperson' }),
        chargeRow({ external_fee_id: 'ANGI-FEE-G05' }),
        // Synthetic values, but not the canonical charge format: strict means strict.
        { not_a_charge_column: 'ANGI-FEE-Z99' },
      ]),
    );

    expect(result.accepted).toHaveLength(2);
    expect(result.rejected.map((row) => row.error_code)).toEqual([
      'MISSING_REQUIRED_FIELD',
      'NON_SYNTHETIC_INPUT',
      'UNEXPECTED_FIELD',
    ]);
    expect(result.batch.status).toBe('COMPLETED_WITH_REJECTS');
    expect(result.batch.row_count).toBe(5);
    expect(result.batch.accepted_count).toBe(2);
    expect(result.batch.rejected_count).toBe(3);
    expect(result.batch.simulation).toBe(true);
  });

  it('never drops a row: accepted + rejected + skipped always equals row_count', () => {
    const rows = [
      chargeRow({ external_fee_id: 'ANGI-FEE-G06' }),
      chargeRow({ external_fee_id: 'ANGI-FEE-G06' }),
      chargeRow({ external_fee_id: 'ANGI-FEE-B04', amount_minor: 12.5 }),
    ];
    const result = ingest('charges', request(rows));

    expect(
      result.accepted.length + result.rejected.length + result.skipped.length,
    ).toBe(result.batch.row_count);
    expect(result.skipped[0].error_code).toBe('DUPLICATE_ROW_IN_BATCH');
    expect(result.rejected[0].error_code).toBe('INVALID_MONEY');
  });

  it('survives a poisoned row injected into the real seed batch', () => {
    const plans = buildSeedBatches(SEED_ANCHOR);
    const charges = plans.find(
      (plan) => plan.ingest_kind === 'charges' && plan.marketplace === 'ANGI',
    );
    expect(charges).toBeDefined();
    if (charges === undefined) return;

    const poisoned = [
      ...charges.rows,
      chargeRow({ external_fee_id: 'ANGI-FEE-B05', customer_display_name: 'Real Homeowner' }),
    ];
    const result = ingest(
      'charges',
      request(poisoned, {
        batch_id: charges.batch_id,
        artifact_id: charges.artifact_id,
        marketplace_account_id: charges.marketplace_account_id,
      }),
    );

    expect(result.accepted).toHaveLength(charges.rows.length);
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0].error_code).toBe('NON_SYNTHETIC_INPUT');
  });
});
