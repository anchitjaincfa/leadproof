/**
 * LEADPROOF — CANONICAL IMPORT FORMAT: `leads`
 *
 * OWNER: Agent 5.
 *
 * One row per delivered lead, carrying its customer project and the customer identity used by the
 * location, service and duplicate predicates. Fields:
 *
 *   external_lead_id               "ANGI-LEAD-A01"
 *   external_project_id            "ANGI-PROJ-A01"
 *   source_type                    AUTOMATIC_DELIVERY | OPPORTUNITY | SEARCH | SMART_MATCH | UNKNOWN
 *   lead_delivered_at              Instant
 *   lead_accepted_at               Instant | null
 *   has_marketplace_number         boolean | null      (null = the export does not say)
 *   customer_request_submitted_at  Instant | null
 *   project_timezone               string | null       IANA zone
 *   customer_persona_id            "P01".."P24"        MUST be a closed-registry member
 *   customer_display_name          registry display name for that persona
 *   customer_phone_e164            registry phone for that persona
 *   project_street_address         registry street for that persona, or null
 *   project_city                   registry city, or null
 *   project_state                  registry state, or null
 *   project_zip                    a member of ALL_KNOWN_ZIPS
 *   service_task_ids               [ "svc.roof.repair", ... ] non-empty, members of SERVICE_TASKS
 *   taxonomy_version               must equal TAXONOMY_VERSION
 *
 * The identity fields are cross-checked against the persona registry. A row whose name or phone
 * does not belong to the named persona is INVALID_REFERENCE — the import format cannot be used to
 * smuggle a mismatched identity past the allowlist.
 */

import {
  ALL_KNOWN_ZIPS,
  SERVICE_TASKS,
  TAXONOMY_VERSION,
} from '@/contracts/personas';
import type { CustomerProjectInput, LeadInput } from '@/contracts/evaluation';
import { IngestRowError } from './errors';
import { internalId } from './ids';
import {
  assertCanonicalFields,
  assertEquals,
  assertOrdered,
  optBoolean,
  optInstant,
  optString,
  reqEnum,
  reqExternalId,
  reqInstant,
  reqMemberOf,
  reqPersona,
  reqString,
  reqStringArray,
} from './validators';
import {
  LEAD_FIELDS,
  LEAD_SOURCE_TYPE,
  type BatchContext,
  type LeadIdentity,
  type NormalizedLeadRow,
} from './types';

const KNOWN_SERVICE_TASK_IDS: readonly string[] = Object.values(SERVICE_TASKS);

export function parseLeadRow(raw: Record<string, unknown>, ctx: BatchContext): NormalizedLeadRow {
  assertCanonicalFields(raw, LEAD_FIELDS, '$');

  const external_lead_id = reqExternalId(raw, 'external_lead_id', '$');
  const external_project_id = reqExternalId(raw, 'external_project_id', '$');
  const source_type = reqEnum(raw, 'source_type', '$', LEAD_SOURCE_TYPE);
  const lead_delivered_at = reqInstant(raw, 'lead_delivered_at', '$');
  const lead_accepted_at = optInstant(raw, 'lead_accepted_at', '$');
  const has_marketplace_number = optBoolean(raw, 'has_marketplace_number', '$');
  const customer_request_submitted_at = optInstant(raw, 'customer_request_submitted_at', '$');
  const project_timezone = optString(raw, 'project_timezone', '$');

  if (project_timezone !== null && !/^America\/[A-Za-z_]+$/.test(project_timezone)) {
    throw new IngestRowError('INVALID_REFERENCE', '$.project_timezone');
  }
  if (lead_accepted_at !== null) assertOrdered(lead_delivered_at, lead_accepted_at, '$.lead_accepted_at');
  if (customer_request_submitted_at !== null) {
    assertOrdered(customer_request_submitted_at, lead_delivered_at, '$.lead_delivered_at');
  }

  const persona = reqPersona(raw, 'customer_persona_id', '$');
  assertEquals(reqString(raw, 'customer_display_name', '$'), persona.display_name, '$.customer_display_name');
  assertEquals(reqString(raw, 'customer_phone_e164', '$'), persona.phone_e164, '$.customer_phone_e164');

  const project_street_address = optString(raw, 'project_street_address', '$');
  if (project_street_address !== null && project_street_address !== persona.street_address) {
    throw new IngestRowError('INVALID_REFERENCE', '$.project_street_address');
  }
  const project_city = optString(raw, 'project_city', '$');
  if (project_city !== null && project_city !== persona.city) {
    throw new IngestRowError('INVALID_REFERENCE', '$.project_city');
  }
  const project_state = optString(raw, 'project_state', '$');
  if (project_state !== null && project_state !== persona.state) {
    throw new IngestRowError('INVALID_REFERENCE', '$.project_state');
  }
  const project_zip = reqMemberOf(raw, 'project_zip', '$', ALL_KNOWN_ZIPS);

  const service_task_ids = reqStringArray(raw, 'service_task_ids', '$', 1);
  service_task_ids.forEach((id, index) => {
    if (!KNOWN_SERVICE_TASK_IDS.includes(id)) {
      throw new IngestRowError('INVALID_REFERENCE', `$.service_task_ids[${index}]`);
    }
  });
  const taxonomy_version = reqString(raw, 'taxonomy_version', '$');
  assertEquals(taxonomy_version, TAXONOMY_VERSION, '$.taxonomy_version');

  const customer_project_id = internalId('proj', external_project_id);

  const lead: LeadInput = {
    lead_id: internalId('lead', external_lead_id),
    external_lead_id,
    customer_project_id,
    source_type,
    lead_delivered_at,
    lead_accepted_at,
    has_marketplace_number,
  };

  const project: CustomerProjectInput = {
    customer_project_id,
    external_project_id,
    customer_request_submitted_at,
    project_timezone,
  };

  const identity: LeadIdentity = {
    persona_id: persona.persona_id,
    display_name: persona.display_name,
    phone_e164: persona.phone_e164,
    street_address: project_street_address,
    city: project_city,
    state: project_state,
    zip: project_zip,
    service_task_ids,
    taxonomy_version,
  };

  return {
    marketplace_account_id: ctx.marketplace_account_id,
    lead,
    project,
    identity,
    external_lead_id,
    external_project_id,
  };
}
