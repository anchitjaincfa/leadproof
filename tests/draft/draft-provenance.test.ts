import { describe, expect, it } from 'vitest';
import { buildDraft, GROUND_TEMPLATES, THUMBTACK_MAX_SCREENSHOTS } from '@/engine/draft';
import type { GroundCode, PredicateCode } from '@/contracts/enums';
import type { DraftSlotValue } from '@/engine/draft';
import {
  CALL_FACT,
  CLOCK,
  DELIVERED_AT,
  FEE_FACT,
  PHONE_FACT,
  attachment,
  invalidPhoneInput,
  makeFact,
  makeGround,
  makePredicate,
  makeRun,
} from './helpers';

describe('draft-provenance', () => {
  it('builds a four-sentence, slot-filled draft for a SUPPORTED ground', () => {
    const result = buildDraft(invalidPhoneInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { draft } = result;

    expect(draft.sentences).toHaveLength(4);
    expect(draft.sentences.map((s) => s.role)).toEqual([
      'IDENTIFICATION',
      'FACT_STATEMENT',
      'FACT_STATEMENT',
      'REQUEST_STATEMENT',
    ]);
    expect(draft.narrative).toContain('FEE-0001');
    expect(draft.narrative).toContain('$80.00');
    expect(draft.narrative).toContain('the carrier returned disconnected');
    expect(draft.narrative).toContain('TT-2026-07');
    expect(draft.simulated).toBe(true);
  });

  it('carries the fact_ids and predicate_code behind every factual sentence', () => {
    const result = buildDraft(invalidPhoneInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    for (const sentence of result.draft.sentences) {
      if (!sentence.is_factual) continue;
      expect(sentence.fact_ids.length).toBeGreaterThan(0);
    }
    const carrierSentence = result.draft.sentences[2];
    expect(carrierSentence.fact_ids).toContain('fact-call');
    expect(carrierSentence.predicate_codes).toContain('CARRIER_INVALID_RESULT' as PredicateCode);

    const citation = result.draft.citations.find(
      (c) => c.fact_id === 'fact-call' && c.predicate_code === 'CARRIER_INVALID_RESULT',
    );
    expect(citation?.issuer).toBe('CARRIER');
    expect(citation?.attribution).toBe('CARRIER_RECORD');
    expect(citation?.sentence_ordinals).toContain(3);
  });

  it('surfaces issuer on EVERY cited fact', () => {
    const result = buildDraft(invalidPhoneInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    for (const citation of result.draft.citations) {
      expect(citation.issuer).toBeTruthy();
      expect(citation.custodian).toBeTruthy();
      expect(citation.attribution).toBeTruthy();
    }
  });

  it('never renders a hand-uploaded fact as marketplace-verified', () => {
    const uploadedPhone = makeFact('fact-phone', 'MARKETPLACE', 'USER_UPLOAD', 'LEAD_CONTACT');
    const ground = makeGround({
      ground_code: 'TT_INVALID_PHONE',
      resolution_path: 'REFUND_REQUEST',
      result: 'SUPPORTED',
      predicates: [
        makePredicate('LEAD_PHONE_KNOWN', 'PASS', [uploadedPhone]),
        makePredicate('CALL_ATTEMPTED_TO_LEAD_PHONE', 'PASS', [CALL_FACT]),
        makePredicate('CARRIER_INVALID_RESULT', 'PASS', [CALL_FACT], { disjunction_group: 'invalidity' }),
        makePredicate('RELAY_FAILURE_EXCLUDED', 'PASS', [CALL_FACT]),
      ],
    });
    const result = buildDraft(
      invalidPhoneInput({ run: makeRun([ground]), facts: [FEE_FACT, uploadedPhone, CALL_FACT] }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const phoneCitation = result.draft.citations.find((c) => c.fact_id === 'fact-phone');
    expect(phoneCitation?.issuer).toBe('MARKETPLACE');
    expect(phoneCitation?.custodian).toBe('USER_UPLOAD');
    expect(phoneCitation?.attribution).toBe('MARKETPLACE_ISSUED_USER_SUPPLIED');
    expect(phoneCitation?.attribution).not.toBe('MARKETPLACE_VERIFIED');
  });

  it('rejects an identification claim that does not rest on the marketplace record', () => {
    const typedFee = makeFact('fact-fee', 'PRO', 'USER_UPLOAD', 'BILLING_LINE');
    const result = buildDraft(invalidPhoneInput({ facts: [typedFee, PHONE_FACT, CALL_FACT] }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.rejections.map((r) => r.code)).toContain('IDENTIFICATION_FACT_NOT_MARKETPLACE_ISSUED');
  });

  it('rejects a slot citing a fact that is not in that predicate evidence', () => {
    const strayFact = makeFact('fact-stray', 'PRO', 'USER_UPLOAD');
    const slots: readonly DraftSlotValue[] = invalidPhoneInput().slots.map((s) =>
      s.slot === 'CARRIER_DISPOSITION' ? { ...s, fact_ids: ['fact-stray'] } : s,
    );
    const result = buildDraft(
      invalidPhoneInput({ slots, facts: [FEE_FACT, PHONE_FACT, CALL_FACT, strayFact] }),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.rejections.map((r) => r.code)).toContain('SLOT_FACT_NOT_IN_PREDICATE_EVIDENCE');
  });

  it('produces the exact Thumbtack field set and caps screenshots at six', () => {
    const many = Array.from({ length: 8 }, (_, i) =>
      attachment(`art-${String(i).padStart(2, '0')}`, 'CARRIER', 'CARRIER', ['CARRIER_INVALID_RESULT'], ['fact-call']),
    );
    const result = buildDraft(invalidPhoneInput({ attachments: many }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.draft.submission.form_code).toBe('THUMBTACK_REFUND_REQUEST');
    expect(result.draft.submission.reason_code).toBe('INVALID_PHONE_NUMBER');
    expect(result.draft.submission.max_attachments).toBe(THUMBTACK_MAX_SCREENSHOTS);
    expect(result.draft.submission.fields.map((f) => f.field_code)).toEqual([
      'LEAD_IDENTIFIER',
      'FEE_IDENTIFIER',
      'REFUND_REASON',
      'REQUESTED_AMOUNT',
      'EXPLANATION',
      'SCREENSHOTS',
    ]);
    expect(result.draft.attachment_checklist).toHaveLength(6);
    expect(result.draft.attachments_omitted).toHaveLength(2);
    expect(result.draft.attachment_checklist.every((a) => a.attribution === 'CARRIER_RECORD')).toBe(true);
  });

  it('offers a clipboard payload and NO submit action', () => {
    const result = buildDraft(invalidPhoneInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.draft.clipboard.blocks.map((b) => b.block_code)).toEqual([
      'REASON',
      'IDENTIFIERS',
      'NARRATIVE',
      'ATTACHMENTS',
    ]);
    expect(result.draft.clipboard.plain_text).toContain('INVALID_PHONE_NUMBER');
    expect(result.draft.available_actions).toEqual([
      'COPY_NARRATIVE',
      'COPY_FULL_PAYLOAD',
      'COPY_ATTACHMENT_CHECKLIST',
      'RECORD_AS_SUBMITTED',
    ]);
    for (const action of result.draft.available_actions) {
      expect(String(action).includes('SUBMIT_TO')).toBe(false);
    }
  });

  it('is deterministic: the same input yields a byte-identical payload', () => {
    const a = buildDraft(invalidPhoneInput());
    const b = buildDraft(invalidPhoneInput());
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(a.draft.canonical_payload).toBe(b.draft.canonical_payload);
    expect(a.draft.created_at).toBe(CLOCK);
  });

  it('builds an Angi draft with no documented attachment cap', () => {
    const zipFact = makeFact('fact-zip', 'MARKETPLACE', 'MARKETPLACE', 'PROJECT_ZIP');
    const settingsFact = makeFact('fact-settings', 'MARKETPLACE', 'MARKETPLACE', 'SERVICE_AREA');
    const ground = makeGround({
      ground_code: 'ANGI_WRONG_LOCATION',
      resolution_path: 'REFUND_REQUEST',
      result: 'SUPPORTED',
      predicates: [
        makePredicate('PROJECT_ZIP_KNOWN', 'PASS', [zipFact]),
        makePredicate('ZIP_SET_COVERS_ANCHOR', 'PASS', [settingsFact]),
        makePredicate('PROJECT_ZIP_NOT_IN_SET', 'PASS', [settingsFact, zipFact]),
      ],
    });
    const slots: readonly DraftSlotValue[] = [
      { slot: 'LEAD_EXTERNAL_ID', value: { kind: 'REGISTRY_ID', id: 'LEAD-0002' }, predicate_code: null, fact_ids: ['fact-fee'] },
      { slot: 'LEAD_DELIVERED_AT', value: { kind: 'INSTANT', instant: DELIVERED_AT }, predicate_code: null, fact_ids: ['fact-fee'] },
      { slot: 'FEE_EXTERNAL_ID', value: { kind: 'REGISTRY_ID', id: 'FEE-0002' }, predicate_code: null, fact_ids: ['fact-fee'] },
      {
        slot: 'FEE_AMOUNT',
        value: { kind: 'MONEY', money: { amount_minor: 5500, currency: 'USD' } },
        predicate_code: null,
        fact_ids: ['fact-fee'],
      },
      { slot: 'PROJECT_ZIP', value: { kind: 'REGISTRY_ID', id: '94110' }, predicate_code: 'PROJECT_ZIP_KNOWN', fact_ids: ['fact-zip'] },
      {
        slot: 'SERVICE_AREA_ZIP_COUNT',
        value: { kind: 'INTEGER', integer: 42 },
        predicate_code: 'ZIP_SET_COVERS_ANCHOR',
        fact_ids: ['fact-settings'],
      },
      {
        slot: 'SERVICE_AREA_OBSERVED_AT',
        value: { kind: 'INSTANT', instant: '2026-07-30T00:00:00.000Z' },
        predicate_code: 'ZIP_SET_COVERS_ANCHOR',
        fact_ids: ['fact-settings'],
      },
    ];

    const result = buildDraft(
      invalidPhoneInput({
        run: makeRun([ground]),
        ground_code: 'ANGI_WRONG_LOCATION' as GroundCode,
        marketplace: 'ANGI',
        facts: [FEE_FACT, zipFact, settingsFact],
        slots,
        attachments: [],
        fee_amount: { amount_minor: 5500, currency: 'USD' },
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.submission.form_code).toBe('ANGI_LEAD_CREDIT_REQUEST');
    expect(result.draft.submission.reason_code).toBe('OUTSIDE_SERVICE_AREA');
    expect(result.draft.submission.max_attachments).toBeNull();
    expect(result.draft.narrative).toContain('94110');
    expect(result.draft.narrative).toContain('42 ZIP codes');
  });

  it('has a template for every REFUND_REQUEST and T_AND_S ground, and for no refusal ground', () => {
    const drafted = Object.keys(GROUND_TEMPLATES) as GroundCode[];
    expect(drafted).toContain('TT_INVALID_PHONE');
    expect(drafted).not.toContain('ANGI_UNLISTED_EXCEPTION');
    for (const refusal of [
      'CUSTOMER_UNRESPONSIVE',
      'HIRED_ANOTHER_PRO',
      'DECIDED_NOT_TO_PROCEED',
      'COMPARING_QUOTES',
      'LOST_THE_BID',
    ] as GroundCode[]) {
      expect(drafted).not.toContain(refusal);
    }
  });
});
