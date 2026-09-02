/**
 * The seed is loaded through the same `ingest()` the product uses.
 *
 * If any of these fail, the seed has drifted from a canonical import format — which is the point:
 * the fixture is a live contract test, not a pile of pre-built objects.
 */

import { describe, expect, it } from 'vitest';
import { INGEST_KIND } from '@/engine/ingest';
import { SEED_ANCHOR, buildSeedBatches, buildSeedDataset } from '@/seed';

describe('seed imports through the real canonical formats', () => {
  const dataset = buildSeedDataset(SEED_ANCHOR);

  it('rejects nothing', () => {
    expect(dataset.rejected).toEqual([]);
  });

  it('produces twelve batches — six canonical formats per marketplace account', () => {
    expect(dataset.batches).toHaveLength(12);
    expect(dataset.batches.every((batch) => batch.simulation === true)).toBe(true);
    expect(dataset.batches.every((batch) => batch.status === 'COMPLETED')).toBe(true);
  });

  it('covers every artifact kind', () => {
    const kinds = new Set(buildSeedBatches(SEED_ANCHOR).map((plan) => plan.ingest_kind));
    for (const kind of INGEST_KIND) expect(kinds.has(kind)).toBe(true);
  });

  it('loads 28 lead fees and 27 leads — one charge has no lead behind it', () => {
    expect(dataset.charges).toHaveLength(28);
    expect(dataset.leads).toHaveLength(27);
  });

  it('gives every accepted row a sha256 content hash', () => {
    expect(dataset.content_hashes.length).toBeGreaterThan(0);
    expect(dataset.content_hashes.every((hash) => /^[0-9a-f]{64}$/.test(hash))).toBe(true);
    expect(new Set(dataset.content_hashes).size).toBe(dataset.content_hashes.length);
  });

  it('keeps every funding split summing to its fee', () => {
    for (const charge of dataset.charges) {
      const funded = charge.funding.reduce((sum, entry) => sum + entry.amount.amount_minor, 0);
      expect(funded).toBe(charge.fee.amount.amount_minor);
    }
  });

  it('anchors every settings observation to a validity interval', () => {
    expect(dataset.settings.length).toBeGreaterThan(0);
    for (const setting of dataset.settings) {
      expect(setting.observation.valid_from).toMatch(/Z$/);
      expect(setting.fact.valid_from).toBe(setting.observation.valid_from);
    }
  });
});
