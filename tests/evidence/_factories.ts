/**
 * Fixture builders for the evidence suite (Agent 6). Not a test file.
 */

import type { CoverageStatus, CoverageStream } from '@/contracts/enums';
import type {
  CoverageInterval,
  EvidenceFact,
  Instant,
  PredicateEvidence,
} from '@/contracts/evaluation';
import { MARKETPLACE_ACCOUNTS } from '@/contracts/personas';

export const ANGI_ACCOUNT = MARKETPLACE_ACCOUNTS.ANGI.marketplace_account_id;
export const TT_ACCOUNT = MARKETPLACE_ACCOUNTS.THUMBTACK.marketplace_account_id;

export function fact(overrides: Partial<EvidenceFact> = {}): EvidenceFact {
  return {
    fact_id: 'fact-0001',
    artifact_id: 'art-0001',
    fact_type: 'enabled_zips',
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    source_locator: 'ANGI-SIM-88120',
    event_at: null,
    valid_from: null,
    valid_to: null,
    captured_at: '2026-08-01T00:00:00.000Z',
    extraction_method: 'MARKETPLACE_EXPORT',
    extractor_version: '1',
    raw_value: null,
    normalized_value: null,
    supersedes_fact_id: null,
    ...overrides,
  };
}

export function interval(
  stream: CoverageStream,
  starts_at: Instant,
  ends_at: Instant | null,
  status: CoverageStatus = 'COMPLETE',
  gap_reason: string | null = null,
  marketplace_account_id: string = ANGI_ACCOUNT,
): CoverageInterval {
  return { marketplace_account_id, stream, starts_at, ends_at, status, gap_reason };
}

export function evidence(overrides: Partial<PredicateEvidence> = {}): PredicateEvidence {
  return {
    fact_id: 'fact-0001',
    evidence_role: 'PRIMARY',
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    directness: 'DIRECT',
    temporal_fit: 'COVERS_ANCHOR',
    integrity: 'SOURCE_VERIFIED',
    completeness: 'COMPLETE_FOR_PREDICATE',
    conflict_state: 'NONE',
    ...overrides,
  };
}

export const SHA = 'a'.repeat(64);
