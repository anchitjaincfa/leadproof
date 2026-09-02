/**
 * LEADPROOF — SEED CLOCK ANCHOR
 *
 * OWNER: Agent 5 (`src/seed/**`).
 *
 * Every seed instant is RELATIVE to this anchor, so the demo never silently expires: filing
 * windows, the 72-hour rule and the 45-day duplicate interval all stay where they were authored.
 *
 * This literal MUST equal `SEED_ANCHOR` in `src/engine/clock.ts` (Agent 1). It is duplicated here
 * rather than imported so that `src/seed` compiles independently of the clock module's landing
 * order; `tests/match/seedInventory.test.ts` pins the literal.
 */

import type { Instant } from '@/contracts/evaluation';

export const SEED_ANCHOR: Instant = '2026-09-02T12:00:00.000Z';

const ANCHOR_MS = Date.parse(SEED_ANCHOR);
const HOUR_MS = 60 * 60 * 1000;

/** Hours relative to the anchor. Negative is the past. Always millisecond-precision UTC. */
export function atHours(hours: number): Instant {
  return new Date(ANCHOR_MS + Math.round(hours * HOUR_MS)).toISOString();
}

export function atDays(days: number): Instant {
  return atHours(days * 24);
}

export function hoursBetween(from: Instant, to: Instant): number {
  return (Date.parse(to) - Date.parse(from)) / HOUR_MS;
}

/** The six-week window the dataset is authored around. */
export const SEED_WINDOW_START = atDays(-42);
export const SEED_WINDOW_END = SEED_ANCHOR;
