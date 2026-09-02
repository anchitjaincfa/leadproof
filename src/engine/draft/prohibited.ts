/**
 * LEADPROOF — PROHIBITED-CLAIMS CHECKER
 *
 * OWNER: Agent 7.
 *
 * This is NOT a tone linter. It rejects a draft that:
 *   (a) contains complaint language or asserts entitlement,
 *   (b) asserts a fact with no backing `predicate_evidence`,
 *   (c) cites a ground whose policy_basis is EXPLICITLY_INELIGIBLE.
 *
 * And it makes it IMPOSSIBLE to generate a draft for a ground whose result is not SUPPORTED:
 * `checkGroundIsDraftable` runs before a single sentence is rendered, and `buildDraft` returns
 * its rejections instead of a draft.
 */

import type { GroundCode, PredicateCode } from '@/contracts/enums';
import type { EvaluationRun, EvidenceFact } from '@/contracts/evaluation';
import { evidenceIndex, findGround } from './provenance';
import { MAX_SENTENCES, MIN_SENTENCES, templateFor } from './templates';
import { ENGINE_DERIVED_SLOTS, type Draft, type DraftSlotValue, type SlotCode } from './types';

export type ProhibitedClaimCode =
  | 'NO_GROUND_EVALUATION'
  | 'GROUND_NOT_SUPPORTED'
  | 'GROUND_EXPLICITLY_INELIGIBLE'
  | 'GROUND_POLICY_NOT_CURRENT'
  | 'AUTOMATIC_PATH_HAS_NO_SUBMISSION'
  | 'NO_TEMPLATE_FOR_GROUND'
  | 'SENTENCE_COUNT_OUT_OF_RANGE'
  | 'UNBACKED_FACTUAL_SENTENCE'
  | 'MISSING_SLOT_VALUE'
  | 'UNBACKED_FACT_SLOT'
  | 'FACT_NOT_IN_EVIDENCE_SET'
  | 'SLOT_PREDICATE_NOT_IN_GROUND'
  | 'SLOT_PREDICATE_NOT_PASSING'
  | 'SLOT_FACT_NOT_IN_PREDICATE_EVIDENCE'
  | 'IDENTIFICATION_FACT_NOT_MARKETPLACE_ISSUED'
  | 'COMPLAINT_LANGUAGE'
  | 'ENTITLEMENT_ASSERTION'
  | 'ATTACHMENT_LIMIT_EXCEEDED'
  | 'ATTACHMENT_NOT_LINKED_TO_EVIDENCE';

export interface ProhibitedClaim {
  readonly code: ProhibitedClaimCode;
  readonly sentence_ordinal: number | null;
  readonly slot_code: SlotCode | null;
  readonly predicate_code: PredicateCode | null;
  readonly fact_id: string | null;
  /** A member of a closed lexicon, never operator-authored text. */
  readonly matched_term: string | null;
}

/**
 * A complaint is a story about how the pro feels. A claim is a mismatch between a fact and a
 * stated policy condition. Only the second one gets approved, so the first is rejected outright.
 */
export const COMPLAINT_LEXICON: readonly string[] = [
  'unfair',
  'unacceptable',
  'outrageous',
  'ridiculous',
  'absurd',
  'scam',
  'fraud',
  'cheated',
  'stealing',
  'robbed',
  'robbery',
  'extortion',
  'predatory',
  'terrible',
  'awful',
  'horrible',
  'worst',
  'useless',
  'garbage',
  'pathetic',
  'incompetent',
  'disgraceful',
  'disgusting',
  'appalling',
  'furious',
  'angry',
  'frustrated',
  'frustrating',
  'disappointed',
  'disappointing',
  'complaint',
  'complain',
  'sick of',
  'fed up',
  'waste of money',
  'wasting my money',
  'never again',
  'ashamed',
  'sucks',
  'rip off',
  'ripoff',
  'refuse to pay',
  'i demand',
  'you people',
  'how dare',
];

/** CONTRACT.md §0.6 — nothing may assert entitlement. There is no ELIGIBLE. */
export const ENTITLEMENT_LEXICON: readonly string[] = [
  'entitled',
  'entitlement',
  'you owe',
  'owe me',
  'you must refund',
  'must be refunded',
  'will be refunded',
  'required to refund',
  'obligated to refund',
  'obliged to refund',
  'guaranteed refund',
  'deserve a refund',
  'eligible for a refund',
  'eligible for a credit',
];

/** Two or more whitespace-separated ALL-CAPS words. Identifiers like LEAD-0001 do not match. */
const SHOUTING = /(?:^|\s)[A-Z]{4,}(?:\s+[A-Z]{4,})+(?=\s|$|[.,;:])/;

export function scanLexicon(text: string, lexicon: readonly string[]): readonly string[] {
  const haystack = text.toLowerCase();
  return lexicon.filter((term) => haystack.includes(term));
}

/**
 * Runs BEFORE rendering. A ground that is not SUPPORTED can never produce a draft.
 */
export function checkGroundIsDraftable(run: EvaluationRun, ground_code: GroundCode): readonly ProhibitedClaim[] {
  const blank = { sentence_ordinal: null, slot_code: null, predicate_code: null, fact_id: null, matched_term: null };
  const ground = findGround(run, ground_code);
  if (ground === undefined) return [{ code: 'NO_GROUND_EVALUATION', ...blank }];

  const rejections: ProhibitedClaim[] = [];
  if (ground.policy_basis === 'EXPLICITLY_INELIGIBLE') {
    rejections.push({ code: 'GROUND_EXPLICITLY_INELIGIBLE', ...blank });
  }
  if (ground.result !== 'SUPPORTED') {
    rejections.push({ code: 'GROUND_NOT_SUPPORTED', ...blank });
  }
  if (ground.policy_state !== 'CURRENT') {
    rejections.push({ code: 'GROUND_POLICY_NOT_CURRENT', ...blank });
  }
  if (ground.resolution_path === 'AUTOMATIC') {
    rejections.push({ code: 'AUTOMATIC_PATH_HAS_NO_SUBMISSION', ...blank });
  }
  if (templateFor(ground_code) === undefined) {
    rejections.push({ code: 'NO_TEMPLATE_FOR_GROUND', ...blank });
  }
  return rejections;
}

export interface ProhibitedClaimContext {
  readonly run: EvaluationRun;
  readonly ground_code: GroundCode;
  readonly facts: readonly EvidenceFact[];
  readonly slots: readonly DraftSlotValue[];
}

/** Runs AFTER rendering, over the finished draft. Defence in depth against template drift. */
export function checkProhibitedClaims(draft: Draft, context: ProhibitedClaimContext): readonly ProhibitedClaim[] {
  const blank = { sentence_ordinal: null, slot_code: null, predicate_code: null, fact_id: null, matched_term: null };
  const rejections: ProhibitedClaim[] = [...checkGroundIsDraftable(context.run, context.ground_code)];

  const ground = findGround(context.run, context.ground_code);
  if (ground === undefined) return rejections;

  if (draft.sentences.length < MIN_SENTENCES || draft.sentences.length > MAX_SENTENCES) {
    rejections.push({ code: 'SENTENCE_COUNT_OUT_OF_RANGE', ...blank });
  }

  const factById = new Map<string, EvidenceFact>();
  for (const fact of context.facts) factById.set(fact.fact_id, fact);

  const slotByCode = new Map<SlotCode, DraftSlotValue>();
  for (const slot of context.slots) slotByCode.set(slot.slot, slot);

  const index = evidenceIndex(ground);
  const predicateByCode = new Map<PredicateCode, (typeof ground.predicates)[number]>();
  for (const predicate of ground.predicates) predicateByCode.set(predicate.predicate_code, predicate);

  for (const sentence of draft.sentences) {
    if (!sentence.is_factual) continue;
    if (sentence.fact_ids.length === 0) {
      rejections.push({ ...blank, code: 'UNBACKED_FACTUAL_SENTENCE', sentence_ordinal: sentence.ordinal });
    }
    for (const slotCode of sentence.slot_codes) {
      if (ENGINE_DERIVED_SLOTS.includes(slotCode)) continue;
      const value = slotByCode.get(slotCode);
      if (value === undefined) {
        rejections.push({ ...blank, code: 'MISSING_SLOT_VALUE', sentence_ordinal: sentence.ordinal, slot_code: slotCode });
        continue;
      }
      if (value.fact_ids.length === 0) {
        rejections.push({ ...blank, code: 'UNBACKED_FACT_SLOT', sentence_ordinal: sentence.ordinal, slot_code: slotCode });
        continue;
      }
      for (const factId of value.fact_ids) {
        const fact = factById.get(factId);
        if (fact === undefined) {
          rejections.push({
            ...blank,
            code: 'FACT_NOT_IN_EVIDENCE_SET',
            sentence_ordinal: sentence.ordinal,
            slot_code: slotCode,
            fact_id: factId,
          });
          continue;
        }
        if (value.predicate_code === null) {
          // An identification claim carries no predicate, so it may rest ONLY on the
          // marketplace's own record — never on something a human typed in.
          if (fact.issuer !== 'MARKETPLACE' || fact.custodian !== 'MARKETPLACE') {
            rejections.push({
              ...blank,
              code: 'IDENTIFICATION_FACT_NOT_MARKETPLACE_ISSUED',
              sentence_ordinal: sentence.ordinal,
              slot_code: slotCode,
              fact_id: factId,
            });
          }
          continue;
        }
        const predicate = predicateByCode.get(value.predicate_code);
        if (predicate === undefined) {
          rejections.push({
            ...blank,
            code: 'SLOT_PREDICATE_NOT_IN_GROUND',
            sentence_ordinal: sentence.ordinal,
            slot_code: slotCode,
            predicate_code: value.predicate_code,
          });
          continue;
        }
        if (predicate.result !== 'PASS' && predicate.result !== 'NOT_APPLICABLE') {
          rejections.push({
            ...blank,
            code: 'SLOT_PREDICATE_NOT_PASSING',
            sentence_ordinal: sentence.ordinal,
            slot_code: slotCode,
            predicate_code: value.predicate_code,
          });
        }
        if (index.get(`${value.predicate_code}|${factId}`) === undefined) {
          rejections.push({
            ...blank,
            code: 'SLOT_FACT_NOT_IN_PREDICATE_EVIDENCE',
            sentence_ordinal: sentence.ordinal,
            slot_code: slotCode,
            predicate_code: value.predicate_code,
            fact_id: factId,
          });
        }
      }
    }
  }

  for (const term of scanLexicon(draft.narrative, COMPLAINT_LEXICON)) {
    rejections.push({ ...blank, code: 'COMPLAINT_LANGUAGE', matched_term: term });
  }
  if (draft.narrative.includes('!')) {
    rejections.push({ ...blank, code: 'COMPLAINT_LANGUAGE', matched_term: '!' });
  }
  if (SHOUTING.test(draft.narrative)) {
    rejections.push({ ...blank, code: 'COMPLAINT_LANGUAGE', matched_term: 'ALL_CAPS' });
  }
  for (const term of scanLexicon(draft.narrative, ENTITLEMENT_LEXICON)) {
    rejections.push({ ...blank, code: 'ENTITLEMENT_ASSERTION', matched_term: term });
  }

  const cap = draft.submission.max_attachments;
  if (cap !== null && draft.attachment_checklist.length > cap) {
    rejections.push({ ...blank, code: 'ATTACHMENT_LIMIT_EXCEEDED' });
  }
  for (const item of draft.attachment_checklist) {
    if (item.fact_ids.length === 0 || item.fact_ids.some((id) => !factById.has(id))) {
      rejections.push({ ...blank, code: 'ATTACHMENT_NOT_LINKED_TO_EVIDENCE', fact_id: item.artifact_id });
    }
  }

  return rejections;
}
