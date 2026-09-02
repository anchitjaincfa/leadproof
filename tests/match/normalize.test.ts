/**
 * Normalization produces comparison keys, and is total: a canonical key or null, never a guess.
 */

import { describe, expect, it } from 'vitest';
import {
  normalizeAddress,
  normalizeExternalId,
  normalizeName,
  normalizePhoneE164,
  normalizeZip,
} from '@/engine/match';

describe('normalizePhoneE164', () => {
  it('canonicalizes NANP forms to E.164', () => {
    expect(normalizePhoneE164('+15550100101')).toBe('+15550100101');
    expect(normalizePhoneE164('(555) 010-0101')).toBe('+15550100101');
    expect(normalizePhoneE164('555.010.0101')).toBe('+15550100101');
    expect(normalizePhoneE164('1-555-010-0101')).toBe('+15550100101');
  });

  it('strips an extension before harvesting digits', () => {
    expect(normalizePhoneE164('555-010-0101 x12')).toBe('+15550100101');
    expect(normalizePhoneE164('555-010-0101 ext. 4')).toBe('+15550100101');
  });

  it('returns null rather than guessing', () => {
    expect(normalizePhoneE164('')).toBeNull();
    expect(normalizePhoneE164('call me')).toBeNull();
    expect(normalizePhoneE164('5550101')).toBeNull();
    expect(normalizePhoneE164(null)).toBeNull();
    expect(normalizePhoneE164(undefined)).toBeNull();
  });
});

describe('normalizeName', () => {
  it('folds case, punctuation and whitespace', () => {
    expect(normalizeName('Dana W.')).toBe('DANA W');
    expect(normalizeName('  dana   w ')).toBe('DANA W');
    expect(normalizeName('Dana W.')).toBe(normalizeName('dana w'));
  });

  it('folds diacritics', () => {
    expect(normalizeName('Renée C.')).toBe('RENEE C');
  });

  it('does not reorder or transpose', () => {
    expect(normalizeName('W. Dana')).not.toBe(normalizeName('Dana W.'));
  });

  it('returns null for nothing usable', () => {
    expect(normalizeName('   ')).toBeNull();
    expect(normalizeName(null)).toBeNull();
  });
});

describe('normalizeZip', () => {
  it('truncates ZIP+4 and rejects everything else', () => {
    expect(normalizeZip('43001')).toBe('43001');
    expect(normalizeZip(' 43001-4455 ')).toBe('43001');
    expect(normalizeZip('4300')).toBeNull();
    expect(normalizeZip('OH 43001')).toBeNull();
  });
});

describe('normalizeAddress', () => {
  it('expands common street suffixes to one spelling', () => {
    expect(normalizeAddress('5 Longspur Rd')).toBe('5 LONGSPUR ROAD');
    expect(normalizeAddress('5 Longspur Road')).toBe('5 LONGSPUR ROAD');
    expect(normalizeAddress('260 Quarrier St.')).toBe('260 QUARRIER STREET');
  });

  it('keeps unit numbers distinct', () => {
    expect(normalizeAddress('12A Foundry Walk')).not.toBe(normalizeAddress('12B Foundry Walk'));
  });

  it('returns null for nothing usable', () => {
    expect(normalizeAddress('  ')).toBeNull();
  });
});

describe('normalizeExternalId', () => {
  it('trims and upper-cases', () => {
    expect(normalizeExternalId(' angi-fee-a01 ')).toBe('ANGI-FEE-A01');
    expect(normalizeExternalId('')).toBeNull();
  });
});
