/**
 * LEADPROOF — LEDGER TIME ARITHMETIC (CONTRACT.md §2)
 *
 * OWNER: Agent 7.
 *
 * NO `Date.now()` anywhere. Every function is a pure transformation of an explicitly supplied
 * instant — `now` is always the injected clock, passed in by the caller.
 *
 * `Date.parse` / `Date.UTC` / `Intl.DateTimeFormat` are used only as calendar arithmetic over
 * explicit values; none of them reads the ambient wall clock.
 */

import type { Instant } from '@/contracts/evaluation';

export const MS_PER_SECOND = 1_000;
export const MS_PER_MINUTE = 60_000;
export const MS_PER_HOUR = 3_600_000;
export const MS_PER_DAY = 86_400_000;

export function toEpochMs(instant: Instant): number {
  const ms = Date.parse(instant);
  if (Number.isNaN(ms)) throw new RangeError(`invalid instant: ${instant}`);
  return ms;
}

export function toInstant(epochMs: number): Instant {
  if (!Number.isFinite(epochMs)) throw new RangeError(`invalid epoch: ${String(epochMs)}`);
  return new Date(epochMs).toISOString();
}

/** -1 / 0 / +1. Never compare instants as strings; precision may differ. */
export function compareInstants(a: Instant, b: Instant): number {
  const x = toEpochMs(a);
  const y = toEpochMs(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

export function isAtOrBefore(a: Instant, b: Instant): boolean {
  return toEpochMs(a) <= toEpochMs(b);
}

export function isStrictlyBefore(a: Instant, b: Instant): boolean {
  return toEpochMs(a) < toEpochMs(b);
}

export function addDays(instant: Instant, days: number): Instant {
  return toInstant(toEpochMs(instant) + days * MS_PER_DAY);
}

export function addHours(instant: Instant, hours: number): Instant {
  return toInstant(toEpochMs(instant) + hours * MS_PER_HOUR);
}

/**
 * Calendar months in UTC with end-of-month clamping.
 * 2026-08-31 + 6 months => 2027-02-28 (2028 leap => 02-29).
 */
export function addMonthsUtc(instant: Instant, months: number): Instant {
  const d = new Date(toEpochMs(instant));
  const monthIndex = d.getUTCMonth() + months;
  const targetYear = d.getUTCFullYear() + Math.floor(monthIndex / 12);
  const targetMonth = ((monthIndex % 12) + 12) % 12;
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

// ---------------------------------------------------------------------------
// IANA ZONE ARITHMETIC (no dependencies; Intl only)
// ---------------------------------------------------------------------------

export interface WallClock {
  readonly year: number;
  /** 1-12. */
  readonly month: number;
  /** 1-31. */
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
  readonly millisecond: number;
}

const FORMATTERS = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  const cached = FORMATTERS.get(timeZone);
  if (cached !== undefined) return cached;
  const created = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  FORMATTERS.set(timeZone, created);
  return created;
}

export function wallClockIn(instant: Instant, timeZone: string): WallClock {
  const epoch = toEpochMs(instant);
  const parts = formatterFor(timeZone).formatToParts(new Date(epoch));
  const read = (type: string): number => {
    const part = parts.find((p) => p.type === type);
    if (part === undefined) throw new RangeError(`zone ${timeZone} produced no ${type} part`);
    const value = Number.parseInt(part.value, 10);
    if (Number.isNaN(value)) throw new RangeError(`zone ${timeZone} produced non-numeric ${type}`);
    return value;
  };
  const rawHour = read('hour');
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: rawHour === 24 ? 0 : rawHour,
    minute: read('minute'),
    second: read('second'),
    millisecond: ((epoch % MS_PER_SECOND) + MS_PER_SECOND) % MS_PER_SECOND,
  };
}

function zoneOffsetMs(epochMs: number, timeZone: string): number {
  const wc = wallClockIn(toInstant(epochMs), timeZone);
  const asUtc = Date.UTC(wc.year, wc.month - 1, wc.day, wc.hour, wc.minute, wc.second, wc.millisecond);
  return asUtc - epochMs;
}

/** Two-pass inverse of `wallClockIn`; converges across DST transitions. */
export function instantFromWallClock(wc: WallClock, timeZone: string): Instant {
  const guess = Date.UTC(wc.year, wc.month - 1, wc.day, wc.hour, wc.minute, wc.second, wc.millisecond);
  const firstPass = guess - zoneOffsetMs(guess, timeZone);
  const secondPass = guess - zoneOffsetMs(firstPass, timeZone);
  return toInstant(secondPass);
}

/** 0 = Sunday .. 6 = Saturday, for the civil date only. */
export function dayOfWeek(wc: WallClock): number {
  return new Date(Date.UTC(wc.year, wc.month - 1, wc.day)).getUTCDay();
}

function addCivilDays(wc: WallClock, n: number): WallClock {
  const d = new Date(Date.UTC(wc.year, wc.month - 1, wc.day));
  d.setUTCDate(d.getUTCDate() + n);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: wc.hour,
    minute: wc.minute,
    second: wc.second,
    millisecond: wc.millisecond,
  };
}

/**
 * CONTRACT.md §2 freezes a business-HOUR calendar (08:00-20:00, all seven days) for the Thumbtack
 * four-hour rule. It does not define a business-DAY calendar. The cash-out window is stated in
 * "business days", so this module carries its own, explicitly INTERPRETED, calendar:
 * Monday-Friday, no holiday exclusions, evaluated in the marketplace account's IANA zone.
 */
export type BusinessDayCalendar = 'MON_FRI' | 'ALL_DAYS';

export const CASHOUT_BUSINESS_DAY_CALENDAR: BusinessDayCalendar = 'MON_FRI';

export function isBusinessDay(wc: WallClock, calendar: BusinessDayCalendar): boolean {
  if (calendar === 'ALL_DAYS') return true;
  const d = dayOfWeek(wc);
  return d >= 1 && d <= 5;
}

/**
 * The same wall-clock time of day on the Nth business day after `from`, in `timeZone`.
 * `days = 0` returns `from` unchanged.
 */
export function addBusinessDays(
  from: Instant,
  days: number,
  timeZone: string,
  calendar: BusinessDayCalendar = CASHOUT_BUSINESS_DAY_CALENDAR,
): Instant {
  if (!Number.isInteger(days) || days < 0) {
    throw new RangeError(`business days must be a non-negative integer, got ${String(days)}`);
  }
  let cursor = wallClockIn(from, timeZone);
  let counted = 0;
  while (counted < days) {
    cursor = addCivilDays(cursor, 1);
    if (isBusinessDay(cursor, calendar)) counted += 1;
  }
  return instantFromWallClock(cursor, timeZone);
}

/** Whole business days from `from` to `to` (negative when `to` precedes `from`). */
export function businessDaysBetween(
  from: Instant,
  to: Instant,
  timeZone: string,
  calendar: BusinessDayCalendar = CASHOUT_BUSINESS_DAY_CALENDAR,
): number {
  const direction = compareInstants(from, to);
  if (direction === 0) return 0;
  const forward = direction < 0;
  const startInstant = forward ? from : to;
  const endEpoch = toEpochMs(forward ? to : from);
  let cursor = wallClockIn(startInstant, timeZone);
  let counted = 0;
  for (let guard = 0; guard < 4000; guard += 1) {
    const next = addCivilDays(cursor, 1);
    const nextEpoch = toEpochMs(instantFromWallClock(next, timeZone));
    if (nextEpoch > endEpoch) break;
    cursor = next;
    if (isBusinessDay(cursor, calendar)) counted += 1;
  }
  return forward ? counted : -counted;
}

/** Whole elapsed days between two instants, truncated toward zero. */
export function elapsedDays(from: Instant, to: Instant): number {
  return Math.trunc((toEpochMs(to) - toEpochMs(from)) / MS_PER_DAY);
}
