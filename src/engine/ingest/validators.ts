/**
 * LEADPROOF — HAND-WRITTEN FIELD VALIDATORS
 *
 * OWNER: Agent 5.
 *
 * There is NO validation dependency (the lockfile is frozen and only Agent 1 may touch
 * package.json), so this is a small zod-shaped combinator set written by hand.
 *
 * STRICTNESS IS THE POINT. There is exactly one canonical import format per artifact kind:
 *   - every canonical field must be PRESENT (a nullable field must be present and explicitly null)
 *   - a field outside the canonical format is a REJECT, not a silently-ignored column
 *   - there is NO column-mapping wizard, NO fuzzy header matching, NO raw-email parsing
 * A marketplace export that does not match is rejected with a code, and a human fixes the export.
 */

import { PERSONAS, type Persona } from '@/contracts/personas';
import type { Currency, Instant } from '@/contracts/evaluation';
import { IngestRowError } from './errors';
import { isExternalId, isInternalId } from './ids';

/** Millisecond-precision UTC only. `2026-09-02T12:00:00Z` is rejected: canonical means canonical. */
const INSTANT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export const MAX_MINOR = 100_000_000;

export function asRecord(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new IngestRowError('ROW_NOT_AN_OBJECT', path);
  }
  return value as Record<string, unknown>;
}

/** Enforces the canonical field set exactly: no extras, no omissions. */
export function assertCanonicalFields(
  rec: Record<string, unknown>,
  allowed: readonly string[],
  path: string,
): void {
  for (const key of Object.keys(rec)) {
    if (!allowed.includes(key)) throw new IngestRowError('UNEXPECTED_FIELD', `${path}.${key}`);
  }
  for (const key of allowed) {
    if (!(key in rec)) throw new IngestRowError('MISSING_REQUIRED_FIELD', `${path}.${key}`);
  }
}

function present(rec: Record<string, unknown>, key: string, path: string): unknown {
  const value = rec[key];
  if (value === undefined) throw new IngestRowError('MISSING_REQUIRED_FIELD', `${path}.${key}`);
  return value;
}

export function reqString(rec: Record<string, unknown>, key: string, path: string): string {
  const value = present(rec, key, path);
  if (typeof value !== 'string' || value.length === 0) {
    throw new IngestRowError('INVALID_TYPE', `${path}.${key}`);
  }
  return value;
}

export function optString(rec: Record<string, unknown>, key: string, path: string): string | null {
  const value = present(rec, key, path);
  if (value === null) return null;
  if (typeof value !== 'string' || value.length === 0) {
    throw new IngestRowError('INVALID_TYPE', `${path}.${key}`);
  }
  return value;
}

export function reqInstant(rec: Record<string, unknown>, key: string, path: string): Instant {
  const value = reqString(rec, key, path);
  if (!INSTANT_RE.test(value) || Number.isNaN(Date.parse(value))) {
    throw new IngestRowError('INVALID_INSTANT', `${path}.${key}`);
  }
  return value;
}

export function optInstant(rec: Record<string, unknown>, key: string, path: string): Instant | null {
  const value = optString(rec, key, path);
  if (value === null) return null;
  if (!INSTANT_RE.test(value) || Number.isNaN(Date.parse(value))) {
    throw new IngestRowError('INVALID_INSTANT', `${path}.${key}`);
  }
  return value;
}

export function reqInteger(
  rec: Record<string, unknown>,
  key: string,
  path: string,
  min: number,
  max: number,
): number {
  const value = present(rec, key, path);
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new IngestRowError('INVALID_INTEGER', `${path}.${key}`);
  }
  if (value < min || value > max) throw new IngestRowError('INVALID_INTEGER', `${path}.${key}`);
  return value;
}

/** Money is integer minor units. Never a float, never a string, never negative. */
export function reqMinor(
  rec: Record<string, unknown>,
  key: string,
  path: string,
  min: number,
): number {
  const value = present(rec, key, path);
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new IngestRowError('INVALID_MONEY', `${path}.${key}`);
  }
  if (value < min || value > MAX_MINOR) throw new IngestRowError('INVALID_MONEY', `${path}.${key}`);
  return value;
}

export function reqCurrency(rec: Record<string, unknown>, key: string, path: string): Currency {
  const value = reqString(rec, key, path);
  if (value !== 'USD') throw new IngestRowError('INVALID_MONEY', `${path}.${key}`);
  return value;
}

export function reqBoolean(rec: Record<string, unknown>, key: string, path: string): boolean {
  const value = present(rec, key, path);
  if (typeof value !== 'boolean') throw new IngestRowError('INVALID_TYPE', `${path}.${key}`);
  return value;
}

export function optBoolean(
  rec: Record<string, unknown>,
  key: string,
  path: string,
): boolean | null {
  const value = present(rec, key, path);
  if (value === null) return null;
  if (typeof value !== 'boolean') throw new IngestRowError('INVALID_TYPE', `${path}.${key}`);
  return value;
}

export function reqEnum<T extends string>(
  rec: Record<string, unknown>,
  key: string,
  path: string,
  values: readonly T[],
): T {
  const value = reqString(rec, key, path);
  const hit = values.find((candidate) => candidate === value);
  if (hit === undefined) throw new IngestRowError('INVALID_ENUM_VALUE', `${path}.${key}`);
  return hit;
}

export function optEnum<T extends string>(
  rec: Record<string, unknown>,
  key: string,
  path: string,
  values: readonly T[],
): T | null {
  const value = optString(rec, key, path);
  if (value === null) return null;
  const hit = values.find((candidate) => candidate === value);
  if (hit === undefined) throw new IngestRowError('INVALID_ENUM_VALUE', `${path}.${key}`);
  return hit;
}

export function reqArray(
  rec: Record<string, unknown>,
  key: string,
  path: string,
): readonly unknown[] {
  const value = present(rec, key, path);
  if (!Array.isArray(value)) throw new IngestRowError('INVALID_TYPE', `${path}.${key}`);
  return value;
}

export function reqStringArray(
  rec: Record<string, unknown>,
  key: string,
  path: string,
  minLength: number,
): readonly string[] {
  const arr = reqArray(rec, key, path);
  if (arr.length < minLength) throw new IngestRowError('INVALID_TYPE', `${path}.${key}`);
  return arr.map((item, index) => {
    if (typeof item !== 'string' || item.length === 0) {
      throw new IngestRowError('INVALID_TYPE', `${path}.${key}[${index}]`);
    }
    return item;
  });
}

export function reqExternalId(rec: Record<string, unknown>, key: string, path: string): string {
  const value = reqString(rec, key, path);
  if (!isExternalId(value)) throw new IngestRowError('INVALID_EXTERNAL_ID', `${path}.${key}`);
  return value;
}

export function optExternalId(
  rec: Record<string, unknown>,
  key: string,
  path: string,
): string | null {
  const value = optString(rec, key, path);
  if (value === null) return null;
  if (!isExternalId(value)) throw new IngestRowError('INVALID_EXTERNAL_ID', `${path}.${key}`);
  return value;
}

/** Artifact / storage locators are internal ids so the allowlist can vet them. */
export function optInternalId(
  rec: Record<string, unknown>,
  key: string,
  path: string,
): string | null {
  const value = optString(rec, key, path);
  if (value === null) return null;
  if (!isInternalId(value)) throw new IngestRowError('INVALID_REFERENCE', `${path}.${key}`);
  return value;
}

export function reqInternalId(rec: Record<string, unknown>, key: string, path: string): string {
  const value = reqString(rec, key, path);
  if (!isInternalId(value)) throw new IngestRowError('INVALID_REFERENCE', `${path}.${key}`);
  return value;
}

/**
 * Manual entry is select-from-registry (CONTRACT.md §0.3). A persona id that is not a member of
 * the closed registry is an INVALID_REFERENCE — a structurally-valid but unknown person.
 */
export function reqPersona(rec: Record<string, unknown>, key: string, path: string): Persona {
  const value = reqString(rec, key, path);
  const persona = PERSONAS.find((candidate) => candidate.persona_id === value);
  if (persona === undefined) throw new IngestRowError('INVALID_REFERENCE', `${path}.${key}`);
  return persona;
}

export function reqMemberOf(
  rec: Record<string, unknown>,
  key: string,
  path: string,
  members: readonly string[],
): string {
  const value = reqString(rec, key, path);
  if (!members.includes(value)) throw new IngestRowError('INVALID_REFERENCE', `${path}.${key}`);
  return value;
}

export function assertOrdered(a: Instant, b: Instant, path: string): void {
  if (Date.parse(a) > Date.parse(b)) throw new IngestRowError('INCONSISTENT_ROW', path);
}

export function assertEquals(actual: string, expected: string, path: string): void {
  if (actual !== expected) throw new IngestRowError('INVALID_REFERENCE', path);
}
