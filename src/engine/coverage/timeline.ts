/**
 * LEADPROOF — COVERAGE TIMELINE (UI-ready, consumed by Agent 8)
 *
 * OWNER: Agent 6 (evidence / provenance / coverage).
 *
 * THE OUTPUT SHAPE OF `buildCoverageTimeline` IS FROZEN. Agent 8 renders these field names
 * directly; renaming one is a contract break. The UI never reconstructs a verdict (§0.7) — it
 * paints these segments and these anchor markers and nothing else.
 *
 * Guarantees this function makes to the renderer:
 *  1. Exactly one `CoverageTimelineStream` per requested stream, in `COVERAGE_STREAM` enum order.
 *  2. `segments` TILE the window with no holes and no overlaps, ordered by `starts_at` ascending.
 *     Every instant in the window is described by exactly one segment, so a gap is a drawable
 *     band rather than the absence of one. Un-observed time is a segment, not empty space.
 *  3. Only the last segment of a stream may carry `ends_at === null` (still open).
 *  4. Adjacent segments never share the same `(status, gap_reason, is_synthetic_gap)` triple —
 *     they are merged.
 *  5. Every instant is canonical ISO-8601 UTC with milliseconds.
 *
 * Pure. No DB. No `Date.now()`.
 */

import { COVERAGE_STREAM } from '@/contracts/enums';
import type { AnchorKind, CoverageStatus, CoverageStream } from '@/contracts/enums';
import type { CoverageInterval, Instant } from '@/contracts/evaluation';
import {
  coverageDecisionForAnchor,
  intervalEndMillis,
  parseInstant,
  streamIntervals,
  worstCoverageStatus,
} from './status';

/** Reasons Leadproof itself synthesises for time no connector interval describes. */
export const COVERAGE_GAP_REASON = [
  'STREAM_NOT_SUPPORTED',
  'BEFORE_FIRST_OBSERVATION',
  'AFTER_LAST_OBSERVATION',
  'NO_COVERAGE_INTERVAL',
] as const;
export type CoverageGapReason = (typeof COVERAGE_GAP_REASON)[number];

// ---------------------------------------------------------------------------
// FROZEN OUTPUT SHAPE
// ---------------------------------------------------------------------------

export interface CoverageTimelineSegment {
  /** Stable within one timeline: `${stream}_SEG_${ordinal}`. Safe as a React key. */
  readonly segment_id: string;
  readonly marketplace_account_id: string;
  readonly stream: CoverageStream;
  readonly starts_at: Instant;
  /** `null` only on the final segment, meaning "still open". */
  readonly ends_at: Instant | null;
  readonly status: CoverageStatus;
  /** Source interval's `gap_reason`, or a `CoverageGapReason` on a synthesised segment. */
  readonly gap_reason: string | null;
  /** `true` when no connector interval described this time and Leadproof filled it in. */
  readonly is_synthetic_gap: boolean;
}

export interface CoverageTimelineAnchor {
  readonly anchor_kind: AnchorKind;
  readonly anchor_at: Instant;
  readonly status_at_anchor: CoverageStatus;
  readonly gap_reason: string | null;
}

export interface CoverageTimelineStream {
  readonly marketplace_account_id: string;
  readonly stream: CoverageStream;
  readonly window_starts_at: Instant;
  readonly window_ends_at: Instant | null;
  /** Worst status anywhere in the window — the one-glance lane badge. */
  readonly summary_status: CoverageStatus;
  /** `false` when the connector never declared this stream at all. */
  readonly has_any_coverage: boolean;
  readonly segments: readonly CoverageTimelineSegment[];
  readonly anchors: readonly CoverageTimelineAnchor[];
}

export interface CoverageTimeline {
  readonly marketplace_account_id: string;
  readonly window_starts_at: Instant;
  readonly window_ends_at: Instant | null;
  readonly summary_status: CoverageStatus;
  readonly streams: readonly CoverageTimelineStream[];
}

// ---------------------------------------------------------------------------
// INPUT
// ---------------------------------------------------------------------------

export interface CoverageTimelineAnchorInput {
  readonly anchor_kind: AnchorKind;
  readonly anchor_at: Instant;
}

export interface CoverageTimelineInput {
  readonly marketplace_account_id: string;
  readonly coverage: readonly CoverageInterval[];
  readonly window_starts_at: Instant;
  /** `null` renders an open right edge. */
  readonly window_ends_at: Instant | null;
  readonly anchors?: readonly CoverageTimelineAnchorInput[];
  /** Defaults to every `COVERAGE_STREAM` member, in enum order. */
  readonly streams?: readonly CoverageStream[];
}

// ---------------------------------------------------------------------------
// IMPLEMENTATION
// ---------------------------------------------------------------------------

function toInstant(ms: number): Instant {
  return new Date(ms).toISOString();
}

interface Span {
  readonly startMs: number;
  readonly endMs: number;
  readonly status: CoverageStatus;
  readonly gap_reason: string | null;
  readonly is_synthetic_gap: boolean;
}

function buildStream(
  input: CoverageTimelineInput,
  stream: CoverageStream,
  windowStart: number,
  windowEnd: number,
  windowEndIso: Instant | null,
): CoverageTimelineStream {
  const { marketplace_account_id, coverage } = input;
  const declared = streamIntervals(coverage, marketplace_account_id, stream);

  const anchors: CoverageTimelineAnchor[] = (input.anchors ?? []).map((a) => {
    const decision = coverageDecisionForAnchor(coverage, marketplace_account_id, stream, a.anchor_at);
    return {
      anchor_kind: a.anchor_kind,
      anchor_at: a.anchor_at,
      status_at_anchor: decision.status,
      gap_reason: decision.gap_reason,
    };
  });

  const base = {
    marketplace_account_id,
    stream,
    window_starts_at: toInstant(windowStart),
    window_ends_at: windowEndIso,
  };

  // The connector never claimed this stream. One honest band across the whole window.
  if (declared.length === 0) {
    const only: CoverageTimelineSegment = {
      segment_id: `${stream}_SEG_0`,
      marketplace_account_id,
      stream,
      starts_at: base.window_starts_at,
      ends_at: base.window_ends_at,
      status: 'UNSUPPORTED',
      gap_reason: 'STREAM_NOT_SUPPORTED',
      is_synthetic_gap: true,
    };
    return {
      ...base,
      summary_status: 'UNSUPPORTED',
      has_any_coverage: false,
      segments: [only],
      anchors,
    };
  }

  // Clip declared intervals to the window.
  const clipped = declared
    .map((i) => {
      const s = parseInstant(i.starts_at);
      if (s === null) return null;
      return {
        startMs: Math.max(s, windowStart),
        endMs: Math.min(intervalEndMillis(i), windowEnd),
        status: i.status,
        gap_reason: i.gap_reason,
      };
    })
    .filter((i): i is { startMs: number; endMs: number; status: CoverageStatus; gap_reason: string | null } =>
      i !== null && i.endMs > i.startMs,
    )
    .sort((a, b) => (a.startMs === b.startMs ? a.endMs - b.endMs : a.startMs - b.startMs));

  const firstObservation = clipped.length > 0 ? clipped[0].startMs : windowEnd;
  const lastObservation = clipped.reduce((acc, i) => Math.max(acc, i.endMs), windowStart);

  // Elementary boundary sweep — handles overlapping intervals deterministically.
  const boundarySet = new Set<number>([windowStart]);
  for (const i of clipped) {
    if (i.startMs > windowStart && i.startMs < windowEnd) boundarySet.add(i.startMs);
    if (i.endMs > windowStart && i.endMs < windowEnd) boundarySet.add(i.endMs);
  }
  const boundaries = [...boundarySet].sort((a, b) => a - b);

  const spans: Span[] = [];
  for (let k = 0; k < boundaries.length; k += 1) {
    const segStart = boundaries[k];
    const segEnd = k + 1 < boundaries.length ? boundaries[k + 1] : windowEnd;
    if (segEnd <= segStart) continue;

    // Half-open intervals: containing the left edge means covering the whole elementary span.
    const covering = clipped.filter((i) => i.startMs <= segStart && segStart < i.endMs);

    if (covering.length === 0) {
      const reason: CoverageGapReason =
        segEnd <= firstObservation
          ? 'BEFORE_FIRST_OBSERVATION'
          : segStart >= lastObservation
            ? 'AFTER_LAST_OBSERVATION'
            : 'NO_COVERAGE_INTERVAL';
      spans.push({
        startMs: segStart,
        endMs: segEnd,
        status: 'GAP',
        gap_reason: reason,
        is_synthetic_gap: true,
      });
      continue;
    }

    const status = worstCoverageStatus(covering.map((i) => i.status));
    const decider = covering.find((i) => i.status === status);
    spans.push({
      startMs: segStart,
      endMs: segEnd,
      status,
      gap_reason: decider?.gap_reason ?? null,
      is_synthetic_gap: false,
    });
  }

  // Merge adjacent identical spans so the UI never draws two bands where one belongs.
  const merged: Span[] = [];
  for (const span of spans) {
    const prev = merged.length > 0 ? merged[merged.length - 1] : null;
    if (
      prev !== null &&
      prev.endMs === span.startMs &&
      prev.status === span.status &&
      prev.gap_reason === span.gap_reason &&
      prev.is_synthetic_gap === span.is_synthetic_gap
    ) {
      merged[merged.length - 1] = { ...prev, endMs: span.endMs };
    } else {
      merged.push(span);
    }
  }

  // Degenerate window (zero length or inverted): still emit one band, never an empty lane.
  if (merged.length === 0) {
    merged.push({
      startMs: windowStart,
      endMs: windowEnd,
      status: 'GAP',
      gap_reason: 'NO_COVERAGE_INTERVAL',
      is_synthetic_gap: true,
    });
  }

  const segments: CoverageTimelineSegment[] = merged.map((span, ordinal) => ({
    segment_id: `${stream}_SEG_${ordinal}`,
    marketplace_account_id,
    stream,
    starts_at: toInstant(span.startMs),
    ends_at: Number.isFinite(span.endMs) ? toInstant(span.endMs) : null,
    status: span.status,
    gap_reason: span.gap_reason,
    is_synthetic_gap: span.is_synthetic_gap,
  }));

  return {
    ...base,
    summary_status: worstCoverageStatus(segments.map((s) => s.status)),
    has_any_coverage: true,
    segments,
    anchors,
  };
}

/**
 * Build the coverage timeline the UI renders. One lane per stream, tiled end to end.
 *
 * Deliberately says nothing about whether any predicate passes. Coverage is an input to evidence
 * assessment; it is not a verdict, and this function must never become one.
 */
export function buildCoverageTimeline(input: CoverageTimelineInput): CoverageTimeline {
  const windowStart = parseInstant(input.window_starts_at) ?? 0;
  const parsedEnd = input.window_ends_at === null ? null : parseInstant(input.window_ends_at);
  const windowEnd = parsedEnd === null ? Number.POSITIVE_INFINITY : parsedEnd;

  const requested: readonly CoverageStream[] = input.streams ?? COVERAGE_STREAM;
  // Always enum order, regardless of the order the caller listed them in.
  const ordered = COVERAGE_STREAM.filter((s) => requested.includes(s));

  const windowEndIso = Number.isFinite(windowEnd) ? toInstant(windowEnd) : null;

  const streams = ordered.map((s) => buildStream(input, s, windowStart, windowEnd, windowEndIso));

  return {
    marketplace_account_id: input.marketplace_account_id,
    window_starts_at: toInstant(windowStart),
    window_ends_at: windowEndIso,
    summary_status: worstCoverageStatus(streams.map((s) => s.summary_status)),
    streams,
  };
}
