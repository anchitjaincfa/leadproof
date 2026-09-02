/**
 * LEADPROOF — DETERMINISTIC ID DERIVATION
 *
 * OWNER: Agent 5.
 *
 * Internal ids are DERIVED from external ids, never generated randomly. Two consequences:
 *   1. Re-importing the same export produces byte-identical internal ids (idempotency).
 *   2. Every id we mint satisfies the `assertSynthetic` structural allowlist in
 *      `@/contracts/personas` — `^(acct|lead|fee|proj|case|run|fact|art|txn|alloc|evt)-[a-z0-9-]+$`.
 *
 * Only the eleven prefixes above are legal. Nothing here may invent a twelfth.
 */

/** The prefixes permitted by the `assertSynthetic` structural allowlist. */
export const INTERNAL_ID_PREFIX = [
  'acct',
  'lead',
  'fee',
  'proj',
  'case',
  'run',
  'fact',
  'art',
  'txn',
  'alloc',
  'evt',
] as const;
export type InternalIdPrefix = (typeof INTERNAL_ID_PREFIX)[number];

/** Simulated marketplace external ids. Mirrors the allowlist regex in `@/contracts/personas`. */
const EXTERNAL_ID_RE = /^(ANGI|TT)-(SIM|FEE|LEAD|PROJ|TXN|CASE)-[A-Z0-9-]+$/;
const INTERNAL_ID_RE = /^(acct|lead|fee|proj|case|run|fact|art|txn|alloc|evt)-[a-z0-9-]+$/;

export function isExternalId(value: string): boolean {
  return EXTERNAL_ID_RE.test(value);
}

export function isInternalId(value: string): boolean {
  return INTERNAL_ID_RE.test(value);
}

/**
 * `ANGI-FEE-A01` -> `angi-a01`. The kind token is stripped because the internal prefix already
 * carries it, so `internalId('fee', 'ANGI-FEE-A01')` reads `fee-angi-a01`.
 */
export function externalIdSlug(external_id: string): string {
  return external_id
    .toLowerCase()
    .replace(/^(angi|tt)-(sim|fee|lead|proj|txn|case)-/, '$1-')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function internalId(prefix: InternalIdPrefix, external_id: string): string {
  return `${prefix}-${externalIdSlug(external_id)}`;
}

/** `alloc-angi-a01-1`, `alloc-angi-a01-2`, ... — stable within a fee, ordinal is 1-based. */
export function allocationId(external_fee_id: string, ordinal: number): string {
  return `${internalId('alloc', external_fee_id)}-${ordinal}`;
}

/** A settings/insight observation and its backing evidence fact share a slug, not an id. */
export function observationId(external_id: string): string {
  return `${internalId('fact', external_id)}-obs`;
}

export function factId(external_id: string): string {
  return internalId('fact', external_id);
}
