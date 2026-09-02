/**
 * CONTRACT.md §0.3 — SYNTHETIC-ONLY ENFORCEMENT IS AN ALLOWLIST, NOT A DENYLIST.
 *
 * The claim being tested is strong: the system PHYSICALLY CANNOT accept real personal data.
 * A denylist over phone/email/name would pass a weaker test and still leak, because raw payloads,
 * addresses and external ids all carry PII. So this suite proves two things:
 *
 *   1. Real-looking data is REJECTED even when it is well-formed — a valid E.164 phone, a valid
 *      email, a plausible street address, a plausible external id. Including a phone that is
 *      inside the +1 555 01xx fictional range but is NOT a registry member: shape is not enough.
 *   2. Every registry member and every structural form is ACCEPTED, so the product remains usable.
 */

import { describe, expect, it } from 'vitest';

import {
  ALL_KNOWN_ZIPS,
  DEMO_TENANT,
  ENABLED_SERVICE_TASKS,
  ENABLED_ZIPS,
  MARKETPLACE_ACCOUNTS,
  NonSyntheticInputError,
  PERSONAS,
  SERVICE_TASKS,
  TAXONOMY_VERSION,
  assertSynthetic,
  isSynthetic,
} from '@/contracts/personas';

describe('assertSynthetic REJECTS real-looking PII', () => {
  it('rejects a real-format phone number outside the fictional registry', () => {
    expect(() => assertSynthetic({ phone_e164: '+14155551234' })).toThrow(NonSyntheticInputError);
    expect(isSynthetic({ phone_e164: '+14155551234' })).toBe(false);
  });

  it('rejects a 555-01xx-SHAPED phone that is not a registry member — allowlist, not pattern', () => {
    // This is the whole point: it looks exactly like our fictional range and is still refused,
    // because membership is by identity, not by shape.
    expect(() => assertSynthetic({ phone_e164: '+15550100199' })).toThrow(NonSyntheticInputError);
    expect(() => assertSynthetic({ phone_e164: '+15550100999' })).toThrow(NonSyntheticInputError);
  });

  it('rejects an @gmail.com address', () => {
    expect(() => assertSynthetic({ email: 'dana.w@gmail.com' })).toThrow(NonSyntheticInputError);
    expect(() => assertSynthetic({ email: 'j.smith@outlook.com' })).toThrow(NonSyntheticInputError);
  });

  it('rejects an @example.com address that is not a registry member', () => {
    expect(() => assertSynthetic({ email: 'someone.else@example.com' })).toThrow(NonSyntheticInputError);
  });

  it('rejects an arbitrary street address', () => {
    expect(() => assertSynthetic({ street_address: '1600 Pennsylvania Avenue NW' })).toThrow(
      NonSyntheticInputError,
    );
    expect(() => assertSynthetic({ street_address: '742 Evergreen Terrace' })).toThrow(
      NonSyntheticInputError,
    );
  });

  it('rejects an arbitrary external id', () => {
    expect(() => assertSynthetic({ external_lead_id: 'sf-9932-jsmith' })).toThrow(NonSyntheticInputError);
    expect(() => assertSynthetic({ external_fee_id: 'inv/2026/09/8841' })).toThrow(NonSyntheticInputError);
  });

  it('rejects a real-looking person name', () => {
    expect(() => assertSynthetic({ display_name: 'John Smith' })).toThrow(NonSyntheticInputError);
  });

  it('rejects PII buried in a raw_payload, at any depth', () => {
    const payload = {
      batch_id: '00000000-0000-4000-8000-000000000002',
      rows: [
        { row_number: 1, raw_payload: { customer_phone: PERSONAS[0]!.phone_e164 } },
        { row_number: 2, raw_payload: { customer_phone: '+14155551234' } },
      ],
    };
    expect(() => assertSynthetic(payload)).toThrow(NonSyntheticInputError);
  });

  it('names the exact path of the offending value so ingest can fail ONE row', () => {
    const payload = { rows: [{ ok: 'PASS' }, { customer_email: 'real.person@gmail.com' }] };
    try {
      assertSynthetic(payload);
      throw new Error('expected assertSynthetic to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(NonSyntheticInputError);
      const e = error as NonSyntheticInputError;
      expect(e.path).toBe('$.rows[1].customer_email');
      expect(e.value).toBe('real.person@gmail.com');
      expect(e.message).toContain('NON_SYNTHETIC_INPUT');
    }
  });

  it('rejects PII hiding in an object KEY, not just in a value', () => {
    expect(() => assertSynthetic({ 'john.smith@gmail.com': 1 })).toThrow(NonSyntheticInputError);
  });

  it('rejects a free-text operator note — there is no free text anywhere in the product', () => {
    expect(() => assertSynthetic({ note: 'called the homeowner, said wrong number' })).toThrow(
      NonSyntheticInputError,
    );
  });
});

describe('assertSynthetic ACCEPTS every registry member', () => {
  it('accepts every field of every persona', () => {
    for (const persona of PERSONAS) {
      expect(() => assertSynthetic(persona)).not.toThrow();
      expect(isSynthetic(persona.phone_e164)).toBe(true);
      expect(isSynthetic(persona.email)).toBe(true);
      expect(isSynthetic(persona.street_address)).toBe(true);
      expect(isSynthetic(persona.display_name)).toBe(true);
      expect(isSynthetic(persona.city)).toBe(true);
    }
  });

  it('accepts the whole persona registry as one payload', () => {
    expect(() => assertSynthetic(PERSONAS)).not.toThrow();
  });

  it('accepts every known ZIP', () => {
    for (const zip of ALL_KNOWN_ZIPS) expect(isSynthetic(zip)).toBe(true);
    for (const zip of ENABLED_ZIPS) expect(isSynthetic(zip)).toBe(true);
  });

  it('accepts every service task id and the taxonomy version', () => {
    for (const task of Object.values(SERVICE_TASKS)) expect(isSynthetic(task)).toBe(true);
    for (const task of ENABLED_SERVICE_TASKS) expect(isSynthetic(task)).toBe(true);
    expect(isSynthetic(TAXONOMY_VERSION)).toBe(true);
  });

  it('accepts the demo tenant and both marketplace accounts', () => {
    expect(() => assertSynthetic(DEMO_TENANT)).not.toThrow();
    expect(() => assertSynthetic(MARKETPLACE_ACCOUNTS)).not.toThrow();
  });
});

describe('assertSynthetic ACCEPTS every structural form', () => {
  const allowed: readonly string[] = [
    '',
    '2026-09-02T12:00:00.000Z',
    '2026-09-02T12:00:00Z',
    '2026-09-02',
    'LEAD_DELIVERED_AT',
    'SUPPORTED',
    'TT_NUMBERS_UNRESPONSIVE',
    '00000000-0000-4000-8000-000000000001',
    'a'.repeat(64),
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    '8000',
    '-42',
    '12.5',
    'USD',
    'TT-FEE-000001',
    'TT-LEAD-000001',
    'TT-PROJ-000001',
    'ANGI-CASE-0001',
    'ANGI-SIM-88120',
    'acct-tt-0001',
    'fee-tt-0001',
    'lead-tt-0001',
    'proj-tt-0001',
    'case-tt-0001',
    'run-0123456789abcdef',
    'fact-tt-0001',
    'art-tt-0001',
    'txn-tt-0001',
    'alloc-tt-0001',
    'evt-tt-0001',
    'svc.roof.repair',
    'America/New_York',
    'https://help.thumbtack.com/article/lead-refunds',
  ];

  it('accepts each one', () => {
    for (const value of allowed) {
      expect(isSynthetic(value), `expected "${value}" to be accepted`).toBe(true);
    }
  });

  it('accepts numbers, booleans, nulls and undefined without inspecting them', () => {
    expect(() => assertSynthetic({ amount_minor: 8000, simulated: true, lead_id: null })).not.toThrow();
    expect(() => assertSynthetic(undefined)).not.toThrow();
    expect(() => assertSynthetic(12345)).not.toThrow();
  });

  it('accepts snake_case object keys', () => {
    expect(() => assertSynthetic({ customer_project_id: 'proj-tt-0001', row_number: 3 })).not.toThrow();
  });

  it('accepts a realistic nested ingest payload built only from registry + structural values', () => {
    const persona = PERSONAS[0]!;
    const payload = {
      tenant_id: DEMO_TENANT.tenant_id,
      marketplace_account_id: MARKETPLACE_ACCOUNTS.THUMBTACK.marketplace_account_id,
      rows: [
        {
          row_number: 1,
          status: 'COMMITTED',
          raw_payload: {
            external_fee_id: 'TT-FEE-000001',
            external_lead_id: 'TT-LEAD-000001',
            customer_name: persona.display_name,
            customer_phone: persona.phone_e164,
            customer_email: persona.email,
            street_address: persona.street_address,
            zip: persona.zip,
            service_task: SERVICE_TASKS.ROOF_REPAIR,
            fee_incurred_at: '2026-09-01T12:00:00.000Z',
            amount_minor: 8000,
            currency: 'USD',
          },
        },
      ],
    };
    expect(() => assertSynthetic(payload)).not.toThrow();
    expect(isSynthetic(payload)).toBe(true);
  });
});
