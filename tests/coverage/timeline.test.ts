/**
 * The coverage timeline is the shape Agent 8 renders. These tests are the freeze: field names,
 * ordering, tiling and the "a gap is a drawable band, not empty space" guarantee.
 */

import { describe, expect, it } from 'vitest';
import { COVERAGE_STREAM } from '@/contracts/enums';
import { buildCoverageTimeline } from '@/engine/coverage/timeline';
import { ANGI_ACCOUNT, interval } from './_factories';

const WINDOW_FROM = '2026-08-01T00:00:00.000Z';
const WINDOW_TO = '2026-08-05T00:00:00.000Z';

describe('buildCoverageTimeline — frozen output shape', () => {
  const timeline = buildCoverageTimeline({
    marketplace_account_id: ANGI_ACCOUNT,
    coverage: [interval('BILLING', WINDOW_FROM, null)],
    window_starts_at: WINDOW_FROM,
    window_ends_at: WINDOW_TO,
    streams: ['BILLING'],
  });

  it('exposes exactly the frozen top-level fields', () => {
    expect(Object.keys(timeline).sort()).toEqual(
      ['marketplace_account_id', 'streams', 'summary_status', 'window_ends_at', 'window_starts_at'],
    );
  });

  it('exposes exactly the frozen per-stream fields', () => {
    expect(Object.keys(timeline.streams[0]).sort()).toEqual([
      'anchors',
      'has_any_coverage',
      'marketplace_account_id',
      'segments',
      'stream',
      'summary_status',
      'window_ends_at',
      'window_starts_at',
    ]);
  });

  it('exposes exactly the frozen per-segment fields', () => {
    expect(Object.keys(timeline.streams[0].segments[0]).sort()).toEqual([
      'ends_at',
      'gap_reason',
      'is_synthetic_gap',
      'marketplace_account_id',
      'segment_id',
      'starts_at',
      'status',
      'stream',
    ]);
  });
});

describe('buildCoverageTimeline — tiling and ordering', () => {
  const timeline = buildCoverageTimeline({
    marketplace_account_id: ANGI_ACCOUNT,
    coverage: [
      interval('BILLING', WINDOW_FROM, null),
      interval('SETTINGS', '2026-08-02T00:00:00.000Z', '2026-08-03T00:00:00.000Z'),
    ],
    window_starts_at: WINDOW_FROM,
    window_ends_at: WINDOW_TO,
    streams: ['SETTINGS', 'LEADS', 'BILLING'],
  });

  it('returns streams in COVERAGE_STREAM enum order regardless of request order', () => {
    expect(timeline.streams.map((s) => s.stream)).toEqual(['BILLING', 'LEADS', 'SETTINGS']);
  });

  it('defaults to every stream when none is requested', () => {
    const all = buildCoverageTimeline({
      marketplace_account_id: ANGI_ACCOUNT,
      coverage: [],
      window_starts_at: WINDOW_FROM,
      window_ends_at: WINDOW_TO,
    });
    expect(all.streams.map((s) => s.stream)).toEqual([...COVERAGE_STREAM]);
  });

  it('tiles each stream with no holes and no overlaps', () => {
    for (const stream of timeline.streams) {
      expect(stream.segments[0].starts_at).toBe(WINDOW_FROM);
      for (let i = 1; i < stream.segments.length; i += 1) {
        expect(stream.segments[i - 1].ends_at).toBe(stream.segments[i].starts_at);
      }
      expect(stream.segments[stream.segments.length - 1].ends_at).toBe(WINDOW_TO);
    }
  });

  it('renders un-observed time as a GAP band rather than as absence', () => {
    const settings = timeline.streams.find((s) => s.stream === 'SETTINGS');
    expect(settings?.segments.map((s) => s.status)).toEqual(['GAP', 'COMPLETE', 'GAP']);
    expect(settings?.segments.map((s) => s.gap_reason)).toEqual([
      'BEFORE_FIRST_OBSERVATION',
      null,
      'AFTER_LAST_OBSERVATION',
    ]);
    expect(settings?.segments.map((s) => s.is_synthetic_gap)).toEqual([true, false, true]);
    expect(settings?.summary_status).toBe('GAP');
  });

  it('marks a never-declared stream UNSUPPORTED across the whole window', () => {
    const leads = timeline.streams.find((s) => s.stream === 'LEADS');
    expect(leads?.has_any_coverage).toBe(false);
    expect(leads?.segments).toHaveLength(1);
    expect(leads?.segments[0].status).toBe('UNSUPPORTED');
    expect(leads?.segments[0].gap_reason).toBe('STREAM_NOT_SUPPORTED');
  });

  it('reports the worst stream status as the timeline summary', () => {
    expect(timeline.summary_status).toBe('UNSUPPORTED');
  });

  it('gives every segment a stable, unique id', () => {
    const ids = timeline.streams.flatMap((s) => s.segments.map((seg) => seg.segment_id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('SETTINGS_SEG_0');
  });
});

describe('buildCoverageTimeline — merging and open edges', () => {
  it('merges adjacent intervals that carry the same status and reason', () => {
    const timeline = buildCoverageTimeline({
      marketplace_account_id: ANGI_ACCOUNT,
      coverage: [
        interval('BILLING', WINDOW_FROM, '2026-08-02T00:00:00.000Z'),
        interval('BILLING', '2026-08-02T00:00:00.000Z', '2026-08-03T00:00:00.000Z'),
        interval('BILLING', '2026-08-03T00:00:00.000Z', WINDOW_TO),
      ],
      window_starts_at: WINDOW_FROM,
      window_ends_at: WINDOW_TO,
      streams: ['BILLING'],
    });
    expect(timeline.streams[0].segments).toHaveLength(1);
    expect(timeline.streams[0].segments[0]).toMatchObject({
      starts_at: WINDOW_FROM,
      ends_at: WINDOW_TO,
      status: 'COMPLETE',
    });
  });

  it('leaves the final segment open when the window has no end', () => {
    const timeline = buildCoverageTimeline({
      marketplace_account_id: ANGI_ACCOUNT,
      coverage: [interval('BILLING', WINDOW_FROM, null)],
      window_starts_at: WINDOW_FROM,
      window_ends_at: null,
      streams: ['BILLING'],
    });
    expect(timeline.window_ends_at).toBeNull();
    expect(timeline.streams[0].segments[0].ends_at).toBeNull();
  });

  it('takes the worst status when connector intervals overlap contradictorily', () => {
    const timeline = buildCoverageTimeline({
      marketplace_account_id: ANGI_ACCOUNT,
      coverage: [
        interval('BILLING', WINDOW_FROM, WINDOW_TO, 'COMPLETE'),
        interval('BILLING', '2026-08-02T00:00:00.000Z', '2026-08-03T00:00:00.000Z', 'PARTIAL', 'BACKFILL_TRUNCATED'),
      ],
      window_starts_at: WINDOW_FROM,
      window_ends_at: WINDOW_TO,
      streams: ['BILLING'],
    });
    expect(timeline.streams[0].segments.map((s) => s.status)).toEqual(['COMPLETE', 'PARTIAL', 'COMPLETE']);
    expect(timeline.streams[0].segments[1].gap_reason).toBe('BACKFILL_TRUNCATED');
  });
});

describe('buildCoverageTimeline — anchor markers', () => {
  it('answers the per-anchor coverage question inside every stream lane', () => {
    const timeline = buildCoverageTimeline({
      marketplace_account_id: ANGI_ACCOUNT,
      coverage: [
        interval('BILLING', '2026-05-03T00:00:00.000Z', null),
        interval('LEADS', '2026-08-01T00:00:00.000Z', null),
      ],
      window_starts_at: '2026-07-01T00:00:00.000Z',
      window_ends_at: '2026-09-01T00:00:00.000Z',
      streams: ['BILLING', 'LEADS'],
      anchors: [
        { anchor_kind: 'LEAD_DELIVERED_AT', anchor_at: '2026-07-20T14:00:00.000Z' },
        { anchor_kind: 'FEE_INCURRED_AT', anchor_at: '2026-08-02T13:00:00.000Z' },
      ],
    });

    const billing = timeline.streams.find((s) => s.stream === 'BILLING');
    const leads = timeline.streams.find((s) => s.stream === 'LEADS');

    expect(billing?.anchors.map((a) => a.status_at_anchor)).toEqual(['COMPLETE', 'COMPLETE']);
    // The lead predates connection: billing back-fill does not retroactively observe leads.
    expect(leads?.anchors.map((a) => a.status_at_anchor)).toEqual(['GAP', 'COMPLETE']);
    expect(leads?.anchors[0].anchor_kind).toBe('LEAD_DELIVERED_AT');
  });
});
