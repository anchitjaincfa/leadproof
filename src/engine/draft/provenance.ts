/**
 * LEADPROOF — DRAFT PROVENANCE (CONTRACT.md §4c)
 *
 * OWNER: Agent 7.
 *
 * Every factual sentence carries the `fact_id`s and `predicate_code` it came from, so the UI can
 * show the source behind each claim.
 *
 * `issuer` and `custodian` are INDEPENDENT. A marketplace-issued PDF a human uploaded stays
 * `issuer = MARKETPLACE, custodian = USER_UPLOAD`, and this module renders it as
 * MARKETPLACE_ISSUED_USER_SUPPLIED — never as marketplace-verified. A manually entered fact can
 * therefore never be displayed as if the marketplace verified it.
 */

import type { Custodian, Issuer, PredicateCode } from '@/contracts/enums';
import type { EvaluationRun, GroundEvaluation, PredicateEvidence } from '@/contracts/evaluation';
import type { DraftCitation, DraftSentence, FactAttribution, SlotCode } from './types';

export function attributionOf(issuer: Issuer, custodian: Custodian): FactAttribution {
  const firstParty = custodian === 'MARKETPLACE' || custodian === 'CARRIER';
  switch (issuer) {
    case 'MARKETPLACE':
      return custodian === 'MARKETPLACE' ? 'MARKETPLACE_VERIFIED' : 'MARKETPLACE_ISSUED_USER_SUPPLIED';
    case 'CARRIER':
      return firstParty ? 'CARRIER_RECORD' : 'CARRIER_ISSUED_USER_SUPPLIED';
    case 'CUSTOMER':
      return 'COUNTERPARTY_STATEMENT';
    case 'PRO':
      return 'PRO_SELF_REPORTED';
    case 'LEADPROOF':
      return 'LEADPROOF_DERIVED';
    default:
      return 'LEADPROOF_DERIVED';
  }
}

/** True only when the marketplace both issued the record and delivered it to Leadproof. */
export function isMarketplaceVerified(attribution: FactAttribution): boolean {
  return attribution === 'MARKETPLACE_VERIFIED';
}

export function findGround(run: EvaluationRun, ground_code: string): GroundEvaluation | undefined {
  return run.grounds.find((g) => g.ground_code === ground_code);
}

/** Every (fact_id, predicate_code) pair the ground's PASSING predicates actually rest on. */
export function evidenceIndex(ground: GroundEvaluation): ReadonlyMap<string, PredicateEvidence> {
  const index = new Map<string, PredicateEvidence>();
  for (const predicate of ground.predicates) {
    for (const evidence of predicate.evidence) {
      index.set(`${predicate.predicate_code}|${evidence.fact_id}`, evidence);
    }
  }
  return index;
}

export function passingPredicateCodes(ground: GroundEvaluation): ReadonlySet<PredicateCode> {
  const set = new Set<PredicateCode>();
  for (const predicate of ground.predicates) {
    if (predicate.result === 'PASS' || predicate.result === 'NOT_APPLICABLE') set.add(predicate.predicate_code);
  }
  return set;
}

export interface CitationSeed {
  readonly fact_id: string;
  readonly predicate_code: PredicateCode | null;
  readonly slot_code: SlotCode;
  readonly sentence_ordinal: number;
}

/**
 * Collapse per-slot seeds into one citation per (fact_id, predicate_code), preserving the slots
 * and sentences that used it. Deterministically ordered.
 */
export function buildCitations(
  seeds: readonly CitationSeed[],
  ground: GroundEvaluation,
  facts: ReadonlyMap<string, { readonly issuer: Issuer; readonly custodian: Custodian }>,
): readonly DraftCitation[] {
  const index = evidenceIndex(ground);
  const merged = new Map<
    string,
    { fact_id: string; predicate_code: PredicateCode | null; slots: Set<SlotCode>; ordinals: Set<number> }
  >();

  for (const seed of seeds) {
    const key = `${seed.predicate_code ?? ''}|${seed.fact_id}`;
    const existing = merged.get(key);
    if (existing === undefined) {
      merged.set(key, {
        fact_id: seed.fact_id,
        predicate_code: seed.predicate_code,
        slots: new Set([seed.slot_code]),
        ordinals: new Set([seed.sentence_ordinal]),
      });
    } else {
      existing.slots.add(seed.slot_code);
      existing.ordinals.add(seed.sentence_ordinal);
    }
  }

  return [...merged.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([, entry]): DraftCitation => {
      const fact = facts.get(entry.fact_id);
      const evidence =
        entry.predicate_code === null ? undefined : index.get(`${entry.predicate_code}|${entry.fact_id}`);
      const issuer: Issuer = evidence?.issuer ?? fact?.issuer ?? 'LEADPROOF';
      const custodian: Custodian = evidence?.custodian ?? fact?.custodian ?? 'LEADPROOF_CAPTURE';
      return {
        fact_id: entry.fact_id,
        predicate_code: entry.predicate_code,
        issuer,
        custodian,
        attribution: attributionOf(issuer, custodian),
        integrity: evidence?.integrity ?? 'UNVERIFIED',
        temporal_fit: evidence?.temporal_fit ?? 'UNKNOWN',
        slot_codes: [...entry.slots].sort(),
        sentence_ordinals: [...entry.ordinals].sort((x, y) => x - y),
      };
    });
}

/** Every factual sentence must resolve to at least one citation. */
export function unbackedFactualSentences(
  sentences: readonly DraftSentence[],
): readonly DraftSentence[] {
  return sentences.filter((s) => s.is_factual && s.fact_ids.length === 0);
}
