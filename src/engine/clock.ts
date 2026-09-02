/**
 * LEADPROOF — THE CLOCK (CONTRACT.md §0.8, §2)
 *
 * OWNER: Agent 1 (contracts / integration) ONLY.
 *
 * NON-NEGOTIABLE §0.8: "The clock is injected. No Date.now() outside src/engine/clock.ts."
 * This file is the ONLY place in the entire codebase permitted to read a wall clock, and the
 * only place that does so is `systemClock()`. Everything else — every rule, every evaluator,
 * every fixture — takes an injected `Instant`.
 *
 * All duration arithmetic here is EXACT ELAPSED TIME over UTC instants (CONTRACT.md §2).
 * The one exception in the product is business-hour arithmetic, which lives in
 * src/engine/businessCalendar.ts (Agent 3) and uses marketplace_account.iana_timezone.
 */

import type { Instant } from '@/contracts/evaluation';

/**
 * Every fixture date in the product is expressed RELATIVE to this anchor, so demo data never
 * silently expires and a golden fixture means the same thing in 2026 as in 2030.
 */
export const SEED_ANCHOR: Instant = '2026-09-02T12:00:00.000Z';

export const SECOND_MS = 1_000;
export const MINUTE_MS = 60 * SECOND_MS;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

/** The injected clock. `now` in every rule means this. */
export interface Clock {
  now(): Instant;
}

/** The only clock a test, fixture or evaluation may use. */
export function fixedClock(at: Instant): Clock {
  const pinned = normalizeInstant(at);
  return { now: (): Instant => pinned };
}

/**
 * THE ONLY Date.now() IN THE CODEBASE. Reachable only from the composition root; never from
 * src/engine/adjudicate, src/policy, or any rule module.
 */
export function systemClock(): Clock {
  return { now: (): Instant => new Date(Date.now()).toISOString() };
}

/** Advances a clock deterministically without ever reading a wall clock. */
export function offsetClock(base: Clock, offsetMs: number): Clock {
  return { now: (): Instant => addMilliseconds(base.now(), offsetMs) };
}

// ---------------------------------------------------------------------------
// PARSING
// ---------------------------------------------------------------------------

export class InvalidInstantError extends Error {
  constructor(public readonly value: string) {
    super(`INVALID_INSTANT: ${value}`);
    this.name = 'InvalidInstantError';
  }
}

/** Epoch milliseconds for an ISO-8601 instant. Throws rather than silently producing NaN. */
export function instantToMs(at: Instant): number {
  const ms = Date.parse(at);
  if (Number.isNaN(ms)) throw new InvalidInstantError(at);
  return ms;
}

/** Canonical ISO-8601 UTC with millisecond precision. The ONLY on-the-wire time form. */
export function msToInstant(ms: number): Instant {
  if (!Number.isFinite(ms)) throw new InvalidInstantError(String(ms));
  return new Date(ms).toISOString();
}

/** Round-trips an instant into canonical form so string equality is meaningful. */
export function normalizeInstant(at: Instant): Instant {
  return msToInstant(instantToMs(at));
}

export function isValidInstant(at: string): boolean {
  return !Number.isNaN(Date.parse(at));
}

// ---------------------------------------------------------------------------
// DURATIONS — exact elapsed time, never calendar arithmetic
// ---------------------------------------------------------------------------

export function addMilliseconds(at: Instant, ms: number): Instant {
  return msToInstant(instantToMs(at) + ms);
}

export function addMinutes(at: Instant, minutes: number): Instant {
  return addMilliseconds(at, minutes * MINUTE_MS);
}

export function addHours(at: Instant, hours: number): Instant {
  return addMilliseconds(at, hours * HOUR_MS);
}

/** 45d means exactly 45 * 24h of elapsed time (CONTRACT.md §2). Not a calendar month. */
export function addDays(at: Instant, days: number): Instant {
  return addMilliseconds(at, days * DAY_MS);
}

/** `a − b` in milliseconds. Positive when `a` is later than `b`. */
export function diffMs(a: Instant, b: Instant): number {
  return instantToMs(a) - instantToMs(b);
}

/** Whole elapsed days of `a − b`, truncated toward zero. Used for filing_window_days_late. */
export function diffWholeDays(a: Instant, b: Instant): number {
  return Math.trunc(diffMs(a, b) / DAY_MS);
}

// ---------------------------------------------------------------------------
// COMPARISONS — the boundary table in CONTRACT.md §2 is strict vs inclusive per rule,
// so both forms are provided and rules must pick the one the source states.
// ---------------------------------------------------------------------------

export function isBefore(a: Instant, b: Instant): boolean {
  return instantToMs(a) < instantToMs(b);
}

export function isAfter(a: Instant, b: Instant): boolean {
  return instantToMs(a) > instantToMs(b);
}

export function isBeforeOrEqual(a: Instant, b: Instant): boolean {
  return instantToMs(a) <= instantToMs(b);
}

export function isAfterOrEqual(a: Instant, b: Instant): boolean {
  return instantToMs(a) >= instantToMs(b);
}

export function isSameInstant(a: Instant, b: Instant): boolean {
  return instantToMs(a) === instantToMs(b);
}

/** Inclusive on both ends. `to === null` means an open-ended interval. */
export function isWithinInclusive(at: Instant, from: Instant, to: Instant | null): boolean {
  if (isBefore(at, from)) return false;
  return to === null ? true : isBeforeOrEqual(at, to);
}

/** Half-open `[from, to)` — the form policy_version effectivity uses (CONTRACT.md §4). */
export function isWithinHalfOpen(at: Instant, from: Instant, to: Instant | null): boolean {
  if (isBefore(at, from)) return false;
  return to === null ? true : isBefore(at, to);
}

export function minInstant(a: Instant, b: Instant): Instant {
  return isBeforeOrEqual(a, b) ? normalizeInstant(a) : normalizeInstant(b);
}

export function maxInstant(a: Instant, b: Instant): Instant {
  return isAfterOrEqual(a, b) ? normalizeInstant(a) : normalizeInstant(b);
}

/** Nulls are dropped; returns null when nothing is known. */
export function earliestOf(candidates: readonly (Instant | null)[]): Instant | null {
  let best: Instant | null = null;
  for (const c of candidates) {
    if (c === null) continue;
    best = best === null ? normalizeInstant(c) : minInstant(best, c);
  }
  return best;
}

export function latestOf(candidates: readonly (Instant | null)[]): Instant | null {
  let best: Instant | null = null;
  for (const c of candidates) {
    if (c === null) continue;
    best = best === null ? normalizeInstant(c) : maxInstant(best, c);
  }
  return best;
}
