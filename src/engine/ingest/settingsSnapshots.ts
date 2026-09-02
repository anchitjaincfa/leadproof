/**
 * LEADPROOF — CANONICAL IMPORT FORMAT: `settings_snapshots`
 *
 * OWNER: Agent 5.
 *
 * One row per observed account-setting interval. A snapshot is an OBSERVATION with a validity
 * interval, never a current-state blob: `ZIP_SET_COVERS_ANCHOR` and `PAUSE_INTERVAL_KNOWN` are
 * meaningless without `valid_from`/`valid_to`. Fields:
 *
 *   external_setting_observation_id  "ANGI-SIM-SET-01"
 *   setting_type                     ENABLED_ZIPS | ENABLED_SERVICES | LEAD_FLOW_PAUSED |
 *                                    CALENDAR_BLOCKED | TRAVEL_AREA | ACCOUNT_STANDING |
 *                                    SUBSCRIPTION_PLAN
 *   normalized_value                 shape depends on setting_type — validated STRICTLY below
 *   valid_from                       Instant   (start of the observed state)
 *   valid_to                         Instant | null  (null = still in force)
 *   observed_at                      Instant   (when the state was observed)
 *   completeness                     COMPLETE_FOR_PREDICATE | PARTIAL | UNKNOWN
 *   issuer / custodian / extraction_method / source_locator / artifact_id / captured_at
 *
 * normalized_value by setting_type:
 *   ENABLED_ZIPS      { zips: string[] }                      members of ALL_KNOWN_ZIPS
 *   ENABLED_SERVICES  { taxonomy_version, service_task_ids }  members of SERVICE_TASKS
 *   LEAD_FLOW_PAUSED  { paused: boolean }
 *   CALENDAR_BLOCKED  { blocked: boolean }
 *   TRAVEL_AREA       { radius_miles: integer }
 *   ACCOUNT_STANDING  { standing: GOOD|AT_RISK|SUSPENDED, overdue_balance_minor: integer }
 *   SUBSCRIPTION_PLAN { plan: ANNUAL|PAY_PER_LEAD|UNKNOWN }
 */

import { ALL_KNOWN_ZIPS, SERVICE_TASKS, TAXONOMY_VERSION } from '@/contracts/personas';
import type { EvidenceFact, SettingObservationInput } from '@/contracts/evaluation';
import { IngestRowError } from './errors';
import { factId, observationId } from './ids';
import {
  asRecord,
  assertCanonicalFields,
  assertEquals,
  assertOrdered,
  optInstant,
  optInternalId,
  reqBoolean,
  reqEnum,
  reqExternalId,
  reqInstant,
  reqInteger,
  reqInternalId,
  reqString,
  reqStringArray,
} from './validators';
import {
  ACCOUNT_STANDING,
  COMPLETENESS_VALUES,
  CUSTODIAN_VALUES,
  EXTRACTION_METHOD,
  EXTRACTOR_VERSION,
  ISSUER_VALUES,
  SETTINGS_SNAPSHOT_FIELDS,
  SETTING_TYPE,
  SUBSCRIPTION_PLAN,
  type BatchContext,
  type NormalizedSettingRow,
  type SettingType,
} from './types';

const KNOWN_SERVICE_TASK_IDS: readonly string[] = Object.values(SERVICE_TASKS);

function parseSettingValue(setting_type: SettingType, value: unknown): unknown {
  const path = '$.normalized_value';
  const rec = asRecord(value, path);
  switch (setting_type) {
    case 'ENABLED_ZIPS': {
      assertCanonicalFields(rec, ['zips'], path);
      const zips = reqStringArray(rec, 'zips', path, 1);
      zips.forEach((zip, index) => {
        if (!ALL_KNOWN_ZIPS.includes(zip)) {
          throw new IngestRowError('INVALID_REFERENCE', `${path}.zips[${index}]`);
        }
      });
      return { zips };
    }
    case 'ENABLED_SERVICES': {
      assertCanonicalFields(rec, ['taxonomy_version', 'service_task_ids'], path);
      const taxonomy_version = reqString(rec, 'taxonomy_version', path);
      assertEquals(taxonomy_version, TAXONOMY_VERSION, `${path}.taxonomy_version`);
      const service_task_ids = reqStringArray(rec, 'service_task_ids', path, 1);
      service_task_ids.forEach((id, index) => {
        if (!KNOWN_SERVICE_TASK_IDS.includes(id)) {
          throw new IngestRowError('INVALID_REFERENCE', `${path}.service_task_ids[${index}]`);
        }
      });
      return { taxonomy_version, service_task_ids };
    }
    case 'LEAD_FLOW_PAUSED': {
      assertCanonicalFields(rec, ['paused'], path);
      return { paused: reqBoolean(rec, 'paused', path) };
    }
    case 'CALENDAR_BLOCKED': {
      assertCanonicalFields(rec, ['blocked'], path);
      return { blocked: reqBoolean(rec, 'blocked', path) };
    }
    case 'TRAVEL_AREA': {
      assertCanonicalFields(rec, ['radius_miles'], path);
      return { radius_miles: reqInteger(rec, 'radius_miles', path, 0, 500) };
    }
    case 'ACCOUNT_STANDING': {
      assertCanonicalFields(rec, ['standing', 'overdue_balance_minor'], path);
      return {
        standing: reqEnum(rec, 'standing', path, ACCOUNT_STANDING),
        overdue_balance_minor: reqInteger(rec, 'overdue_balance_minor', path, 0, 100_000_000),
      };
    }
    case 'SUBSCRIPTION_PLAN': {
      assertCanonicalFields(rec, ['plan'], path);
      return { plan: reqEnum(rec, 'plan', path, SUBSCRIPTION_PLAN) };
    }
    default:
      throw new IngestRowError('INVALID_ENUM_VALUE', '$.setting_type');
  }
}

export function parseSettingsSnapshotRow(
  raw: Record<string, unknown>,
  ctx: BatchContext,
): NormalizedSettingRow {
  assertCanonicalFields(raw, SETTINGS_SNAPSHOT_FIELDS, '$');

  const external_setting_observation_id = reqExternalId(raw, 'external_setting_observation_id', '$');
  const setting_type = reqEnum(raw, 'setting_type', '$', SETTING_TYPE);
  const normalized_value = parseSettingValue(setting_type, raw['normalized_value']);
  const valid_from = reqInstant(raw, 'valid_from', '$');
  const valid_to = optInstant(raw, 'valid_to', '$');
  const observed_at = reqInstant(raw, 'observed_at', '$');
  const completeness = reqEnum(raw, 'completeness', '$', COMPLETENESS_VALUES);
  const issuer = reqEnum(raw, 'issuer', '$', ISSUER_VALUES);
  const custodian = reqEnum(raw, 'custodian', '$', CUSTODIAN_VALUES);
  const extraction_method = reqEnum(raw, 'extraction_method', '$', EXTRACTION_METHOD);
  const source_locator = reqInternalId(raw, 'source_locator', '$');
  const artifact_id = optInternalId(raw, 'artifact_id', '$');
  const captured_at = reqInstant(raw, 'captured_at', '$');

  if (valid_to !== null) assertOrdered(valid_from, valid_to, '$.valid_to');

  const fact_id = factId(external_setting_observation_id);

  const observation: SettingObservationInput = {
    setting_observation_id: observationId(external_setting_observation_id),
    marketplace_account_id: ctx.marketplace_account_id,
    fact_id,
    setting_type,
    normalized_value,
    valid_from,
    valid_to,
    observed_at,
  };

  const fact: EvidenceFact = {
    fact_id,
    artifact_id: artifact_id ?? ctx.artifact_id,
    fact_type: 'SETTING_OBSERVATION',
    issuer,
    custodian,
    source_locator,
    event_at: observed_at,
    valid_from,
    valid_to,
    captured_at,
    extraction_method,
    extractor_version: EXTRACTOR_VERSION,
    raw_value: raw,
    normalized_value,
    supersedes_fact_id: null,
  };

  return {
    marketplace_account_id: ctx.marketplace_account_id,
    observation,
    fact,
    completeness,
  };
}
