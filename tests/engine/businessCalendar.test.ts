/**
 * CI suite: `clock-boundaries` (CONTRACT.md §6, §8).
 *
 * Every clock fixture named in CONTRACT.md §6 that concerns business-hour arithmetic:
 *   response at 3:59:59 / 4:00:00 (pass) / 4:00:01 (fail) · an overnight anchor accruing from
 *   08:00 · an anchor at 19:59:59 vs 20:00:00 · DST spring-forward and fall-back · a Saturday
 *   anchor (MUST accrue — all seven days) · account vs project timezone divergence.
 *
 * This module is anchor-agnostic: it adds business hours to whatever instant it is handed. In the
 * Thumbtack Numbers lane that instant is `customer_request_submitted_at` — the four-business-hour
 * deadline runs from the CUSTOMER'S REQUEST, not from `lead_delivered_at` (see
 * `tests/policy/thumbtack/automatic.test.ts`, which pins the anchor itself).
 *
 * No `Date.now()` anywhere: every instant below is a literal.
 */

import { describe, expect, it } from 'vitest';
import {
  BUSINESS_DAY_END_HOUR,
  BUSINESS_DAY_START_HOUR,
  BUSINESS_DAYS_PER_WEEK,
  addBusinessHours,
  businessHoursBetween,
  businessWindowFor,
  isWithinBusinessHours,
} from '@/engine/businessCalendar';

const NY = 'America/New_York';
const LA = 'America/Los_Angeles';
const KOLKATA = 'Asia/Kolkata';
const SYDNEY = 'Australia/Sydney';

describe('business calendar — the INTERPRETED window (CONTRACT.md D4)', () => {
  it('is 08:00-20:00 local, all seven days, no holiday exclusions', () => {
    expect(BUSINESS_DAY_START_HOUR).toBe(8);
    expect(BUSINESS_DAY_END_HOUR).toBe(20);
    expect(BUSINESS_DAYS_PER_WEEK).toBe(7);
  });

  it('resolves the local window as two instants, not a fixed offset', () => {
    // 2026-06-01 is EDT (UTC-4): 08:00 local = 12:00Z, 20:00 local = 00:00Z the next day.
    expect(businessWindowFor('2026-06-01T15:00:00.000Z', NY)).toEqual({
      opens_at: '2026-06-01T12:00:00.000Z',
      closes_at: '2026-06-02T00:00:00.000Z',
    });
    // 2026-01-05 is EST (UTC-5): 08:00 local = 13:00Z.
    expect(businessWindowFor('2026-01-05T15:00:00.000Z', NY)).toEqual({
      opens_at: '2026-01-05T13:00:00.000Z',
      closes_at: '2026-01-06T01:00:00.000Z',
    });
  });

  it('knows what is inside the window', () => {
    expect(isWithinBusinessHours('2026-06-01T12:00:00.000Z', NY)).toBe(true); // 08:00:00 local
    expect(isWithinBusinessHours('2026-06-01T11:59:59.999Z', NY)).toBe(false); // 07:59:59 local
    expect(isWithinBusinessHours('2026-06-01T23:59:59.999Z', NY)).toBe(true); // 19:59:59 local
    expect(isWithinBusinessHours('2026-06-02T00:00:00.000Z', NY)).toBe(false); // 20:00:00 local
  });
});

describe('addBusinessHours — accrual', () => {
  it('adds inside a single day', () => {
    // 09:00 EDT + 4 business hours = 13:00 EDT.
    expect(addBusinessHours('2026-06-01T13:00:00.000Z', 4, NY)).toBe('2026-06-01T17:00:00.000Z');
  });

  it('an overnight anchor begins accruing at 08:00 local, not at the anchor', () => {
    // Anchored 23:00 EDT on 2026-05-31. Nothing accrues overnight; the clock starts at 08:00 EDT
    // on 2026-06-01 (12:00Z) and the deadline is 12:00 EDT (16:00Z).
    expect(addBusinessHours('2026-06-01T03:00:00.000Z', 4, NY)).toBe('2026-06-01T16:00:00.000Z');
  });

  it('an anchor before 08:00 local is pulled forward to 08:00, not to the next day', () => {
    // 06:30 EDT -> starts at 08:00 EDT (12:00Z) -> +4h = 16:00Z.
    expect(addBusinessHours('2026-06-01T10:30:00.000Z', 4, NY)).toBe('2026-06-01T16:00:00.000Z');
  });

  it('distinguishes an anchor at 19:59:59 from an anchor at 20:00:00', () => {
    // 19:59:59 EDT still consumes its last second today, then 3:59:59 tomorrow.
    expect(addBusinessHours('2026-06-01T23:59:59.000Z', 4, NY)).toBe('2026-06-02T15:59:59.000Z');
    // 20:00:00 EDT accrues nothing today; the whole 4h lands tomorrow from 08:00.
    expect(addBusinessHours('2026-06-02T00:00:00.000Z', 4, NY)).toBe('2026-06-02T16:00:00.000Z');
  });

  it('splits across the 20:00 boundary', () => {
    // 18:00 EDT: 2h today, 2h tomorrow from 08:00 -> 10:00 EDT = 14:00Z.
    expect(addBusinessHours('2026-06-01T22:00:00.000Z', 4, NY)).toBe('2026-06-02T14:00:00.000Z');
  });

  it('spans several days at 12 business hours a day', () => {
    // 08:00 EDT + 30bh = 12 + 12 + 6 -> 14:00 EDT two days later.
    expect(addBusinessHours('2026-06-01T12:00:00.000Z', 30, NY)).toBe('2026-06-03T18:00:00.000Z');
  });

  it('returns the anchor itself for a zero-hour deadline', () => {
    expect(addBusinessHours('2026-06-01T03:00:00.000Z', 0, NY)).toBe('2026-06-01T03:00:00.000Z');
  });
});

describe('addBusinessHours — ALL SEVEN DAYS accrue (D4)', () => {
  it('a Saturday anchor accrues on Saturday', () => {
    // 2026-06-06 is a Saturday. 09:00 EDT + 4bh = 13:00 EDT the SAME day.
    expect(new Date('2026-06-06T13:00:00.000Z').getUTCDay()).toBe(6);
    expect(addBusinessHours('2026-06-06T13:00:00.000Z', 4, NY)).toBe('2026-06-06T17:00:00.000Z');
  });

  it('a Saturday-evening anchor rolls into SUNDAY, never into Monday', () => {
    // 19:00 EDT Saturday: 1h today, 3h Sunday from 08:00 -> 11:00 EDT Sunday = 15:00Z.
    expect(addBusinessHours('2026-06-06T23:00:00.000Z', 4, NY)).toBe('2026-06-07T15:00:00.000Z');
  });

  it('a Friday-evening anchor does not skip the weekend', () => {
    // 2026-06-05 is a Friday. 19:00 EDT: 1h Friday, 3h SATURDAY -> 11:00 EDT Saturday.
    expect(new Date('2026-06-05T23:00:00.000Z').getUTCDay()).toBe(5);
    expect(addBusinessHours('2026-06-05T23:00:00.000Z', 4, NY)).toBe('2026-06-06T15:00:00.000Z');
  });

  it('accrues 12 business hours on every one of seven consecutive days', () => {
    const days = [
      '2026-06-01T12:00:00.000Z',
      '2026-06-02T12:00:00.000Z',
      '2026-06-03T12:00:00.000Z',
      '2026-06-04T12:00:00.000Z',
      '2026-06-05T12:00:00.000Z',
      '2026-06-06T12:00:00.000Z',
      '2026-06-07T12:00:00.000Z',
    ];
    for (const day of days) {
      const window = businessWindowFor(day, NY);
      expect(businessHoursBetween(window.opens_at, window.closes_at, NY)).toBe(12);
    }
  });
});

describe('addBusinessHours — DST', () => {
  // US DST 2026: spring forward Sunday 2026-03-08 02:00, fall back Sunday 2026-11-01 02:00.
  it('is correct across spring-forward', () => {
    // Saturday 2026-03-07 18:00 EST (UTC-5) = 23:00Z. 2h accrue to 20:00 EST (2026-03-08T01:00Z).
    // Sunday 2026-03-08 08:00 is EDT (UTC-4) = 12:00Z; +2h = 14:00Z.
    // A fixed -05:00 offset would wrongly give 15:00Z.
    expect(addBusinessHours('2026-03-07T23:00:00.000Z', 4, NY)).toBe('2026-03-08T14:00:00.000Z');
  });

  it('still yields a 12-hour window on the spring-forward day (the jump is at 02:00)', () => {
    const window = businessWindowFor('2026-03-08T15:00:00.000Z', NY);
    expect(window).toEqual({
      opens_at: '2026-03-08T12:00:00.000Z',
      closes_at: '2026-03-09T00:00:00.000Z',
    });
    expect(businessHoursBetween(window.opens_at, window.closes_at, NY)).toBe(12);
  });

  it('is correct across fall-back', () => {
    // Saturday 2026-10-31 18:00 EDT (UTC-4) = 22:00Z. 2h accrue to 20:00 EDT (2026-11-01T00:00Z).
    // Sunday 2026-11-01 08:00 is EST (UTC-5) = 13:00Z; +2h = 15:00Z.
    // A fixed -04:00 offset would wrongly give 14:00Z.
    expect(addBusinessHours('2026-10-31T22:00:00.000Z', 4, NY)).toBe('2026-11-01T15:00:00.000Z');
  });

  it('still yields a 12-hour window on the fall-back day', () => {
    const window = businessWindowFor('2026-11-01T16:00:00.000Z', NY);
    expect(window).toEqual({
      opens_at: '2026-11-01T13:00:00.000Z',
      closes_at: '2026-11-02T01:00:00.000Z',
    });
    expect(businessHoursBetween(window.opens_at, window.closes_at, NY)).toBe(12);
  });

  it('handles a southern-hemisphere zone whose DST runs the other way', () => {
    // Sydney is UTC+11 (AEDT) in January. 08:00 local on 2026-01-15 = 2026-01-14T21:00Z.
    expect(businessWindowFor('2026-01-15T02:00:00.000Z', SYDNEY).opens_at).toBe(
      '2026-01-14T21:00:00.000Z',
    );
    // In July it is UTC+10 (AEST): 08:00 local on 2026-07-15 = 2026-07-14T22:00Z.
    expect(businessWindowFor('2026-07-15T02:00:00.000Z', SYDNEY).opens_at).toBe(
      '2026-07-14T22:00:00.000Z',
    );
  });
});

describe('addBusinessHours — zone divergence', () => {
  it('the ACCOUNT zone, not the project zone, decides the deadline', () => {
    // 2026-06-01T14:00Z is 10:00 EDT in New York but 07:00 PDT in Los Angeles.
    // New York: already inside the window -> 14:00 EDT = 18:00Z.
    expect(addBusinessHours('2026-06-01T14:00:00.000Z', 4, NY)).toBe('2026-06-01T18:00:00.000Z');
    // Los Angeles: before 08:00 -> starts at 08:00 PDT (15:00Z) -> 12:00 PDT = 19:00Z.
    expect(addBusinessHours('2026-06-01T14:00:00.000Z', 4, LA)).toBe('2026-06-01T19:00:00.000Z');
  });

  it('handles a half-hour offset zone', () => {
    // 2026-06-01T02:00Z is 07:30 IST -> starts at 08:00 IST (02:30Z) -> +4h = 06:30Z.
    expect(addBusinessHours('2026-06-01T02:00:00.000Z', 4, KOLKATA)).toBe(
      '2026-06-01T06:30:00.000Z',
    );
  });
});

describe('businessHoursBetween', () => {
  it('measures a within-day span', () => {
    expect(businessHoursBetween('2026-06-01T13:00:00.000Z', '2026-06-01T17:00:00.000Z', NY)).toBe(4);
  });

  it('ignores time outside the window', () => {
    // 19:00 EDT to 09:00 EDT next day = 1h + 1h.
    expect(businessHoursBetween('2026-06-01T23:00:00.000Z', '2026-06-02T13:00:00.000Z', NY)).toBe(2);
  });

  it('is zero when the whole span is outside the window', () => {
    // 21:00 EDT to 23:00 EDT.
    expect(businessHoursBetween('2026-06-02T01:00:00.000Z', '2026-06-02T03:00:00.000Z', NY)).toBe(0);
  });

  it('is zero, never negative, when `to` precedes `from`', () => {
    expect(businessHoursBetween('2026-06-01T17:00:00.000Z', '2026-06-01T13:00:00.000Z', NY)).toBe(0);
  });

  it('round-trips against addBusinessHours', () => {
    const from = '2026-06-01T22:30:00.000Z';
    const to = addBusinessHours(from, 7.5, NY);
    expect(businessHoursBetween(from, to, NY)).toBeCloseTo(7.5, 9);
  });

  it('round-trips across the spring-forward boundary', () => {
    const from = '2026-03-07T23:00:00.000Z';
    const to = addBusinessHours(from, 4, NY);
    expect(businessHoursBetween(from, to, NY)).toBeCloseTo(4, 9);
  });

  it('round-trips across the fall-back boundary', () => {
    const from = '2026-10-31T22:00:00.000Z';
    const to = addBusinessHours(from, 4, NY);
    expect(businessHoursBetween(from, to, NY)).toBeCloseTo(4, 9);
  });
});

describe('the four-business-hour boundary at second resolution', () => {
  // The Thumbtack Numbers anchor is the CUSTOMER'S REQUEST. Requested 2026-06-01 08:30 EDT
  // (12:30Z); the deadline is 12:30 EDT = 16:30Z.
  const requestAt = '2026-06-01T12:30:00.000Z';
  const deadline = addBusinessHours(requestAt, 4, NY);

  it('lands on 16:30:00Z', () => {
    expect(deadline).toBe('2026-06-01T16:30:00.000Z');
  });

  it('3:59:59 after the request is inside', () => {
    expect(Date.parse('2026-06-01T16:29:59.000Z') <= Date.parse(deadline)).toBe(true);
  });

  it('exactly 4:00:00 after the request is inside — the boundary is INCLUSIVE', () => {
    expect(Date.parse('2026-06-01T16:30:00.000Z') <= Date.parse(deadline)).toBe(true);
  });

  it('4:00:01 after the request is outside', () => {
    expect(Date.parse('2026-06-01T16:30:01.000Z') <= Date.parse(deadline)).toBe(false);
  });

  it('a delivery half an hour after the request would give a DIFFERENT deadline', () => {
    // Kept here as the arithmetic witness for the anchor correction: the two anchors are not
    // interchangeable, so which one the policy uses is observable, not cosmetic.
    expect(addBusinessHours('2026-06-01T13:00:00.000Z', 4, NY)).toBe('2026-06-01T17:00:00.000Z');
    expect(addBusinessHours('2026-06-01T13:00:00.000Z', 4, NY)).not.toBe(deadline);
  });
});

describe('purity', () => {
  it('is deterministic — the same arguments always give the same instant', () => {
    const a = addBusinessHours('2026-03-07T23:00:00.000Z', 4, NY);
    const b = addBusinessHours('2026-03-07T23:00:00.000Z', 4, NY);
    expect(a).toBe(b);
  });

  it('rejects an unparseable instant rather than producing NaN', () => {
    expect(() => addBusinessHours('not-an-instant', 4, NY)).toThrow(RangeError);
  });

  it('rejects a missing zone rather than silently using the host zone', () => {
    expect(() => addBusinessHours('2026-06-01T13:00:00.000Z', 4, '')).toThrow(RangeError);
  });
});
