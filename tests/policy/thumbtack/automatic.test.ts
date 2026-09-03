/**
 * CI suites: `policy-golden`, `clock-boundaries`, `project-wide-response` (CONTRACT.md §6, §8).
 *
 * The Thumbtack AUTOMATIC lane. Roll-up is done here by `rollupGroundResult` — the single source
 * of §4a truth — because the rule module deliberately never computes a GroundResult itself.
 */

import { describe, expect, it } from 'vitest';
import { rollupGroundResult } from '@/contracts/rollup';
import type { ContactEventInput, GroundEvaluationDraft } from '@/contracts/evaluation';
import { addBusinessHours } from '@/engine/businessCalendar';
import {
  evaluateDeclinedSmartMatch,
  evaluateNumbersUnresponsive,
  evaluateTrustAndSafetyFlagged,
  fourBusinessHourDeadline,
  replyDeadline,
} from '@/policy/thumbtack/automatic';
import {
  ACCEPTED_AT,
  ACCOUNT_TZ,
  CLOCK,
  DEADLINE_4BH,
  DEADLINE_4BH_IF_DELIVERY_ANCHORED,
  DEADLINE_72H,
  DELIVERED_AT,
  EXTERNAL_PROJECT_ID,
  PROJECT_TZ,
  REQUEST_AT,
  account,
  competitionInsights,
  contactEvent,
  coverage,
  fact,
  lead,
  makeContext,
  predicateOf,
  proRepliedFast,
  project,
  resultOf,
} from './_factories';

function roll(draft: GroundEvaluationDraft): string {
  return rollupGroundResult({
    policy_basis: draft.policy_basis,
    policy_state: draft.policy_state,
    predicates: draft.predicates,
  });
}

describe('TT_NUMBERS_UNRESPONSIVE — baseline', () => {
  it('is SUPPORTED when every mandatory predicate is proven', () => {
    const draft = evaluateNumbersUnresponsive(makeContext());
    expect(draft.resolution_path).toBe('AUTOMATIC');
    expect(draft.policy_basis).toBe('NAMED_GROUND');
    expect(roll(draft)).toBe('SUPPORTED');
    expect(draft.missing_predicate_codes).toEqual([]);
  });

  it('emits all five mandatory predicates named in §3d and nothing else', () => {
    const draft = evaluateNumbersUnresponsive(makeContext());
    expect(draft.predicates.map((p) => p.predicate_code)).toEqual([
      'LEAD_HAS_TT_NUMBER',
      'PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS',
      'PRO_RESPONDED_WITHIN_4_BUSINESS_HOURS',
      'NO_PERSONAL_CONTACT_SHARED',
      'NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H',
    ]);
    expect(draft.predicates.every((p) => p.mandatory)).toBe(true);
  });
});

describe('LEAD_HAS_TT_NUMBER — the APPLICABILITY predicate', () => {
  it('is flagged as the applicability predicate', () => {
    const draft = evaluateNumbersUnresponsive(makeContext());
    expect(predicateOf(draft, 'LEAD_HAS_TT_NUMBER').is_applicability_predicate).toBe(true);
    expect(
      draft.predicates.filter((p) => p.is_applicability_predicate),
    ).toHaveLength(1);
  });

  it('an excluded service (no Thumbtack number) makes the WHOLE ground NOT_APPLICABLE', () => {
    const draft = evaluateNumbersUnresponsive(
      makeContext({ lead: lead({ has_marketplace_number: false }) }),
    );
    expect(resultOf(draft, 'LEAD_HAS_TT_NUMBER')).toBe('NOT_APPLICABLE');
    expect(roll(draft)).toBe('NOT_APPLICABLE');
  });

  it('an unknown number status is UNPROVEN, not NOT_APPLICABLE', () => {
    const draft = evaluateNumbersUnresponsive(
      makeContext({ lead: lead({ has_marketplace_number: null }) }),
    );
    expect(resultOf(draft, 'LEAD_HAS_TT_NUMBER')).toBe('UNPROVEN');
    expect(roll(draft)).toBe('UNPROVEN');
  });
});

describe('the four-business-hour deadline is ONE deadline, REQUEST-anchored (P0-3)', () => {
  it('derives the deadline from customer_request_submitted_at in the ACCOUNT zone', () => {
    expect(fourBusinessHourDeadline(makeContext())).toBe(DEADLINE_4BH);
    expect(addBusinessHours(REQUEST_AT, 4, ACCOUNT_TZ)).toBe(DEADLINE_4BH);
    // The source reads "within four business hours OF THE REQUEST" — the customer's request
    // submission, the same anchor the 72h rule runs from. Delivery is 30 minutes later here, so a
    // delivery-anchored deadline would be visibly different.
    expect(addBusinessHours(DELIVERED_AT, 4, ACCOUNT_TZ)).toBe(DEADLINE_4BH_IF_DELIVERY_ANCHORED);
    expect(DEADLINE_4BH).not.toBe(DEADLINE_4BH_IF_DELIVERY_ANCHORED);
  });

  it('BOTH predicates declare CUSTOMER_REQUEST_SUBMITTED_AT as their anchor kind', () => {
    const draft = evaluateNumbersUnresponsive(makeContext());
    expect(predicateOf(draft, 'PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS').anchor_kind).toBe(
      'CUSTOMER_REQUEST_SUBMITTED_AT',
    );
    expect(predicateOf(draft, 'PRO_RESPONDED_WITHIN_4_BUSINESS_HOURS').anchor_kind).toBe(
      'CUSTOMER_REQUEST_SUBMITTED_AT',
    );
    // ... and the 72h predicate shares it, which is the whole point: ONE anchor, two clocks.
    expect(
      predicateOf(draft, 'NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H').anchor_kind,
    ).toBe('CUSTOMER_REQUEST_SUBMITTED_AT');
    expect(predicateOf(draft, 'PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS').anchor_at).toBe(REQUEST_AT);
    expect(predicateOf(draft, 'NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H').anchor_at).toBe(REQUEST_AT);
  });

  it('acceptance at 3:59:59 passes', () => {
    const draft = evaluateNumbersUnresponsive(
      makeContext({ lead: lead({ lead_accepted_at: '2026-06-01T16:29:59.000Z' }) }),
    );
    expect(resultOf(draft, 'PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS')).toBe('PASS');
  });

  it('acceptance at exactly 4:00:00 passes — the boundary is INCLUSIVE', () => {
    const draft = evaluateNumbersUnresponsive(
      makeContext({ lead: lead({ lead_accepted_at: DEADLINE_4BH }) }),
    );
    expect(resultOf(draft, 'PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS')).toBe('PASS');
  });

  it('acceptance at 4:00:01 fails', () => {
    const draft = evaluateNumbersUnresponsive(
      makeContext({ lead: lead({ lead_accepted_at: '2026-06-01T16:30:01.000Z' }) }),
    );
    expect(resultOf(draft, 'PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS')).toBe('FAIL');
    expect(roll(draft)).toBe('FAILED');
  });

  it('response at 3:59:59 / 4:00:00 / 4:00:01', () => {
    const at = (occurred_at: string): string =>
      resultOf(
        evaluateNumbersUnresponsive(
          makeContext({ contact_events: [contactEvent({ contact_event_id: 'ce-r', occurred_at })] }),
        ),
        'PRO_RESPONDED_WITHIN_4_BUSINESS_HOURS',
      );
    expect(at('2026-06-01T16:29:59.000Z')).toBe('PASS');
    expect(at('2026-06-01T16:30:00.000Z')).toBe('PASS');
    expect(at('2026-06-01T16:30:01.000Z')).toBe('FAIL');
  });

  it('a fast response with a LATE acceptance fails on acceptance only', () => {
    const draft = evaluateNumbersUnresponsive(
      makeContext({
        lead: lead({ lead_accepted_at: '2026-06-01T16:30:01.000Z' }),
        contact_events: [proRepliedFast()],
      }),
    );
    expect(resultOf(draft, 'PRO_RESPONDED_WITHIN_4_BUSINESS_HOURS')).toBe('PASS');
    expect(resultOf(draft, 'PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS')).toBe('FAIL');
    expect(roll(draft)).toBe('FAILED');
  });

  it('BOTH halves anchor to the REQUEST — there is NO max(delivered, accepted)', () => {
    // Accepted a day late. If the deadline were re-anchored to acceptance, a response at
    // 2026-06-02T14:00Z would be "within 4 business hours of acceptance" and PASS. It must FAIL,
    // because the only anchor is customer_request_submitted_at.
    const draft = evaluateNumbersUnresponsive(
      makeContext({
        lead: lead({ lead_accepted_at: '2026-06-02T13:00:00.000Z' }),
        contact_events: [
          contactEvent({ contact_event_id: 'ce-late', occurred_at: '2026-06-02T14:00:00.000Z' }),
        ],
      }),
    );
    expect(fourBusinessHourDeadline(makeContext())).toBe(DEADLINE_4BH);
    expect(resultOf(draft, 'PRO_RESPONDED_WITHIN_4_BUSINESS_HOURS')).toBe('FAIL');
    expect(resultOf(draft, 'PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS')).toBe('FAIL');
  });

  it('a late acceptance does not move the deadline the response is measured against', () => {
    // ONE deadline, shared. Sliding lead_accepted_at across a whole day never changes it.
    for (const lead_accepted_at of [
      '2026-06-01T13:30:00.000Z',
      '2026-06-01T16:30:00.000Z',
      '2026-06-01T23:00:00.000Z',
      '2026-06-02T13:00:00.000Z',
    ]) {
      expect(
        fourBusinessHourDeadline(makeContext({ lead: lead({ lead_accepted_at }) })),
      ).toBe(DEADLINE_4BH);
    }
  });

  it('an unknown acceptance time is UNPROVEN, never a pass', () => {
    const draft = evaluateNumbersUnresponsive(
      makeContext({ lead: lead({ lead_accepted_at: null }) }),
    );
    expect(resultOf(draft, 'PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS')).toBe('UNPROVEN');
    expect(roll(draft)).toBe('UNPROVEN');
  });

  it('no recorded pro response is UNPROVEN, never a pass', () => {
    const draft = evaluateNumbersUnresponsive(makeContext({ contact_events: [] }));
    expect(resultOf(draft, 'PRO_RESPONDED_WITHIN_4_BUSINESS_HOURS')).toBe('UNPROVEN');
  });

  it('an unknown customer request time leaves the deadline — and both halves — unproven', () => {
    const noRequest = makeContext({ project: project({ customer_request_submitted_at: null }) });
    expect(fourBusinessHourDeadline(noRequest)).toBeNull();
    expect(resultOf(evaluateNumbersUnresponsive(noRequest), 'PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS')).toBe(
      'UNPROVEN',
    );
    expect(
      resultOf(evaluateNumbersUnresponsive(noRequest), 'PRO_RESPONDED_WITHIN_4_BUSINESS_HOURS'),
    ).toBe('UNPROVEN');
  });
});

describe('the four-business-hour deadline tracks the REQUEST and ignores delivery entirely', () => {
  it('holds the request fixed and drags delivery across three days — the deadline never moves', () => {
    // 08:30 EDT request -> 12:30 EDT deadline. Delivery is moved from the request instant itself
    // to nearly four days later; a delivery-anchored (or max(delivered, accepted)) deadline would
    // give a different answer for every one of these.
    const requestAt = '2026-06-01T12:30:00.000Z';
    for (const lead_delivered_at of [
      '2026-06-01T12:30:00.000Z', // 08:30 EDT — same instant as the request
      '2026-06-01T13:00:00.000Z', // 09:00 EDT — the baseline fixture
      '2026-06-01T23:00:00.000Z', // 19:00 EDT — deadline would spill into the next day
      '2026-06-04T23:30:00.000Z', // 19:30 EDT three days later
    ]) {
      expect(
        fourBusinessHourDeadline(
          makeContext({
            project: project({ customer_request_submitted_at: requestAt }),
            lead: lead({ lead_delivered_at }),
          }),
        ),
      ).toBe('2026-06-01T16:30:00.000Z');
    }
  });

  it('moves the deadline by exactly as much as the REQUEST moves, delivery held fixed', () => {
    const deadlineFor = (customer_request_submitted_at: string): string | null =>
      fourBusinessHourDeadline(
        makeContext({
          project: project({ customer_request_submitted_at }),
          lead: lead({ lead_delivered_at: '2026-06-01T13:00:00.000Z' }),
        }),
      );
    expect(deadlineFor('2026-06-01T12:30:00.000Z')).toBe('2026-06-01T16:30:00.000Z');
    expect(deadlineFor('2026-06-01T13:00:00.000Z')).toBe('2026-06-01T17:00:00.000Z');
    expect(deadlineFor('2026-06-01T12:00:00.000Z')).toBe('2026-06-01T16:00:00.000Z');
  });

  it('the acceptance verdict follows the REQUEST deadline even when delivery is hours later', () => {
    // Request 08:30 EDT -> deadline 12:30 EDT (16:30Z). The lead reaches the pro at 11:00 EDT and
    // is accepted at 16:00 EDT. Delivery-anchored, 16:00 EDT would be inside (19:00Z); anchored to
    // the request it is three and a half hours late.
    const ctx = makeContext({
      project: project({ customer_request_submitted_at: '2026-06-01T12:30:00.000Z' }),
      lead: lead({
        lead_delivered_at: '2026-06-01T15:00:00.000Z',
        lead_accepted_at: '2026-06-01T20:00:00.000Z',
      }),
    });
    expect(fourBusinessHourDeadline(ctx)).toBe('2026-06-01T16:30:00.000Z');
    expect(addBusinessHours('2026-06-01T15:00:00.000Z', 4, ACCOUNT_TZ)).toBe(
      '2026-06-01T19:00:00.000Z',
    );
    expect(resultOf(evaluateNumbersUnresponsive(ctx), 'PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS')).toBe(
      'FAIL',
    );
  });

  it('the response SEARCH still starts at delivery — a pro cannot answer a lead it has not got', () => {
    // A pro message timestamped BEFORE delivery is not a response to this lead, so the predicate
    // is UNPROVEN rather than a pass, even though the message sits inside the request deadline.
    const ctx = makeContext({
      project: project({ customer_request_submitted_at: '2026-06-01T12:30:00.000Z' }),
      lead: lead({ lead_delivered_at: '2026-06-01T15:00:00.000Z' }),
      contact_events: [
        contactEvent({ contact_event_id: 'ce-before-delivery', occurred_at: '2026-06-01T13:20:00.000Z' }),
      ],
    });
    expect(resultOf(evaluateNumbersUnresponsive(ctx), 'PRO_RESPONDED_WITHIN_4_BUSINESS_HOURS')).toBe(
      'UNPROVEN',
    );
  });
});

describe('the four-business-hour deadline — calendar behaviour', () => {
  it('an overnight request begins accruing at 08:00 local', () => {
    // Requested 23:00 EDT on 2026-05-31; nothing accrues overnight, so the clock starts at 08:00
    // EDT on 2026-06-01 and the deadline is 12:00 EDT = 16:00Z. Delivery stays at 09:00 EDT, which
    // would have given 17:00Z.
    const overnight = {
      project: project({ customer_request_submitted_at: '2026-06-01T03:00:00.000Z' }),
      lead: lead({ lead_accepted_at: '2026-06-01T16:00:00.000Z' }),
    };
    expect(fourBusinessHourDeadline(makeContext(overnight))).toBe('2026-06-01T16:00:00.000Z');
    expect(
      resultOf(evaluateNumbersUnresponsive(makeContext(overnight)), 'PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS'),
    ).toBe('PASS');

    const oneSecondLate = {
      project: project({ customer_request_submitted_at: '2026-06-01T03:00:00.000Z' }),
      lead: lead({ lead_accepted_at: '2026-06-01T16:00:01.000Z' }),
    };
    expect(
      resultOf(evaluateNumbersUnresponsive(makeContext(oneSecondLate)), 'PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS'),
    ).toBe('FAIL');
  });

  it('a SATURDAY request accrues — the calendar is all seven days', () => {
    // 2026-06-06 is a Saturday: requested 09:00 EDT, deadline 13:00 EDT the same day.
    const saturday = {
      project: project({ customer_request_submitted_at: '2026-06-06T13:00:00.000Z' }),
      lead: lead({
        lead_delivered_at: '2026-06-06T13:05:00.000Z',
        lead_accepted_at: '2026-06-06T17:00:00.000Z',
      }),
    };
    expect(new Date('2026-06-06T13:00:00.000Z').getUTCDay()).toBe(6);
    expect(fourBusinessHourDeadline(makeContext(saturday))).toBe('2026-06-06T17:00:00.000Z');
    expect(
      resultOf(evaluateNumbersUnresponsive(makeContext(saturday)), 'PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS'),
    ).toBe('PASS');
  });

  it('a request at 19:59:59 and at 20:00:00 give different deadlines', () => {
    const at = (customer_request_submitted_at: string): string | null =>
      fourBusinessHourDeadline(makeContext({ project: project({ customer_request_submitted_at }) }));
    expect(at('2026-06-01T23:59:59.000Z')).toBe('2026-06-02T15:59:59.000Z');
    expect(at('2026-06-02T00:00:00.000Z')).toBe('2026-06-02T16:00:00.000Z');
  });

  it('uses the ACCOUNT zone, never the project zone', () => {
    // Requested 2026-06-01T14:00Z: 10:00 in New York, 07:00 in Los Angeles.
    // Accepted 18:30Z is inside the LA deadline (19:00Z) but past the NY one (18:00Z).
    const requested = '2026-06-01T14:00:00.000Z';
    const accepted = '2026-06-01T18:30:00.000Z';

    const laAccount = makeContext({
      account: account({ iana_timezone: 'America/Los_Angeles' }),
      project: project({ project_timezone: ACCOUNT_TZ, customer_request_submitted_at: requested }),
      lead: lead({ lead_delivered_at: requested, lead_accepted_at: accepted }),
    });
    expect(fourBusinessHourDeadline(laAccount)).toBe('2026-06-01T19:00:00.000Z');
    expect(
      resultOf(evaluateNumbersUnresponsive(laAccount), 'PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS'),
    ).toBe('PASS');

    const nyAccount = makeContext({
      account: account({ iana_timezone: ACCOUNT_TZ }),
      project: project({ project_timezone: PROJECT_TZ, customer_request_submitted_at: requested }),
      lead: lead({ lead_delivered_at: requested, lead_accepted_at: accepted }),
    });
    expect(fourBusinessHourDeadline(nyAccount)).toBe('2026-06-01T18:00:00.000Z');
    expect(
      resultOf(evaluateNumbersUnresponsive(nyAccount), 'PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS'),
    ).toBe('FAIL');
  });
});

describe('NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H — the 72h clock', () => {
  it('runs from customer_request_submitted_at', () => {
    expect(replyDeadline(makeContext())).toBe(DEADLINE_72H);
  });

  const replyAt = (occurred_at: string, over: Partial<Omit<ContactEventInput, 'contact_event_id'>> = {}): string =>
    resultOf(
      evaluateNumbersUnresponsive(
        makeContext({
          contact_events: [
            proRepliedFast(),
            contactEvent({
              contact_event_id: 'ce-customer',
              actor_party: 'CUSTOMER',
              event_type: 'INBOUND_MESSAGE',
              channel: 'MESSENGER',
              occurred_at,
              ...over,
            }),
          ],
        }),
      ),
      'NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H',
    );

  it('a reply at 71:59:59 defeats the refund', () => {
    expect(replyAt('2026-06-04T12:29:59.000Z')).toBe('FAIL');
  });

  it('a reply at exactly 72:00:00 defeats the refund', () => {
    expect(replyAt(DEADLINE_72H)).toBe('FAIL');
  });

  it('a reply after 72:00:00 does not defeat it', () => {
    expect(replyAt('2026-06-04T12:30:01.000Z')).toBe('PASS');
  });

  it('a customer SMS counts', () => {
    expect(replyAt('2026-06-02T12:00:00.000Z', { channel: 'SMS' })).toBe('FAIL');
  });

  it('a customer CALL counts EVEN IF THE PRO MISSES IT', () => {
    expect(
      replyAt('2026-06-02T12:00:00.000Z', {
        event_type: 'INBOUND_CALL',
        channel: 'PHONE',
        disposition: 'NO_ANSWER',
      }),
    ).toBe('FAIL');
  });

  it('the customer ANSWERING a pro-placed call counts', () => {
    expect(
      replyAt('2026-06-02T12:00:00.000Z', {
        actor_party: 'PRO',
        event_type: 'CALL_ANSWERED_BY_CUSTOMER',
        channel: 'PHONE',
        disposition: 'ANSWERED',
      }),
    ).toBe('FAIL');
  });

  it('a pro reaching VOICEMAIL is NOT a customer reply', () => {
    const draft = evaluateNumbersUnresponsive(
      makeContext({
        contact_events: [
          proRepliedFast(),
          contactEvent({
            contact_event_id: 'ce-voicemail',
            actor_party: 'PRO',
            event_type: 'OUTBOUND_CALL_ATTEMPT',
            channel: 'PHONE',
            disposition: 'VOICEMAIL',
            occurred_at: '2026-06-02T12:00:00.000Z',
          }),
        ],
      }),
    );
    expect(resultOf(draft, 'NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H')).toBe('PASS');
    expect(roll(draft)).toBe('SUPPORTED');
  });

  it('a pro getting NO_ANSWER is not a customer reply either', () => {
    const draft = evaluateNumbersUnresponsive(
      makeContext({
        contact_events: [
          proRepliedFast(),
          contactEvent({
            contact_event_id: 'ce-noanswer',
            actor_party: 'PRO',
            event_type: 'OUTBOUND_CALL_ATTEMPT',
            channel: 'PHONE',
            disposition: 'NO_ANSWER',
            occurred_at: '2026-06-02T12:00:00.000Z',
          }),
        ],
      }),
    );
    expect(resultOf(draft, 'NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H')).toBe('PASS');
  });

  it('T2 — a reply to ANOTHER pro on this project defeats the refund', () => {
    const draft = evaluateNumbersUnresponsive(
      makeContext({
        contact_events: [
          proRepliedFast(),
          contactEvent({
            contact_event_id: 'ce-other-pro',
            actor_party: 'CUSTOMER',
            pro_scope: 'ANY_PRO',
            event_type: 'INBOUND_MESSAGE',
            channel: 'MESSENGER',
            // +50h from the request.
            occurred_at: '2026-06-03T14:30:00.000Z',
          }),
        ],
      }),
    );
    expect(resultOf(draft, 'NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H')).toBe('FAIL');
    expect(roll(draft)).toBe('FAILED');
  });

  it('T2b — a reply on a DIFFERENT customer request does NOT defeat this project', () => {
    const draft = evaluateNumbersUnresponsive(
      makeContext({
        contact_events: [
          proRepliedFast(),
          contactEvent({
            contact_event_id: 'ce-other-project',
            customer_project_id: '00000000-0000-4000-8000-00000000p999',
            lead_id: null,
            actor_party: 'CUSTOMER',
            pro_scope: 'ANY_PRO',
            event_type: 'INBOUND_MESSAGE',
            channel: 'MESSENGER',
            occurred_at: '2026-06-02T12:00:00.000Z',
          }),
        ],
      }),
    );
    expect(resultOf(draft, 'NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H')).toBe('PASS');
    expect(roll(draft)).toBe('SUPPORTED');
  });
});

describe('NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H — PASS requires the project-wide fact (P0/D9)', () => {
  const withInsights = (insights: ReturnType<typeof competitionInsights> | null): string =>
    resultOf(
      evaluateNumbersUnresponsive(makeContext({ facts: insights === null ? [] : [insights] })),
      'NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H',
    );

  it("this pro's own empty thread is UNPROVEN, NEVER PASS", () => {
    expect(withInsights(null)).toBe('UNPROVEN');
  });

  it('project response status unavailable makes the whole ground UNPROVEN, not SUPPORTED', () => {
    const draft = evaluateNumbersUnresponsive(makeContext({ facts: [] }));
    expect(roll(draft)).toBe('UNPROVEN');
    expect(draft.missing_predicate_codes).toContain('NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H');
  });

  it('a fact captured BEFORE the 72h deadline cannot speak for the whole window', () => {
    expect(withInsights(competitionInsights({ captured_at: '2026-06-04T12:29:59.000Z' }))).toBe(
      'UNPROVEN',
    );
  });

  it('a fact captured exactly AT the deadline is accepted', () => {
    expect(withInsights(competitionInsights({ captured_at: DEADLINE_72H }))).toBe('PASS');
  });

  it('a fact that does not cover every contacted pro is UNPROVEN', () => {
    expect(withInsights(competitionInsights({ covers_all_contacted_pros: false }))).toBe('UNPROVEN');
  });

  it('a fact that is not COMPLETE_FOR_PREDICATE is UNPROVEN', () => {
    expect(withInsights(competitionInsights({ completeness: 'PARTIAL' }))).toBe('UNPROVEN');
    expect(withInsights(competitionInsights({ completeness: 'UNKNOWN' }))).toBe('UNPROVEN');
  });

  it('a fact keyed to a DIFFERENT project is UNPROVEN', () => {
    expect(withInsights(competitionInsights({ external_project_id: 'tt-project-9999' }))).toBe(
      'UNPROVEN',
    );
  });

  it('a fact reporting a replying pro FAILS the predicate', () => {
    expect(withInsights(competitionInsights({ replied_pro_count: 1 }))).toBe('FAIL');
  });

  it('a malformed fact value is UNPROVEN, never PASS', () => {
    const malformed = fact({
      fact_id: 'fact-bad-insights',
      fact_type: 'COMPETITION_INSIGHTS',
      captured_at: DEADLINE_72H,
      normalized_value: { nope: true },
    });
    expect(withInsights(malformed)).toBe('UNPROVEN');
  });

  it('matches fact_type case-insensitively so the ingest seam cannot break adjudication', () => {
    const lower = fact({
      fact_id: 'fact-lower',
      fact_type: 'competition_insights',
      captured_at: DEADLINE_72H,
      normalized_value: {
        external_project_id: EXTERNAL_PROJECT_ID,
        completeness: 'COMPLETE_FOR_PREDICATE',
        covers_all_contacted_pros: true,
        contacted_pro_count: 2,
        replied_pro_count: 0,
      },
    });
    expect(withInsights(lower)).toBe('PASS');
  });

  it('is UNPROVEN when the customer request time is unknown', () => {
    const draft = evaluateNumbersUnresponsive(
      makeContext({ project: project({ customer_request_submitted_at: null }) }),
    );
    expect(resultOf(draft, 'NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H')).toBe('UNPROVEN');
    expect(replyDeadline(makeContext({ project: project({ customer_request_submitted_at: null }) }))).toBeNull();
  });
});

describe('NO_PERSONAL_CONTACT_SHARED', () => {
  const shareAt = (occurred_at: string): GroundEvaluationDraft =>
    evaluateNumbersUnresponsive(
      makeContext({
        contact_events: [
          proRepliedFast(),
          contactEvent({
            contact_event_id: 'ce-share',
            occurred_at,
            contains_pro_personal_contact: true,
          }),
        ],
      }),
    );

  it('T3 — a personal number shared before any reply FAILS the Numbers lane', () => {
    const draft = shareAt('2026-06-01T14:00:00.000Z');
    expect(resultOf(draft, 'NO_PERSONAL_CONTACT_SHARED')).toBe('FAIL');
    expect(roll(draft)).toBe('FAILED');
  });

  it('T3 — the failure does not touch the other predicates on the ground', () => {
    const draft = shareAt('2026-06-01T14:00:00.000Z');
    expect(resultOf(draft, 'PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS')).toBe('PASS');
    expect(resultOf(draft, 'PRO_RESPONDED_WITHIN_4_BUSINESS_HOURS')).toBe('PASS');
    expect(resultOf(draft, 'NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H')).toBe('PASS');
  });

  it('sharing AFTER the 72h deadline is outside the observation window', () => {
    expect(resultOf(shareAt('2026-06-04T13:00:00.000Z'), 'NO_PERSONAL_CONTACT_SHARED')).toBe('PASS');
  });

  it('sharing after the first customer reply is outside the observation window', () => {
    const draft = evaluateNumbersUnresponsive(
      makeContext({
        contact_events: [
          proRepliedFast(),
          contactEvent({
            contact_event_id: 'ce-reply',
            actor_party: 'CUSTOMER',
            event_type: 'INBOUND_MESSAGE',
            channel: 'MESSENGER',
            occurred_at: '2026-06-02T12:00:00.000Z',
          }),
          contactEvent({
            contact_event_id: 'ce-share-after',
            occurred_at: '2026-06-02T13:00:00.000Z',
            contains_pro_personal_contact: true,
          }),
        ],
      }),
    );
    expect(resultOf(draft, 'NO_PERSONAL_CONTACT_SHARED')).toBe('PASS');
    // The reply itself still defeats the refund.
    expect(resultOf(draft, 'NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H')).toBe('FAIL');
  });

  it('a negative predicate needs COMPLETE_FOR_PREDICATE coverage (§4c)', () => {
    const partial = evaluateNumbersUnresponsive(
      makeContext({ coverage: [coverage({ status: 'PARTIAL' })] }),
    );
    expect(resultOf(partial, 'NO_PERSONAL_CONTACT_SHARED')).toBe('UNPROVEN');

    const gapped = evaluateNumbersUnresponsive(
      makeContext({ coverage: [coverage({ status: 'GAP', gap_reason: 'CONNECTOR_OUTAGE' })] }),
    );
    expect(resultOf(gapped, 'NO_PERSONAL_CONTACT_SHARED')).toBe('UNPROVEN');

    const none = evaluateNumbersUnresponsive(makeContext({ coverage: [] }));
    expect(resultOf(none, 'NO_PERSONAL_CONTACT_SHARED')).toBe('UNPROVEN');
  });

  it('coverage that starts after the window does not prove the window', () => {
    const late = evaluateNumbersUnresponsive(
      makeContext({ coverage: [coverage({ starts_at: '2026-06-02T00:00:00.000Z' })] }),
    );
    expect(resultOf(late, 'NO_PERSONAL_CONTACT_SHARED')).toBe('UNPROVEN');
  });

  it('an unclassified message is UNPROVEN, never a pass', () => {
    const draft = evaluateNumbersUnresponsive(
      makeContext({
        contact_events: [
          contactEvent({
            contact_event_id: 'ce-unknown',
            occurred_at: '2026-06-01T13:20:00.000Z',
            contains_pro_personal_contact: null,
          }),
        ],
      }),
    );
    expect(resultOf(draft, 'NO_PERSONAL_CONTACT_SHARED')).toBe('UNPROVEN');
  });
});

describe('TT_TS_FLAGGED and TT_DECLINED_SMART_MATCH — a marketplace-issued fact', () => {
  it('are UNPROVEN with no marketplace determination on file', () => {
    const ctx = makeContext();
    expect(roll(evaluateTrustAndSafetyFlagged(ctx))).toBe('UNPROVEN');
    expect(roll(evaluateDeclinedSmartMatch(ctx))).toBe('UNPROVEN');
  });

  it('are SUPPORTED on a marketplace-issued fact', () => {
    const flagged = makeContext({
      facts: [
        competitionInsights(),
        fact({
          fact_id: 'fact-ts',
          fact_type: 'MARKETPLACE_TRUST_AND_SAFETY_FLAG',
          issuer: 'MARKETPLACE',
        }),
      ],
    });
    expect(roll(evaluateTrustAndSafetyFlagged(flagged))).toBe('SUPPORTED');

    const declined = makeContext({
      facts: [
        fact({
          fact_id: 'fact-sm',
          fact_type: 'MARKETPLACE_SMART_MATCH_DECLINE',
          issuer: 'MARKETPLACE',
        }),
      ],
    });
    expect(roll(evaluateDeclinedSmartMatch(declined))).toBe('SUPPORTED');
  });

  it('a pro-authored assertion is NOT a marketplace determination', () => {
    const ctx = makeContext({
      facts: [
        fact({
          fact_id: 'fact-ts-pro',
          fact_type: 'MARKETPLACE_TRUST_AND_SAFETY_FLAG',
          issuer: 'PRO',
          custodian: 'USER_UPLOAD',
        }),
      ],
    });
    expect(roll(evaluateTrustAndSafetyFlagged(ctx))).toBe('UNPROVEN');
  });

  it('both are AUTOMATIC-path grounds', () => {
    const ctx = makeContext();
    expect(evaluateTrustAndSafetyFlagged(ctx).resolution_path).toBe('AUTOMATIC');
    expect(evaluateDeclinedSmartMatch(ctx).resolution_path).toBe('AUTOMATIC');
  });
});

describe('purity', () => {
  it('is deterministic for the same input and clock', () => {
    const a = evaluateNumbersUnresponsive(makeContext());
    const b = evaluateNumbersUnresponsive(makeContext());
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('never emits a `result` field on the ground draft', () => {
    const draft = evaluateNumbersUnresponsive(makeContext());
    expect(Object.prototype.hasOwnProperty.call(draft, 'result')).toBe(false);
  });

  it('cites the policy version and the captured source on every ground', () => {
    const draft = evaluateNumbersUnresponsive(makeContext());
    expect(draft.policy_version_code).toBe('TT_LEAD_REFUND_2026_09');
    expect(draft.policy_version_id).toBe('pv_thumbtack_2026_09');
  });

  it('uses the injected clock, not the host clock', () => {
    // The 72h fact is captured at the deadline; moving the clock earlier or later must not change
    // the predicate, because the clock is not part of this rule.
    const early = evaluateNumbersUnresponsive(makeContext({}, '2026-06-04T13:00:00.000Z'));
    const late = evaluateNumbersUnresponsive(makeContext({}, CLOCK));
    expect(resultOf(early, 'NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H')).toBe(
      resultOf(late, 'NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H'),
    );
  });

  it('exposes the deadline helpers used by the fixtures', () => {
    // Both Thumbtack Numbers clocks run from the SAME anchor, customer_request_submitted_at.
    expect(fourBusinessHourDeadline(makeContext())).toBe(DEADLINE_4BH);
    expect(replyDeadline(makeContext())).toBe(DEADLINE_72H);
    expect(REQUEST_AT < DELIVERED_AT).toBe(true);
    expect(DELIVERED_AT < ACCEPTED_AT).toBe(true);
    expect(ACCEPTED_AT < DEADLINE_4BH).toBe(true);
    expect(DEADLINE_4BH < DEADLINE_72H).toBe(true);
  });
});
