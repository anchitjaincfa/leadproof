/**
 * LEADPROOF — DRAFT BUILDER
 *
 * OWNER: Agent 7.
 *
 * Deterministic. No model, no randomness, no `Date.now()`. The ONLY way to obtain a draft is to
 * pass a run in which the ground rolled up to SUPPORTED under CONTRACT.md §4a, so an unsupported
 * or explicitly ineligible ground cannot produce one.
 */

import type { Custodian, Issuer, PredicateCode } from '@/contracts/enums';
import { canonicalize } from './canonical';
import { buildCitations, findGround, passingPredicateCodes, type CitationSeed } from './provenance';
import { checkGroundIsDraftable, checkProhibitedClaims, type ProhibitedClaim } from './prohibited';
import { renderSlotValue } from './render';
import { buildClipboard, buildSubmissionFieldSet, MARKETPLACE_DISPLAY_NAME, maxAttachmentsFor, formCodeFor, selectAttachments } from './submission';
import { templateFor, type SentenceForm } from './templates';
import {
  DRAFT_ACTIONS,
  ENGINE_DERIVED_SLOTS,
  type Draft,
  type DraftBuildInput,
  type DraftSentence,
  type DraftSlotValue,
  type SlotCode,
} from './types';

export type DraftBuildResult =
  | { readonly ok: true; readonly draft: Draft }
  | { readonly ok: false; readonly rejections: readonly ProhibitedClaim[] };

function blankClaim(): Omit<ProhibitedClaim, 'code'> {
  return { sentence_ordinal: null, slot_code: null, predicate_code: null, fact_id: null, matched_term: null };
}

function formIsSatisfiable(
  form: SentenceForm,
  slots: ReadonlyMap<SlotCode, DraftSlotValue>,
  passing: ReadonlySet<PredicateCode>,
): boolean {
  return (
    form.required_slots.every((s) => ENGINE_DERIVED_SLOTS.includes(s) || slots.has(s)) &&
    form.predicate_codes.every((p) => passing.has(p))
  );
}

export function buildDraft(input: DraftBuildInput): DraftBuildResult {
  const gate = checkGroundIsDraftable(input.run, input.ground_code);
  if (gate.length > 0) return { ok: false, rejections: gate };

  const ground = findGround(input.run, input.ground_code);
  const template = templateFor(input.ground_code);
  if (ground === undefined || template === undefined) {
    return { ok: false, rejections: [{ code: 'NO_GROUND_EVALUATION', ...blankClaim() }] };
  }

  const slots = new Map<SlotCode, DraftSlotValue>();
  for (const slot of input.slots) {
    if (ENGINE_DERIVED_SLOTS.includes(slot.slot)) continue;
    slots.set(slot.slot, slot);
  }
  // Engine-derived slots come from the run, never from the caller.
  slots.set('MARKETPLACE_NAME', {
    slot: 'MARKETPLACE_NAME',
    value: { kind: 'CODE', code: MARKETPLACE_DISPLAY_NAME[input.marketplace] },
    predicate_code: null,
    fact_ids: [],
  });
  slots.set('POLICY_VERSION_CODE', {
    slot: 'POLICY_VERSION_CODE',
    value: { kind: 'CODE', code: ground.policy_version_code },
    predicate_code: null,
    fact_ids: [],
  });
  slots.set('REASON_LABEL', {
    slot: 'REASON_LABEL',
    value: { kind: 'CODE', code: template.reason_label },
    predicate_code: null,
    fact_ids: [],
  });

  const passing = passingPredicateCodes(ground);
  const sentences: DraftSentence[] = [];
  const seeds: CitationSeed[] = [];
  const rejections: ProhibitedClaim[] = [];

  template.sentences.forEach((sentenceTemplate, i) => {
    const ordinal = i + 1;
    const form = sentenceTemplate.forms.find((f) => formIsSatisfiable(f, slots, passing));
    if (form === undefined) {
      const fallback = sentenceTemplate.forms[0];
      if (fallback !== undefined) {
        for (const required of fallback.required_slots) {
          if (!ENGINE_DERIVED_SLOTS.includes(required) && !slots.has(required)) {
            rejections.push({
              ...blankClaim(),
              code: 'MISSING_SLOT_VALUE',
              sentence_ordinal: ordinal,
              slot_code: required,
            });
          }
        }
        for (const predicate of fallback.predicate_codes) {
          if (!passing.has(predicate)) {
            rejections.push({
              ...blankClaim(),
              code: 'SLOT_PREDICATE_NOT_PASSING',
              sentence_ordinal: ordinal,
              predicate_code: predicate,
            });
          }
        }
      }
      return;
    }

    let text = '';
    const usedSlots: SlotCode[] = [];
    const factIds = new Set<string>();
    for (const segment of form.segments) {
      if (segment.kind === 'LITERAL') {
        text += segment.text;
        continue;
      }
      const value = slots.get(segment.slot);
      if (value === undefined) {
        rejections.push({
          ...blankClaim(),
          code: 'MISSING_SLOT_VALUE',
          sentence_ordinal: ordinal,
          slot_code: segment.slot,
        });
        continue;
      }
      text += renderSlotValue(value.value);
      usedSlots.push(segment.slot);
      if (ENGINE_DERIVED_SLOTS.includes(segment.slot)) continue;
      for (const factId of value.fact_ids) {
        factIds.add(factId);
        seeds.push({
          fact_id: factId,
          predicate_code: value.predicate_code,
          slot_code: segment.slot,
          sentence_ordinal: ordinal,
        });
      }
    }

    sentences.push({
      ordinal,
      role: sentenceTemplate.role,
      text,
      is_factual: sentenceTemplate.is_factual,
      slot_codes: [...new Set(usedSlots)],
      predicate_codes: [...form.predicate_codes],
      fact_ids: [...factIds].sort(),
    });
  });

  if (rejections.length > 0) return { ok: false, rejections };

  const factMeta = new Map<string, { issuer: Issuer; custodian: Custodian }>();
  for (const fact of input.facts) factMeta.set(fact.fact_id, { issuer: fact.issuer, custodian: fact.custodian });
  const citations = buildCitations(seeds, ground, factMeta);

  const formCode = formCodeFor(input.marketplace, ground.resolution_path);
  const { checklist, omitted } = selectAttachments(input.attachments, ground, maxAttachmentsFor(formCode));

  const narrative = sentences.map((s) => s.text).join(' ');
  const submission = buildSubmissionFieldSet({
    marketplace: input.marketplace,
    resolution_path: ground.resolution_path,
    ground_code: input.ground_code,
    lead_external_id: input.lead_external_id,
    external_project_id: input.external_project_id,
    fee_external_id: input.fee_external_id,
    fee_amount: input.fee_amount,
    narrative,
    attachment_count: checklist.length,
  });

  const body = {
    tenant_id: input.tenant_id,
    claim_case_id: input.claim_case_id,
    lead_fee_id: input.run.lead_fee_id,
    evaluation_run_id: input.run.run_id,
    ground_code: input.ground_code,
    marketplace: input.marketplace,
    resolution_path: ground.resolution_path,
    policy_version_id: ground.policy_version_id,
    policy_version_code: ground.policy_version_code,
    submission,
    narrative,
    sentences,
    citations,
    attachment_checklist: checklist,
    attachments_omitted: omitted,
    clipboard: buildClipboard(submission, narrative, checklist),
    available_actions: DRAFT_ACTIONS,
    requested_amount_minor: input.fee_amount.amount_minor,
    created_at: input.clock,
    created_by: input.created_by,
    simulated: true as const,
  };

  const draft: Draft = { ...body, canonical_payload: canonicalize(body) };

  const postChecks = checkProhibitedClaims(draft, {
    run: input.run,
    ground_code: input.ground_code,
    facts: input.facts,
    slots: [...slots.values()],
  });
  if (postChecks.length > 0) return { ok: false, rejections: postChecks };

  return { ok: true, draft };
}
