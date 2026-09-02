/**
 * LEADPROOF — CANONICAL SERIALISATION
 *
 * OWNER: Agent 7.
 *
 * A stable, key-sorted rendering of a payload. The server hashes this into
 * `draft_version.payload_hash` and `submission_attempt.payload_hash`, so two runs producing the
 * same draft produce the same hash and an immutable attempt can be proven unchanged.
 */

export function canonicalize(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new RangeError('non-finite number in canonical payload');
    return JSON.stringify(value);
  }
  if (typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'undefined') return 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => typeof v !== 'undefined')
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalize(v)}`).join(',')}}`;
  }
  throw new TypeError(`unsupported value in canonical payload: ${typeof value}`);
}
