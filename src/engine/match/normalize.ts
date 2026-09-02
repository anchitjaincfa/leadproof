/**
 * LEADPROOF — NORMALIZATION FOR MATCHING
 *
 * OWNER: Agent 5 (`src/engine/match/**`).
 *
 * These produce COMPARISON KEYS, not stored values. Nothing here ever writes back into a payload
 * that `assertSynthetic` validates: a normalized name is not a registry member, so persisting one
 * would trip the allowlist. Compare with them; store the registry value.
 *
 * Normalization is deterministic and total: every function either returns a canonical key or
 * `null`. There is no scoring, no distance metric and no fuzzy fallback anywhere in this file —
 * fuzzy matching is out of scope per CONTRACT.md §5.
 */

/** Trailing extension markers ("x123", "ext. 4") must go before digits are harvested. */
const EXTENSION_RE = /\s*(?:x|ext\.?|extension)\s*\d+\s*$/i;

/**
 * Phone -> E.164. NANP-aware: 10 digits gain +1, 11 digits starting with 1 gain a plus.
 * Anything else returns null rather than guessing a country.
 */
export function normalizePhoneE164(input: string | null | undefined): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim().replace(EXTENSION_RE, '');
  if (trimmed.length === 0) return null;
  const explicitCountryCode = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 0) return null;
  if (explicitCountryCode) {
    if (digits.length < 8 || digits.length > 15) return null;
    return `+${digits}`;
  }
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  return null;
}

/**
 * Name -> comparison key. Diacritics folded, punctuation dropped, whitespace collapsed, upper-cased.
 * "Dana W." and "dana  w" both become "DANA W". Nothing is transposed or reordered: two keys are
 * equal or they are not.
 */
export function normalizeName(input: string | null | undefined): string | null {
  if (typeof input !== 'string') return null;
  const folded = input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
  return folded.length === 0 ? null : folded;
}

/** ZIP -> 5-digit key. ZIP+4 is truncated; anything else is null. */
export function normalizeZip(input: string | null | undefined): string | null {
  if (typeof input !== 'string') return null;
  const match = /^(\d{5})(?:-\d{4})?$/.exec(input.trim());
  return match === null ? null : match[1];
}

const STREET_SUFFIX: Readonly<Record<string, string>> = {
  ST: 'STREET',
  STR: 'STREET',
  AVE: 'AVENUE',
  AV: 'AVENUE',
  RD: 'ROAD',
  DR: 'DRIVE',
  LN: 'LANE',
  CT: 'COURT',
  TER: 'TERRACE',
  TERR: 'TERRACE',
  PL: 'PLACE',
  BLVD: 'BOULEVARD',
  CIR: 'CIRCLE',
  HWY: 'HIGHWAY',
  PKWY: 'PARKWAY',
  SQ: 'SQUARE',
  TRL: 'TRAIL',
};

/**
 * Address -> comparison key. Punctuation dropped, whitespace collapsed, common street suffixes
 * expanded to a single spelling so "5 Longspur Rd" and "5 Longspur Road" compare equal.
 * Unit numbers are NOT stripped: 12A and 12B are different homes.
 */
export function normalizeAddress(input: string | null | undefined): string | null {
  if (typeof input !== 'string') return null;
  const words = input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
    .split(' ')
    .filter((word) => word.length > 0)
    .map((word) => STREET_SUFFIX[word] ?? word);
  return words.length === 0 ? null : words.join(' ');
}

/** External marketplace ids are compared case-insensitively after trimming. */
export function normalizeExternalId(input: string | null | undefined): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim().toUpperCase();
  return trimmed.length === 0 ? null : trimmed;
}

/** A whole-identity comparison key, used only to PROPOSE — never to auto-confirm. */
export interface IdentityKey {
  readonly phone_e164: string | null;
  readonly name: string | null;
  readonly zip: string | null;
  readonly address: string | null;
}

export function identityKey(parts: {
  readonly phone?: string | null;
  readonly name?: string | null;
  readonly zip?: string | null;
  readonly address?: string | null;
}): IdentityKey {
  return {
    phone_e164: normalizePhoneE164(parts.phone ?? null),
    name: normalizeName(parts.name ?? null),
    zip: normalizeZip(parts.zip ?? null),
    address: normalizeAddress(parts.address ?? null),
  };
}
