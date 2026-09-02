/**
 * CONTRACT.md §0.5, §3 — the Angi policy pack is versioned DATA with a source capture.
 */

import { describe, expect, it } from 'vitest';
import { isSynthetic } from '@/contracts/personas';
import {
  ANGI_CREDIT_EXPIRY_MONTHS,
  ANGI_GROUND_RULES,
  ANGI_INELIGIBLE_RULES,
  ANGI_POLICY_PACK,
  ANGI_PREREQUISITE_RULES,
  ANGI_REMEDY,
  ANGI_RULE_SET,
  ANGI_RULE_SET_POLICY,
  addUtcMonths,
  angiPolicyStateForAnchor,
  angiRule,
} from '@/policy/angi';
import { DELIVERED_AT, MS_DAY, input, shift } from './support';

describe('capture provenance', () => {
  it('cites the first-party Angi help-centre article', () => {
    expect(ANGI_POLICY_PACK.source_url).toBe(
      'https://intercom.help/angi/en/articles/11403440-how-to-request-a-lead-credit',
    );
    expect(ANGI_POLICY_PACK.content_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(ANGI_POLICY_PACK.captured_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it('carries identifiers that survive the synthetic-only allowlist', () => {
    // These strings travel inside EvaluationRun, so they have to pass assertSynthetic().
    expect(isSynthetic(ANGI_POLICY_PACK.version_code)).toBe(true);
    expect(isSynthetic(ANGI_POLICY_PACK.policy_version_id)).toBe(true);
    expect(isSynthetic(ANGI_POLICY_PACK.source_url)).toBe(true);
    expect(isSynthetic(ANGI_POLICY_PACK.content_sha256)).toBe(true);
  });
});

describe('rule records', () => {
  it('classify every rule as SOURCED or INTERPRETED', () => {
    for (const rule of ANGI_POLICY_PACK.rules) {
      expect(['SOURCED', 'INTERPRETED']).toContain(rule.interpretation);
      if (rule.interpretation === 'SOURCED') expect(rule.source_excerpt.length).toBeGreaterThan(0);
      expect(rule.implementation_note.length).toBeGreaterThan(0);
    }
  });

  it('covers all four prerequisites and all six grounds', () => {
    expect(ANGI_PREREQUISITE_RULES.map((r) => r.rule_code)).toEqual([
      'ANGI_LEAD_AGE',
      'ANGI_CALL_WITHIN_24H',
      'ANGI_GOOD_STANDING',
      'ANGI_NOT_ANNUAL_SUBSCRIPTION',
    ]);
    expect(ANGI_GROUND_RULES.map((r) => r.rule_code)).toEqual([
      'ANGI_INVALID_CONTACT',
      'ANGI_WRONG_LOCATION',
      'ANGI_SERVICE_MISMATCH',
      'ANGI_DUPLICATE',
      'ANGI_PAUSED_LEADS',
      'ANGI_UNLISTED_EXCEPTION',
    ]);
  });

  it('records the five explicitly ineligible reasons Angi states outright', () => {
    expect(ANGI_INELIGIBLE_RULES.map((r) => r.rule_code)).toEqual([
      'CUSTOMER_UNRESPONSIVE',
      'HIRED_ANOTHER_PRO',
      'DECIDED_NOT_TO_PROCEED',
      'COMPARING_QUOTES',
      'LOST_THE_BID',
    ]);
  });

  it('quotes the 45-day requirement verbatim, boundary and all', () => {
    const rule = angiRule('ANGI_LEAD_AGE');
    expect(rule?.source_excerpt).toBe('The lead must be less than 45 days old.');
    expect(rule?.boundary_interpretation).toBe('SOURCED');
  });

  it('marks the 24h boundary inclusivity as OUR interpretation, not Angi’s', () => {
    expect(angiRule('ANGI_CALL_WITHIN_24H')?.boundary_interpretation).toBe('INTERPRETED');
  });
});

describe('remedy facts', () => {
  it('credits auto-apply to future lead charges and are not cash', () => {
    expect(ANGI_REMEDY.credit_application).toBe('AUTO_APPLIED_TO_FUTURE_LEAD_CHARGES');
  });

  it('expire six months from issue', () => {
    expect(ANGI_CREDIT_EXPIRY_MONTHS).toBe(6);
    expect(ANGI_REMEDY.credit_expiry_anchor).toBe('CREDIT_ISSUED_AT');
    expect(addUtcMonths('2026-08-31T12:00:00.000Z', ANGI_CREDIT_EXPIRY_MONTHS)).toBe(
      '2027-02-28T12:00:00.000Z',
    );
  });

  it('review takes five business days', () => {
    expect(ANGI_REMEDY.review_business_days).toBe(5);
  });
});

describe('policy applicability', () => {
  it('is CURRENT for an anchor inside the effective interval', () => {
    expect(angiPolicyStateForAnchor('2026-08-01T10:00:00.000Z')).toBe('CURRENT');
  });

  it('is UNSUPPORTED for an anchor before it, and for a missing anchor', () => {
    expect(angiPolicyStateForAnchor('2025-01-01T00:00:00.000Z')).toBe('UNSUPPORTED');
    expect(angiPolicyStateForAnchor(null)).toBe('UNSUPPORTED');
  });
});

describe('the exported rule set', () => {
  it('implements MarketplaceRuleSet verbatim', () => {
    expect(ANGI_RULE_SET.marketplace).toBe('ANGI');
    expect(typeof ANGI_RULE_SET.prerequisites).toBe('function');
    expect(typeof ANGI_RULE_SET.grounds).toBe('function');
    expect(typeof ANGI_RULE_SET.filingWindow).toBe('function');
    expect(ANGI_RULE_SET_POLICY.policy_version_code).toBe(ANGI_POLICY_PACK.version_code);
  });

  it('emits one draft per Angi ground_code, every time', () => {
    expect(ANGI_RULE_SET.grounds(input(), '2026-08-05T00:00:00.000Z')).toHaveLength(6);
    expect(ANGI_RULE_SET.prerequisites(input(), '2026-08-05T00:00:00.000Z')).toHaveLength(4);
  });

  it('applies Angi’s STRICT filing boundary through the interface', () => {
    const at45d = shift(DELIVERED_AT, 45 * MS_DAY);
    expect(ANGI_RULE_SET.filingWindow(input(), at45d).state).toBe('EXPIRED');
    expect(ANGI_RULE_SET.filingWindow(input(), shift(DELIVERED_AT, 45 * MS_DAY - 1)).state).toBe('OPEN');
  });
});
