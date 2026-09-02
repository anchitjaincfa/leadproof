/**
 * LEADPROOF — COVERAGE STATUS (CONTRACT.md §4c "Coverage")
 *
 * OWNER: Agent 6 (evidence / provenance / coverage).
 *
 * Coverage is per `(marketplace_account_id, stream)` interval — NEVER per tenant, and never a
 * charge-level "covered" boolean. Coverage is CONSUMED PER PREDICATE, through `temporal_fit` +
 * `completeness` on each `predicate_evidence` row.
 *
 * Consequence that the fixtures pin down: a fee incurred AFTER connection whose
 * `lead_delivered_at` PRECEDES connection is NOT covered for LEADS/SETTINGS predicates, because
 * the LEADS/SETTINGS interval starts at (or after) connection and therefore does not contain the
 * `LEAD_DELIVERED_AT` anchor. The BILLING interval may well contain `FEE_INCURRED_AT` at the same
 * time. Two different predicates, two different answers, one interval set.
 *
 * Pure. No DB. No `Date.now()`.
 */

import type { CoverageStatus, CoverageStream } from '@/contracts/enums';
import type { CoverageInterval, Instant } from '@/contracts/evaluation';

/**
 * Half-open interval arithmetic is done in milliseconds, never by comparing ISO strings.
 * "2026-08-01T10:00:00Z" and "2026-08-01T10:00:00.000Z" are the same instant but different
 * strings; string comparison would silently mis-order them.
 */
export function parseInstant(instant: Instant | null | undefined): number | null {
  if (instant === null || instant === undefined) return null;
  const ms = Date.parse(instant);
  return Number.isNaN(ms) ? null : ms;
}

/** `ends_at === null` means "still open" — an unbounded upper edge, not a zero-length interval. */
export function intervalEndMillis(interval: CoverageInterval): number {
  const end = parseInstant(interval.ends_at);
  return end === null ? Number.POSITIVE_INFINITY : end;
}

/**
 * Containment is HALF-OPEN: `starts_at <= t < ends_at`.
 * The exact-boundary fixture depends on this: an anchor exactly at `starts_at` is covered, an
 * anchor exactly at `ends_at` is not.
 */
export function intervalContains(interval: CoverageInterval, atMillis: number): boolean {
  const start = parseInstant(interval.starts_at);
  if (start === null) return false;
  return start <= atMillis && atMillis < intervalEndMillis(interval);
}

/**
 * Conservatism ranking. When several intervals overlap the same instant (contradictory connector
 * bookkeeping), the WORST one wins. Coverage must never be optimistic.
 */
const STATUS_SEVERITY: Record<CoverageStatus, number> = {
  COMPLETE: 0,
  PARTIAL: 1,
  GAP: 2,
  UNSUPPORTED: 3,
};

export function worstCoverageStatus(statuses: readonly CoverageStatus[]): CoverageStatus {
  let worst: CoverageStatus = 'COMPLETE';
  for (const s of statuses) {
    if (STATUS_SEVERITY[s] > STATUS_SEVERITY[worst]) worst = s;
  }
  return worst;
}

/** All intervals declared for exactly this `(marketplace_account_id, stream)` pair. */
export function streamIntervals(
  coverage: readonly CoverageInterval[],
  marketplace_account_id: string,
  stream: CoverageStream,
): readonly CoverageInterval[] {
  return coverage.filter(
    (i) => i.marketplace_account_id === marketplace_account_id && i.stream === stream,
  );
}

export interface CoverageDecision {
  readonly status: CoverageStatus;
  /** Non-null only when the decision came from an interval that carried a reason. */
  readonly gap_reason: string | null;
}

/**
 * THE per-anchor coverage question: at this instant, for this account and stream, what did we
 * actually observe?
 *
 * - no interval at all for `(account, stream)`  -> `UNSUPPORTED` (the connector never claimed this
 *   stream; absence of declaration is not a gap in an otherwise observed stream)
 * - intervals exist but none contains the anchor -> `GAP`
 * - otherwise the worst status among containing intervals
 */
export function coverageForAnchor(
  coverage: readonly CoverageInterval[],
  marketplace_account_id: string,
  stream: CoverageStream,
  anchor_at: Instant,
): CoverageStatus {
  return coverageDecisionForAnchor(coverage, marketplace_account_id, stream, anchor_at).status;
}

export function coverageDecisionForAnchor(
  coverage: readonly CoverageInterval[],
  marketplace_account_id: string,
  stream: CoverageStream,
  anchor_at: Instant,
): CoverageDecision {
  const intervals = streamIntervals(coverage, marketplace_account_id, stream);
  if (intervals.length === 0) return { status: 'UNSUPPORTED', gap_reason: 'STREAM_NOT_SUPPORTED' };

  const at = parseInstant(anchor_at);
  if (at === null) return { status: 'GAP', gap_reason: 'ANCHOR_NOT_AN_INSTANT' };

  const containing = intervals.filter((i) => intervalContains(i, at));
  if (containing.length === 0) return { status: 'GAP', gap_reason: 'NO_COVERAGE_INTERVAL' };

  const status = worstCoverageStatus(containing.map((i) => i.status));
  const decider = containing.find((i) => i.status === status);
  return { status, gap_reason: decider?.gap_reason ?? null };
}

/**
 * Coverage over a REQUIRED WINDOW rather than a single instant. This is what a negative predicate
 * consumes: "no customer reply between delivery and +72h" is only provable if the stream observed
 * the WHOLE of `[from, to)` — a single observed instant inside it proves nothing about absence.
 *
 * `COMPLETE` is returned only when intervals with `status === 'COMPLETE'` tile `[from, to)` with
 * no hole whatsoever.
 */
export function coverageForInterval(
  coverage: readonly CoverageInterval[],
  marketplace_account_id: string,
  stream: CoverageStream,
  from: Instant,
  to: Instant | null,
): CoverageStatus {
  const intervals = streamIntervals(coverage, marketplace_account_id, stream);
  if (intervals.length === 0) return 'UNSUPPORTED';

  const start = parseInstant(from);
  if (start === null) return 'GAP';
  const end = to === null ? Number.POSITIVE_INFINITY : parseInstant(to);
  if (end === null) return 'GAP';

  // A degenerate or inverted window is a point question, not a window question.
  if (end <= start) return coverageForAnchor(coverage, marketplace_account_id, stream, from);

  const complete = intervals
    .filter((i) => i.status === 'COMPLETE')
    .map((i) => ({ s: parseInstant(i.starts_at), e: intervalEndMillis(i) }))
    .filter((i): i is { s: number; e: number } => i.s !== null)
    .sort((a, b) => (a.s === b.s ? a.e - b.e : a.s - b.s));

  let cursor = start;
  for (const seg of complete) {
    if (seg.s > cursor) break; // hole
    if (seg.e > cursor) cursor = seg.e;
    if (cursor >= end) break;
  }
  if (cursor >= end) return 'COMPLETE';

  const overlapping = intervals.filter((i) => {
    const s = parseInstant(i.starts_at);
    if (s === null) return false;
    return s < end && intervalEndMillis(i) > start;
  });
  if (overlapping.length === 0) return 'GAP';
  if (overlapping.every((i) => i.status === 'UNSUPPORTED')) return 'UNSUPPORTED';
  return 'PARTIAL';
}
