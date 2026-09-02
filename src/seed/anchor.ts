/**
 * LEADPROOF — SEED CLOCK ANCHOR
 *
 * OWNER: Agent 5 (`src/seed/**`).
 *
 * Every seed instant is RELATIVE to the anchor, so the demo never silently expires: filing
 * windows, the 72-hour rule and the 45-day duplicate interval all stay where they were authored.
 *
 * `SEED_ANCHOR` itself belongs to Agent 1 and lives in `src/engine/clock.ts`. It is re-exported
 * here so the seed has one import surface and there is exactly one literal in the codebase.
 */

import type { Instant } from '@/contracts/evaluation';
import { SEED_ANCHOR, addHours, diffMs, HOUR_MS } from '@/engine/clock';

export { SEED_ANCHOR };

/** Hours relative to the anchor. Negative is the past. Always millisecond-precision UTC. */
export function atHours(hours: number): Instant {
  return addHours(SEED_ANCHOR, hours);
}

export function atDays(days: number): Instant {
  return atHours(days * 24);
}

export function hoursBetween(from: Instant, to: Instant): number {
  return diffMs(to, from) / HOUR_MS;
}

/** The six-week window the dataset is authored around. */
export const SEED_WINDOW_START = atDays(-42);
export const SEED_WINDOW_END = SEED_ANCHOR;
