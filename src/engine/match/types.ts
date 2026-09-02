/**
 * LEADPROOF — MATCH TYPES
 *
 * OWNER: Agent 5.
 *
 * CONTRACT.md §5: matching is DETERMINISTIC BY EXTERNAL ID FIRST, and fuzzy matching is out of
 * scope. Where an id match is impossible the engine may PROPOSE a candidate that a human must
 * confirm; it may never CONFIRM one by itself.
 *
 * An UNMATCHED fee is FIRST CLASS. It is not dropped, not hidden and not parked: it appears in the
 * queue with `match_state = UNMATCHED`, and `submission_ready` is false because CONTRACT.md §4c
 * requires `match_state == CONFIRMED`.
 */

import type { MatchState, NoteCode } from '@/contracts/enums';
import type { Instant } from '@/contracts/evaluation';

export const MATCH_BASIS = [
  /** The billing export itself names the lead. The only basis that may auto-confirm. */
  'EXTERNAL_LEAD_ID',
  /** The billing export names the project; the project has one or more leads. PROPOSAL ONLY. */
  'EXTERNAL_PROJECT_ID',
  /** Exact registry-phone equality, fee inside the lead's fee window. PROPOSAL ONLY. */
  'EXACT_PHONE_IN_FEE_WINDOW',
] as const;
export type MatchBasis = (typeof MATCH_BASIS)[number];

/** Exactly one basis is strong enough to link a fee without a human. */
export const AUTO_CONFIRMING_BASES: readonly MatchBasis[] = ['EXTERNAL_LEAD_ID'];

export const MATCH_DECISION = ['PENDING', 'CONFIRMED', 'REJECTED'] as const;
export type MatchDecision = (typeof MATCH_DECISION)[number];

/**
 * A candidate carries its OWN decision. Rejecting candidate A must leave candidate B possible, so
 * the rejection lives here and never on the fee.
 */
export interface MatchCandidateRecord {
  readonly match_candidate_id: string;
  readonly lead_fee_id: string;
  readonly lead_id: string;
  readonly match_basis: MatchBasis;
  /** For queue ordering only. It may never decide a match. */
  readonly confidence: number;
  readonly proposed_at: Instant;
  readonly decision: MatchDecision;
  readonly decided_at: Instant | null;
  readonly decided_by: string | null;
  readonly note_code: NoteCode | null;
}

/**
 * The fee-level aggregate. `match_state` is DERIVED from the candidates' decisions, never stored
 * independently, so the two can never disagree.
 */
export interface FeeMatchAggregate {
  readonly lead_fee_id: string;
  readonly external_fee_id: string;
  readonly match_state: MatchState;
  readonly lead_id: string | null;
  readonly customer_project_id: string | null;
  readonly candidates: readonly MatchCandidateRecord[];
  /** Why nothing could be linked. Present only when match_state is UNMATCHED. */
  readonly unmatched_reason_code: UnmatchedReasonCode | null;
}

export const UNMATCHED_REASON_CODE = [
  'NO_LINKING_IDENTIFIER_IN_CHARGE',
  'EXTERNAL_LEAD_ID_NOT_FOUND',
  'ALL_CANDIDATES_REJECTED',
  'NOT_UNMATCHED',
] as const;
export type UnmatchedReasonCode = (typeof UNMATCHED_REASON_CODE)[number];

export interface MatchDecisionInput {
  readonly match_candidate_id: string;
  readonly decision: 'CONFIRMED' | 'REJECTED';
  readonly decided_at: Instant;
  readonly decided_by: string;
  readonly note_code: NoteCode;
}
