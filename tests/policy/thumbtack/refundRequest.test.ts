/**
 * CI suites: `policy-golden`, `duplicate-graph`, `coverage-gaps` (CONTRACT.md §6, §8).
 *
 * The Thumbtack REFUND_REQUEST lane, plus the §3g first-party policy conflict.
 * Roll-up is done by `rollupGroundResult` — the rule module never computes a GroundResult.
 */

import { describe, expect, it } from 'vitest';
import { rollupGroundResult } from '@/contracts/rollup';
import type { EvidenceFact, GroundEvaluationDraft, LeadInput } from '@/contracts/evaluation';
import {
  evaluateCalendarUnavailable,
  evaluateDuplicate,
  evaluateFirstContactNoThanks,
  evaluateInvalidPhone,
  evaluateJobChanged,
  jobChangedPolicyPosture,
  selectComparator,
} from '@/policy/thumbtack/refundRequest';
import {
  ACCOUNT_ID,
  DELIVERED_AT,
  EXTERNAL_FEE_ID,
  FEE_AT,
  contactEvent,
  coverage,
  fact,
  fee,
  lead,
  makeContext,
  makeInput,
  predicateOf,
  project,
  resultOf,
  setting,
} from './_factories';

function roll(draft: GroundEvaluationDraft): string {
  return rollupGroundResult({
    policy_basis: draft.policy_basis,
    policy_state: draft.policy_state,
    predicates: draft.predicates,
  });
}

// ---------------------------------------------------------------------------
// TT_JOB_CHANGED
// ---------------------------------------------------------------------------

function jobChangeFact(over: Record<string, unknown> = {}): EvidenceFact {
  return fact({
    fact_id: 'fact-job-change',
    fact_type: 'JOB_CHANGE',
    issuer: 'MARKETPLACE',
    normalized_value: {
      original_field_values: { zip: '43001' },
      changed_field_values: { zip: '45901' },
      authored_by: 'CUSTOMER',
      changed_at: '2026-06-02T15:00:00.000Z',
      material_to_preferences: true,
      ...over,
    },
  });
}

describe('TT_JOB_CHANGED', () => {
  it('T10 — the customer moves the job out of area after purchase ⇒ SUPPORTED', () => {
    const draft = evaluateJobChanged(makeContext({ facts: [jobChangeFact()] }));
    expect(draft.resolution_path).toBe('REFUND_REQUEST');
    expect(roll(draft)).toBe('SUPPORTED');
  });

  it('emits exactly the five predicates named in §3e', () => {
    const draft = evaluateJobChanged(makeContext({ facts: [jobChangeFact()] }));
    expect(draft.predicates.map((p) => p.predicate_code)).toEqual([
      'ORIGINAL_FIELD_VALUES_KNOWN',
      'CHANGED_FIELD_VALUES_KNOWN',
      'CHANGE_AUTHORED_BY_CUSTOMER',
      'CHANGE_OCCURRED_AFTER_PURCHASE',
      'CHANGE_MATERIAL_TO_PREFERENCES',
    ]);
  });

  it('is UNPROVEN with no change on file — never FAILED', () => {
    const draft = evaluateJobChanged(makeContext({ facts: [] }));
    expect(roll(draft)).toBe('UNPROVEN');
    expect(draft.missing_predicate_codes).toHaveLength(5);
  });

  it('a pro-authored change FAILS', () => {
    const draft = evaluateJobChanged(makeContext({ facts: [jobChangeFact({ authored_by: 'PRO' })] }));
    expect(resultOf(draft, 'CHANGE_AUTHORED_BY_CUSTOMER')).toBe('FAIL');
    expect(roll(draft)).toBe('FAILED');
  });

  it('a change BEFORE the charge FAILS', () => {
    const draft = evaluateJobChanged(
      makeContext({ facts: [jobChangeFact({ changed_at: '2026-06-01T13:00:00.000Z' })] }),
    );
    expect(resultOf(draft, 'CHANGE_OCCURRED_AFTER_PURCHASE')).toBe('FAIL');
  });

  it('a change at exactly the charge instant is not "after purchase"', () => {
    const draft = evaluateJobChanged(makeContext({ facts: [jobChangeFact({ changed_at: FEE_AT })] }));
    expect(resultOf(draft, 'CHANGE_OCCURRED_AFTER_PURCHASE')).toBe('FAIL');
  });

  it('a change immaterial to preferences FAILS', () => {
    const draft = evaluateJobChanged(
      makeContext({ facts: [jobChangeFact({ material_to_preferences: false })] }),
    );
    expect(resultOf(draft, 'CHANGE_MATERIAL_TO_PREFERENCES')).toBe('FAIL');
  });

  it('an unknown author or unknown timing is UNPROVEN, not FAIL', () => {
    const draft = evaluateJobChanged(
      makeContext({ facts: [jobChangeFact({ authored_by: 'UNKNOWN', changed_at: null })] }),
    );
    expect(resultOf(draft, 'CHANGE_AUTHORED_BY_CUSTOMER')).toBe('UNPROVEN');
    expect(resultOf(draft, 'CHANGE_OCCURRED_AFTER_PURCHASE')).toBe('UNPROVEN');
  });
});

// ---------------------------------------------------------------------------
// §3g — the known first-party policy conflict
// ---------------------------------------------------------------------------

function outOfPreferenceFact(atDelivery = true): EvidenceFact {
  return fact({
    fact_id: 'fact-out-of-pref',
    fact_type: 'LEAD_OUT_OF_PREFERENCE',
    normalized_value: {
      out_of_preference_at_delivery: atDelivery,
      preference_type: 'TRAVEL_AREA',
    },
  });
}

describe('§3g / T11 — out-of-preference with NO later change is a POLICY CONFLICT', () => {
  it('sets policy_state = CONFLICT and policy_basis = POLICY_CONFLICT', () => {
    const ctx = makeContext({ facts: [outOfPreferenceFact()] });
    expect(jobChangedPolicyPosture(ctx)).toEqual({
      policy_basis: 'POLICY_CONFLICT',
      policy_state: 'CONFLICT',
    });
    const draft = evaluateJobChanged(ctx);
    expect(draft.policy_state).toBe('CONFLICT');
    expect(draft.policy_basis).toBe('POLICY_CONFLICT');
  });

  it('rolls up to CONFLICT — never a confident refusal', () => {
    const draft = evaluateJobChanged(makeContext({ facts: [outOfPreferenceFact()] }));
    expect(roll(draft)).toBe('CONFLICT');
  });

  it('a LATER customer-authored change resolves the conflict back to the named ground', () => {
    const ctx = makeContext({ facts: [outOfPreferenceFact(), jobChangeFact()] });
    expect(jobChangedPolicyPosture(ctx)).toEqual({
      policy_basis: 'NAMED_GROUND',
      policy_state: 'CURRENT',
    });
    expect(roll(evaluateJobChanged(ctx))).toBe('SUPPORTED');
  });

  it('a lead that was IN preference at delivery is not in conflict', () => {
    const ctx = makeContext({ facts: [outOfPreferenceFact(false)] });
    expect(jobChangedPolicyPosture(ctx).policy_state).toBe('CURRENT');
  });

  it('a conflicted ground can never be staged — its result is not SUPPORTED', () => {
    const draft = evaluateJobChanged(makeContext({ facts: [outOfPreferenceFact()] }));
    expect(roll(draft)).not.toBe('SUPPORTED');
  });
});

// ---------------------------------------------------------------------------
// TT_FIRST_CONTACT_NO_THANKS
// ---------------------------------------------------------------------------

function declineFact(classification = 'DECLINE'): EvidenceFact {
  return fact({
    fact_id: 'fact-first-message',
    fact_type: 'FIRST_CUSTOMER_MESSAGE_CLASSIFICATION',
    normalized_value: { classification, contact_event_id: 'ce-customer-first' },
  });
}

function customerFirstMessage() {
  return contactEvent({
    contact_event_id: 'ce-customer-first',
    actor_party: 'CUSTOMER',
    event_type: 'INBOUND_MESSAGE',
    channel: 'MESSENGER',
    occurred_at: '2026-06-01T14:00:00.000Z',
  });
}

describe('TT_FIRST_CONTACT_NO_THANKS', () => {
  const opportunity = {
    lead: lead({ source_type: 'OPPORTUNITY' as const }),
    contact_events: [customerFirstMessage()],
    facts: [declineFact()],
  };

  it('is SUPPORTED for an Opportunities lead whose first customer message is a decline', () => {
    expect(roll(evaluateFirstContactNoThanks(makeContext(opportunity)))).toBe('SUPPORTED');
  });

  it('T4 — a SEARCH-sourced lead FAILS this ground; the channel predicate is mandatory', () => {
    const draft = evaluateFirstContactNoThanks(
      makeContext({ ...opportunity, lead: lead({ source_type: 'SEARCH' }) }),
    );
    expect(predicateOf(draft, 'SOURCE_CHANNEL_IS_OPPORTUNITY').mandatory).toBe(true);
    expect(resultOf(draft, 'SOURCE_CHANNEL_IS_OPPORTUNITY')).toBe('FAIL');
    expect(roll(draft)).toBe('FAILED');
  });

  it('T4 — the failure is scoped to this ground only', () => {
    const input = { ...opportunity, lead: lead({ source_type: 'SEARCH' as const }) };
    // Other REFUND_REQUEST grounds are untouched: they still report their own evidence state.
    expect(roll(evaluateJobChanged(makeContext(input)))).toBe('UNPROVEN');
    expect(roll(evaluateInvalidPhone(makeContext(input)))).toBe('UNPROVEN');
  });

  it('an automatically delivered lead also fails the channel predicate', () => {
    const draft = evaluateFirstContactNoThanks(
      makeContext({ ...opportunity, lead: lead({ source_type: 'AUTOMATIC_DELIVERY' }) }),
    );
    expect(resultOf(draft, 'SOURCE_CHANNEL_IS_OPPORTUNITY')).toBe('FAIL');
  });

  it('an unknown channel is UNPROVEN, not FAIL', () => {
    const draft = evaluateFirstContactNoThanks(
      makeContext({ ...opportunity, lead: lead({ source_type: 'UNKNOWN' }) }),
    );
    expect(resultOf(draft, 'SOURCE_CHANNEL_IS_OPPORTUNITY')).toBe('UNPROVEN');
  });

  it('a first message that is not a decline FAILS', () => {
    const draft = evaluateFirstContactNoThanks(
      makeContext({ ...opportunity, facts: [declineFact('ENGAGEMENT')] }),
    );
    expect(resultOf(draft, 'FIRST_CUSTOMER_MESSAGE_IS_DECLINE')).toBe('FAIL');
  });

  it('an unclassified first message is UNPROVEN', () => {
    const draft = evaluateFirstContactNoThanks(makeContext({ ...opportunity, facts: [] }));
    expect(resultOf(draft, 'FIRST_CUSTOMER_MESSAGE_IS_DECLINE')).toBe('UNPROVEN');
  });

  it('an incomplete message thread makes ORDERED_THREAD_COMPLETE UNPROVEN', () => {
    const draft = evaluateFirstContactNoThanks(
      makeContext({ ...opportunity, coverage: [coverage({ status: 'PARTIAL' })] }),
    );
    expect(resultOf(draft, 'ORDERED_THREAD_COMPLETE')).toBe('UNPROVEN');
    expect(roll(draft)).toBe('UNPROVEN');
  });
});

// ---------------------------------------------------------------------------
// TT_CALENDAR_UNAVAILABLE
// ---------------------------------------------------------------------------

const REQUESTED_DATE = '2026-06-20';

function requestedDateFact(over: Record<string, unknown> = {}): EvidenceFact {
  return fact({
    fact_id: 'fact-requested-date',
    fact_type: 'REQUESTED_JOB_DATE',
    normalized_value: {
      requested_date: REQUESTED_DATE,
      is_specific_date: true,
      customer_flexible: false,
      ...over,
    },
  });
}

function calendarBlock(validFrom: string, blocked: readonly string[] = [REQUESTED_DATE]) {
  return setting({
    setting_observation_id: 'so-calendar',
    setting_type: 'CALENDAR_BLOCKED',
    normalized_value: { blocked_dates: blocked },
    valid_from: validFrom,
    valid_to: null,
    observed_at: validFrom,
  });
}

describe('TT_CALENDAR_UNAVAILABLE', () => {
  const blocked = {
    facts: [requestedDateFact()],
    settings: [calendarBlock('2026-05-01T00:00:00.000Z')],
  };

  it('is SUPPORTED for a specific, inflexible date blocked at delivery', () => {
    expect(roll(evaluateCalendarUnavailable(makeContext(blocked)))).toBe('SUPPORTED');
  });

  it('T5 — "open to other dates" FAILS, it is a stated non-qualifier', () => {
    const draft = evaluateCalendarUnavailable(
      makeContext({ ...blocked, facts: [requestedDateFact({ customer_flexible: true })] }),
    );
    expect(resultOf(draft, 'REQUESTED_DATE_NOT_FLEXIBLE')).toBe('FAIL');
    expect(roll(draft)).toBe('FAILED');
  });

  it('a non-specific date FAILS', () => {
    const draft = evaluateCalendarUnavailable(
      makeContext({ ...blocked, facts: [requestedDateFact({ is_specific_date: false })] }),
    );
    expect(resultOf(draft, 'REQUESTED_DATE_SPECIFIC')).toBe('FAIL');
  });

  it('T6 — a snapshot captured AFTER delivery is AFTER_ONLY ⇒ UNPROVEN, NOT FAIL', () => {
    const draft = evaluateCalendarUnavailable(
      makeContext({ ...blocked, settings: [calendarBlock('2026-06-03T00:00:00.000Z')] }),
    );
    expect(resultOf(draft, 'CALENDAR_BLOCK_COVERS_ANCHOR')).toBe('UNPROVEN');
    expect(roll(draft)).toBe('UNPROVEN');
    expect(roll(draft)).not.toBe('FAILED');
  });

  it('the temporal fit recorded on the evidence names why', () => {
    const draft = evaluateCalendarUnavailable(
      makeContext({ ...blocked, settings: [calendarBlock('2026-06-03T00:00:00.000Z')] }),
    );
    expect(predicateOf(draft, 'CALENDAR_BLOCK_COVERS_ANCHOR').explanation_code).toBe(
      'TT_CALENDAR_SNAPSHOT_AFTER_ANCHOR_ONLY',
    );
  });

  it('a block that covers delivery but not the requested date FAILS', () => {
    const draft = evaluateCalendarUnavailable(
      makeContext({
        ...blocked,
        settings: [calendarBlock('2026-05-01T00:00:00.000Z', ['2026-07-04'])],
      }),
    );
    expect(resultOf(draft, 'CALENDAR_BLOCK_COVERS_ANCHOR')).toBe('FAIL');
  });

  it('no calendar observation at all is UNPROVEN', () => {
    const draft = evaluateCalendarUnavailable(makeContext({ ...blocked, settings: [] }));
    expect(resultOf(draft, 'CALENDAR_BLOCK_COVERS_ANCHOR')).toBe('UNPROVEN');
  });

  it('the block evidence records COVERS_ANCHOR when it is in force at delivery', () => {
    const draft = evaluateCalendarUnavailable(makeContext(blocked));
    const evidence = predicateOf(draft, 'CALENDAR_BLOCK_COVERS_ANCHOR').evidence;
    expect(evidence).toHaveLength(1);
    expect(evidence[0]!.temporal_fit).toBe('COVERS_ANCHOR');
    expect(predicateOf(draft, 'CALENDAR_BLOCK_COVERS_ANCHOR').anchor_at).toBe(DELIVERED_AT);
  });
});

// ---------------------------------------------------------------------------
// TT_INVALID_PHONE
// ---------------------------------------------------------------------------

function callAttempt(
  disposition: 'INVALID_NUMBER' | 'DISCONNECTED' | 'SIT_TONE' | 'NO_ANSWER' | 'VOICEMAIL' | 'ANSWERED' | 'RELAY_FAILURE',
  id = 'ce-call',
) {
  return contactEvent({
    contact_event_id: id,
    actor_party: 'PRO',
    channel: 'PHONE',
    event_type: 'OUTBOUND_CALL_ATTEMPT',
    occurred_at: '2026-06-01T14:00:00.000Z',
    disposition,
  });
}

describe('TT_INVALID_PHONE', () => {
  it('T7 — a carrier-invalid disposition supports the ground', () => {
    const draft = evaluateInvalidPhone(
      makeContext({ contact_events: [callAttempt('INVALID_NUMBER')] }),
    );
    expect(roll(draft)).toBe('SUPPORTED');
    expect(resultOf(draft, 'LEAD_PHONE_KNOWN')).toBe('PASS');
    expect(resultOf(draft, 'CALL_ATTEMPTED_TO_LEAD_PHONE')).toBe('PASS');
    expect(resultOf(draft, 'CARRIER_INVALID_RESULT')).toBe('PASS');
    expect(resultOf(draft, 'RELAY_FAILURE_EXCLUDED')).toBe('PASS');
  });

  it('DISCONNECTED and SIT_TONE also satisfy the carrier basis', () => {
    for (const d of ['DISCONNECTED', 'SIT_TONE'] as const) {
      const draft = evaluateInvalidPhone(makeContext({ contact_events: [callAttempt(d)] }));
      expect(resultOf(draft, 'CARRIER_INVALID_RESULT')).toBe('PASS');
    }
  });

  it('the two bases form ONE disjunction group', () => {
    const draft = evaluateInvalidPhone(
      makeContext({ contact_events: [callAttempt('INVALID_NUMBER')] }),
    );
    const carrier = predicateOf(draft, 'CARRIER_INVALID_RESULT');
    const owner = predicateOf(draft, 'WRONG_OWNER_STATEMENT');
    expect(carrier.disjunction_group).toBe('TT_INVALID_PHONE_BASIS');
    expect(owner.disjunction_group).toBe(carrier.disjunction_group);
    // The group PASSes on the carrier record even though the statement is absent.
    expect(owner.result).toBe('UNPROVEN');
    expect(roll(draft)).toBe('SUPPORTED');
  });

  it('a counterparty-authored wrong-owner statement alone satisfies the group', () => {
    const draft = evaluateInvalidPhone(
      makeContext({
        contact_events: [callAttempt('NO_ANSWER')],
        facts: [
          fact({
            fact_id: 'fact-wrong-owner',
            fact_type: 'WRONG_OWNER_STATEMENT',
            issuer: 'CUSTOMER',
            custodian: 'MARKETPLACE',
            normalized_value: { statement_code: 'NOT_MY_NUMBER' },
          }),
        ],
      }),
    );
    expect(resultOf(draft, 'WRONG_OWNER_STATEMENT')).toBe('PASS');
    expect(roll(draft)).toBe('SUPPORTED');
  });

  it('a PRO-authored "wrong owner" claim is not counterparty evidence', () => {
    const draft = evaluateInvalidPhone(
      makeContext({
        contact_events: [callAttempt('NO_ANSWER')],
        facts: [
          fact({
            fact_id: 'fact-wrong-owner-pro',
            fact_type: 'WRONG_OWNER_STATEMENT',
            issuer: 'PRO',
            custodian: 'USER_UPLOAD',
            normalized_value: { statement_code: 'NOT_MY_NUMBER' },
          }),
        ],
      }),
    );
    expect(resultOf(draft, 'WRONG_OWNER_STATEMENT')).toBe('UNPROVEN');
    expect(roll(draft)).not.toBe('SUPPORTED');
  });

  it('NO_ANSWER and VOICEMAIL NEVER satisfy invalid-phone', () => {
    for (const d of ['NO_ANSWER', 'VOICEMAIL', 'ANSWERED'] as const) {
      const draft = evaluateInvalidPhone(makeContext({ contact_events: [callAttempt(d)] }));
      expect(resultOf(draft, 'CARRIER_INVALID_RESULT')).toBe('FAIL');
      expect(roll(draft)).not.toBe('SUPPORTED');
    }
  });

  it('T12 — a relay malfunction is not customer-number invalidity', () => {
    const draft = evaluateInvalidPhone(
      makeContext({
        contact_events: [callAttempt('VOICEMAIL', 'ce-vm'), callAttempt('RELAY_FAILURE', 'ce-relay')],
      }),
    );
    expect(resultOf(draft, 'RELAY_FAILURE_EXCLUDED')).toBe('FAIL');
    expect(resultOf(draft, 'CARRIER_INVALID_RESULT')).toBe('FAIL');
    expect(roll(draft)).toBe('FAILED');
    expect(roll(draft)).not.toBe('SUPPORTED');
  });

  it('a marketplace-recorded relay failure also excludes the ground', () => {
    const draft = evaluateInvalidPhone(
      makeContext({
        contact_events: [callAttempt('INVALID_NUMBER')],
        facts: [fact({ fact_id: 'fact-relay', fact_type: 'MARKETPLACE_RELAY_FAILURE' })],
      }),
    );
    expect(resultOf(draft, 'RELAY_FAILURE_EXCLUDED')).toBe('FAIL');
    expect(roll(draft)).toBe('FAILED');
  });

  it('no call attempt at all is UNPROVEN, never FAIL', () => {
    const draft = evaluateInvalidPhone(makeContext({ contact_events: [] }));
    expect(resultOf(draft, 'CALL_ATTEMPTED_TO_LEAD_PHONE')).toBe('UNPROVEN');
    expect(resultOf(draft, 'CARRIER_INVALID_RESULT')).toBe('UNPROVEN');
    expect(roll(draft)).toBe('UNPROVEN');
  });
});

// ---------------------------------------------------------------------------
// TT_DUPLICATE
// ---------------------------------------------------------------------------

const D0 = '2026-05-02T13:00:00.000Z'; // 30 days before DELIVERED_AT
const D60 = '2026-07-01T13:00:00.000Z'; // 30 days after DELIVERED_AT

function comparatorLead(id: string, deliveredAt: string): LeadInput {
  return lead({
    lead_id: id,
    external_lead_id: `tt-lead-${id}`,
    lead_delivered_at: deliveredAt,
    lead_accepted_at: null,
  });
}

function comparisonFact(over: Record<string, unknown> = {}): EvidenceFact {
  return fact({
    fact_id: 'fact-duplicate',
    fact_type: 'DUPLICATE_COMPARISON',
    normalized_value: {
      comparator_external_fee_id: 'tt-fee-A',
      same_customer_identity: true,
      identity_basis: 'PHONE',
      compared_field_codes: ['ZIP', 'SERVICE', 'DATE', 'SCOPE'],
      differing_field_codes: [],
      missing_field_codes: [],
      ...over,
    },
  });
}

/** Target = the LATER fee, with A delivered 30 days earlier. */
function duplicateScenario(over: Record<string, unknown> = {}) {
  return {
    comparator_fees: [fee({ lead_fee_id: 'fee-A', external_fee_id: 'tt-fee-A', lead_id: 'lead-A' })],
    comparator_leads: [comparatorLead('lead-A', D0)],
    facts: [comparisonFact(over)],
  };
}

describe('TT_DUPLICATE', () => {
  it('is SUPPORTED for the same customer and an identical job 30 days apart', () => {
    expect(roll(evaluateDuplicate(makeContext(duplicateScenario())))).toBe('SUPPORTED');
  });

  it('T9 — differing job fields FAIL the ground', () => {
    const draft = evaluateDuplicate(
      makeContext(duplicateScenario({ differing_field_codes: ['ADDRESS', 'DATE', 'SCOPE'] })),
    );
    expect(resultOf(draft, 'JOB_FIELDS_IDENTICAL')).toBe('FAIL');
    expect(roll(draft)).toBe('FAILED');
  });

  it('T9 — ANY missing comparison field is UNPROVEN, never FAIL', () => {
    const draft = evaluateDuplicate(
      makeContext(duplicateScenario({ missing_field_codes: ['SCOPE'] })),
    );
    expect(resultOf(draft, 'JOB_FIELDS_IDENTICAL')).toBe('UNPROVEN');
    expect(roll(draft)).toBe('UNPROVEN');
  });

  it('a missing field wins over a differing field — still UNPROVEN', () => {
    const draft = evaluateDuplicate(
      makeContext(
        duplicateScenario({ differing_field_codes: ['DATE'], missing_field_codes: ['SCOPE'] }),
      ),
    );
    expect(resultOf(draft, 'JOB_FIELDS_IDENTICAL')).toBe('UNPROVEN');
  });

  it('a different customer FAILS', () => {
    const draft = evaluateDuplicate(
      makeContext(duplicateScenario({ same_customer_identity: false })),
    );
    expect(resultOf(draft, 'SAME_CUSTOMER_IDENTITY')).toBe('FAIL');
  });

  it('same name, unstated identity basis ⇒ UNPROVEN', () => {
    const draft = evaluateDuplicate(
      makeContext(duplicateScenario({ identity_basis: 'UNKNOWN' })),
    );
    expect(resultOf(draft, 'SAME_CUSTOMER_IDENTITY')).toBe('UNPROVEN');
  });

  it('no earlier comparator fee ⇒ UNPROVEN on every predicate', () => {
    const draft = evaluateDuplicate(makeContext({ comparator_fees: [], comparator_leads: [] }));
    expect(resultOf(draft, 'COMPARATOR_FEE_IDENTIFIED')).toBe('UNPROVEN');
    expect(roll(draft)).toBe('UNPROVEN');
  });

  it('the TARGET is always the LATER fee — a later comparator is never used', () => {
    const input = makeInput({
      comparator_fees: [fee({ lead_fee_id: 'fee-C', external_fee_id: 'tt-fee-C', lead_id: 'lead-C' })],
      comparator_leads: [comparatorLead('lead-C', D60)],
    });
    expect(selectComparator(input)).toBeNull();
  });

  it('duplicate edges are NON-TRANSITIVE: C picks B, never A', () => {
    // A(d0) B(d30 = DELIVERED_AT) C(d60). Evaluating C, the nearest earlier comparator is B.
    const cInput = makeInput({
      lead: lead({ lead_id: 'lead-C', lead_delivered_at: D60 }),
      fee: fee({ lead_fee_id: 'fee-C', external_fee_id: 'tt-fee-C', lead_id: 'lead-C' }),
      comparator_fees: [
        fee({ lead_fee_id: 'fee-A', external_fee_id: 'tt-fee-A', lead_id: 'lead-A' }),
        fee({ lead_fee_id: 'fee-B', external_fee_id: 'tt-fee-B', lead_id: 'lead-B' }),
      ],
      comparator_leads: [comparatorLead('lead-A', D0), comparatorLead('lead-B', DELIVERED_AT)],
    });
    expect(selectComparator(cInput)?.fee.external_fee_id).toBe('tt-fee-B');
  });

  it('C→A alone (60 days apart) exceeds the 45-day interval', () => {
    const draft = evaluateDuplicate(
      makeContext({
        lead: lead({ lead_id: 'lead-C', lead_delivered_at: D60 }),
        fee: fee({ lead_fee_id: 'fee-C', external_fee_id: 'tt-fee-C', lead_id: 'lead-C' }),
        comparator_fees: [fee({ lead_fee_id: 'fee-A', external_fee_id: 'tt-fee-A', lead_id: 'lead-A' })],
        comparator_leads: [comparatorLead('lead-A', D0)],
        facts: [comparisonFact()],
      }),
    );
    expect(resultOf(draft, 'DUPLICATE_INTERVAL_WITHIN_45D')).toBe('FAIL');
    expect(roll(draft)).toBe('FAILED');
  });

  it('exactly 45 days apart is INSIDE the interval', () => {
    // DELIVERED_AT minus exactly 45 * 24h.
    const exactly45 = new Date(Date.parse(DELIVERED_AT) - 45 * 86_400_000).toISOString();
    const draft = evaluateDuplicate(
      makeContext({
        comparator_fees: [fee({ lead_fee_id: 'fee-A', external_fee_id: 'tt-fee-A', lead_id: 'lead-A' })],
        comparator_leads: [comparatorLead('lead-A', exactly45)],
        facts: [comparisonFact()],
      }),
    );
    expect(resultOf(draft, 'DUPLICATE_INTERVAL_WITHIN_45D')).toBe('PASS');
  });

  it('one millisecond past 45 days is OUTSIDE', () => {
    const justOver = new Date(Date.parse(DELIVERED_AT) - 45 * 86_400_000 - 1).toISOString();
    const draft = evaluateDuplicate(
      makeContext({
        comparator_fees: [fee({ lead_fee_id: 'fee-A', external_fee_id: 'tt-fee-A', lead_id: 'lead-A' })],
        comparator_leads: [comparatorLead('lead-A', justOver)],
        facts: [comparisonFact()],
      }),
    );
    expect(resultOf(draft, 'DUPLICATE_INTERVAL_WITHIN_45D')).toBe('FAIL');
  });

  it('no comparison evidence at all is UNPROVEN, never FAIL', () => {
    const draft = evaluateDuplicate(
      makeContext({
        comparator_fees: [fee({ lead_fee_id: 'fee-A', external_fee_id: 'tt-fee-A', lead_id: 'lead-A' })],
        comparator_leads: [comparatorLead('lead-A', D0)],
        facts: [],
      }),
    );
    expect(resultOf(draft, 'SAME_CUSTOMER_IDENTITY')).toBe('UNPROVEN');
    expect(resultOf(draft, 'JOB_FIELDS_IDENTICAL')).toBe('UNPROVEN');
    expect(roll(draft)).toBe('UNPROVEN');
  });
});

describe('lane hygiene', () => {
  it('every REFUND_REQUEST ground carries that resolution path', () => {
    const ctx = makeContext();
    for (const draft of [
      evaluateJobChanged(ctx),
      evaluateFirstContactNoThanks(ctx),
      evaluateCalendarUnavailable(ctx),
      evaluateInvalidPhone(ctx),
      evaluateDuplicate(ctx),
    ]) {
      expect(draft.resolution_path).toBe('REFUND_REQUEST');
      expect(draft.policy_version_code).toBe('TT_LEAD_REFUND_2026_09');
      expect(Object.prototype.hasOwnProperty.call(draft, 'result')).toBe(false);
    }
  });

  it('falls back to lead-scoped contact events when no project is matched', () => {
    const draft = evaluateInvalidPhone(
      makeContext({
        project: null,
        contact_events: [callAttempt('INVALID_NUMBER')],
      }),
    );
    expect(resultOf(draft, 'CALL_ATTEMPTED_TO_LEAD_PHONE')).toBe('PASS');
  });

  it('the baseline fixture identifiers are the ones the factories advertise', () => {
    expect(makeInput().fee.external_fee_id).toBe(EXTERNAL_FEE_ID);
    expect(makeInput().account.marketplace_account_id).toBe(ACCOUNT_ID);
    expect(project().customer_request_submitted_at).not.toBeNull();
  });
});
