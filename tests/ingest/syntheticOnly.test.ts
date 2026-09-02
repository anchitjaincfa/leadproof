/**
 * CI SUITE: synthetic-only (CONTRACT.md §0.3)
 *
 * The allowlist is the gate, and it runs BEFORE structural validation so that a row carrying real
 * personal data is always reported as NON_SYNTHETIC_INPUT rather than as a shape complaint.
 * It is checked recursively — raw payloads, nested funding entries, addresses and external ids.
 */

import { describe, expect, it } from 'vitest';
import { ingest } from '@/engine/ingest';
import { chargeRow, contactEventRow, leadRow, persona, request } from './fixtures';

describe('synthetic-only enforcement at ingest', () => {
  it('rejects a real-looking phone number', () => {
    const result = ingest('charges', request([chargeRow({ customer_phone_e164: '+12125550101' })]));
    expect(result.rejected[0].error_code).toBe('NON_SYNTHETIC_INPUT');
  });

  it('rejects a real-looking display name', () => {
    const result = ingest('charges', request([chargeRow({ customer_display_name: 'Maria Delgado' })]));
    expect(result.rejected[0].error_code).toBe('NON_SYNTHETIC_INPUT');
  });

  it('rejects a real-looking street address on a lead', () => {
    const result = ingest(
      'leads',
      request([leadRow({ project_street_address: '221B Baker Street London' })]),
    );
    expect(result.rejected[0].error_code).toBe('NON_SYNTHETIC_INPUT');
    expect(result.rejected[0].error_path).toBe('$.project_street_address');
  });

  it('reaches inside a nested funding entry', () => {
    const result = ingest(
      'charges',
      request([
        chargeRow({
          funding: [
            {
              funding_kind: 'CARD',
              amount_minor: 9500,
              currency: 'USD',
              created_at: '2026-08-20T15:00:00.000Z',
            },
          ],
        }),
        chargeRow({
          external_fee_id: 'ANGI-FEE-S02',
          funding: [
            {
              funding_kind: 'visa ending 4242',
              amount_minor: 9500,
              currency: 'USD',
              created_at: '2026-08-20T15:00:00.000Z',
            },
          ],
        }),
      ]),
    );
    expect(result.accepted).toHaveLength(1);
    expect(result.rejected[0].error_code).toBe('NON_SYNTHETIC_INPUT');
    expect(result.rejected[0].error_path).toBe('$.funding[0].funding_kind');
  });

  it('rejects an unknown persona id that slips past the structural allowlist', () => {
    // "P99" matches the enum-shaped structural pattern, so the allowlist lets it through. The
    // registry lookup is the second gate, and it is the reason manual entry is select-only.
    const result = ingest('leads', request([leadRow({ customer_persona_id: 'P99' })]));
    expect(result.rejected[0].error_code).toBe('INVALID_REFERENCE');
    expect(result.rejected[0].error_path).toBe('$.customer_persona_id');
  });

  it('rejects a registry persona paired with another persona name', () => {
    const result = ingest(
      'leads',
      request([leadRow({ customer_display_name: persona('P05').display_name })]),
    );
    expect(result.rejected[0].error_code).toBe('INVALID_REFERENCE');
    expect(result.rejected[0].error_path).toBe('$.customer_display_name');
  });

  it('rejects free text smuggled through a contact event source locator', () => {
    const result = ingest(
      'contact_events',
      request([contactEventRow({ source_locator: 'call notes: he said his name was Dave' })]),
    );
    expect(result.rejected[0].error_code).toBe('NON_SYNTHETIC_INPUT');
  });

  it('accepts a fully registry-sourced row', () => {
    const result = ingest('leads', request([leadRow()]));
    expect(result.rejected).toHaveLength(0);
    expect(result.accepted[0].normalized_payload.identity.persona_id).toBe('P01');
  });
});
