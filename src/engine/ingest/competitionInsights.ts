/**
 * LEADPROOF — CANONICAL IMPORT FORMAT: `competition_insights`
 *
 * OWNER: Agent 5.
 *
 * The project-keyed artifact CONTRACT.md §3d/D9 requires before
 * `NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H` may PASS. This pro's own empty message thread is
 * `UNPROVEN`, never `PASS` — only a project-wide record that explicitly covers every contacted pro
 * can carry a negative. Fields:
 *
 *   external_insight_id               "TT-SIM-INS-T02"
 *   external_project_id               "TT-PROJ-T02"
 *   window_start_at                   Instant   normally customer_request_submitted_at
 *   window_end_at                     Instant   normally window_start_at + 72h
 *   contacted_pro_count               integer >= 0
 *   covers_all_contacted_pros         boolean   false => the artifact cannot carry the negative
 *   any_customer_reply_within_window  boolean
 *   first_customer_reply_at           Instant | null
 *   completeness                      COMPLETE_FOR_PREDICATE | PARTIAL | UNKNOWN
 *   issuer / custodian / extraction_method / source_locator / artifact_id / captured_at
 *
 * `captured_at` is preserved verbatim, not corrected. A snapshot captured BEFORE `window_end_at`
 * cannot prove the window ended quietly; that judgement belongs to the Thumbtack evaluator via
 * `temporal_fit`, not to ingest. Ingest only refuses rows that are internally impossible.
 */

import type { EvidenceFact } from '@/contracts/evaluation';
import { IngestRowError } from './errors';
import { factId, internalId, observationId } from './ids';
import {
  assertCanonicalFields,
  assertOrdered,
  optInstant,
  optInternalId,
  reqBoolean,
  reqEnum,
  reqExternalId,
  reqInstant,
  reqInteger,
  reqInternalId,
} from './validators';
import {
  COMPETITION_INSIGHT_FIELDS,
  COMPLETENESS_VALUES,
  CUSTODIAN_VALUES,
  EXTRACTION_METHOD,
  EXTRACTOR_VERSION,
  ISSUER_VALUES,
  type BatchContext,
  type CompetitionInsight,
  type NormalizedCompetitionInsightRow,
} from './types';

export function parseCompetitionInsightRow(
  raw: Record<string, unknown>,
  ctx: BatchContext,
): NormalizedCompetitionInsightRow {
  assertCanonicalFields(raw, COMPETITION_INSIGHT_FIELDS, '$');

  const external_insight_id = reqExternalId(raw, 'external_insight_id', '$');
  const external_project_id = reqExternalId(raw, 'external_project_id', '$');
  const window_start_at = reqInstant(raw, 'window_start_at', '$');
  const window_end_at = reqInstant(raw, 'window_end_at', '$');
  const contacted_pro_count = reqInteger(raw, 'contacted_pro_count', '$', 0, 10_000);
  const covers_all_contacted_pros = reqBoolean(raw, 'covers_all_contacted_pros', '$');
  const any_customer_reply_within_window = reqBoolean(raw, 'any_customer_reply_within_window', '$');
  const first_customer_reply_at = optInstant(raw, 'first_customer_reply_at', '$');
  const completeness = reqEnum(raw, 'completeness', '$', COMPLETENESS_VALUES);
  const issuer = reqEnum(raw, 'issuer', '$', ISSUER_VALUES);
  const custodian = reqEnum(raw, 'custodian', '$', CUSTODIAN_VALUES);
  const extraction_method = reqEnum(raw, 'extraction_method', '$', EXTRACTION_METHOD);
  const source_locator = reqInternalId(raw, 'source_locator', '$');
  const artifact_id = optInternalId(raw, 'artifact_id', '$');
  const captured_at = reqInstant(raw, 'captured_at', '$');

  assertOrdered(window_start_at, window_end_at, '$.window_end_at');

  // Internally impossible combinations are rejected; policy judgement is not made here.
  if (any_customer_reply_within_window && first_customer_reply_at === null) {
    throw new IngestRowError('INCONSISTENT_ROW', '$.first_customer_reply_at');
  }
  if (!any_customer_reply_within_window && first_customer_reply_at !== null) {
    throw new IngestRowError('INCONSISTENT_ROW', '$.first_customer_reply_at');
  }
  if (first_customer_reply_at !== null) {
    assertOrdered(window_start_at, first_customer_reply_at, '$.first_customer_reply_at');
    assertOrdered(first_customer_reply_at, window_end_at, '$.first_customer_reply_at');
  }
  // Claiming to cover "every contacted pro" while naming none is not a coverable negative.
  if (covers_all_contacted_pros && contacted_pro_count < 1) {
    throw new IngestRowError('INCONSISTENT_ROW', '$.contacted_pro_count');
  }

  const fact_id = factId(external_insight_id);

  const insight: CompetitionInsight = {
    competition_insight_id: observationId(external_insight_id),
    customer_project_id: internalId('proj', external_project_id),
    external_project_id,
    window_start_at,
    window_end_at,
    captured_at,
    contacted_pro_count,
    covers_all_contacted_pros,
    any_customer_reply_within_window,
    first_customer_reply_at,
    completeness,
  };

  const fact: EvidenceFact = {
    fact_id,
    artifact_id: artifact_id ?? ctx.artifact_id,
    fact_type: 'PROJECT_RESPONSE_STATUS',
    issuer,
    custodian,
    source_locator,
    event_at: window_end_at,
    valid_from: window_start_at,
    valid_to: window_end_at,
    captured_at,
    extraction_method,
    extractor_version: EXTRACTOR_VERSION,
    raw_value: raw,
    normalized_value: insight,
    supersedes_fact_id: null,
  };

  return { insight, fact };
}
