/**
 * LEADPROOF — INGEST ERROR CODES (CONTRACT.md §0.3, §5 `ingest_row`)
 *
 * OWNER: Agent 5 (ingest / matching).
 *
 * Per-row rejects are VISIBLE. A row never disappears: it is either accepted, rejected with a
 * reason code, or skipped as an already-imported duplicate. `ingest_row.error_code` is drawn
 * from this closed set so the UI never has to parse a message.
 */

export const INGEST_ERROR_CODE = [
  /** The row was not a JSON object. */
  'ROW_NOT_AN_OBJECT',
  /** A canonical field is absent. Canonical formats are STRICT: every field must be present. */
  'MISSING_REQUIRED_FIELD',
  /** A field that is not part of the canonical format was supplied. */
  'UNEXPECTED_FIELD',
  /** Present, but the wrong JSON type. */
  'INVALID_TYPE',
  /** Present and a string, but not a member of the frozen enum. */
  'INVALID_ENUM_VALUE',
  /** Not an ISO-8601 UTC instant with millisecond precision. */
  'INVALID_INSTANT',
  /** Not an integer, or outside the permitted range. */
  'INVALID_INTEGER',
  /** Money violated a currency or minor-unit rule. */
  'INVALID_MONEY',
  /** An external id that does not match the simulated-id grammar. */
  'INVALID_EXTERNAL_ID',
  /** A value that must name a member of the closed registry (persona, ZIP, service, taxonomy). */
  'INVALID_REFERENCE',
  /** Two fields of the same row contradict each other. */
  'INCONSISTENT_ROW',
  /** CONTRACT.md §5 invariant 4: funding allocations must sum to the fee amount. */
  'FUNDING_SUM_MISMATCH',
  /** CONTRACT.md §0.3 — the allowlist rejected a value. Row-level, batch still commits. */
  'NON_SYNTHETIC_INPUT',
  /** The identical row appeared earlier in this same batch. */
  'DUPLICATE_ROW_IN_BATCH',
  /** The identical row was committed by an earlier batch. Re-import is a no-op. */
  'ALREADY_IMPORTED',
] as const;

export type IngestErrorCode = (typeof INGEST_ERROR_CODE)[number];

/** Thrown inside a row validator; caught by the batch runner and turned into a RejectedRow. */
export class IngestRowError extends Error {
  public readonly error_code: IngestErrorCode;
  public readonly error_path: string;

  constructor(error_code: IngestErrorCode, error_path: string) {
    super(`${error_code} at ${error_path}`);
    this.name = 'IngestRowError';
    this.error_code = error_code;
    this.error_path = error_path;
  }
}
