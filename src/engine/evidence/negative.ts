/**
 * LEADPROOF — PROVING A NEGATIVE (CONTRACT.md §4c)
 *
 * OWNER: Agent 6 (evidence / provenance / coverage).
 *
 * ============================================================================
 * THE RULE, IN ONE PLACE
 * ============================================================================
 * ABSENCE OF AN EVENT IS PROVABLE ONLY IF THE EVENT STREAM WAS COMPLETELY OBSERVED.
 *
 * "The customer never replied", "the ZIP was not in the service area", "the pro never shared
 * personal contact details" are all claims about something that did NOT happen. Not finding a
 * record is not the same as there being no record. If the messages connector was down for two
 * hours inside the 72-hour window, an empty inbox proves nothing at all — and a credit request
 * built on it will be denied, after the contractor has spent an hour assembling it.
 *
 * So: a negative predicate may PASS only when some piece of its evidence carries
 * `completeness = COMPLETE_FOR_PREDICATE` over the window the claim is about. Otherwise
 * `UNPROVEN` — never `FAIL`, because we do not know it did not happen either.
 *
 * EVERY policy agent calls `canProveNegative`. The rule is implemented exactly once so that Angi
 * and Thumbtack cannot drift apart on what "we didn't find one" means.
 *
 * Pure. No DB. No `Date.now()`.
 */

import type { PredicateCode, PredicateResult } from '@/contracts/enums';
import type { PredicateEvidence } from '@/contracts/evaluation';

/**
 * Predicates whose subject is an ABSENCE. Each asserts that no member of some event or value set
 * exists, which is exactly the shape that cannot be established from an incomplete stream.
 *
 * `REQUESTED_DATE_NOT_FLEXIBLE` is deliberately NOT here: it reads a stated field on the request
 * ("open to other dates"), so its FAIL is an observation, not an absence (§3e).
 */
export const NEGATIVE_PREDICATE_CODES: readonly PredicateCode[] = [
  'PROJECT_ZIP_NOT_IN_SET',
  'LEAD_SERVICE_NOT_IN_ENABLED_SET',
  'NO_PERSONAL_CONTACT_SHARED',
  'NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H',
  'RELAY_FAILURE_EXCLUDED',
];

export function isNegativePredicate(code: PredicateCode): boolean {
  return NEGATIVE_PREDICATE_CODES.includes(code);
}

export const NEGATIVE_PROOF_EXPLANATION = [
  'NEGATIVE_PROVEN_BY_COMPLETE_STREAM',
  'NEGATIVE_DISPROVEN_BY_OBSERVED_EVENT',
  'NEGATIVE_NO_EVIDENCE',
  'NEGATIVE_STREAM_INCOMPLETE',
  'NEGATIVE_STREAM_UNSUPPORTED',
  'NEGATIVE_TEMPORAL_FIT_INSUFFICIENT',
  'NEGATIVE_INTEGRITY_FAILED',
  'NEGATIVE_EVIDENCE_CONFLICT',
] as const;
export type NegativeProofExplanation = (typeof NEGATIVE_PROOF_EXPLANATION)[number];

export interface NegativeProofInput {
  readonly predicate_code: PredicateCode;
  /**
   * `true` when a matching event WAS observed — the negative is disproven and the predicate
   * FAILS. `false` means "we found none", which is a starting point, not a conclusion.
   */
  readonly observed_contradicting_event: boolean;
  /**
   * The `PredicateEvidence` rows produced by `assessEvidence` for THIS predicate. Their
   * `completeness` is the coverage question already answered against the required window.
   */
  readonly evidence: readonly PredicateEvidence[];
}

export interface NegativeProofOutcome {
  readonly result: Extract<PredicateResult, 'PASS' | 'FAIL' | 'UNPROVEN' | 'CONFLICT'>;
  readonly explanation_code: NegativeProofExplanation;
  /** The fact whose complete observation licensed the PASS. `null` unless `result === 'PASS'`. */
  readonly proving_fact_id: string | null;
}

/** Only a fact that describes the right moment can license an absence claim. */
const SUFFICIENT_TEMPORAL_FIT: ReadonlySet<PredicateEvidence['temporal_fit']> = new Set<
  PredicateEvidence['temporal_fit']
>(['AT_ANCHOR', 'COVERS_ANCHOR']);

/**
 * THE HELPER EVERY POLICY AGENT CALLS FOR A NEGATIVE PREDICATE.
 *
 * Signature:
 *   canProveNegative(input: NegativeProofInput): NegativeProofOutcome
 *
 * Decision order (first match wins):
 *   1. a contradicting event was observed              -> FAIL
 *   2. no evidence at all                              -> UNPROVEN
 *   3. any evidence in UNRESOLVED conflict             -> CONFLICT   (§4a will rank it)
 *   4. some evidence is COMPLETE_FOR_PREDICATE, whole
 *      over the required window, temporally fitting
 *      and not integrity-FAILED                        -> PASS
 *   5. otherwise                                       -> UNPROVEN, with the blocking reason
 *
 * There is no path from "we looked and found nothing" to PASS that does not go through
 * `COMPLETE_FOR_PREDICATE`. That is the whole point of the function.
 */
export function canProveNegative(input: NegativeProofInput): NegativeProofOutcome {
  const { observed_contradicting_event, evidence } = input;

  // 1. We saw the thing the predicate denies. That is a real FAIL, not an absence of proof.
  if (observed_contradicting_event) {
    return {
      result: 'FAIL',
      explanation_code: 'NEGATIVE_DISPROVEN_BY_OBSERVED_EVENT',
      proving_fact_id: null,
    };
  }

  // 2. Nothing was even offered. An empty hand is not a complete stream.
  if (evidence.length === 0) {
    return {
      result: 'UNPROVEN',
      explanation_code: 'NEGATIVE_NO_EVIDENCE',
      proving_fact_id: null,
    };
  }

  // 3. Contradictory live facts must surface, never be resolved by preference.
  if (evidence.some((e) => e.conflict_state === 'UNRESOLVED')) {
    return {
      result: 'CONFLICT',
      explanation_code: 'NEGATIVE_EVIDENCE_CONFLICT',
      proving_fact_id: null,
    };
  }

  const complete = evidence.filter((e) => e.completeness === 'COMPLETE_FOR_PREDICATE');

  // 5a. THE RULE. Partial or unknown coverage can never establish an absence.
  if (complete.length === 0) {
    const anyPartial = evidence.some((e) => e.completeness === 'PARTIAL');
    return {
      result: 'UNPROVEN',
      explanation_code: anyPartial ? 'NEGATIVE_STREAM_INCOMPLETE' : 'NEGATIVE_STREAM_UNSUPPORTED',
      proving_fact_id: null,
    };
  }

  const intact = complete.filter((e) => e.integrity !== 'FAILED');
  if (intact.length === 0) {
    return {
      result: 'UNPROVEN',
      explanation_code: 'NEGATIVE_INTEGRITY_FAILED',
      proving_fact_id: null,
    };
  }

  // 5b. A complete stream observed at the WRONG TIME proves nothing about the anchor.
  //     AFTER_ONLY in particular can never support a predicate about an earlier instant.
  const fitting = intact.filter((e) => SUFFICIENT_TEMPORAL_FIT.has(e.temporal_fit));
  if (fitting.length === 0) {
    return {
      result: 'UNPROVEN',
      explanation_code: 'NEGATIVE_TEMPORAL_FIT_INSUFFICIENT',
      proving_fact_id: null,
    };
  }

  // 4. Complete, intact, contemporaneous, uncontradicted. Only now may an absence be asserted.
  return {
    result: 'PASS',
    explanation_code: 'NEGATIVE_PROVEN_BY_COMPLETE_STREAM',
    proving_fact_id: fitting[0].fact_id,
  };
}
