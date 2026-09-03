/**
 * CI suites: `policy-golden`, `state-projection` (CONTRACT.md §3, §4, §6).
 *
 * The Thumbtack `MarketplaceRuleSet` seam and the policy pack's provenance, driven through THE
 * public evaluator so the tested path is the shipped path.
 */

import { describe, expect, it } from 'vitest';
import { GROUND_MARKETPLACE, GROUND_PRIMARY_ANCHOR, GROUND_RESOLUTION_PATH } from '@/contracts/enums';
import type { GroundCode } from '@/contracts/enums';
import { createEvaluator } from '@/engine/evaluate';
import {
  THUMBTACK_POLICY_V2026_09,
  THUMBTACK_POLICY_VERSIONS,
  selectThumbtackPolicyVersion,
} from '@/policy/thumbtack/policy';
import {
  THUMBTACK_RULE_SET,
  thumbtackFilingWindow,
  thumbtackGrounds,
  thumbtackPrerequisites,
} from '@/policy/thumbtack';
import {
  CLOCK,
  DEADLINE_72H,
  competitionInsights,
  fee,
  lead,
  makeInput,
  transaction,
} from './_factories';

const evaluate = createEvaluator({ THUMBTACK: THUMBTACK_RULE_SET });

const THUMBTACK_GROUNDS: readonly GroundCode[] = (
  Object.keys(GROUND_MARKETPLACE) as GroundCode[]
).filter((g) => GROUND_MARKETPLACE[g] === 'THUMBTACK');

describe('the policy pack is versioned data with a source capture (§0.5, §3)', () => {
  it('carries version_code, effective dates, source_url, captured_at and content_sha256', () => {
    const v = THUMBTACK_POLICY_V2026_09;
    expect(v.version_code).toBe('TT_LEAD_REFUND_2026_09');
    expect(v.effective_from).toBe('2024-01-01T00:00:00.000Z');
    expect(v.effective_to).toBeNull();
    expect(v.source_url).toBe('https://help.thumbtack.com/article/refund-policy');
    expect(v.captured_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(v.content_sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('carries a version_code inside the code domain — no dots, no dashes', () => {
    // `assertSynthetic`'s structural allowlist and the `leadproof.code` database domain are both
    // /^[A-Z][A-Z0-9_]{0,79}$/. A version_code like `TT-2026.09` would pass every unit test here
    // and then fail the synthetic-only suite and persistence.
    expect(/^[A-Z][A-Z0-9_]{0,79}$/.test(THUMBTACK_POLICY_V2026_09.version_code)).toBe(true);
    for (const v of THUMBTACK_POLICY_VERSIONS) {
      expect(/^[A-Z][A-Z0-9_]{0,79}$/.test(v.version_code)).toBe(true);
    }
  });

  it('cites both first-party sources, each with its own sha256', () => {
    const urls = THUMBTACK_POLICY_V2026_09.sources.map((s) => s.url);
    expect(urls).toEqual([
      'https://help.thumbtack.com/article/refund-policy',
      'https://help.thumbtack.com/article/refund-policy-thumbtack-numbers',
    ]);
    for (const s of THUMBTACK_POLICY_V2026_09.sources) {
      expect(s.content_sha256).toMatch(/^[0-9a-f]{64}$/);
    }
    const digests = new Set(THUMBTACK_POLICY_V2026_09.sources.map((s) => s.content_sha256));
    expect(digests.size).toBe(2);
  });

  it('tags every gate and every predicate SOURCED or INTERPRETED', () => {
    for (const gate of THUMBTACK_POLICY_V2026_09.gates) {
      expect(['SOURCED', 'INTERPRETED']).toContain(gate.interpretation);
    }
    for (const ground of THUMBTACK_POLICY_V2026_09.grounds) {
      expect(['SOURCED', 'INTERPRETED']).toContain(ground.interpretation);
      for (const p of ground.predicates) {
        expect(['SOURCED', 'INTERPRETED']).toContain(p.interpretation);
        expect(THUMBTACK_POLICY_V2026_09.sources.map((s) => s.source_id)).toContain(p.source_id);
      }
    }
  });

  it('marks the business calendar rules INTERPRETED — the source states only 8am-8pm', () => {
    expect(THUMBTACK_POLICY_V2026_09.business_day_start_hour).toBe(8);
    expect(THUMBTACK_POLICY_V2026_09.business_day_end_hour).toBe(20);
    expect(THUMBTACK_POLICY_V2026_09.business_days_per_week).toBe(7);
    const numbers = THUMBTACK_POLICY_V2026_09.grounds.find(
      (g) => g.ground_code === 'TT_NUMBERS_UNRESPONSIVE',
    );
    const accepted = numbers?.predicates.find(
      (p) => p.predicate_code === 'PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS',
    );
    const responded = numbers?.predicates.find(
      (p) => p.predicate_code === 'PRO_RESPONDED_WITHIN_4_BUSINESS_HOURS',
    );
    // The ANCHOR is sourced ("within four business hours of the request"), but computing the
    // deadline still needs the interpreted calendar, so the predicates stay INTERPRETED.
    expect(accepted?.interpretation).toBe('INTERPRETED');
    expect(responded?.interpretation).toBe('INTERPRETED');
  });

  it('anchors BOTH four-business-hour predicates to CUSTOMER_REQUEST_SUBMITTED_AT', () => {
    // One anchor for both Thumbtack Numbers clocks: "within four business hours of the request"
    // and "within 72 hours of submitting their request" run from the same instant.
    const numbers = THUMBTACK_POLICY_V2026_09.grounds.find(
      (g) => g.ground_code === 'TT_NUMBERS_UNRESPONSIVE',
    );
    for (const code of [
      'PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS',
      'PRO_RESPONDED_WITHIN_4_BUSINESS_HOURS',
      'NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H',
    ] as const) {
      expect(numbers?.predicates.find((p) => p.predicate_code === code)?.anchor_kind).toBe(
        'CUSTOMER_REQUEST_SUBMITTED_AT',
      );
    }
  });

  it('carries the frozen boundaries from §2', () => {
    expect(THUMBTACK_POLICY_V2026_09.filing_window_days).toBe(45);
    expect(THUMBTACK_POLICY_V2026_09.reply_window_hours).toBe(72);
    expect(THUMBTACK_POLICY_V2026_09.response_business_hours).toBe(4);
    expect(THUMBTACK_POLICY_V2026_09.duplicate_interval_days).toBe(45);
  });

  it('selects a version by half-open effectivity, and nothing outside it', () => {
    expect(selectThumbtackPolicyVersion('2026-06-01T00:00:00.000Z')).toBe(
      THUMBTACK_POLICY_V2026_09,
    );
    expect(selectThumbtackPolicyVersion('2023-12-31T23:59:59.999Z')).toBeNull();
    expect(selectThumbtackPolicyVersion(null)).toBeNull();
    expect(THUMBTACK_POLICY_VERSIONS).toHaveLength(1);
  });

  it('declares each ground with the primary anchor frozen in §4b', () => {
    for (const ground of THUMBTACK_POLICY_V2026_09.grounds) {
      expect(ground.primary_anchor).toBe(GROUND_PRIMARY_ANCHOR[ground.ground_code]);
      expect(ground.resolution_path).toBe(GROUND_RESOLUTION_PATH[ground.ground_code]);
    }
  });

  it('declares at most ONE applicability predicate per ground', () => {
    for (const ground of THUMBTACK_POLICY_V2026_09.grounds) {
      expect(ground.predicates.filter((p) => p.is_applicability_predicate).length).toBeLessThanOrEqual(1);
    }
  });
});

describe('MarketplaceRuleSet — implemented verbatim', () => {
  it('declares THUMBTACK and the three required methods', () => {
    expect(THUMBTACK_RULE_SET.marketplace).toBe('THUMBTACK');
    expect(typeof THUMBTACK_RULE_SET.prerequisites).toBe('function');
    expect(typeof THUMBTACK_RULE_SET.grounds).toBe('function');
    expect(typeof THUMBTACK_RULE_SET.filingWindow).toBe('function');
  });

  it('returns EXACTLY ONE draft for EVERY Thumbtack ground, on every fee', () => {
    const emitted = thumbtackGrounds(makeInput(), CLOCK).map((g) => g.ground_code);
    expect([...emitted].sort()).toEqual([...THUMBTACK_GROUNDS].sort());
    expect(new Set(emitted).size).toBe(emitted.length);
  });

  it('never emits an Angi ground or a refusal ground — the orchestrator owns those', () => {
    const emitted = thumbtackGrounds(makeInput(), CLOCK).map((g) => g.ground_code);
    expect(emitted.some((g) => g.startsWith('ANGI_'))).toBe(false);
    expect(emitted).not.toContain('CUSTOMER_UNRESPONSIVE');
    expect(emitted).not.toContain('HIRED_ANOTHER_PRO');
  });

  it('never sets `result` on a draft — only rollupGroundResult may', () => {
    for (const draft of thumbtackGrounds(makeInput(), CLOCK)) {
      expect(Object.prototype.hasOwnProperty.call(draft, 'result')).toBe(false);
    }
  });

  it('applies Thumbtack’s INCLUSIVE 45-day boundary to the filing window', () => {
    expect(thumbtackFilingWindow(makeInput(), '2026-07-16T13:05:00.000Z')).toEqual({
      state: 'OPEN',
      deadline_at: '2026-07-16T13:05:00.000Z',
      days_late: null,
    });
    const late = thumbtackFilingWindow(makeInput(), '2026-07-19T13:05:00.000Z');
    expect(late.state).toBe('EXPIRED');
    expect(late.days_late).toBe(3);
  });

  it('exposes exactly the three §3c gates', () => {
    expect(thumbtackPrerequisites(makeInput(), CLOCK).map((g) => g.gate_code)).toEqual([
      'TT_FILING_WINDOW',
      'TT_FEE_IS_CHARGED',
      'TT_NOT_ALREADY_REFUNDED',
    ]);
  });

  it('marks a ground UNSUPPORTED when no version covers its primary anchor', () => {
    // TT_NUMBERS_UNRESPONSIVE anchors to CUSTOMER_REQUEST_SUBMITTED_AT; with no project there is
    // no anchor, so no version applies.
    const drafts = thumbtackGrounds(makeInput({ project: null, lead: lead() }), CLOCK);
    const numbers = drafts.find((g) => g.ground_code === 'TT_NUMBERS_UNRESPONSIVE');
    expect(numbers?.policy_state).toBe('UNSUPPORTED');
  });
});

describe('end to end through the public evaluator', () => {
  it('T1b — after +72h with no matched credit, reconcile the expected auto-refund', () => {
    const run = evaluate(makeInput(), CLOCK);
    const numbers = run.grounds.find((g) => g.ground_code === 'TT_NUMBERS_UNRESPONSIVE');
    expect(numbers?.result).toBe('SUPPORTED');
    expect(run.recommended_actions.map((a) => a.action_code)).toContain(
      'RECONCILE_EXPECTED_AUTO_REFUND',
    );
    expect(run.simulated).toBe(true);
  });

  it('T1a — before +72h the action is to WAIT for the automatic refund', () => {
    // The project-wide fact does not exist yet, so the ground is honestly UNPROVEN.
    const run = evaluate(makeInput({ facts: [] }), '2026-06-03T12:00:00.000Z');
    expect(run.recommended_actions.map((a) => a.action_code)).toContain('WAIT_AUTO_REFUND');
    expect(run.recommended_actions.map((a) => a.action_code)).not.toContain(
      'RECONCILE_EXPECTED_AUTO_REFUND',
    );
  });

  it('T1c — with a matched credit posted, nothing is left to reconcile', () => {
    const run = evaluate(
      makeInput({ transactions: [transaction({ financial_transaction_id: 'tx-credit' })] }),
      CLOCK,
    );
    expect(run.recommended_actions.map((a) => a.action_code)).not.toContain(
      'RECONCILE_EXPECTED_AUTO_REFUND',
    );
    const gate = run.prerequisites.find((p) => p.gate_code === 'TT_NOT_ALREADY_REFUNDED');
    expect(gate?.result).toBe('FAIL');
  });

  it('a supported AUTOMATIC ground never makes a fee submission_ready', () => {
    const run = evaluate(makeInput(), CLOCK);
    expect(run.submission_ready).toBe(false);
    expect(run.submission_ready_ground_code).toBeNull();
  });

  it('the refusal grounds are always visible, and always FAILED', () => {
    const run = evaluate(makeInput(), CLOCK);
    for (const code of ['CUSTOMER_UNRESPONSIVE', 'HIRED_ANOTHER_PRO', 'LOST_THE_BID'] as const) {
      const g = run.grounds.find((x) => x.ground_code === code);
      expect(g?.result).toBe('FAILED');
    }
  });

  it('a free lead cannot be staged even with a supported ground', () => {
    const run = evaluate(makeInput({ fee: fee({ fee_status: 'FREE' }) }), CLOCK);
    expect(run.prerequisites.find((p) => p.gate_code === 'TT_FEE_IS_CHARGED')?.result).toBe('FAIL');
    expect(run.submission_ready).toBe(false);
  });

  it('an expired filing window blocks staging', () => {
    const run = evaluate(makeInput(), '2026-08-01T00:00:00.000Z');
    expect(run.filing_window_state).toBe('EXPIRED');
    expect(run.submission_ready).toBe(false);
  });

  it('records the Thumbtack policy version on the run', () => {
    const run = evaluate(makeInput(), CLOCK);
    expect(run.policy_version_codes).toContain('TT_LEAD_REFUND_2026_09');
  });

  it('is deterministic — the same input and clock hash identically', () => {
    expect(evaluate(makeInput(), CLOCK).output_hash).toBe(evaluate(makeInput(), CLOCK).output_hash);
  });

  it('the 72h fact is respected end to end', () => {
    const tooEarly = evaluate(
      makeInput({ facts: [competitionInsights({ captured_at: '2026-06-04T12:29:59.000Z' })] }),
      CLOCK,
    );
    const numbers = tooEarly.grounds.find((g) => g.ground_code === 'TT_NUMBERS_UNRESPONSIVE');
    expect(numbers?.result).toBe('UNPROVEN');
    expect(numbers?.missing_predicate_codes).toContain('NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H');
    expect(DEADLINE_72H).toBe('2026-06-04T12:30:00.000Z');
  });
});
