/**
 * Contact-attempt aggregates, and the THIS_PRO / ANY_PRO scoping the 72-hour rule turns on.
 *
 * `THIS_PRO` reads only our own events. `ANY_PRO` reads the PROJECT-WIDE union, because a customer
 * who replied to a competing pro has replied — CONTRACT.md §3d. Getting this backwards would turn
 * a defeated refund into a staged claim, so it is pinned from both directions.
 */

import { describe, expect, it } from 'vitest';
import type { ContactEventInput } from '@/contracts/evaluation';
import {
  deriveContactAggregate,
  firstCustomerReplyAt,
  firstProCallAt,
  groupEventsByProject,
} from '@/engine/match';
import { SEED_ANCHOR, buildSeedDataset } from '@/seed';

let seq = 0;

function event(overrides: Partial<ContactEventInput>): ContactEventInput {
  seq += 1;
  return {
    contact_event_id: `evt-angi-t-${seq}`,
    customer_project_id: 'proj-angi-x01',
    lead_id: 'lead-angi-x01',
    fact_id: `fact-angi-t-${seq}`,
    actor_party: 'PRO',
    pro_scope: 'THIS_PRO',
    channel: 'PHONE',
    event_type: 'OUTBOUND_CALL_ATTEMPT',
    occurred_at: '2026-08-20T15:00:00.000Z',
    disposition: 'NO_ANSWER',
    contains_pro_personal_contact: null,
    ...overrides,
  };
}

describe('pro scope', () => {
  const ourCall = event({ occurred_at: '2026-08-20T15:00:00.000Z' });
  const theirReply = event({
    pro_scope: 'ANY_PRO',
    actor_party: 'CUSTOMER',
    channel: 'MESSENGER',
    event_type: 'INBOUND_MESSAGE',
    occurred_at: '2026-08-21T09:00:00.000Z',
    disposition: null,
  });
  const ourReply = event({
    actor_party: 'CUSTOMER',
    channel: 'MESSENGER',
    event_type: 'INBOUND_MESSAGE',
    occurred_at: '2026-08-22T09:00:00.000Z',
    disposition: null,
  });

  it('keeps a competing pro out of the THIS_PRO view', () => {
    const aggregate = deriveContactAggregate([ourCall, theirReply]);
    expect(aggregate.first_customer_reply_at_this_pro).toBeNull();
    expect(aggregate.first_customer_reply_at_any_pro).toBe('2026-08-21T09:00:00.000Z');
  });

  it('treats ANY_PRO as project-wide, this pro included', () => {
    const aggregate = deriveContactAggregate([ourCall, ourReply]);
    expect(aggregate.first_customer_reply_at_this_pro).toBe('2026-08-22T09:00:00.000Z');
    expect(aggregate.first_customer_reply_at_any_pro).toBe('2026-08-22T09:00:00.000Z');
  });

  it('takes the earliest reply project-wide, whoever received it', () => {
    const aggregate = deriveContactAggregate([ourCall, ourReply, theirReply]);
    expect(aggregate.first_customer_reply_at_any_pro).toBe('2026-08-21T09:00:00.000Z');
    expect(aggregate.first_customer_reply_at_this_pro).toBe('2026-08-22T09:00:00.000Z');
    expect(firstCustomerReplyAt([ourCall, ourReply, theirReply], 'THIS_PRO')).toBe(
      '2026-08-22T09:00:00.000Z',
    );
    expect(firstCustomerReplyAt([ourCall, ourReply, theirReply], 'ANY_PRO')).toBe(
      '2026-08-21T09:00:00.000Z',
    );
  });

  it('reports both scopes for attempt counts', () => {
    const theirCall = event({ pro_scope: 'ANY_PRO' });
    const aggregate = deriveContactAggregate([ourCall, theirCall]);
    expect(aggregate.attempt_count_this_pro).toBe(1);
    expect(aggregate.attempt_count_any_pro).toBe(2);
    expect(aggregate.contacted_pro_scopes).toEqual(['ANY_PRO', 'THIS_PRO']);
  });
});

describe('what counts as a reply', () => {
  it('counts a customer call the pro never answered', () => {
    const missed = event({
      actor_party: 'CUSTOMER',
      event_type: 'INBOUND_CALL',
      disposition: 'NO_ANSWER',
      occurred_at: '2026-08-21T18:00:00.000Z',
    });
    const aggregate = deriveContactAggregate([missed]);
    expect(aggregate.first_customer_reply_at_this_pro).toBe('2026-08-21T18:00:00.000Z');
    expect(aggregate.customer_called_this_pro).toBe(true);
  });

  it('counts the customer answering when the pro calls', () => {
    const answered = event({
      actor_party: 'CUSTOMER',
      event_type: 'CALL_ANSWERED_BY_CUSTOMER',
      disposition: 'ANSWERED',
      occurred_at: '2026-08-21T19:00:00.000Z',
    });
    const aggregate = deriveContactAggregate([answered]);
    expect(aggregate.first_customer_reply_at_this_pro).toBe('2026-08-21T19:00:00.000Z');
    expect(aggregate.customer_answered_this_pro).toBe(true);
  });

  it('does not count the pro reaching voicemail', () => {
    const voicemail = event({ disposition: 'VOICEMAIL' });
    const aggregate = deriveContactAggregate([voicemail]);
    expect(aggregate.first_customer_reply_at_this_pro).toBeNull();
    expect(aggregate.first_customer_reply_at_any_pro).toBeNull();
    expect(aggregate.customer_called_this_pro).toBe(false);
  });
});

describe('call, response and disposition derivation', () => {
  it('separates the first pro CALL from the first pro RESPONSE of any channel', () => {
    const message = event({
      event_type: 'OUTBOUND_MESSAGE',
      channel: 'EMAIL',
      disposition: null,
      occurred_at: '2026-08-20T16:00:00.000Z',
    });
    const call = event({ occurred_at: '2026-08-21T20:00:00.000Z' });
    const aggregate = deriveContactAggregate([message, call]);
    expect(aggregate.first_pro_response_at).toBe('2026-08-20T16:00:00.000Z');
    expect(aggregate.first_pro_call_at).toBe('2026-08-21T20:00:00.000Z');
    expect(firstProCallAt([message])).toBeNull();
  });

  it('recognises a carrier invalidity but not a rung-out line', () => {
    expect(deriveContactAggregate([event({ disposition: 'DISCONNECTED' })]).has_carrier_invalid_result).toBe(true);
    expect(deriveContactAggregate([event({ disposition: 'SIT_TONE' })]).has_carrier_invalid_result).toBe(true);
    expect(deriveContactAggregate([event({ disposition: 'INVALID_NUMBER' })]).has_carrier_invalid_result).toBe(true);
    expect(deriveContactAggregate([event({ disposition: 'NO_ANSWER' })]).has_carrier_invalid_result).toBe(false);
    expect(deriveContactAggregate([event({ disposition: 'VOICEMAIL' })]).has_carrier_invalid_result).toBe(false);
  });

  it('flags a relay failure separately from customer-number invalidity', () => {
    const aggregate = deriveContactAggregate([event({ disposition: 'RELAY_FAILURE' })]);
    expect(aggregate.has_relay_failure).toBe(true);
    expect(aggregate.has_carrier_invalid_result).toBe(false);
  });

  it('reports the earliest instant the pro shared personal contact details', () => {
    const clean = event({
      event_type: 'OUTBOUND_MESSAGE',
      channel: 'MESSENGER',
      disposition: null,
      contains_pro_personal_contact: false,
      occurred_at: '2026-08-20T16:00:00.000Z',
    });
    const shared = event({
      event_type: 'OUTBOUND_MESSAGE',
      channel: 'MESSENGER',
      disposition: null,
      contains_pro_personal_contact: true,
      occurred_at: '2026-08-20T18:00:00.000Z',
    });
    const aggregate = deriveContactAggregate([clean, shared]);
    expect(aggregate.pro_shared_personal_contact_at).toBe('2026-08-20T18:00:00.000Z');
    expect(deriveContactAggregate([clean]).pro_shared_personal_contact_at).toBeNull();
  });

  it('returns a sorted, de-duplicated disposition set', () => {
    const aggregate = deriveContactAggregate([
      event({ disposition: 'VOICEMAIL' }),
      event({ disposition: 'NO_ANSWER' }),
      event({ disposition: 'NO_ANSWER' }),
    ]);
    expect(aggregate.dispositions_this_pro).toEqual(['NO_ANSWER', 'VOICEMAIL']);
  });

  it('is empty-safe', () => {
    const aggregate = deriveContactAggregate([]);
    expect(aggregate.event_count).toBe(0);
    expect(aggregate.customer_project_id).toBeNull();
    expect(aggregate.first_pro_call_at).toBeNull();
  });
});

describe('the seed exercises the scoping for real', () => {
  const dataset = buildSeedDataset(SEED_ANCHOR);

  it('groups events per customer project', () => {
    const grouped = groupEventsByProject(dataset.contact_events.map((row) => row.contact_event));
    expect(grouped.size).toBe(dataset.contact_aggregates.size);
  });

  it('T03: our thread is silent but the project heard back at +50h', () => {
    const aggregate = dataset.contact_aggregates.get('proj-tt-t03');
    expect(aggregate).toBeDefined();
    expect(aggregate?.first_customer_reply_at_this_pro).toBeNull();
    expect(aggregate?.first_customer_reply_at_any_pro).not.toBeNull();
  });

  it('T02: the pro shared personal contact details, which forfeits the automatic lane', () => {
    const aggregate = dataset.contact_aggregates.get('proj-tt-t02');
    expect(aggregate?.pro_shared_personal_contact_at).not.toBeNull();
    expect(aggregate?.first_customer_reply_at_any_pro).toBeNull();
  });

  it('A02: the first contact was a message, so the first CALL lands after the 24h gate', () => {
    const aggregate = dataset.contact_aggregates.get('proj-angi-a02');
    const lead = dataset.leads.find((row) => row.external_lead_id === 'ANGI-LEAD-A02');
    expect(aggregate?.first_pro_response_at).not.toBeNull();
    expect(aggregate?.first_pro_call_at).not.toBeNull();
    const delivered = Date.parse(lead?.lead.lead_delivered_at ?? SEED_ANCHOR);
    const firstCall = Date.parse(aggregate?.first_pro_call_at ?? SEED_ANCHOR);
    expect((firstCall - delivered) / 3_600_000).toBeGreaterThan(24);
  });

  it('A12: the customer rang back and we missed it — that still counts as a reply', () => {
    const aggregate = dataset.contact_aggregates.get('proj-angi-a12');
    expect(aggregate?.customer_called_this_pro).toBe(true);
    expect(aggregate?.first_customer_reply_at_this_pro).not.toBeNull();
  });

  it('A06: three attempts, no carrier invalidity — a rung-out line is not a bad number', () => {
    const aggregate = dataset.contact_aggregates.get('proj-angi-a06');
    expect(aggregate?.call_attempt_count_this_pro).toBe(3);
    expect(aggregate?.has_carrier_invalid_result).toBe(false);
  });

  it('A05: a carrier record proves the number itself is dead', () => {
    const aggregate = dataset.contact_aggregates.get('proj-angi-a05');
    expect(aggregate?.has_carrier_invalid_result).toBe(true);
  });
});
