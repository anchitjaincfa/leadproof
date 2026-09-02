/**
 * LEADPROOF — CANONICAL IMPORT FORMAT: `charges`
 *
 * OWNER: Agent 5.
 *
 * One row per posted lead fee, with its funding split. Fields (all required, nullable ones must be
 * present and explicitly null):
 *
 *   external_fee_id        "ANGI-FEE-A01"      simulated marketplace fee id
 *   external_lead_id       string | null       null => the billing export does not name the lead
 *   external_project_id    string | null       null => the export does not name the project
 *   fee_incurred_at        Instant             ISO-8601 UTC, millisecond precision
 *   amount_minor           integer >= 0        minor units; never a float
 *   currency               "USD"
 *   fee_status             CHARGED | FREE | VOID
 *   customer_display_name  string | null       registry display name, identity HINT only
 *   customer_phone_e164    string | null       registry phone, identity HINT only
 *   funding                [{ funding_kind, amount_minor, currency, created_at }]
 *
 * Invariant (CONTRACT.md §5 #4): the funding allocations must sum EXACTLY to `amount_minor`.
 * A CHARGED fee must have amount_minor > 0. Every allocation amount is positive — there are no
 * negative rows anywhere in the ledger.
 */

import { PERSONAS } from '@/contracts/personas';
import type { FeeFundingAllocationInput, LeadFeeInput } from '@/contracts/evaluation';
import { IngestRowError } from './errors';
import { allocationId, internalId } from './ids';
import {
  asRecord,
  assertCanonicalFields,
  optExternalId,
  optString,
  reqCurrency,
  reqEnum,
  reqExternalId,
  reqInstant,
  reqMinor,
  reqArray,
} from './validators';
import {
  CHARGE_FIELDS,
  CHARGE_FUNDING_FIELDS,
  FEE_STATUS,
  FUNDING_KIND_VALUES,
  type BatchContext,
  type NormalizedChargeRow,
} from './types';

const REGISTRY_NAMES: readonly string[] = PERSONAS.map((p) => p.display_name);
const REGISTRY_PHONES: readonly string[] = PERSONAS.map((p) => p.phone_e164);

export function parseChargeRow(
  raw: Record<string, unknown>,
  ctx: BatchContext,
): NormalizedChargeRow {
  assertCanonicalFields(raw, CHARGE_FIELDS, '$');

  const external_fee_id = reqExternalId(raw, 'external_fee_id', '$');
  const external_lead_id = optExternalId(raw, 'external_lead_id', '$');
  const external_project_id = optExternalId(raw, 'external_project_id', '$');
  const fee_incurred_at = reqInstant(raw, 'fee_incurred_at', '$');
  const amount_minor = reqMinor(raw, 'amount_minor', '$', 0);
  const currency = reqCurrency(raw, 'currency', '$');
  const fee_status = reqEnum(raw, 'fee_status', '$', FEE_STATUS);

  const customer_display_name = optString(raw, 'customer_display_name', '$');
  if (customer_display_name !== null && !REGISTRY_NAMES.includes(customer_display_name)) {
    throw new IngestRowError('INVALID_REFERENCE', '$.customer_display_name');
  }
  const customer_phone_e164 = optString(raw, 'customer_phone_e164', '$');
  if (customer_phone_e164 !== null && !REGISTRY_PHONES.includes(customer_phone_e164)) {
    throw new IngestRowError('INVALID_REFERENCE', '$.customer_phone_e164');
  }

  if (fee_status === 'CHARGED' && amount_minor <= 0) {
    throw new IngestRowError('INVALID_MONEY', '$.amount_minor');
  }

  const lead_fee_id = internalId('fee', external_fee_id);
  const rawFunding = reqArray(raw, 'funding', '$');

  const funding: FeeFundingAllocationInput[] = rawFunding.map((entry, index) => {
    const path = `$.funding[${index}]`;
    const rec = asRecord(entry, path);
    assertCanonicalFields(rec, CHARGE_FUNDING_FIELDS, path);
    const funding_kind = reqEnum(rec, 'funding_kind', path, FUNDING_KIND_VALUES);
    const allocation_minor = reqMinor(rec, 'amount_minor', path, 1);
    const allocation_currency = reqCurrency(rec, 'currency', path);
    if (allocation_currency !== currency) {
      throw new IngestRowError('INVALID_MONEY', `${path}.currency`);
    }
    const created_at = reqInstant(rec, 'created_at', path);
    return {
      fee_funding_allocation_id: allocationId(external_fee_id, index + 1),
      lead_fee_id,
      funding_kind,
      amount: { amount_minor: allocation_minor, currency: allocation_currency },
      created_at,
    };
  });

  const fundedTotal = funding.reduce((sum, entry) => sum + entry.amount.amount_minor, 0);
  if (fundedTotal !== amount_minor) {
    throw new IngestRowError('FUNDING_SUM_MISMATCH', '$.funding');
  }

  // `lead_id` stays null here on purpose. Ingest never decides linkage; `src/engine/match`
  // is the only place a fee acquires a lead, and only when a lead with that external id exists.
  const fee: LeadFeeInput = {
    lead_fee_id,
    external_fee_id,
    lead_id: null,
    fee_incurred_at,
    amount: { amount_minor, currency },
    fee_status,
  };

  return {
    marketplace_account_id: ctx.marketplace_account_id,
    fee,
    funding,
    external_lead_id,
    external_project_id,
    customer_display_name,
    customer_phone_e164,
  };
}
