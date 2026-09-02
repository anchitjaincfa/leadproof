/**
 * LEADPROOF — FEE -> LEAD MATCHING (0..1 lead per fee)
 *
 * OWNER: Agent 5.
 *
 * ORDER OF OPERATIONS, and it is not negotiable:
 *   1. `external_lead_id` on the charge names a lead we hold  -> CONFIRMED, basis EXTERNAL_LEAD_ID
 *   2. `external_lead_id` names a lead we do NOT hold          -> UNMATCHED (never a guess)
 *   3. no lead id, but `external_project_id` names a project   -> PROPOSED, one candidate per lead
 *   4. no ids, but the charge carries a registry phone that
 *      exactly equals a lead's phone and the fee falls inside
 *      that lead's fee window                                  -> PROPOSED
 *   5. otherwise                                               -> UNMATCHED, first class
 *
 * Steps 3 and 4 are exact equality on closed-registry values, not fuzzy matching. They produce a
 * PROPOSAL that a human must confirm. Nothing in this file can produce CONFIRMED except step 1.
 */

import type { MatchState } from '@/contracts/enums';
import type { Instant, LeadFeeInput } from '@/contracts/evaluation';
import { internalId } from '@/engine/ingest/ids';
import type { NormalizedChargeRow, NormalizedLeadRow } from '@/engine/ingest/types';
import { normalizePhoneE164 } from './normalize';
import {
  AUTO_CONFIRMING_BASES,
  type FeeMatchAggregate,
  type MatchBasis,
  type MatchCandidateRecord,
  type MatchDecisionInput,
  type UnmatchedReasonCode,
} from './types';

/** CONTRACT.md §2 — a fee can only belong to a lead delivered at most 45 days earlier. */
const FEE_WINDOW_MS = 45 * 24 * 60 * 60 * 1000;

export interface MatchFeesInput {
  readonly charges: readonly NormalizedChargeRow[];
  readonly leads: readonly NormalizedLeadRow[];
  /** Injected clock instant recorded on every candidate. Never Date.now(). */
  readonly proposed_at: Instant;
}

function candidateId(external_fee_id: string, ordinal: number): string {
  return `${internalId('case', external_fee_id)}-mc-${ordinal}`;
}

function confidenceFor(basis: MatchBasis): number {
  // Queue ordering only. `deriveMatchState` never reads this.
  switch (basis) {
    case 'EXTERNAL_LEAD_ID':
      return 1;
    case 'EXTERNAL_PROJECT_ID':
      return 0.6;
    case 'EXACT_PHONE_IN_FEE_WINDOW':
      return 0.4;
    default:
      return 0;
  }
}

/**
 * The fee's state is a pure function of its candidates' decisions. A REJECTED candidate removes
 * only itself: rejecting A leaves B able to become CONFIRMED.
 */
export function deriveMatchState(candidates: readonly MatchCandidateRecord[]): MatchState {
  if (candidates.some((candidate) => candidate.decision === 'CONFIRMED')) return 'CONFIRMED';
  if (candidates.some((candidate) => candidate.decision === 'PENDING')) return 'PROPOSED';
  return 'UNMATCHED';
}

function confirmedLeadId(candidates: readonly MatchCandidateRecord[]): string | null {
  const confirmed = candidates.find((candidate) => candidate.decision === 'CONFIRMED');
  return confirmed === undefined ? null : confirmed.lead_id;
}

function unmatchedReason(
  charge: NormalizedChargeRow,
  candidates: readonly MatchCandidateRecord[],
  state: MatchState,
): UnmatchedReasonCode | null {
  if (state !== 'UNMATCHED') return null;
  if (candidates.length > 0) return 'ALL_CANDIDATES_REJECTED';
  if (charge.external_lead_id !== null) return 'EXTERNAL_LEAD_ID_NOT_FOUND';
  return 'NO_LINKING_IDENTIFIER_IN_CHARGE';
}

function rebuild(
  charge: NormalizedChargeRow,
  candidates: readonly MatchCandidateRecord[],
  leadsById: ReadonlyMap<string, NormalizedLeadRow>,
): FeeMatchAggregate {
  const match_state = deriveMatchState(candidates);
  const lead_id = confirmedLeadId(candidates);
  const lead = lead_id === null ? undefined : leadsById.get(lead_id);
  return {
    lead_fee_id: charge.fee.lead_fee_id,
    external_fee_id: charge.fee.external_fee_id,
    match_state,
    lead_id,
    customer_project_id: lead === undefined ? null : lead.lead.customer_project_id,
    candidates,
    unmatched_reason_code: unmatchedReason(charge, candidates, match_state),
  };
}

export function matchFeesToLeads(input: MatchFeesInput): readonly FeeMatchAggregate[] {
  const leadsByExternalId = new Map<string, NormalizedLeadRow>();
  const leadsByProject = new Map<string, NormalizedLeadRow[]>();
  const leadsByPhone = new Map<string, NormalizedLeadRow[]>();
  const leadsById = new Map<string, NormalizedLeadRow>();

  for (const lead of input.leads) {
    leadsByExternalId.set(lead.external_lead_id, lead);
    leadsById.set(lead.lead.lead_id, lead);
    const byProject = leadsByProject.get(lead.external_project_id) ?? [];
    byProject.push(lead);
    leadsByProject.set(lead.external_project_id, byProject);
    const phone = normalizePhoneE164(lead.identity.phone_e164);
    if (phone !== null) {
      const byPhone = leadsByPhone.get(phone) ?? [];
      byPhone.push(lead);
      leadsByPhone.set(phone, byPhone);
    }
  }

  return input.charges.map((charge) => {
    const candidates = proposeCandidates(charge, {
      leadsByExternalId,
      leadsByProject,
      leadsByPhone,
      proposed_at: input.proposed_at,
    });
    return rebuild(charge, candidates, leadsById);
  });
}

interface LeadIndexes {
  readonly leadsByExternalId: ReadonlyMap<string, NormalizedLeadRow>;
  readonly leadsByProject: ReadonlyMap<string, readonly NormalizedLeadRow[]>;
  readonly leadsByPhone: ReadonlyMap<string, readonly NormalizedLeadRow[]>;
  readonly proposed_at: Instant;
}

function makeCandidate(
  charge: NormalizedChargeRow,
  lead: NormalizedLeadRow,
  basis: MatchBasis,
  ordinal: number,
  proposed_at: Instant,
): MatchCandidateRecord {
  const autoConfirms = AUTO_CONFIRMING_BASES.includes(basis);
  return {
    match_candidate_id: candidateId(charge.fee.external_fee_id, ordinal),
    lead_fee_id: charge.fee.lead_fee_id,
    lead_id: lead.lead.lead_id,
    match_basis: basis,
    confidence: confidenceFor(basis),
    proposed_at,
    decision: autoConfirms ? 'CONFIRMED' : 'PENDING',
    decided_at: autoConfirms ? proposed_at : null,
    decided_by: null,
    note_code: null,
  };
}

function withinFeeWindow(charge: NormalizedChargeRow, lead: NormalizedLeadRow): boolean {
  const delivered = Date.parse(lead.lead.lead_delivered_at);
  const incurred = Date.parse(charge.fee.fee_incurred_at);
  return incurred >= delivered && incurred - delivered <= FEE_WINDOW_MS;
}

function proposeCandidates(
  charge: NormalizedChargeRow,
  indexes: LeadIndexes,
): readonly MatchCandidateRecord[] {
  // 1 + 2 — deterministic id match, or nothing. A named-but-missing lead is NEVER guessed at.
  if (charge.external_lead_id !== null) {
    const lead = indexes.leadsByExternalId.get(charge.external_lead_id);
    if (lead === undefined) return [];
    return [makeCandidate(charge, lead, 'EXTERNAL_LEAD_ID', 1, indexes.proposed_at)];
  }

  // 3 — project-keyed proposal. Every lead on the project becomes its own candidate so the
  // operator picks one; rejecting the wrong one leaves the others alive.
  if (charge.external_project_id !== null) {
    const leads = indexes.leadsByProject.get(charge.external_project_id) ?? [];
    const eligible = leads.filter((lead) => withinFeeWindow(charge, lead));
    if (eligible.length > 0) {
      return eligible.map((lead, index) =>
        makeCandidate(charge, lead, 'EXTERNAL_PROJECT_ID', index + 1, indexes.proposed_at),
      );
    }
  }

  // 4 — exact registry-phone equality inside the fee window. Exact, not fuzzy; PROPOSAL only.
  const phone = normalizePhoneE164(charge.customer_phone_e164);
  if (phone !== null) {
    const leads = indexes.leadsByPhone.get(phone) ?? [];
    const eligible = leads.filter((lead) => withinFeeWindow(charge, lead));
    if (eligible.length > 0) {
      return eligible.map((lead, index) =>
        makeCandidate(charge, lead, 'EXACT_PHONE_IN_FEE_WINDOW', index + 1, indexes.proposed_at),
      );
    }
  }

  // 5 — first-class UNMATCHED.
  return [];
}

/**
 * Records a human decision on ONE candidate and re-derives the fee state.
 *
 * Rejecting candidate A never touches candidate B: the rejection is stored on the candidate, so B
 * stays PENDING and the fee stays PROPOSED rather than collapsing to UNMATCHED.
 * Confirming one candidate rejects its siblings, because a fee maps to 0..1 leads.
 */
export function applyMatchDecision(
  aggregate: FeeMatchAggregate,
  decision: MatchDecisionInput,
  charge: NormalizedChargeRow,
  leads: readonly NormalizedLeadRow[],
): FeeMatchAggregate {
  const leadsById = new Map<string, NormalizedLeadRow>(
    leads.map((lead) => [lead.lead.lead_id, lead] as const),
  );
  const target = aggregate.candidates.find(
    (candidate) => candidate.match_candidate_id === decision.match_candidate_id,
  );
  if (target === undefined) return aggregate;

  const next = aggregate.candidates.map((candidate): MatchCandidateRecord => {
    if (candidate.match_candidate_id === decision.match_candidate_id) {
      return {
        ...candidate,
        decision: decision.decision,
        decided_at: decision.decided_at,
        decided_by: decision.decided_by,
        note_code: decision.note_code,
      };
    }
    if (decision.decision === 'CONFIRMED' && candidate.decision === 'PENDING') {
      // 0..1 lead per fee: confirming one closes the siblings, with the reason recorded.
      return {
        ...candidate,
        decision: 'REJECTED',
        decided_at: decision.decided_at,
        decided_by: decision.decided_by,
        note_code: 'MATCH_REJECTED_BY_OPERATOR',
      };
    }
    return candidate;
  });

  return rebuild(charge, next, leadsById);
}

/** Applies the confirmed lead to the fee. A fee only ever acquires a lead here. */
export function resolveFee(
  charge: NormalizedChargeRow,
  aggregate: FeeMatchAggregate,
): LeadFeeInput {
  return { ...charge.fee, lead_id: aggregate.match_state === 'CONFIRMED' ? aggregate.lead_id : null };
}
