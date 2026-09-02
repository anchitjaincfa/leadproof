/**
 * LEADPROOF — INGEST BATCH RUNNER
 *
 * OWNER: Agent 5 (`src/engine/ingest/**`).
 *
 * Import batches are FIRST CLASS. Every row lands in exactly one of three buckets and none is ever
 * silently dropped:
 *
 *   accepted  — validated, normalized, content-hashed
 *   rejected  — a visible `error_code` + `error_path`, the raw payload retained
 *   skipped   — the identical row was already imported (idempotent re-import is a no-op)
 *
 * PARTIAL FAILURE IS THE DESIGN (`ingest-partial-failure` CI suite). One bad row — including a
 * NON_SYNTHETIC_INPUT row — never poisons the batch: the valid rows in the same batch still commit.
 *
 * Pure. No DB. No Date.now(): the batch timestamps come from the injected `clock_at`.
 */

import { NonSyntheticInputError, assertSynthetic } from '@/contracts/personas';
import { IngestRowError, type IngestErrorCode } from './errors';
import { rowContentHash } from './hash';
import { asRecord } from './validators';
import { parseChargeRow } from './charges';
import { parseLeadRow } from './leads';
import { parseContactEventRow } from './contactEvents';
import { parseSettingsSnapshotRow } from './settingsSnapshots';
import { parseCompetitionInsightRow } from './competitionInsights';
import { parseFinancialTransactionRow } from './financialTransactions';
import type {
  AcceptedRow,
  BatchContext,
  IngestBatchRecord,
  IngestBatchRequest,
  IngestKind,
  IngestResult,
  NormalizedPayloadByKind,
  RejectedRow,
  RowParser,
  SkippedRow,
} from './types';

const PARSERS: { [K in IngestKind]: RowParser<NormalizedPayloadByKind[K]> } = {
  charges: parseChargeRow,
  leads: parseLeadRow,
  contact_events: parseContactEventRow,
  settings_snapshots: parseSettingsSnapshotRow,
  competition_insights: parseCompetitionInsightRow,
  financial_transactions: parseFinancialTransactionRow,
};

interface Rejection {
  readonly error_code: IngestErrorCode;
  readonly error_path: string;
}

function toRejection(error: unknown): Rejection {
  if (error instanceof IngestRowError) {
    return { error_code: error.error_code, error_path: error.error_path };
  }
  if (error instanceof NonSyntheticInputError) {
    return { error_code: 'NON_SYNTHETIC_INPUT', error_path: error.path };
  }
  return { error_code: 'INVALID_TYPE', error_path: '$' };
}

/**
 * Runs one strict canonical import.
 *
 * @param ingest_kind which canonical format the rows are in — there is no sniffing and no mapping
 * @param request     batch identity, the injected clock, the rows, and hashes already committed
 */
export function ingest<K extends IngestKind>(
  ingest_kind: K,
  request: IngestBatchRequest,
): IngestResult<NormalizedPayloadByKind[K]> {
  const parse = PARSERS[ingest_kind] as RowParser<NormalizedPayloadByKind[K]>;
  const ctx: BatchContext = {
    tenant_id: request.tenant_id,
    marketplace_account_id: request.marketplace_account_id,
    artifact_id: request.artifact_id,
    batch_id: request.batch_id,
    clock_at: request.clock_at,
  };

  const committed = new Set<string>(request.known_content_hashes ?? []);
  const seenInBatch = new Set<string>();
  const accepted: AcceptedRow<NormalizedPayloadByKind[K]>[] = [];
  const rejected: RejectedRow[] = [];
  const skipped: SkippedRow[] = [];

  request.rows.forEach((raw, index) => {
    const row_number = index + 1;
    let content_sha256: string | null = null;
    try {
      const record = asRecord(raw, '$');
      content_sha256 = rowContentHash(ingest_kind, record);

      if (seenInBatch.has(content_sha256)) {
        skipped.push({
          row_number,
          status: 'SKIPPED',
          error_code: 'DUPLICATE_ROW_IN_BATCH',
          content_sha256,
          raw_payload: raw,
        });
        return;
      }
      if (committed.has(content_sha256)) {
        skipped.push({
          row_number,
          status: 'SKIPPED',
          error_code: 'ALREADY_IMPORTED',
          content_sha256,
          raw_payload: raw,
        });
        return;
      }

      // CONTRACT.md §0.3 — the allowlist runs BEFORE structural validation so a row carrying real
      // personal data is always reported as NON_SYNTHETIC_INPUT rather than as a shape complaint.
      assertSynthetic(record);

      const normalized_payload = parse(record, ctx);

      // The normalized payload is re-checked: derived ids and derived values must also be
      // allowlist-clean, otherwise the gate could be walked around by normalization.
      assertSynthetic(normalized_payload);

      seenInBatch.add(content_sha256);
      accepted.push({
        row_number,
        status: 'ACCEPTED',
        content_sha256,
        raw_payload: record,
        normalized_payload,
      });
    } catch (error) {
      const rejection = toRejection(error);
      rejected.push({
        row_number,
        status: 'REJECTED',
        error_code: rejection.error_code,
        error_path: rejection.error_path,
        content_sha256,
        raw_payload: raw,
      });
    }
  });

  const batch: IngestBatchRecord = {
    batch_id: request.batch_id,
    tenant_id: request.tenant_id,
    marketplace_account_id: request.marketplace_account_id,
    ingest_kind,
    artifact_id: request.artifact_id,
    started_at: request.clock_at,
    completed_at: request.clock_at,
    status: rejected.length === 0 ? 'COMPLETED' : 'COMPLETED_WITH_REJECTS',
    row_count: request.rows.length,
    accepted_count: accepted.length,
    rejected_count: rejected.length,
    skipped_count: skipped.length,
    simulation: true,
  };

  return { batch, accepted, rejected, skipped };
}

/** The hashes a caller should carry forward so the next import of the same export is a no-op. */
export function committedContentHashes<T>(result: IngestResult<T>): readonly string[] {
  return result.accepted.map((row) => row.content_sha256);
}

export { IngestRowError, INGEST_ERROR_CODE } from './errors';
export type { IngestErrorCode } from './errors';
export { rowContentHash, sha256Hex, stableStringify } from './hash';
export {
  allocationId,
  externalIdSlug,
  factId,
  internalId,
  isExternalId,
  isInternalId,
  observationId,
  INTERNAL_ID_PREFIX,
} from './ids';
export type { InternalIdPrefix } from './ids';
export { parseChargeRow } from './charges';
export { parseLeadRow } from './leads';
export { parseContactEventRow } from './contactEvents';
export { parseSettingsSnapshotRow } from './settingsSnapshots';
export { parseCompetitionInsightRow } from './competitionInsights';
export { parseFinancialTransactionRow } from './financialTransactions';
export * from './types';
