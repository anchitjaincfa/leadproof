/**
 * LEADPROOF — CONTENT HASHING FOR IDEMPOTENT INGEST
 *
 * OWNER: Agent 5.
 *
 * Re-importing the same export must be a no-op. Every row is content-hashed with a stable JSON
 * stringify (recursively key-sorted, so key order in the source file cannot change the hash)
 * plus sha256 from node:crypto. The batch runner skips any row whose hash it has already seen.
 *
 * Pure. No Date.now(). No dependencies beyond node:crypto.
 */

import { createHash } from 'node:crypto';

/**
 * Deterministic JSON serialization: object keys sorted by code unit, `undefined` dropped from
 * objects and rendered as `null` inside arrays. Non-finite numbers are a programming error.
 */
export function stableStringify(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('STABLE_STRINGIFY_NON_FINITE_NUMBER');
    return JSON.stringify(value);
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
  }
  throw new Error('STABLE_STRINGIFY_UNSUPPORTED_VALUE');
}

export function sha256Hex(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

/**
 * The row identity used for idempotency. The ingest kind is part of the preimage so that two
 * structurally identical rows imported as different artifact kinds do not collide.
 */
export function rowContentHash(ingest_kind: string, raw_payload: unknown): string {
  return sha256Hex(`${ingest_kind}\n${stableStringify(raw_payload)}`);
}
