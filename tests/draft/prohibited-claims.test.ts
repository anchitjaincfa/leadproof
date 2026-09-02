import { describe, expect, it } from 'vitest';
import {
  buildDraft,
  checkGroundIsDraftable,
  COMPLAINT_LEXICON,
  ENTITLEMENT_LEXICON,
  GROUND_TEMPLATES,
  scanLexicon,
} from '@/engine/draft';
import type { GroundCode } from '@/contracts/enums';
import type { DraftSlotValue } from '@/engine/draft';
import {
  CALL_FACT,
  FEE_FACT,
  PHONE_FACT,
  invalidPhoneInput,
  invalidPhonePredicates,
  makeGround,
  makePredicate,
  makeRun,
} from './helpers';

function groundWith(result: 'UNPROVEN' | 'FAILED' | 'CONFLICT' | 'NOT_APPLICABLE') {
  return makeGround({
    ground_code: 'TT_INVALID_PHONE',
    resolution_path: 'REFUND_REQUEST',
    result,
    predicates: invalidPhonePredicates(),
  });
}

describe('draft-provenance: prohibited claims', () => {
  it.each(['UNPROVEN', 'FAILED', 'CONFLICT', 'NOT_APPLICABLE'] as const)(
    'cannot generate a draft for a %s ground',
    (result) => {
      const outcome = buildDraft(invalidPhoneInput({ run: makeRun([groundWith(result)]) }));
      expect(outcome.ok).toBe(false);
      if (outcome.ok) return;
      expect(outcome.rejections.map((r) => r.code)).toContain('GROUND_NOT_SUPPORTED');
    },
  );

  it('cannot cite an EXPLICITLY_INELIGIBLE reason', () => {
    const refusal = makeGround({
      ground_code: 'HIRED_ANOTHER_PRO',
      resolution_path: 'REFUND_REQUEST',
      result: 'FAILED',
      policy_basis: 'EXPLICITLY_INELIGIBLE',
      predicates: [makePredicate('REASON_EXPLICITLY_INELIGIBLE', 'PASS', [])],
    });
    const codes = checkGroundIsDraftable(makeRun([refusal]), 'HIRED_ANOTHER_PRO').map((r) => r.code);
    expect(codes).toContain('GROUND_EXPLICITLY_INELIGIBLE');
    expect(codes).toContain('GROUND_NOT_SUPPORTED');
    expect(codes).toContain('NO_TEMPLATE_FOR_GROUND');
  });

  it('cannot draft an AUTOMATIC-lane ground, which has no submission to make', () => {
    const automatic = makeGround({
      ground_code: 'TT_NUMBERS_UNRESPONSIVE',
      resolution_path: 'AUTOMATIC',
      result: 'SUPPORTED',
      predicates: [],
    });
    const codes = checkGroundIsDraftable(makeRun([automatic]), 'TT_NUMBERS_UNRESPONSIVE').map((r) => r.code);
    expect(codes).toContain('AUTOMATIC_PATH_HAS_NO_SUBMISSION');
    expect(codes).toContain('NO_TEMPLATE_FOR_GROUND');
  });

  it('cannot draft on a STALE, UNSUPPORTED or CONFLICTED policy version', () => {
    for (const policy_state of ['STALE', 'UNSUPPORTED', 'CONFLICT'] as const) {
      const ground = makeGround({
        ground_code: 'TT_INVALID_PHONE',
        resolution_path: 'REFUND_REQUEST',
        result: 'SUPPORTED',
        policy_state,
        predicates: invalidPhonePredicates(),
      });
      const outcome = buildDraft(invalidPhoneInput({ run: makeRun([ground]) }));
      expect(outcome.ok).toBe(false);
      if (outcome.ok) continue;
      expect(outcome.rejections.map((r) => r.code)).toContain('GROUND_POLICY_NOT_CURRENT');
    }
  });

  it('rejects a draft that carries complaint language, however it got there', () => {
    const poisoned: readonly DraftSlotValue[] = invalidPhoneInput().slots.map((s) =>
      s.slot === 'LEAD_PHONE' ? { ...s, value: { kind: 'REGISTRY_ID' as const, id: 'this whole thing is a scam' } } : s,
    );
    const outcome = buildDraft(invalidPhoneInput({ slots: poisoned }));
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    const complaint = outcome.rejections.find((r) => r.code === 'COMPLAINT_LANGUAGE');
    expect(complaint?.matched_term).toBe('scam');
  });

  it('rejects a draft that asserts entitlement', () => {
    const poisoned: readonly DraftSlotValue[] = invalidPhoneInput().slots.map((s) =>
      s.slot === 'LEAD_PHONE' ? { ...s, value: { kind: 'REGISTRY_ID' as const, id: 'you owe us this money' } } : s,
    );
    const outcome = buildDraft(invalidPhoneInput({ slots: poisoned }));
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.rejections.map((r) => r.code)).toContain('ENTITLEMENT_ASSERTION');
  });

  it('rejects a draft with a missing slot value rather than rendering a gap', () => {
    const missing = invalidPhoneInput().slots.filter((s) => s.slot !== 'CARRIER_DISPOSITION');
    const outcome = buildDraft(invalidPhoneInput({ slots: missing }));
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    // The carrier form is unsatisfiable and the wrong-owner alternative is UNPROVEN, so the
    // whole draft is refused instead of silently weakened.
    expect(outcome.rejections.map((r) => r.code)).toContain('MISSING_SLOT_VALUE');
  });

  it('rejects a factual slot with no backing fact at all', () => {
    const unbacked: readonly DraftSlotValue[] = invalidPhoneInput().slots.map((s) =>
      s.slot === 'CARRIER_DISPOSITION' ? { ...s, fact_ids: [] } : s,
    );
    const outcome = buildDraft(invalidPhoneInput({ slots: unbacked, facts: [FEE_FACT, PHONE_FACT, CALL_FACT] }));
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.rejections.map((r) => r.code)).toContain('UNBACKED_FACT_SLOT');
  });

  it('no template literal contains complaint or entitlement language', () => {
    for (const [code, template] of Object.entries(GROUND_TEMPLATES)) {
      if (template === undefined) continue;
      const literals = template.sentences
        .flatMap((s) => s.forms)
        .flatMap((f) => f.segments)
        .filter((seg) => seg.kind === 'LITERAL')
        .map((seg) => (seg.kind === 'LITERAL' ? seg.text : ''))
        .join(' ');
      const text = `${literals} ${template.reason_label}`;
      expect(scanLexicon(text, COMPLAINT_LEXICON), `complaint language in ${code}`).toEqual([]);
      expect(scanLexicon(text, ENTITLEMENT_LEXICON), `entitlement language in ${code}`).toEqual([]);
      expect(text.includes('!'), `exclamation in ${code}`).toBe(false);
    }
  });

  it('every template produces three or four sentences', () => {
    for (const template of Object.values(GROUND_TEMPLATES)) {
      if (template === undefined) continue;
      expect(template.sentences.length).toBeGreaterThanOrEqual(3);
      expect(template.sentences.length).toBeLessThanOrEqual(4);
    }
  });

  it('reports a ground with no evaluation at all', () => {
    const codes = checkGroundIsDraftable(makeRun([]), 'TT_DUPLICATE' as GroundCode).map((r) => r.code);
    expect(codes).toEqual(['NO_GROUND_EVALUATION']);
  });
});
