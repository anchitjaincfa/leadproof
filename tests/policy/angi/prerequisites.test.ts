/**
 * CONTRACT.md §3a — Angi prerequisite gates, and the golden fixtures A1, A2, A3.
 */

import { describe, expect, it } from 'vitest';
import {
  angiCallWithin24hGate,
  angiFilingWindow,
  angiGoodStandingGate,
  angiLeadAgeGate,
  angiNotAnnualSubscriptionGate,
  angiSuggestedActionForGate,
  evaluateAngiPrerequisites,
} from '@/policy/angi';
import { DELIVERED_AT, MS_DAY, MS_HOUR, call, coverage, input, lead, message, setting, shift } from './support';

describe('A1 — Angi filing window is strict and anchored to the LEAD', () => {
  it('EXPIRES at exactly lead_delivered_at + 45d', () => {
    const at45d = shift(DELIVERED_AT, 45 * MS_DAY);
    const window = angiFilingWindow(input(), at45d);
    expect(window.state).toBe('EXPIRED');
    expect(window.deadline_at).toBe(at45d);
    expect(window.days_late).toBe(0);
    expect(angiLeadAgeGate(input(), at45d).result).toBe('FAIL');
  });

  it('is still OPEN one millisecond earlier', () => {
    const justBefore = shift(DELIVERED_AT, 45 * MS_DAY - 1);
    expect(angiFilingWindow(input(), justBefore).state).toBe('OPEN');
    expect(angiLeadAgeGate(input(), justBefore).result).toBe('PASS');
  });

  it('ignores the charge date — a late-posting fee does not restart the clock', () => {
    const lateFeeInput = input({
      fee: { ...input().fee, fee_incurred_at: shift(DELIVERED_AT, 10 * MS_DAY) },
    });
    const at45d = shift(DELIVERED_AT, 45 * MS_DAY);
    const gate = angiLeadAgeGate(lateFeeInput, at45d);
    expect(gate.anchor_kind).toBe('LEAD_DELIVERED_AT');
    expect(gate.anchor_at).toBe(DELIVERED_AT);
    expect(gate.result).toBe('FAIL');
  });

  it('is UNPROVEN when the lead delivery instant is unknown', () => {
    const gate = angiLeadAgeGate(input({ lead: null }), DELIVERED_AT);
    expect(gate.result).toBe('UNPROVEN');
    expect(angiSuggestedActionForGate(gate)).toBe('COLLECT_EVIDENCE');
  });
});

describe('A2 — a message is not a call', () => {
  it('FAILS when the only contact within 24h was a message and the first call came at +25h', () => {
    const gate = angiCallWithin24hGate(
      input({
        contact_events: [
          message({ occurred_at: shift(DELIVERED_AT, 2 * MS_HOUR) }),
          call({ occurred_at: shift(DELIVERED_AT, 25 * MS_HOUR) }),
        ],
      }),
    );
    expect(gate.result).toBe('FAIL');
    expect(gate.reason_code).toBe('FIRST_PRO_CALL_AFTER_24H_DEADLINE');
    expect(gate.anchor_kind).toBe('LEAD_DELIVERED_AT');
  });

  it('PASSES a call at exactly +24h', () => {
    const gate = angiCallWithin24hGate(
      input({ contact_events: [call({ occurred_at: shift(DELIVERED_AT, 24 * MS_HOUR) })] }),
    );
    expect(gate.result).toBe('PASS');
  });

  it('FAILS a call one millisecond after +24h', () => {
    const gate = angiCallWithin24hGate(
      input({ contact_events: [call({ occurred_at: shift(DELIVERED_AT, 24 * MS_HOUR + 1) })] }),
    );
    expect(gate.result).toBe('FAIL');
  });

  it('never lets an SMS or email stand in for a call', () => {
    for (const channel of ['SMS', 'MESSENGER', 'EMAIL'] as const) {
      const gate = angiCallWithin24hGate(
        input({
          contact_events: [
            message({ channel, occurred_at: shift(DELIVERED_AT, 1 * MS_HOUR) }),
          ],
        }),
      );
      expect(gate.result).not.toBe('PASS');
    }
  });

  it('is UNPROVEN with no telephony record at all, but FAILS when the record is COMPLETE', () => {
    expect(angiCallWithin24hGate(input()).result).toBe('UNPROVEN');
    const withCoverage = input({
      coverage: [coverage({ stream: 'TELEPHONY', status: 'COMPLETE' })],
    });
    expect(angiCallWithin24hGate(withCoverage).result).toBe('FAIL');
  });

  it('will not attribute an ANY_PRO call to this pro, however prompt it was', () => {
    // Angi's requirement is that YOU attempted to call. Another pro on the same project
    // dialling within the hour says nothing about whether this pro did.
    const gate = angiCallWithin24hGate(
      input({
        contact_events: [
          call({ pro_scope: 'ANY_PRO', occurred_at: shift(DELIVERED_AT, 1 * MS_HOUR) }),
        ],
      }),
    );
    expect(gate.result).toBe('UNPROVEN');
    expect(gate.reason_code).toBe('CALL_NOT_ATTRIBUTABLE_TO_THIS_PRO');
  });

  it('lets this pro’s own LATE call decide, even beside a prompt ANY_PRO call', () => {
    const gate = angiCallWithin24hGate(
      input({
        contact_events: [
          call({ pro_scope: 'ANY_PRO', occurred_at: shift(DELIVERED_AT, 1 * MS_HOUR) }),
          call({
            contact_event_id: 'evt-0002',
            pro_scope: 'THIS_PRO',
            occurred_at: shift(DELIVERED_AT, 25 * MS_HOUR),
          }),
        ],
      }),
    );
    expect(gate.result).toBe('FAIL');
    expect(gate.reason_code).toBe('FIRST_PRO_CALL_AFTER_24H_DEADLINE');
  });
});

describe('ANGI_CALL_WITHIN_24H anchors to LEAD_DELIVERED_AT and to nothing else', () => {
  // Angi says "within 24 hours of being sent the lead". Not of accepting it, not of being
  // billed for it. Both of the other instants are pushed far away here so an implementation
  // that quietly anchored on either would have to disagree with these assertions.
  const ACCEPTED_AT = shift(DELIVERED_AT, 30 * MS_HOUR);
  const LATE_FEE_AT = shift(DELIVERED_AT, 40 * MS_HOUR);

  function withFarAnchors(events: ReturnType<typeof call>[]) {
    return input({
      lead: lead({ lead_accepted_at: ACCEPTED_AT }),
      fee: { ...input().fee, fee_incurred_at: LATE_FEE_AT },
      contact_events: events,
    });
  }

  it('FAILS a +25h call that would sit comfortably inside 24h of acceptance AND of the charge', () => {
    const callAt = shift(DELIVERED_AT, 25 * MS_HOUR);
    expect(callAt < shift(ACCEPTED_AT, 24 * MS_HOUR)).toBe(true);
    expect(callAt < shift(LATE_FEE_AT, 24 * MS_HOUR)).toBe(true);

    const gate = angiCallWithin24hGate(withFarAnchors([call({ occurred_at: callAt })]));
    expect(gate.result).toBe('FAIL');
    expect(gate.anchor_kind).toBe('LEAD_DELIVERED_AT');
    expect(gate.anchor_at).toBe(DELIVERED_AT);
    expect(gate.anchor_at).not.toBe(ACCEPTED_AT);
    expect(gate.anchor_at).not.toBe(LATE_FEE_AT);
  });

  it('is completely invariant under lead_accepted_at and fee_incurred_at', () => {
    const events = [call({ occurred_at: shift(DELIVERED_AT, 23 * MS_HOUR) })];
    const base = angiCallWithin24hGate(input({ contact_events: events }));
    const moved = angiCallWithin24hGate(withFarAnchors(events));
    expect(base.result).toBe('PASS');
    expect(moved.result).toBe(base.result);
    expect(moved.reason_code).toBe(base.reason_code);
    expect(moved.anchor_at).toBe(base.anchor_at);
  });
});

describe('A3 — good standing must be proven at SUBMISSION time', () => {
  const stagedAt = shift(DELIVERED_AT, 5 * MS_DAY);
  const submittedAt = shift(DELIVERED_AT, 6 * MS_DAY);

  const chargeTimeOnly = setting({
    setting_type: 'ACCOUNT_STANDING',
    normalized_value: { standing: 'GOOD', overdue_balance_minor: 0 },
    valid_from: DELIVERED_AT,
    valid_to: shift(DELIVERED_AT, MS_HOUR),
    observed_at: DELIVERED_AT,
  });

  it('is UNPROVEN — never PASS — from a charge-time snapshot alone', () => {
    const gate = angiGoodStandingGate(
      input({ settings: [chargeTimeOnly], claim_staged_at: stagedAt, claim_submitted_at: submittedAt }),
    );
    expect(gate.result).toBe('UNPROVEN');
    expect(gate.reason_code).toBe('STANDING_NOT_PROVEN_AT_SUBMISSION_TIME');
    expect(gate.anchor_kind).toBe('CLAIM_SUBMITTED_AT');
    expect(gate.anchor_at).toBe(submittedAt);
    expect(angiSuggestedActionForGate(gate)).toBe('COLLECT_EVIDENCE');
  });

  it('PASSES only with an artifact whose validity covers the submission instant', () => {
    const gate = angiGoodStandingGate(
      input({
        settings: [
          chargeTimeOnly,
          setting({
            setting_observation_id: 'evt-setting-0002',
            setting_type: 'ACCOUNT_STANDING',
            normalized_value: { standing: 'GOOD', overdue_balance_minor: 0 },
            valid_from: stagedAt,
            valid_to: null,
            observed_at: submittedAt,
          }),
        ],
        claim_staged_at: stagedAt,
        claim_submitted_at: submittedAt,
      }),
    );
    expect(gate.result).toBe('PASS');
  });

  it('FAILS on an overdue balance even when standing reads GOOD', () => {
    const gate = angiGoodStandingGate(
      input({
        settings: [
          setting({
            setting_type: 'ACCOUNT_STANDING',
            normalized_value: { standing: 'GOOD', overdue_balance_minor: 4500 },
            valid_from: stagedAt,
            valid_to: null,
          }),
        ],
        claim_submitted_at: submittedAt,
      }),
    );
    expect(gate.result).toBe('FAIL');
    expect(gate.reason_code).toBe('OVERDUE_BALANCE_AT_SUBMISSION');
  });

  it('is UNPROVEN with no submission-time anchor at all', () => {
    const gate = angiGoodStandingGate(input());
    expect(gate.result).toBe('UNPROVEN');
    expect(gate.reason_code).toBe('NO_SUBMISSION_TIME_ANCHOR');
  });

  it('falls back to claim_staged_at when the claim is staged but not yet submitted', () => {
    const gate = angiGoodStandingGate(input({ claim_staged_at: stagedAt }));
    expect(gate.anchor_kind).toBe('CLAIM_STAGED_AT');
    expect(gate.anchor_at).toBe(stagedAt);
  });
});

describe('ANGI_NOT_ANNUAL_SUBSCRIPTION', () => {
  it('FAILS an annual subscriber — annual plans get no credits at all', () => {
    const gate = angiNotAnnualSubscriptionGate(
      input({ account: { ...input().account, subscription_plan: 'ANNUAL' } }),
    );
    expect(gate.result).toBe('FAIL');
  });

  it('uses the plan in force at delivery, not the plan on the account today', () => {
    const gate = angiNotAnnualSubscriptionGate(
      input({
        settings: [
          setting({
            setting_type: 'SUBSCRIPTION_PLAN',
            normalized_value: { plan: 'ANNUAL' },
            valid_from: '2026-07-01T00:00:00.000Z',
            valid_to: null,
          }),
        ],
      }),
    );
    expect(gate.result).toBe('FAIL');
    expect(gate.anchor_kind).toBe('LEAD_DELIVERED_AT');
  });

  it('is UNPROVEN when the plan is unknown', () => {
    const gate = angiNotAnnualSubscriptionGate(
      input({ account: { ...input().account, subscription_plan: 'UNKNOWN' } }),
    );
    expect(gate.result).toBe('UNPROVEN');
  });
});

describe('the gate set', () => {
  it('emits exactly the four Angi gates, all scoped to REFUND_REQUEST', () => {
    const gates = evaluateAngiPrerequisites(input({ lead: lead() }), DELIVERED_AT);
    expect(gates.map((g) => g.gate_code)).toEqual([
      'ANGI_LEAD_AGE',
      'ANGI_CALL_WITHIN_24H',
      'ANGI_GOOD_STANDING',
      'ANGI_NOT_ANNUAL_SUBSCRIPTION',
    ]);
    expect(gates.every((g) => g.applies_to_path === 'REFUND_REQUEST')).toBe(true);
  });
});
