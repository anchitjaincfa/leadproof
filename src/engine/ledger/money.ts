/**
 * LEADPROOF — MONEY (CONTRACT.md §5)
 *
 * OWNER: Agent 7.
 *
 * ALL money is integer minor units. There are NO floats anywhere, not even intermediate.
 * Every arithmetic helper re-asserts integrality so a float can never enter a total unnoticed.
 */

import type { Currency, Minor, Money } from '@/contracts/evaluation';

export const CURRENCY_SYMBOL: Readonly<Record<Currency, string>> = { USD: '$' };

export function zero(currency: Currency): Money {
  return { amount_minor: 0, currency };
}

export function assertMinor(value: number, label: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be an integer minor unit, got ${String(value)}`);
  }
}

export function assertNonNegativeMinor(value: number, label: string): void {
  assertMinor(value, label);
  if (value < 0) throw new RangeError(`${label} must not be negative, got ${String(value)}`);
}

export function assertPositiveMinor(value: number, label: string): void {
  assertMinor(value, label);
  if (value <= 0) throw new RangeError(`${label} must be positive, got ${String(value)}`);
}

export function addMinor(a: Minor, b: Minor): Minor {
  assertMinor(a, 'addend');
  assertMinor(b, 'addend');
  const sum = a + b;
  assertMinor(sum, 'sum');
  return sum;
}

export function subMinor(a: Minor, b: Minor): Minor {
  assertMinor(a, 'minuend');
  assertMinor(b, 'subtrahend');
  const diff = a - b;
  assertMinor(diff, 'difference');
  return diff;
}

export function sumMinor(values: readonly Minor[]): Minor {
  let total = 0;
  for (const v of values) total = addMinor(total, v);
  return total;
}

export function minMinor(a: Minor, b: Minor): Minor {
  assertMinor(a, 'a');
  assertMinor(b, 'b');
  return a < b ? a : b;
}

export function maxMinor(a: Minor, b: Minor): Minor {
  assertMinor(a, 'a');
  assertMinor(b, 'b');
  return a > b ? a : b;
}

export function clampNonNegative(value: Minor): Minor {
  assertMinor(value, 'value');
  return value < 0 ? 0 : value;
}

/**
 * Basis-point application in pure integer arithmetic, truncated toward zero (never rounds a
 * fee up against the customer). `amount` and `bps` are both integers; their product is exact
 * for every realistic amount, so no float ever appears.
 */
export function applyBps(amount: Minor, bps: number): Minor {
  assertNonNegativeMinor(amount, 'amount');
  if (!Number.isSafeInteger(bps) || bps < 0) {
    throw new RangeError(`bps must be a non-negative integer, got ${String(bps)}`);
  }
  const product = amount * bps;
  assertMinor(product, 'bps product');
  return Math.trunc(product / 10_000);
}

export function sameCurrency(a: Money, b: Money): boolean {
  return a.currency === b.currency;
}

export function assertSameCurrency(expected: Currency, actual: Currency, label: string): void {
  if (expected !== actual) {
    throw new RangeError(`${label} currency mismatch: expected ${expected}, got ${actual}`);
  }
}

export function money(amount_minor: Minor, currency: Currency): Money {
  assertMinor(amount_minor, 'amount_minor');
  return { amount_minor, currency };
}

/** Display only. Integer arithmetic; never `amount / 100`. */
export function formatMinor(amount_minor: Minor, currency: Currency): string {
  assertMinor(amount_minor, 'amount_minor');
  const negative = amount_minor < 0;
  const absolute = Math.abs(amount_minor);
  const whole = Math.trunc(absolute / 100);
  const cents = absolute % 100;
  const grouped = whole.toLocaleString('en-US', { useGrouping: true, maximumFractionDigits: 0 });
  return `${negative ? '-' : ''}${CURRENCY_SYMBOL[currency]}${grouped}.${String(cents).padStart(2, '0')}`;
}

export function formatMoney(value: Money): string {
  return formatMinor(value.amount_minor, value.currency);
}
