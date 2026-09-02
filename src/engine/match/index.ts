/**
 * LEADPROOF — MATCHING PUBLIC SURFACE
 *
 * OWNER: Agent 5 (`src/engine/match/**`).
 */

export {
  identityKey,
  normalizeAddress,
  normalizeExternalId,
  normalizeName,
  normalizePhoneE164,
  normalizeZip,
} from './normalize';
export type { IdentityKey } from './normalize';

export {
  applyMatchDecision,
  deriveMatchState,
  matchFeesToLeads,
  resolveFee,
} from './matchFees';
export type { MatchFeesInput } from './matchFees';

export {
  deriveContactAggregate,
  firstCustomerReplyAt,
  firstProCallAt,
  groupEventsByProject,
  inScope,
  isCustomerReply,
  isProCall,
  isProResponse,
} from './contactAggregates';
export type { ContactAggregate, ProScopeFilter } from './contactAggregates';

export {
  AUTO_CONFIRMING_BASES,
  MATCH_BASIS,
  MATCH_DECISION,
  UNMATCHED_REASON_CODE,
} from './types';
export type {
  FeeMatchAggregate,
  MatchBasis,
  MatchCandidateRecord,
  MatchDecision,
  MatchDecisionInput,
  UnmatchedReasonCode,
} from './types';
