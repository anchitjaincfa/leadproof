/**
 * The canonical import formats are STRICT.
 *
 * There is exactly one format per artifact kind, no column-mapping wizard, no fuzzy header
 * matching and no raw-email parsing. An export that does not match is rejected with a code, and a
 * human fixes the export. These tests pin that strictness so it cannot quietly erode.
 */

import { describe, expect, it } from 'vitest';
import { ingest } from '@/engine/ingest';
import { chargeRow, contactEventRow, leadRow, request } from './fixtures';

describe('canonical charge format', () => {
  it('rejects an unknown column instead of ignoring it', () => {
    const result = ingest('charges', request([{ ...chargeRow(), invoice_pdf_url: 'ANGI-SIM-DOC-1' }]));
    expect(result.rejected[0].error_code).toBe('UNEXPECTED_FIELD');
    expect(result.rejected[0].error_path).toBe('$.invoice_pdf_url');
  });

  it('requires a nullable field to be present and explicitly null', () => {
    const row = chargeRow();
    delete row.external_lead_id;
    const result = ingest('charges', request([row]));
    expect(result.rejected[0].error_code).toBe('MISSING_REQUIRED_FIELD');
    expect(result.rejected[0].error_path).toBe('$.external_lead_id');
  });

  it('requires millisecond-precision UTC instants', () => {
    const result = ingest('charges', request([chargeRow({ fee_incurred_at: '2026-08-20T15:00:00Z' })]));
    expect(result.rejected[0].error_code).toBe('INVALID_INSTANT');
  });

  it('rejects a fee whose funding does not sum to the amount', () => {
    const result = ingest(
      'charges',
      request([
        chargeRow({
          amount_minor: 8000,
          funding: [
            {
              funding_kind: 'CARD',
              amount_minor: 5000,
              currency: 'USD',
              created_at: '2026-08-20T15:00:00.000Z',
            },
          ],
        }),
      ]),
    );
    expect(result.rejected[0].error_code).toBe('FUNDING_SUM_MISMATCH');
  });

  it('accepts a mixed-funded fee and keeps the allocations in order', () => {
    const result = ingest(
      'charges',
      request([
        chargeRow({
          amount_minor: 8000,
          funding: [
            {
              funding_kind: 'CARD',
              amount_minor: 5000,
              currency: 'USD',
              created_at: '2026-08-20T15:00:00.000Z',
            },
            {
              funding_kind: 'PROMOTIONAL',
              amount_minor: 3000,
              currency: 'USD',
              created_at: '2026-08-20T15:00:00.000Z',
            },
          ],
        }),
      ]),
    );
    expect(result.rejected).toHaveLength(0);
    expect(result.accepted[0].normalized_payload.funding.map((f) => f.funding_kind)).toEqual([
      'CARD',
      'PROMOTIONAL',
    ]);
  });

  it('rejects a fee status outside the frozen enum', () => {
    const result = ingest('charges', request([chargeRow({ fee_status: 'PENDING' })]));
    expect(result.rejected[0].error_code).toBe('INVALID_ENUM_VALUE');
  });

  it('never lets ingest decide a linkage', () => {
    const result = ingest('charges', request([chargeRow()]));
    expect(result.accepted[0].normalized_payload.fee.lead_id).toBeNull();
    expect(result.accepted[0].normalized_payload.external_lead_id).toBe('ANGI-LEAD-X01');
  });
});

describe('canonical lead format', () => {
  it('rejects a service id outside the closed taxonomy', () => {
    const result = ingest('leads', request([leadRow({ service_task_ids: ['svc.pool.cleaning'] })]));
    expect(result.rejected[0].error_code).toBe('INVALID_REFERENCE');
  });

  it('rejects a taxonomy version that is not the pinned one', () => {
    const result = ingest('leads', request([leadRow({ taxonomy_version: 'svc.taxonomy.legacy' })]));
    expect(result.rejected[0].error_code).toBe('INVALID_REFERENCE');
  });

  it('rejects acceptance before delivery', () => {
    const result = ingest(
      'leads',
      request([leadRow({ lead_accepted_at: '2026-08-20T13:30:00.000Z' })]),
    );
    expect(result.rejected[0].error_code).toBe('INCONSISTENT_ROW');
  });
});

describe('canonical contact event format', () => {
  it('rejects an outbound event attributed to the customer', () => {
    const result = ingest('contact_events', request([contactEventRow({ actor_party: 'CUSTOMER' })]));
    expect(result.rejected[0].error_code).toBe('INCONSISTENT_ROW');
    expect(result.rejected[0].error_path).toBe('$.actor_party');
  });

  it('rejects a call event on a non-phone channel', () => {
    const result = ingest('contact_events', request([contactEventRow({ channel: 'SMS' })]));
    expect(result.rejected[0].error_code).toBe('INCONSISTENT_ROW');
    expect(result.rejected[0].error_path).toBe('$.channel');
  });

  it('rejects a message carrying a call disposition', () => {
    const result = ingest(
      'contact_events',
      request([
        contactEventRow({
          event_type: 'OUTBOUND_MESSAGE',
          channel: 'MESSENGER',
          disposition: 'NO_ANSWER',
        }),
      ]),
    );
    expect(result.rejected[0].error_code).toBe('INCONSISTENT_ROW');
    expect(result.rejected[0].error_path).toBe('$.disposition');
  });

  it('mints a fact alongside every accepted event, keeping issuer and custodian independent', () => {
    const result = ingest(
      'contact_events',
      request([
        contactEventRow({
          issuer: 'MARKETPLACE',
          custodian: 'USER_UPLOAD',
          extraction_method: 'OPERATOR_SELECTION',
        }),
      ]),
    );
    expect(result.rejected).toHaveLength(0);
    const fact = result.accepted[0].normalized_payload.fact;
    expect(fact.issuer).toBe('MARKETPLACE');
    expect(fact.custodian).toBe('USER_UPLOAD');
    expect(fact.fact_id).toBe(result.accepted[0].normalized_payload.contact_event.fact_id);
  });
});

describe('canonical settings and transaction formats', () => {
  it('validates the normalized_value shape per setting_type', () => {
    const base = {
      external_setting_observation_id: 'ANGI-SIM-SET-99',
      setting_type: 'ENABLED_ZIPS',
      normalized_value: { zips: ['43001'] },
      valid_from: '2026-08-01T00:00:00.000Z',
      valid_to: null,
      observed_at: '2026-08-01T00:00:00.000Z',
      completeness: 'COMPLETE_FOR_PREDICATE',
      issuer: 'MARKETPLACE',
      custodian: 'MARKETPLACE',
      extraction_method: 'MARKETPLACE_EXPORT',
      source_locator: 'art-angi-settings-01-row-9',
      artifact_id: 'art-angi-settings-01',
      captured_at: '2026-08-01T00:00:00.000Z',
    };
    const good = ingest('settings_snapshots', request([base]));
    expect(good.rejected).toHaveLength(0);

    const wrongShape = ingest(
      'settings_snapshots',
      request([{ ...base, normalized_value: { paused: true } }]),
    );
    expect(wrongShape.rejected[0].error_code).toBe('UNEXPECTED_FIELD');

    const unknownZip = ingest(
      'settings_snapshots',
      request([{ ...base, normalized_value: { zips: ['90210'] } }]),
    );
    expect(unknownZip.rejected[0].error_code).toBe('INVALID_REFERENCE');
  });

  it('requires a reversal to name what it reverses, and forbids it elsewhere', () => {
    const base = {
      external_transaction_id: 'ANGI-TXN-R01',
      transaction_kind: 'REVERSAL',
      direction: 'DEBIT',
      occurred_at: '2026-08-25T10:00:00.000Z',
      amount_minor: 5000,
      currency: 'USD',
      expires_at: null,
      external_reverses_transaction_id: null,
      applies_to_external_fee_id: 'ANGI-FEE-X01',
    };
    const orphanReversal = ingest('financial_transactions', request([base]));
    expect(orphanReversal.rejected[0].error_code).toBe('INCONSISTENT_ROW');

    const strayPointer = ingest(
      'financial_transactions',
      request([
        {
          ...base,
          transaction_kind: 'LEAD_FEE',
          external_reverses_transaction_id: 'ANGI-TXN-A01',
        },
      ]),
    );
    expect(strayPointer.rejected[0].error_code).toBe('INCONSISTENT_ROW');

    const valid = ingest(
      'financial_transactions',
      request([{ ...base, external_reverses_transaction_id: 'ANGI-TXN-A01' }]),
    );
    expect(valid.rejected).toHaveLength(0);
    expect(valid.accepted[0].normalized_payload.transaction.reverses_transaction_id).toBe(
      'txn-angi-a01',
    );
  });
});
