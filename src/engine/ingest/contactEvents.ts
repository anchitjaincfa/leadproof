/**
 * LEADPROOF — CANONICAL IMPORT FORMAT: `contact_events`
 *
 * OWNER: Agent 5.
 *
 * One row per structured contact event. THERE IS NO RAW-EMAIL OR TRANSCRIPT PARSING. Events come
 * from a marketplace message export or a carrier record, already structured. Fields:
 *
 *   external_contact_event_id      "TT-SIM-EV-T02-01"
 *   external_project_id            "TT-PROJ-T02"
 *   external_lead_id               string | null
 *   actor_party                    PRO | CUSTOMER | MARKETPLACE
 *   pro_scope                      THIS_PRO | ANY_PRO   (ANY_PRO = a competing pro on the project)
 *   channel                        PHONE | SMS | MESSENGER | EMAIL
 *   event_type                     OUTBOUND_CALL_ATTEMPT | OUTBOUND_MESSAGE | INBOUND_CALL |
 *                                  INBOUND_MESSAGE | CALL_ANSWERED_BY_CUSTOMER
 *   occurred_at                    Instant
 *   disposition                    INVALID_NUMBER | DISCONNECTED | SIT_TONE | NO_ANSWER |
 *                                  VOICEMAIL | ANSWERED | RELAY_FAILURE | null
 *   contains_pro_personal_contact  boolean | null
 *   dialed_phone_e164              registry phone | null
 *   issuer                         MARKETPLACE | CARRIER | CUSTOMER | PRO | LEADPROOF
 *   custodian                      MARKETPLACE | CARRIER | USER_UPLOAD | LEADPROOF_CAPTURE
 *   extraction_method              MARKETPLACE_EXPORT | CARRIER_RECORD | OPERATOR_SELECTION |
 *                                  LEADPROOF_CAPTURE
 *   source_locator                 internal id, e.g. "art-tt-contact-01-row-7"
 *   artifact_id                    internal "art-..." id | null (null = the batch artifact)
 *   captured_at                    Instant — when the artifact was captured, not when it happened
 *
 * Consistency rules enforced here (a malformed export must not become silent bad evidence):
 *   - OUTBOUND_* requires actor_party = PRO; INBOUND_* and CALL_ANSWERED_BY_CUSTOMER require CUSTOMER
 *   - every call-shaped event_type requires channel = PHONE
 *   - a message-shaped event_type must NOT carry a call disposition
 */

import { PERSONAS } from '@/contracts/personas';
import type { ContactEventInput, EvidenceFact } from '@/contracts/evaluation';
import { IngestRowError } from './errors';
import { factId, internalId } from './ids';
import {
  assertCanonicalFields,
  optBoolean,
  optEnum,
  optExternalId,
  optInternalId,
  optString,
  reqEnum,
  reqExternalId,
  reqInstant,
  reqInternalId,
} from './validators';
import {
  ACTOR_PARTY,
  CONTACT_CHANNEL,
  CONTACT_EVENT_FIELDS,
  CONTACT_EVENT_TYPE,
  CUSTODIAN_VALUES,
  DISPOSITION,
  EXTRACTION_METHOD,
  EXTRACTOR_VERSION,
  ISSUER_VALUES,
  PRO_SCOPE,
  type BatchContext,
  type ContactEventType,
  type NormalizedContactEventRow,
} from './types';

const CALL_EVENT_TYPES: readonly ContactEventType[] = [
  'OUTBOUND_CALL_ATTEMPT',
  'INBOUND_CALL',
  'CALL_ANSWERED_BY_CUSTOMER',
];

const REGISTRY_PHONES: readonly string[] = PERSONAS.map((p) => p.phone_e164);

export function parseContactEventRow(
  raw: Record<string, unknown>,
  ctx: BatchContext,
): NormalizedContactEventRow {
  assertCanonicalFields(raw, CONTACT_EVENT_FIELDS, '$');

  const external_contact_event_id = reqExternalId(raw, 'external_contact_event_id', '$');
  const external_project_id = reqExternalId(raw, 'external_project_id', '$');
  const external_lead_id = optExternalId(raw, 'external_lead_id', '$');
  const actor_party = reqEnum(raw, 'actor_party', '$', ACTOR_PARTY);
  const pro_scope = reqEnum(raw, 'pro_scope', '$', PRO_SCOPE);
  const channel = reqEnum(raw, 'channel', '$', CONTACT_CHANNEL);
  const event_type = reqEnum(raw, 'event_type', '$', CONTACT_EVENT_TYPE);
  const occurred_at = reqInstant(raw, 'occurred_at', '$');
  const disposition = optEnum(raw, 'disposition', '$', DISPOSITION);
  const contains_pro_personal_contact = optBoolean(raw, 'contains_pro_personal_contact', '$');
  const dialed_phone_e164 = optString(raw, 'dialed_phone_e164', '$');
  const issuer = reqEnum(raw, 'issuer', '$', ISSUER_VALUES);
  const custodian = reqEnum(raw, 'custodian', '$', CUSTODIAN_VALUES);
  const extraction_method = reqEnum(raw, 'extraction_method', '$', EXTRACTION_METHOD);
  const source_locator = reqInternalId(raw, 'source_locator', '$');
  const artifact_id = optInternalId(raw, 'artifact_id', '$');
  const captured_at = reqInstant(raw, 'captured_at', '$');

  // MARKETPLACE is allowed on either direction (a relay leg the platform itself authored).
  const isOutbound = event_type === 'OUTBOUND_CALL_ATTEMPT' || event_type === 'OUTBOUND_MESSAGE';
  if (actor_party !== 'MARKETPLACE') {
    const expected_actor = isOutbound ? 'PRO' : 'CUSTOMER';
    if (actor_party !== expected_actor) {
      throw new IngestRowError('INCONSISTENT_ROW', '$.actor_party');
    }
  }

  const isCall = CALL_EVENT_TYPES.includes(event_type);
  if (isCall && channel !== 'PHONE') throw new IngestRowError('INCONSISTENT_ROW', '$.channel');
  if (!isCall && disposition !== null) {
    throw new IngestRowError('INCONSISTENT_ROW', '$.disposition');
  }
  if (dialed_phone_e164 !== null && !REGISTRY_PHONES.includes(dialed_phone_e164)) {
    throw new IngestRowError('INVALID_REFERENCE', '$.dialed_phone_e164');
  }

  const contact_event_id = internalId('evt', external_contact_event_id);
  const fact_id = factId(external_contact_event_id);

  const contact_event: ContactEventInput = {
    contact_event_id,
    customer_project_id: internalId('proj', external_project_id),
    lead_id: external_lead_id === null ? null : internalId('lead', external_lead_id),
    fact_id,
    actor_party,
    pro_scope,
    channel,
    event_type,
    occurred_at,
    disposition,
    contains_pro_personal_contact,
  };

  const fact: EvidenceFact = {
    fact_id,
    artifact_id: artifact_id ?? ctx.artifact_id,
    fact_type: 'CONTACT_EVENT',
    issuer,
    custodian,
    source_locator,
    event_at: occurred_at,
    valid_from: null,
    valid_to: null,
    captured_at,
    extraction_method,
    extractor_version: EXTRACTOR_VERSION,
    raw_value: raw,
    normalized_value: contact_event,
    supersedes_fact_id: null,
  };

  return {
    contact_event,
    fact,
    external_project_id,
    external_lead_id,
    dialed_phone_e164,
  };
}
