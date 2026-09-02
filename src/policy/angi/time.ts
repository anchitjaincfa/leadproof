/**
 * LEADPROOF — ANGI TIME HELPERS
 *
 * OWNER: Agent 4. Pure. No I/O, no DB, and NO `Date.now()` — every instant either arrives as an
 * argument or is derived from one. `new Date(ms)` is used only as an epoch<->ISO codec.
 *
 * CONTRACT.md §2: durations are EXACT ELAPSED TIME from UTC instants. No Angi rule uses business
 * hours, so nothing here touches `src/engine/businessCalendar.ts` (Agent 3's file). The one
 * calendar-shaped quantity is the six-month credit expiry, which is a remedy fact, not a rule.
 */

import type { Instant } from '@/contracts/evaluation';

export const MS_PER_SECOND = 1_000;
export const MS_PER_MINUTE = 60_000;
export const MS_PER_HOUR = 3_600_000;
export const MS_PER_DAY = 86_400_000;

/** Parses an ISO instant. Returns null for null/undefined/unparseable — never throws, never NaN. */
export function epochMs(instant: Instant | null | undefined): number | null {
  if (instant === null || instant === undefined) return null;
  const ms = Date.parse(instant);
  return Number.isNaN(ms) ? null : ms;
}

export function toInstant(ms: number): Instant {
  return new Date(ms).toISOString();
}

export function addMs(instant: Instant, ms: number): Instant | null {
  const base = epochMs(instant);
  return base === null ? null : toInstant(base + ms);
}

export function addHours(instant: Instant, hours: number): Instant | null {
  return addMs(instant, hours * MS_PER_HOUR);
}

export function addDays(instant: Instant, days: number): Instant | null {
  return addMs(instant, days * MS_PER_DAY);
}

/**
 * Calendar-month addition in UTC, clamping to the last day of the target month (Aug 31 + 6mo =
 * Feb 28/29). Used ONLY for the Angi six-month credit expiry remedy fact.
 */
export function addUtcMonths(instant: Instant, months: number): Instant | null {
  const base = epochMs(instant);
  if (base === null) return null;
  const d = new Date(base);
  const targetYear = d.getUTCFullYear();
  const targetMonth = d.getUTCMonth() + months;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const day = Math.min(d.getUTCDate(), daysInTargetMonth);
  return toInstant(
    Date.UTC(
      targetYear,
      targetMonth,
      day,
      d.getUTCHours(),
      d.getUTCMinutes(),
      d.getUTCSeconds(),
      d.getUTCMilliseconds(),
    ),
  );
}

/**
 * Half-open interval containment: `from <= at < to`. `to === null` means "still open".
 * Half-open is deliberate — a pause that ends at 12:00 did not cover a lead delivered at 12:00.
 */
export function coversInstant(
  from: Instant | null,
  to: Instant | null,
  atMs: number,
): boolean {
  const fromMs = epochMs(from);
  if (fromMs === null || fromMs > atMs) return false;
  const toMs = epochMs(to);
  return toMs === null || atMs < toMs;
}
