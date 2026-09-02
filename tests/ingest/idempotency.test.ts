/**
 * Re-importing the same export must be a no-op.
 *
 * Idempotency rests on two things: a stable content hash over the raw row, and internal ids
 * DERIVED from external ids rather than generated. Both are pinned here.
 */

import { describe, expect, it } from 'vitest';
import { committedContentHashes, ingest, rowContentHash, stableStringify } from '@/engine/ingest';
import { buildSeedBatches, SEED_ANCHOR, SEED_TENANT_ID } from '@/seed';
import { chargeRow, request } from './fixtures';

describe('idempotent re-import', () => {
  it('hashes independently of key order and whitespace in the source file', () => {
    const a = { b: 2, a: 1, c: [1, { y: 2, x: 1 }] };
    const b = { c: [1, { x: 1, y: 2 }], a: 1, b: 2 };
    expect(stableStringify(a)).toBe(stableStringify(b));
    expect(rowContentHash('charges', a)).toBe(rowContentHash('charges', b));
  });

  it('does not collide across artifact kinds', () => {
    const row = { external_fee_id: 'ANGI-FEE-X01' };
    expect(rowContentHash('charges', row)).not.toBe(rowContentHash('leads', row));
  });

  it('skips rows already committed by an earlier batch', () => {
    const rows = [
      chargeRow({ external_fee_id: 'ANGI-FEE-I01' }),
      chargeRow({ external_fee_id: 'ANGI-FEE-I02' }),
    ];
    const first = ingest('charges', request(rows));
    expect(first.accepted).toHaveLength(2);
    expect(first.skipped).toHaveLength(0);

    const second = ingest(
      'charges',
      request(rows, { known_content_hashes: committedContentHashes(first) }),
    );
    expect(second.accepted).toHaveLength(0);
    expect(second.skipped).toHaveLength(2);
    expect(second.skipped.map((row) => row.error_code)).toEqual([
      'ALREADY_IMPORTED',
      'ALREADY_IMPORTED',
    ]);
    expect(second.batch.status).toBe('COMPLETED');
  });

  it('collapses a row repeated inside one batch', () => {
    const row = chargeRow({ external_fee_id: 'ANGI-FEE-I03' });
    const result = ingest('charges', request([row, { ...row }, { ...row }]));
    expect(result.accepted).toHaveLength(1);
    expect(result.skipped).toHaveLength(2);
    expect(result.skipped.every((skip) => skip.error_code === 'DUPLICATE_ROW_IN_BATCH')).toBe(true);
  });

  it('derives identical internal ids on every import of the same row', () => {
    const row = chargeRow({ external_fee_id: 'ANGI-FEE-I04' });
    const one = ingest('charges', request([row]));
    const two = ingest('charges', request([{ ...row }]));
    expect(one.accepted[0].normalized_payload.fee.lead_fee_id).toBe(
      two.accepted[0].normalized_payload.fee.lead_fee_id,
    );
    expect(one.accepted[0].normalized_payload.funding[0].fee_funding_allocation_id).toBe(
      two.accepted[0].normalized_payload.funding[0].fee_funding_allocation_id,
    );
    expect(one.accepted[0].content_sha256).toBe(two.accepted[0].content_sha256);
    expect(one.accepted[0].content_sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('re-importing the entire seed commits nothing new', () => {
    const plans = buildSeedBatches(SEED_ANCHOR);
    for (const plan of plans) {
      const base = {
        batch_id: plan.batch_id,
        tenant_id: SEED_TENANT_ID,
        marketplace_account_id: plan.marketplace_account_id,
        artifact_id: plan.artifact_id,
        clock_at: plan.clock_at,
        rows: plan.rows,
      };
      const first = ingest(plan.ingest_kind, base);
      expect(first.rejected).toHaveLength(0);
      const again = ingest(plan.ingest_kind, {
        ...base,
        known_content_hashes: committedContentHashes(first),
      });
      expect(again.accepted).toHaveLength(0);
      expect(again.skipped).toHaveLength(plan.rows.length);
    }
  });
});
