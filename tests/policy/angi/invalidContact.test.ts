/**
 * CONTRACT.md §3b — ANGI_INVALID_CONTACT.
 *
 * The load-bearing rule: NO_ANSWER and VOICEMAIL are a WORKING number that nobody picked up.
 * They can never satisfy this ground.
 */

import { describe, expect, it } from 'vitest';
import { rollupGroundResult } from '@/contracts/rollup';
import { angiInvalidContactGround } from '@/policy/angi';
import { PERSONAS } from '@/contracts/personas';
import type { EvaluationInput } from '@/contracts/evaluation';
import { DELIVERED_AT, call, fact, input, predicateOf } from './support';

const VICTIM = PERSONAS[21]; // P22 — the invalid-contact persona

function phoneFact() {
  return fact({
    fact_id: 'fact-phone-0001',
    fact_type: 'LEAD_PHONE',
    normalized_value: VICTIM.phone_e164,
  });
}

function resultOf(ground: ReturnType<typeof angiInvalidContactGround>) {
  return rollupGroundResult({
    policy_basis: ground.policy_basis,
    policy_state: ground.policy_state,
    predicates: ground.predicates,
  });
}

function evaluate(events: Partial<EvaluationInput> = {}) {
  const draft = angiInvalidContactGround(input(events));
  return { ...draft, result: resultOf(draft) };
}

describe('ANGI_INVALID_CONTACT', () => {
  it('is SUPPORTED on a carrier DISCONNECTED disposition', () => {
    const ground = evaluate({
      facts: [phoneFact()],
      contact_events: [call({ disposition: 'DISCONNECTED' })],
    });
    expect(ground.result).toBe('SUPPORTED');
    expect(predicateOf(ground, 'CARRIER_INVALID_RESULT').result).toBe('PASS');
    expect(predicateOf(ground, 'CARRIER_INVALID_RESULT').disjunction_group).toBe(
      'ANGI_INVALID_CONTACT_PROOF',
    );
  });

  it.each(['INVALID_NUMBER', 'DISCONNECTED', 'SIT_TONE'] as const)(
    'accepts carrier disposition %s',
    (disposition) => {
      const ground = evaluate({
        facts: [phoneFact()],
        contact_events: [call({ disposition })],
      });
      expect(ground.result).toBe('SUPPORTED');
    },
  );

  it.each(['NO_ANSWER', 'VOICEMAIL', 'ANSWERED'] as const)(
    'is NEVER SUPPORTED on disposition %s',
    (disposition) => {
      const ground = evaluate({
        facts: [phoneFact()],
        contact_events: [call({ disposition })],
      });
      expect(ground.result).not.toBe('SUPPORTED');
      expect(predicateOf(ground, 'CARRIER_INVALID_RESULT').result).toBe('FAIL');
      expect(predicateOf(ground, 'CARRIER_INVALID_RESULT').explanation_code).toBe(
        'CARRIER_DISPOSITION_SHOWS_WORKING_NUMBER',
      );
    },
  );

  it('a voicemail with no other proof is UNPROVEN, not a refusal we cannot justify', () => {
    const ground = evaluate({
      facts: [phoneFact()],
      contact_events: [call({ disposition: 'VOICEMAIL' })],
    });
    expect(ground.result).toBe('UNPROVEN');
    expect(ground.missing_predicate_codes).toContain('WRONG_OWNER_STATEMENT');
  });

  it('a counterparty wrong-owner statement satisfies the group even when the line rings', () => {
    const ground = evaluate({
      facts: [
        phoneFact(),
        fact({
          fact_id: 'fact-owner-0001',
          fact_type: 'WRONG_OWNER_STATEMENT',
          issuer: 'CUSTOMER',
          custodian: 'MARKETPLACE',
          normalized_value: { stated_by: 'CUSTOMER' },
        }),
      ],
      contact_events: [call({ disposition: 'NO_ANSWER' })],
    });
    expect(predicateOf(ground, 'WRONG_OWNER_STATEMENT').result).toBe('PASS');
    expect(ground.result).toBe('SUPPORTED');
  });

  it('rejects a PRO-authored wrong-owner claim — that is an assertion, not evidence', () => {
    const ground = evaluate({
      facts: [
        phoneFact(),
        fact({
          fact_id: 'fact-owner-0002',
          fact_type: 'WRONG_OWNER_STATEMENT',
          issuer: 'PRO',
          custodian: 'USER_UPLOAD',
          extraction_method: 'OPERATOR_SELECTION',
          normalized_value: { stated_by: 'PRO' },
        }),
      ],
      contact_events: [call({ disposition: 'VOICEMAIL' })],
    });
    expect(predicateOf(ground, 'WRONG_OWNER_STATEMENT').result).toBe('FAIL');
    expect(ground.result).toBe('FAILED');
  });

  it('keeps issuer and custodian independent on a hand-uploaded marketplace record', () => {
    const ground = evaluate({
      facts: [
        phoneFact(),
        fact({
          fact_id: 'fact-owner-0003',
          fact_type: 'WRONG_OWNER_STATEMENT',
          issuer: 'MARKETPLACE',
          custodian: 'USER_UPLOAD',
          normalized_value: { stated_by: 'CUSTOMER' },
        }),
      ],
      contact_events: [call({ disposition: 'NO_ANSWER' })],
    });
    const evidence = predicateOf(ground, 'WRONG_OWNER_STATEMENT').evidence[0];
    expect(evidence.issuer).toBe('MARKETPLACE');
    expect(evidence.custodian).toBe('USER_UPLOAD');
  });

  it('is UNPROVEN with no call attempt on record', () => {
    const ground = evaluate({ facts: [phoneFact()] });
    expect(ground.result).toBe('UNPROVEN');
    expect(predicateOf(ground, 'CALL_ATTEMPTED_TO_LEAD_PHONE').result).toBe('UNPROVEN');
  });

  it('anchors every predicate to LEAD_DELIVERED_AT', () => {
    const ground = evaluate({
      facts: [phoneFact()],
      contact_events: [call({ disposition: 'DISCONNECTED' })],
    });
    expect(ground.predicates.every((p) => p.anchor_kind === 'LEAD_DELIVERED_AT')).toBe(true);
    expect(ground.predicates.every((p) => p.anchor_at === DELIVERED_AT)).toBe(true);
  });
});
