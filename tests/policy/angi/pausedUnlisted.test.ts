/**
 * CONTRACT.md §3b — ANGI_PAUSED_LEADS (fixture A5) and ANGI_UNLISTED_EXCEPTION (fixture A4).
 */

import { describe, expect, it } from 'vitest';
import { rollupGroundResult } from '@/contracts/rollup';
import type { EvaluationInput } from '@/contracts/evaluation';
import type { AngiGroundDraft } from '@/policy/angi';
import {
  angiDocumentedUnlistedReasonCodes,
  angiGroundDrafts,
  angiPausedLeadsGround,
  angiSuggestedActionForGround,
  angiUnlistedExceptionGround,
  evaluateAngiGrounds,
} from '@/policy/angi';
import { createEvaluator } from '@/engine/evaluate';
import { ANGI_RULE_SET } from '@/policy/angi';
import { DELIVERED_AT, FEE_AT, fact, input, lead, predicateOf, setting } from './support';

const PAUSE_START = '2026-08-01T09:00:00.000Z';
const PAUSE_END = '2026-08-01T12:00:00.000Z';
const CLOCK = '2026-08-05T00:00:00.000Z';

function withResult(draft: AngiGroundDraft) {
  return {
    ...draft,
    result: rollupGroundResult({
      policy_basis: draft.policy_basis,
      policy_state: draft.policy_state,
      predicates: draft.predicates,
    }),
  };
}

function pauseSetting() {
  return setting({
    setting_observation_id: 'evt-setting-pause',
    fact_id: 'fact-pause-0001',
    setting_type: 'LEAD_FLOW_PAUSED',
    normalized_value: { paused: true },
    valid_from: PAUSE_START,
    valid_to: PAUSE_END,
    observed_at: PAUSE_START,
  });
}

function paused(overrides: Partial<EvaluationInput> = {}) {
  return withResult(angiPausedLeadsGround(input({ settings: [pauseSetting()], ...overrides })));
}

describe('A5 — the pause anchor is LEAD_DELIVERED_AT, never FEE_INCURRED_AT', () => {
  it('is SUPPORTED for a lead delivered at 10:00 inside a 09:00-12:00 pause, billed at 13:00', () => {
    const ground = paused();
    expect(ground.result).toBe('SUPPORTED');
    const delivered = predicateOf(ground, 'LEAD_DELIVERED_DURING_PAUSE');
    expect(delivered.result).toBe('PASS');
    expect(delivered.anchor_kind).toBe('LEAD_DELIVERED_AT');
    expect(delivered.anchor_at).toBe(DELIVERED_AT);
    // The fee posted AFTER the unpause. Anchoring there would refuse a valid claim.
    expect(FEE_AT > PAUSE_END).toBe(true);
    expect(delivered.anchor_at).not.toBe(FEE_AT);
  });

  it('FAILS when the opportunity was MANUALLY accepted during the pause', () => {
    const ground = paused({ lead: lead({ source_type: 'OPPORTUNITY' }) });
    expect(predicateOf(ground, 'LEAD_AUTOMATICALLY_DELIVERED').result).toBe('FAIL');
    expect(ground.result).toBe('FAILED');
  });

  it('is UNPROVEN when the delivery mechanism is unknown', () => {
    const ground = paused({ lead: lead({ source_type: 'UNKNOWN' }) });
    expect(predicateOf(ground, 'LEAD_AUTOMATICALLY_DELIVERED').result).toBe('UNPROVEN');
    expect(ground.result).toBe('UNPROVEN');
  });

  it('treats the pause interval as half-open: the start is inside, the end is not', () => {
    expect(
      predicateOf(paused({ lead: lead({ lead_delivered_at: PAUSE_START }) }), 'LEAD_DELIVERED_DURING_PAUSE').result,
    ).toBe('PASS');
    expect(
      predicateOf(paused({ lead: lead({ lead_delivered_at: PAUSE_END }) }), 'LEAD_DELIVERED_DURING_PAUSE').result,
    ).toBe('FAIL');
  });

  it('is UNPROVEN with no pause observation on file', () => {
    const ground = withResult(angiPausedLeadsGround(input()));
    expect(predicateOf(ground, 'PAUSE_INTERVAL_KNOWN').result).toBe('UNPROVEN');
    expect(ground.result).toBe('UNPROVEN');
  });
});

const billingErrorFact = fact({
  fact_id: 'fact-unlisted-0001',
  fact_type: 'UNLISTED_REASON_DOCUMENTED',
  issuer: 'MARKETPLACE',
  custodian: 'MARKETPLACE',
  normalized_value: { reason_code: 'BILLING_ERROR_DOCUMENTED' },
});

describe('A4 — an unlisted reason is discretionary, never an automatic refusal', () => {
  it('emits UNLISTED_DISCRETIONARY and rolls up to UNPROVEN + MANUAL_REVIEW', () => {
    const withReason = input({ facts: [billingErrorFact] });
    const grounds = evaluateAngiGrounds(withReason, CLOCK);
    const unlisted = grounds.find((g) => g.ground_code === 'ANGI_UNLISTED_EXCEPTION');
    expect(unlisted).toBeDefined();
    if (unlisted === undefined) return;
    expect(unlisted.policy_basis).toBe('UNLISTED_DISCRETIONARY');
    expect(unlisted.result).toBe('UNPROVEN');
    expect(unlisted.resolution_path).toBe('REFUND_REQUEST');
    expect(angiSuggestedActionForGround(unlisted)).toBe('MANUAL_REVIEW');
    expect(angiDocumentedUnlistedReasonCodes(withReason)).toEqual(['BILLING_ERROR_DOCUMENTED']);
  });

  it('is emitted on every fee, but NOT_APPLICABLE unless something is actually documented', () => {
    const ground = angiUnlistedExceptionGround(input());
    expect(ground.policy_basis).toBe('UNLISTED_DISCRETIONARY');
    expect(angiDocumentedUnlistedReasonCodes(input())).toHaveLength(0);
    const applicability = predicateOf(ground, 'UNLISTED_REASON_DOCUMENTED');
    expect(applicability.is_applicability_predicate).toBe(true);
    expect(applicability.result).toBe('NOT_APPLICABLE');
    expect(applicability.explanation_code).toBe('NO_UNLISTED_REASON_DOCUMENTED');
  });

  it('flips the applicability predicate to PASS once a reason is on file', () => {
    const applicability = predicateOf(
      angiUnlistedExceptionGround(input({ facts: [billingErrorFact] })),
      'UNLISTED_REASON_DOCUMENTED',
    );
    expect(applicability.result).toBe('PASS');
    expect(applicability.evidence).toHaveLength(1);
  });

  it.each([
    'CUSTOMER_UNRESPONSIVE',
    'HIRED_ANOTHER_PRO',
    'DECIDED_NOT_TO_PROCEED',
    'COMPARING_QUOTES',
    'LOST_THE_BID',
  ])('never launders the explicitly ineligible reason %s into discretion', (reason_code) => {
    const ineligible = input({
      facts: [
        fact({
          fact_id: 'fact-unlisted-0002',
          fact_type: 'UNLISTED_REASON_DOCUMENTED',
          normalized_value: { reason_code },
        }),
      ],
    });
    expect(angiDocumentedUnlistedReasonCodes(ineligible)).toHaveLength(0);
    // ...and no named Angi ground picks it up either.
    const grounds = evaluateAngiGrounds(ineligible, CLOCK);
    expect(grounds.some((g) => g.result === 'SUPPORTED')).toBe(false);
  });
});

describe('ground drafts', () => {
  it('emit exactly one draft per Angi ground_code, all on the REFUND_REQUEST path', () => {
    const drafts = angiGroundDrafts(input(), CLOCK);
    expect(drafts.map((d) => d.ground_code)).toEqual([
      'ANGI_INVALID_CONTACT',
      'ANGI_WRONG_LOCATION',
      'ANGI_SERVICE_MISMATCH',
      'ANGI_DUPLICATE',
      'ANGI_PAUSED_LEADS',
      'ANGI_UNLISTED_EXCEPTION',
    ]);
    expect(drafts.every((d) => d.resolution_path === 'REFUND_REQUEST')).toBe(true);
    expect(drafts.every((d) => d.policy_state === 'CURRENT')).toBe(true);
    expect(drafts.filter((d) => d.policy_basis === 'NAMED_GROUND')).toHaveLength(5);
  });

  it('cites the captured policy version on every ground', () => {
    for (const d of angiGroundDrafts(input(), CLOCK)) {
      expect(d.policy_version_code).toBe('ANGI_LEAD_CREDIT_2026_08');
      expect(d.refusal_explanation_code).toBeNull();
    }
  });

  it('never asserts entitlement — SUPPORTED is the strongest word available', () => {
    const grounds = evaluateAngiGrounds(input(), CLOCK);
    for (const g of grounds) {
      expect(['SUPPORTED', 'FAILED', 'UNPROVEN', 'CONFLICT', 'NOT_APPLICABLE']).toContain(g.result);
    }
  });
});

describe('the unlisted exception is SILENT on an ordinary fee', () => {
  const evaluate = createEvaluator({ ANGI: ANGI_RULE_SET });

  it('produces NO recommended action when nothing is documented', () => {
    const run = evaluate(input(), CLOCK);
    const ground = run.grounds.find((g) => g.ground_code === 'ANGI_UNLISTED_EXCEPTION');
    expect(ground).toBeDefined();
    if (ground === undefined) return;
    expect(ground.policy_basis).toBe('UNLISTED_DISCRETIONARY');
    expect(ground.result).toBe('NOT_APPLICABLE');
    // Angi's standing discretion is not a finding. An engine that shouted MANUAL_REVIEW on every
    // fee would drown the findings that are real.
    expect(
      run.recommended_actions.filter((a) => a.ground_code === 'ANGI_UNLISTED_EXCEPTION'),
    ).toHaveLength(0);
  });

  it('A4 — a documented billing error still fires MANUAL_REVIEW', () => {
    const run = evaluate(input({ facts: [billingErrorFact] }), CLOCK);
    const ground = run.grounds.find((g) => g.ground_code === 'ANGI_UNLISTED_EXCEPTION');
    expect(ground).toBeDefined();
    if (ground === undefined) return;
    expect(ground.result).toBe('UNPROVEN');
    const actions = run.recommended_actions.filter(
      (a) => a.ground_code === 'ANGI_UNLISTED_EXCEPTION',
    );
    expect(actions).toHaveLength(1);
    expect(actions[0].action_code).toBe('MANUAL_REVIEW');
  });
});
