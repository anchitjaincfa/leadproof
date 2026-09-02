/**
 * Shared row builders for the ingest and match suites.
 *
 * Not a test file: `vitest.config.ts` only collects `tests/**\/*.test.ts`.
 * Every value comes from the closed registry in `@/contracts/personas`.
 */

import { MARKETPLACE_ACCOUNTS, PERSONAS, SERVICE_TASKS, TAXONOMY_VERSION, DEMO_TENANT } from '@/contracts/personas';
import type { Instant } from '@/contracts/evaluation';
import type { IngestBatchRequest } from '@/engine/ingest';

export const TENANT_ID = DEMO_TENANT.tenant_id;
export const ANGI_ACCOUNT_ID = MARKETPLACE_ACCOUNTS.ANGI.marketplace_account_id;
export const CLOCK: Instant = '2026-09-02T12:00:00.000Z';

export function persona(persona_id: string) {
  const found = PERSONAS.find((candidate) => candidate.persona_id === persona_id);
  if (found === undefined) throw new Error('TEST_UNKNOWN_PERSONA');
  return found;
}

export function chargeRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    external_fee_id: 'ANGI-FEE-X01',
    external_lead_id: 'ANGI-LEAD-X01',
    external_project_id: 'ANGI-PROJ-X01',
    fee_incurred_at: '2026-08-20T15:00:00.000Z',
    amount_minor: 9500,
    currency: 'USD',
    fee_status: 'CHARGED',
    customer_display_name: persona('P01').display_name,
    customer_phone_e164: persona('P01').phone_e164,
    funding: [
      {
        funding_kind: 'CARD',
        amount_minor: 9500,
        currency: 'USD',
        created_at: '2026-08-20T15:00:00.000Z',
      },
    ],
    ...overrides,
  };
}

export function leadRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const p = persona('P01');
  return {
    external_lead_id: 'ANGI-LEAD-X01',
    external_project_id: 'ANGI-PROJ-X01',
    source_type: 'AUTOMATIC_DELIVERY',
    lead_delivered_at: '2026-08-20T14:00:00.000Z',
    lead_accepted_at: null,
    has_marketplace_number: null,
    customer_request_submitted_at: '2026-08-20T13:00:00.000Z',
    project_timezone: MARKETPLACE_ACCOUNTS.ANGI.iana_timezone,
    customer_persona_id: p.persona_id,
    customer_display_name: p.display_name,
    customer_phone_e164: p.phone_e164,
    project_street_address: p.street_address,
    project_city: p.city,
    project_state: p.state,
    project_zip: p.zip,
    service_task_ids: [SERVICE_TASKS.ROOF_REPAIR],
    taxonomy_version: TAXONOMY_VERSION,
    ...overrides,
  };
}

export function contactEventRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    external_contact_event_id: 'ANGI-SIM-EV-X01-01',
    external_project_id: 'ANGI-PROJ-X01',
    external_lead_id: 'ANGI-LEAD-X01',
    actor_party: 'PRO',
    pro_scope: 'THIS_PRO',
    channel: 'PHONE',
    event_type: 'OUTBOUND_CALL_ATTEMPT',
    occurred_at: '2026-08-20T16:00:00.000Z',
    disposition: 'NO_ANSWER',
    contains_pro_personal_contact: null,
    dialed_phone_e164: persona('P01').phone_e164,
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    extraction_method: 'MARKETPLACE_EXPORT',
    source_locator: 'art-angi-contact-01-row-1',
    artifact_id: 'art-angi-contact-01',
    captured_at: '2026-09-02T11:00:00.000Z',
    ...overrides,
  };
}

export function request(
  rows: readonly unknown[],
  overrides: Partial<IngestBatchRequest> = {},
): IngestBatchRequest {
  return {
    batch_id: 'run-angi-test-01',
    tenant_id: TENANT_ID,
    marketplace_account_id: ANGI_ACCOUNT_ID,
    artifact_id: 'art-angi-test-01',
    clock_at: CLOCK,
    rows,
    ...overrides,
  };
}
