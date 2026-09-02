/**
 * LEADPROOF — CONTACT-ATTEMPT AGGREGATES
 *
 * OWNER: Agent 5. Consumed by the Angi (Agent 4) and Thumbtack (Agent 3) policy evaluators.
 *
 * PRO SCOPE — the single most load-bearing distinction in this file (CONTRACT.md §3d):
 *   `THIS_PRO` events involve the tenant's own pro.
 *   `ANY_PRO`  events involve a COMPETING pro on the same customer project.
 *
 * Therefore, as a FILTER:
 *   scope `THIS_PRO` reads only `pro_scope === 'THIS_PRO'` events;
 *   scope `ANY_PRO`  reads the PROJECT-WIDE UNION of both, because Thumbtack's 72-hour rule is
 *                    project-wide: a customer who replied to a competing pro has replied.
 *
 * Getting this backwards silently turns a defeated refund into a staged claim, so every aggregate
 * below is published under BOTH scopes with the scope in its field name.
 *
 * A "reply" (CONTRACT.md §3d) is any of:
 *   - a customer SMS or Messenger message  (INBOUND_MESSAGE)
 *   - the customer CALLING the pro, EVEN IF UNANSWERED  (INBOUND_CALL)
 *   - the customer ANSWERING when the pro calls  (CALL_ANSWERED_BY_CUSTOMER)
 *
 * Pure. No clock, no Date.now(): every instant comes from the events themselves.
 */

import type { ContactEventInput } from '@/contracts/evaluation';
import { CARRIER_INVALID_DISPOSITIONS, type Disposition, type ProScope } from '@/engine/ingest/types';

/** As a filter, `ANY_PRO` means project-wide (this pro included). */
export type ProScopeFilter = ProScope;

export function isCustomerReply(event: ContactEventInput): boolean {
  return (
    event.event_type === 'INBOUND_MESSAGE' ||
    event.event_type === 'INBOUND_CALL' ||
    event.event_type === 'CALL_ANSWERED_BY_CUSTOMER'
  );
}

export function isProResponse(event: ContactEventInput): boolean {
  return event.event_type === 'OUTBOUND_CALL_ATTEMPT' || event.event_type === 'OUTBOUND_MESSAGE';
}

export function isProCall(event: ContactEventInput): boolean {
  return event.event_type === 'OUTBOUND_CALL_ATTEMPT' && event.channel === 'PHONE';
}

export function inScope(event: ContactEventInput, scope: ProScopeFilter): boolean {
  return scope === 'ANY_PRO' ? true : event.pro_scope === 'THIS_PRO';
}

function earliestOccurrence(events: readonly ContactEventInput[]): string | null {
  let best: string | null = null;
  let bestMs = Number.POSITIVE_INFINITY;
  for (const event of events) {
    const ms = Date.parse(event.occurred_at);
    if (ms < bestMs) {
      bestMs = ms;
      best = event.occurred_at;
    }
  }
  return best;
}

function sortedDispositions(events: readonly ContactEventInput[]): readonly Disposition[] {
  const seen = new Set<string>();
  for (const event of events) {
    if (event.disposition !== null) seen.add(event.disposition);
  }
  return Array.from(seen).sort() as Disposition[];
}

/**
 * Everything the policy agents need about a project's contact history, derived once.
 *
 * `*_this_pro` reads only this pro's events. `*_any_pro` reads the project-wide union.
 */
export interface ContactAggregate {
  readonly customer_project_id: string | null;
  readonly lead_id: string | null;

  /** First PHONE call this pro placed. Angi's 24-hour gate: a message does not satisfy it. */
  readonly first_pro_call_at: string | null;
  /** First response of ANY channel by this pro. Thumbtack's 4-business-hour predicate. */
  readonly first_pro_response_at: string | null;

  readonly first_customer_reply_at_this_pro: string | null;
  /** PROJECT-WIDE. A reply to a competing pro defeats the Thumbtack Numbers refund. */
  readonly first_customer_reply_at_any_pro: string | null;

  /** The customer dialled the pro. Counts as a reply EVEN IF THE PRO MISSED IT. */
  readonly customer_called_this_pro: boolean;
  readonly customer_called_any_pro: boolean;
  /** The customer picked up when the pro called. */
  readonly customer_answered_this_pro: boolean;

  readonly attempt_count_this_pro: number;
  readonly attempt_count_any_pro: number;
  readonly call_attempt_count_this_pro: number;

  readonly dispositions_this_pro: readonly Disposition[];
  readonly dispositions_any_pro: readonly Disposition[];

  /** Earliest instant at which this pro put personal contact details into the thread. */
  readonly pro_shared_personal_contact_at: string | null;

  /** A carrier disposition proving the number itself is bad. Voicemail/no-answer never counts. */
  readonly has_carrier_invalid_result: boolean;
  /** A marketplace relay malfunction is not customer-number invalidity (CONTRACT.md §3e). */
  readonly has_relay_failure: boolean;

  readonly contacted_pro_scopes: readonly ProScope[];
  readonly event_count: number;
}

export function deriveContactAggregate(
  events: readonly ContactEventInput[],
): ContactAggregate {
  const thisPro = events.filter((event) => inScope(event, 'THIS_PRO'));
  const anyPro = events;

  const proCalls = thisPro.filter(isProCall);
  const proResponses = thisPro.filter(isProResponse);
  const repliesThisPro = thisPro.filter(isCustomerReply);
  const repliesAnyPro = anyPro.filter(isCustomerReply);

  const personalContact = thisPro.filter(
    (event) => event.contains_pro_personal_contact === true,
  );

  const scopes = new Set<ProScope>();
  for (const event of events) scopes.add(event.pro_scope);

  const dispositionsThisPro = sortedDispositions(thisPro);
  const dispositionsAnyPro = sortedDispositions(anyPro);

  return {
    customer_project_id: events.length > 0 ? events[0].customer_project_id : null,
    lead_id: events.find((event) => event.lead_id !== null)?.lead_id ?? null,

    first_pro_call_at: earliestOccurrence(proCalls),
    first_pro_response_at: earliestOccurrence(proResponses),

    first_customer_reply_at_this_pro: earliestOccurrence(repliesThisPro),
    first_customer_reply_at_any_pro: earliestOccurrence(repliesAnyPro),

    customer_called_this_pro: thisPro.some((event) => event.event_type === 'INBOUND_CALL'),
    customer_called_any_pro: anyPro.some((event) => event.event_type === 'INBOUND_CALL'),
    customer_answered_this_pro: thisPro.some(
      (event) => event.event_type === 'CALL_ANSWERED_BY_CUSTOMER',
    ),

    attempt_count_this_pro: proResponses.length,
    attempt_count_any_pro: anyPro.filter(isProResponse).length,
    call_attempt_count_this_pro: proCalls.length,

    dispositions_this_pro: dispositionsThisPro,
    dispositions_any_pro: dispositionsAnyPro,

    pro_shared_personal_contact_at: earliestOccurrence(personalContact),

    has_carrier_invalid_result: dispositionsThisPro.some((disposition) =>
      CARRIER_INVALID_DISPOSITIONS.includes(disposition),
    ),
    has_relay_failure: dispositionsAnyPro.includes('RELAY_FAILURE'),

    contacted_pro_scopes: Array.from(scopes).sort(),
    event_count: events.length,
  };
}

/** Convenience for the 72-hour rule: the first reply under an explicit scope. */
export function firstCustomerReplyAt(
  events: readonly ContactEventInput[],
  scope: ProScopeFilter,
): string | null {
  return earliestOccurrence(events.filter((event) => inScope(event, scope) && isCustomerReply(event)));
}

/** Convenience for the Angi 24-hour gate: this pro's first PHONE call, never a message. */
export function firstProCallAt(events: readonly ContactEventInput[]): string | null {
  return earliestOccurrence(events.filter((event) => inScope(event, 'THIS_PRO') && isProCall(event)));
}

/** Groups a project's events so an aggregate can be derived per customer project. */
export function groupEventsByProject(
  events: readonly ContactEventInput[],
): ReadonlyMap<string, readonly ContactEventInput[]> {
  const grouped = new Map<string, ContactEventInput[]>();
  for (const event of events) {
    const bucket = grouped.get(event.customer_project_id) ?? [];
    bucket.push(event);
    grouped.set(event.customer_project_id, bucket);
  }
  return grouped;
}
