/**
 * LEADPROOF — BUSINESS CALENDAR (CONTRACT.md §2, deviation D4)
 *
 * OWNER: Agent 3 (Thumbtack evaluator).
 *
 * The source says only "Business hours are 8am – 8pm in your local time". Everything else about
 * the calendar is INTERPRETED and recorded as such in `src/policy/thumbtack/policy.ts`:
 *
 *   - the window is 08:00–20:00 local, ALL SEVEN DAYS, with NO holiday exclusions;
 *   - time outside the window does not accrue, so an overnight lead begins accruing at 08:00 local;
 *   - the local zone is `marketplace_account.iana_timezone`, never the project's.
 *
 * PURITY. This module is pure: no DB access, no I/O, no `Date.now()`. Every instant is supplied by
 * the caller (ultimately the injected clock, CONTRACT.md §0.8).
 *
 * DST. Offsets are resolved per-instant through `Intl.DateTimeFormat` with the IANA zone, never
 * from a fixed UTC offset and never from a third-party dependency. Because the window is expressed
 * as two instants per local day, a day that is 23 or 25 hours long automatically contributes the
 * correct amount of *real elapsed* business time.
 */

import type { Instant } from '@/contracts/evaluation';

/** Local wall-clock hour at which business time starts accruing. INTERPRETED. */
export const BUSINESS_DAY_START_HOUR = 8;

/** Local wall-clock hour at which business time stops accruing. INTERPRETED. */
export const BUSINESS_DAY_END_HOUR = 20;

/** All seven days accrue. There is no weekend and no holiday exclusion. INTERPRETED. */
export const BUSINESS_DAYS_PER_WEEK = 7;

const MS_PER_SECOND = 1_000;
const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;

/** Business milliseconds available on an ordinary (non-DST) local day. */
export const BUSINESS_MS_PER_ORDINARY_DAY =
  (BUSINESS_DAY_END_HOUR - BUSINESS_DAY_START_HOUR) * MS_PER_HOUR;

interface CivilDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

interface CivilTime extends CivilDate {
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
}

interface BusinessWindow {
  /** Instant (epoch ms) at which the local day's window opens. */
  readonly startMs: number;
  /** Instant (epoch ms) at which the local day's window closes. */
  readonly endMs: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  const cached = formatterCache.get(timeZone);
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
  formatterCache.set(timeZone, created);
  return created;
}

/** Wall-clock reading in `timeZone` for an absolute instant. */
function civilAt(epochMs: number, timeZone: string): CivilTime {
  const parts = formatterFor(timeZone).formatToParts(new Date(epochMs));
  let year = 0;
  let month = 1;
  let day = 1;
  let hour = 0;
  let minute = 0;
  let second = 0;
  for (const part of parts) {
    if (part.type === 'year') year = Number(part.value);
    else if (part.type === 'month') month = Number(part.value);
    else if (part.type === 'day') day = Number(part.value);
    else if (part.type === 'hour') {
      const raw = Number(part.value);
      // Guard against engines that emit "24" for local midnight under some hour cycles.
      hour = raw === 24 ? 0 : raw;
    } else if (part.type === 'minute') minute = Number(part.value);
    else if (part.type === 'second') second = Number(part.value);
  }
  return { year, month, day, hour, minute, second };
}

function civilToPseudoUtcMs(civil: CivilTime): number {
  return Date.UTC(civil.year, civil.month - 1, civil.day, civil.hour, civil.minute, civil.second, 0);
}

/**
 * Offset in ms such that `localWallClockReadAsUtc === epochMs + offset`.
 * Positive east of Greenwich, negative west.
 */
function zoneOffsetMs(epochMs: number, timeZone: string): number {
  const flooredToSecond = Math.floor(epochMs / MS_PER_SECOND) * MS_PER_SECOND;
  return civilToPseudoUtcMs(civilAt(epochMs, timeZone)) - flooredToSecond;
}

/**
 * The instant at which the given local wall-clock hour occurs on the given local calendar date.
 *
 * Two-pass resolution: guess with the offset in force at the pseudo-UTC reading, then re-resolve
 * with the offset actually in force at the guess. This is exact everywhere except inside a
 * spring-forward gap, where the local time does not exist at all and the second pass yields a
 * deterministic instant just past the transition.
 */
function zonedHourToInstantMs(date: CivilDate, hour: number, timeZone: string): number {
  const wall = Date.UTC(date.year, date.month - 1, date.day, hour, 0, 0, 0);
  const firstOffset = zoneOffsetMs(wall, timeZone);
  const firstGuess = wall - firstOffset;
  const secondOffset = zoneOffsetMs(firstGuess, timeZone);
  if (secondOffset === firstOffset) return firstGuess;
  return wall - secondOffset;
}

function windowForCivilDate(date: CivilDate, timeZone: string): BusinessWindow {
  return {
    startMs: zonedHourToInstantMs(date, BUSINESS_DAY_START_HOUR, timeZone),
    endMs: zonedHourToInstantMs(date, BUSINESS_DAY_END_HOUR, timeZone),
  };
}

function nextCivilDate(date: CivilDate): CivilDate {
  const cursor = new Date(Date.UTC(date.year, date.month - 1, date.day, 12, 0, 0, 0));
  cursor.setUTCDate(cursor.getUTCDate() + 1);
  return {
    year: cursor.getUTCFullYear(),
    month: cursor.getUTCMonth() + 1,
    day: cursor.getUTCDate(),
  };
}

function parseInstant(value: Instant, label: string): number {
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) {
    throw new RangeError(`businessCalendar: ${label} is not a parseable ISO-8601 instant`);
  }
  return parsed;
}

function toInstant(epochMs: number): Instant {
  return new Date(epochMs).toISOString();
}

function assertZone(timeZone: string): void {
  if (typeof timeZone !== 'string' || timeZone.length === 0) {
    throw new RangeError('businessCalendar: an IANA time zone is required');
  }
}

/**
 * Add `hours` of business time to `from`, in `timeZone`.
 *
 * Business time accrues only inside [08:00, 20:00) local, every day of the week. A `from` that
 * falls before the window is pulled forward to 08:00 that day; a `from` at or after 20:00 accrues
 * nothing until 08:00 the next local day. The boundary at exactly 20:00:00 therefore rolls to the
 * next day, while 19:59:59 still consumes its final second.
 *
 * `hours <= 0` returns `from` normalised, so a zero-hour deadline is the anchor itself.
 */
export function addBusinessHours(from: Instant, hours: number, timeZone: string): Instant {
  assertZone(timeZone);
  if (!Number.isFinite(hours)) {
    throw new RangeError('businessCalendar: hours must be a finite number');
  }
  const fromMs = parseInstant(from, 'from');
  if (hours <= 0) return toInstant(fromMs);

  let remainingMs = Math.round(hours * MS_PER_HOUR);
  let cursorMs = fromMs;
  let date: CivilDate = civilAt(fromMs, timeZone);

  // One iteration per local day. Bounded by the requested duration, so it cannot run away.
  const maxIterations =
    Math.ceil((hours * MS_PER_HOUR) / BUSINESS_MS_PER_ORDINARY_DAY) + 4;

  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    const window = windowForCivilDate(date, timeZone);
    if (cursorMs < window.startMs) cursorMs = window.startMs;
    if (cursorMs < window.endMs) {
      const availableMs = window.endMs - cursorMs;
      if (availableMs >= remainingMs) return toInstant(cursorMs + remainingMs);
      remainingMs -= availableMs;
      cursorMs = window.endMs;
    }
    date = nextCivilDate(date);
  }

  throw new RangeError('businessCalendar: addBusinessHours exceeded its day iteration guard');
}

/**
 * Business hours (possibly fractional) elapsed between two instants in `timeZone`.
 * Returns 0 when `to <= from`. Never negative.
 */
export function businessHoursBetween(from: Instant, to: Instant, timeZone: string): number {
  assertZone(timeZone);
  const fromMs = parseInstant(from, 'from');
  const toMs = parseInstant(to, 'to');
  if (toMs <= fromMs) return 0;

  let accruedMs = 0;
  let date: CivilDate = civilAt(fromMs, timeZone);
  const maxIterations = Math.ceil((toMs - fromMs) / MS_PER_DAY) + 4;

  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    const window = windowForCivilDate(date, timeZone);
    if (window.startMs >= toMs) break;
    const overlapStart = Math.max(fromMs, window.startMs);
    const overlapEnd = Math.min(toMs, window.endMs);
    if (overlapEnd > overlapStart) accruedMs += overlapEnd - overlapStart;
    date = nextCivilDate(date);
  }

  return accruedMs / MS_PER_HOUR;
}

/** True when `at` falls inside [08:00, 20:00) local on its own local day. */
export function isWithinBusinessHours(at: Instant, timeZone: string): boolean {
  assertZone(timeZone);
  const atMs = parseInstant(at, 'at');
  const window = windowForCivilDate(civilAt(atMs, timeZone), timeZone);
  return atMs >= window.startMs && atMs < window.endMs;
}

/** Exposed for tests and diagnostics: the local business window containing (or following) `at`. */
export function businessWindowFor(at: Instant, timeZone: string): {
  readonly opens_at: Instant;
  readonly closes_at: Instant;
} {
  assertZone(timeZone);
  const window = windowForCivilDate(civilAt(parseInstant(at, 'at'), timeZone), timeZone);
  return { opens_at: toInstant(window.startMs), closes_at: toInstant(window.endMs) };
}

/** Exact elapsed-time helper for the non-business-hour durations (45d, 72h, 24h). */
export function addExactHours(from: Instant, hours: number): Instant {
  return toInstant(parseInstant(from, 'from') + Math.round(hours * MS_PER_HOUR));
}

/** Exact elapsed-time helper. Days are 24h of real elapsed time, never calendar days. */
export function addExactDays(from: Instant, days: number): Instant {
  return toInstant(parseInstant(from, 'from') + Math.round(days * MS_PER_DAY));
}

/** Absolute elapsed milliseconds between two instants. */
export function absoluteElapsedMs(a: Instant, b: Instant): number {
  return Math.abs(parseInstant(a, 'a') - parseInstant(b, 'b'));
}

export const BUSINESS_CALENDAR_UNITS = {
  MS_PER_SECOND,
  MS_PER_MINUTE,
  MS_PER_HOUR,
  MS_PER_DAY,
} as const;
