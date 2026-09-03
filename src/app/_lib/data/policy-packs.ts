/**
 * LEADPROOF — captured policy packs (Agent 8, rendering Agent 1/3/4 policy data).
 *
 * Every rule carries its source URL, the date it was captured, the version it belongs to, and
 * whether it is SOURCED (the published text says it) or INTERPRETED (we had to read a boundary
 * into a vaguer line). Users must be able to see exactly which captured policy version produced
 * a verdict, so the version codes here are the same codes the case pages cite.
 */

import type { PolicyVersionRecord } from '../view-model';

const ANGI_SOURCE_URL = 'https://intercom.help/angi/en/articles/lead-credit-policy';
const TT_SOURCE_URL = 'https://help.thumbtack.com/article/refund-policy';
const TT_NUMBERS_URL = 'https://help.thumbtack.com/article/refund-policy-thumbtack-numbers';

export const POLICY_VERSIONS: readonly PolicyVersionRecord[] = [
  {
    policy_version_id: 'pv-angi-2026-07',
    version_code: 'ANGI_LEAD_CREDIT_2026_08',
    marketplace: 'ANGI',
    status: 'ACTIVE',
    effective_from: '2026-07-12T00:00:00.000Z',
    effective_to: null,
    verified_at: '2026-08-28T00:00:00.000Z',
    simulated: true,
    sources: [
      {
        policy_source_id: 'src-angi-1',
        url: ANGI_SOURCE_URL,
        captured_at: '2026-07-12T00:00:00.000Z',
        published_at: '2026-06-30T00:00:00.000Z',
        content_sha256: '3f1a9c4e77b0d2185a6c9e0f4b3d71c8e25a90f6bd4417c3a8e2059d6f7b1c40',
        source_role: 'PRIMARY',
      },
    ],
    rules: [
      { rule_code: 'ANGI_LEAD_AGE', scope: 'PREREQUISITE', gate_code: 'ANGI_LEAD_AGE', ground_code: null, interpretation: 'SOURCED', interpretation_note: null, statement: 'A credit request must be made while the lead is less than 45 days old. The test is strict: at exactly 45 days the window is closed.' },
      { rule_code: 'ANGI_CALL_WITHIN_24H', scope: 'PREREQUISITE', gate_code: 'ANGI_CALL_WITHIN_24H', ground_code: null, interpretation: 'SOURCED', interpretation_note: null, statement: 'A phone call from the pro to the customer must be placed within 24 hours of lead delivery. An in-app message does not satisfy this.' },
      { rule_code: 'ANGI_GOOD_STANDING', scope: 'PREREQUISITE', gate_code: 'ANGI_GOOD_STANDING', ground_code: null, interpretation: 'INTERPRETED', interpretation_note: 'The source requires good standing but does not name the instant it is tested at. We anchor it to submission, and treat a missing artifact as UNPROVEN rather than PASS.', statement: 'The account must be in good standing with no overdue balance at the time the request is submitted.' },
      { rule_code: 'ANGI_NOT_ANNUAL_SUBSCRIPTION', scope: 'PREREQUISITE', gate_code: 'ANGI_NOT_ANNUAL_SUBSCRIPTION', ground_code: null, interpretation: 'SOURCED', interpretation_note: null, statement: 'Annual-subscription accounts are outside the per-lead credit process.' },
      { rule_code: 'ANGI_INVALID_CONTACT', scope: 'GROUND', gate_code: null, ground_code: 'ANGI_INVALID_CONTACT', interpretation: 'SOURCED', interpretation_note: null, statement: 'Angi credits leads whose contact information is invalid. A carrier-issued invalid result or a statement from the number’s actual owner establishes it; a no-answer or a voicemail does not.' },
      { rule_code: 'ANGI_WRONG_LOCATION', scope: 'GROUND', gate_code: null, ground_code: 'ANGI_WRONG_LOCATION', interpretation: 'SOURCED', interpretation_note: null, statement: 'Angi credits leads outside the service area the pro had set. The comparison is against the service area in force at delivery, not today’s.' },
      { rule_code: 'ANGI_SERVICE_MISMATCH', scope: 'GROUND', gate_code: null, ground_code: 'ANGI_SERVICE_MISMATCH', interpretation: 'SOURCED', interpretation_note: null, statement: 'Angi credits leads for a service the pro does not offer, measured against the enabled service set in force at delivery.' },
      { rule_code: 'ANGI_DUPLICATE', scope: 'GROUND', gate_code: null, ground_code: 'ANGI_DUPLICATE', interpretation: 'SOURCED', interpretation_note: null, statement: 'Angi credits a duplicate of a lead already charged within 45 days. The target is always the later of the two charges.' },
      { rule_code: 'ANGI_PAUSED_LEADS', scope: 'GROUND', gate_code: null, ground_code: 'ANGI_PAUSED_LEADS', interpretation: 'INTERPRETED', interpretation_note: 'The source says "leads received while paused". We anchor to lead_delivered_at rather than fee_incurred_at, because a fee can post after the pause ends for a lead delivered inside it.', statement: 'Angi credits leads automatically delivered while lead flow was paused. An opportunity the pro accepted by hand during a pause does not qualify.' },
      { rule_code: 'ANGI_UNLISTED_EXCEPTION', scope: 'GROUND', gate_code: null, ground_code: 'ANGI_UNLISTED_EXCEPTION', interpretation: 'INTERPRETED', interpretation_note: 'Angi’s five listed reasons are not stated to be exhaustive. We therefore treat an unlisted reason as discretionary and route it to a human rather than refusing it automatically.', statement: 'Angi’s published reasons are non-exhaustive. A reason outside the list is never an automatic refusal; it is a discretionary request.' },
      { rule_code: 'ANGI_EXPLICIT_REFUSALS', scope: 'DEFINITION', gate_code: null, ground_code: 'CUSTOMER_UNRESPONSIVE', interpretation: 'SOURCED', interpretation_note: null, statement: 'Angi publishes that it does not credit leads where the customer stopped responding, hired another pro, decided not to proceed, was comparing quotes, or where the pro lost the bid.' },
      { rule_code: 'ANGI_CREDIT_EXPIRY', scope: 'BOUNDARY', gate_code: null, ground_code: null, interpretation: 'SOURCED', interpretation_note: null, statement: 'An issued Angi credit expires six months after it is issued.' },
      { rule_code: 'ANGI_DISCRETION', scope: 'DEFINITION', gate_code: null, ground_code: null, interpretation: 'SOURCED', interpretation_note: null, statement: 'Angi reserves sole discretion over every credit decision. Nothing in this product asserts entitlement.' },
    ],
  },
  {
    policy_version_id: 'pv-angi-2025-11',
    version_code: 'ANGI_LEAD_CREDIT_2026_08',
    marketplace: 'ANGI',
    status: 'SUPERSEDED',
    effective_from: '2025-11-04T00:00:00.000Z',
    effective_to: '2026-07-12T00:00:00.000Z',
    verified_at: '2026-07-12T00:00:00.000Z',
    simulated: true,
    sources: [
      {
        policy_source_id: 'src-angi-0',
        url: ANGI_SOURCE_URL,
        captured_at: '2025-11-04T00:00:00.000Z',
        published_at: '2025-10-21T00:00:00.000Z',
        content_sha256: 'aa5b20f1c8d63e7409b17d2f5a4c8e930b6172ad3fe5c084911d7be2c3607f95',
        source_role: 'PRIMARY',
      },
    ],
    rules: [
      { rule_code: 'ANGI_LEAD_AGE', scope: 'PREREQUISITE', gate_code: 'ANGI_LEAD_AGE', ground_code: null, interpretation: 'SOURCED', interpretation_note: null, statement: 'A credit request must be made while the lead is less than 30 days old.' },
      { rule_code: 'ANGI_INVALID_CONTACT', scope: 'GROUND', gate_code: null, ground_code: 'ANGI_INVALID_CONTACT', interpretation: 'SOURCED', interpretation_note: null, statement: 'Angi credits leads whose contact information is invalid.' },
    ],
  },
  {
    policy_version_id: 'pv-tt-2026-07',
    version_code: 'TT_LEAD_REFUND_2026_09',
    marketplace: 'THUMBTACK',
    status: 'ACTIVE',
    effective_from: '2026-07-12T00:00:00.000Z',
    effective_to: null,
    verified_at: '2026-08-28T00:00:00.000Z',
    simulated: true,
    sources: [
      {
        policy_source_id: 'src-tt-1',
        url: TT_SOURCE_URL,
        captured_at: '2026-07-12T00:00:00.000Z',
        published_at: '2026-05-19T00:00:00.000Z',
        content_sha256: '91c4d0b7e83a25f6108d4b9c7e0a3f562d81497acb03e5f8214d6907bc35ae1f',
        source_role: 'PRIMARY',
      },
      {
        policy_source_id: 'src-tt-2',
        url: TT_NUMBERS_URL,
        captured_at: '2026-07-12T00:00:00.000Z',
        published_at: '2026-04-02T00:00:00.000Z',
        content_sha256: '6d2e84af015b93c7208f5a1d6b4e09c37fa8251de9034b6c7128fa03e5d94b76',
        source_role: 'PRIMARY',
      },
    ],
    rules: [
      { rule_code: 'TT_FILING_WINDOW', scope: 'PREREQUISITE', gate_code: 'TT_FILING_WINDOW', ground_code: null, interpretation: 'INTERPRETED', interpretation_note: 'The source denies requests on charges "more than 45 days old". It does not say what happens at exactly 45 days, so we treat 45 days as still open — inclusive — which is the reading that does not cost the pro a request.', statement: 'A refund request is denied once the charge is more than 45 days old.' },
      { rule_code: 'TT_FEE_IS_CHARGED', scope: 'PREREQUISITE', gate_code: 'TT_FEE_IS_CHARGED', ground_code: null, interpretation: 'SOURCED', interpretation_note: null, statement: 'A free lead is a stated denial reason. Only a charged lead can be refunded.' },
      { rule_code: 'TT_NOT_ALREADY_REFUNDED', scope: 'PREREQUISITE', gate_code: 'TT_NOT_ALREADY_REFUNDED', ground_code: null, interpretation: 'SOURCED', interpretation_note: null, statement: 'A charge already refunded is not refunded again.' },
      { rule_code: 'TT_NUMBERS_UNRESPONSIVE', scope: 'GROUND', gate_code: null, ground_code: 'TT_NUMBERS_UNRESPONSIVE', interpretation: 'SOURCED', interpretation_note: null, statement: 'Where a lead used a Thumbtack Number, Thumbtack refunds automatically if the pro accepted and responded within four business hours, shared no personal contact information, and the customer replied to no pro within 72 hours.' },
      { rule_code: 'TT_72H_REPLY_DEFINITION', scope: 'DEFINITION', gate_code: null, ground_code: 'TT_NUMBERS_UNRESPONSIVE', interpretation: 'INTERPRETED', interpretation_note: 'The source lists reply channels but does not state whether a reply exactly at 72:00:00 counts. We treat a reply at or before the deadline as defeating the refund — the reading least likely to promise a refund that does not arrive.', statement: 'A reply is a customer message, a customer call to the pro even if unanswered, or the customer answering when the pro calls. A reply on a different customer request does not count.' },
      { rule_code: 'TT_PROJECT_WIDE_EVIDENCE', scope: 'DEFINITION', gate_code: null, ground_code: 'TT_NUMBERS_UNRESPONSIVE', interpretation: 'INTERPRETED', interpretation_note: 'This is our own evidentiary standard, not Thumbtack’s text. An empty inbox is consistent with a customer who replied to someone else, so we refuse to call it proof.', statement: 'The no-reply predicate may only pass on a project-keyed record captured at or after the 72-hour deadline that explicitly covers every contacted pro. Your own empty thread is UNPROVEN, never a pass.' },
      { rule_code: 'TT_BUSINESS_HOURS', scope: 'BOUNDARY', gate_code: null, ground_code: 'TT_NUMBERS_UNRESPONSIVE', interpretation: 'INTERPRETED', interpretation_note: 'The source states only "business hours are 8am–8pm in your local time". We read that as all seven days with no holiday exclusions, computed in the marketplace account’s time zone.', statement: 'Business hours run 08:00–20:00 local, all seven days. Time outside the window does not accrue; an overnight lead begins accruing at 08:00.' },
      { rule_code: 'TT_FOUR_HOUR_DEADLINE', scope: 'BOUNDARY', gate_code: null, ground_code: 'TT_NUMBERS_UNRESPONSIVE', interpretation: 'INTERPRETED', interpretation_note: 'There is one deadline, anchored to delivery. Both acceptance and first response are tested against it. There is no max(delivered, accepted).', statement: 'The four-business-hour deadline is computed from lead delivery. Acceptance and first response are each at or before it.' },
      { rule_code: 'TT_JOB_CHANGED', scope: 'GROUND', gate_code: null, ground_code: 'TT_JOB_CHANGED', interpretation: 'SOURCED', interpretation_note: null, statement: 'Thumbtack refunds where the customer changed the job significantly after the pro was charged.' },
      { rule_code: 'TT_FIRST_CONTACT_NO_THANKS', scope: 'GROUND', gate_code: null, ground_code: 'TT_FIRST_CONTACT_NO_THANKS', interpretation: 'SOURCED', interpretation_note: null, statement: 'Where the pro reached out through Opportunities and the customer’s first message declines, Thumbtack refunds. A search-sourced lead is outside this ground.' },
      { rule_code: 'TT_CALENDAR_UNAVAILABLE', scope: 'GROUND', gate_code: null, ground_code: 'TT_CALENDAR_UNAVAILABLE', interpretation: 'SOURCED', interpretation_note: null, statement: 'Thumbtack refunds where the customer asked for a specific date the pro had blocked. A customer open to other dates is outside this ground.' },
      { rule_code: 'TT_INVALID_PHONE', scope: 'GROUND', gate_code: null, ground_code: 'TT_INVALID_PHONE', interpretation: 'SOURCED', interpretation_note: null, statement: 'Thumbtack refunds where the customer’s phone number is invalid. A Thumbtack relay malfunction is not customer-number invalidity and is excluded.' },
      { rule_code: 'TT_DUPLICATE', scope: 'GROUND', gate_code: null, ground_code: 'TT_DUPLICATE', interpretation: 'INTERPRETED', interpretation_note: 'The source says "the same job". We require every policy-relevant field to be equal, and treat a missing field as UNPROVEN rather than a failure, because absence is not difference.', statement: 'Thumbtack refunds a duplicate charge for the same job within 45 days.' },
      { rule_code: 'TT_TOS_VIOLATION', scope: 'GROUND', gate_code: null, ground_code: 'TT_TOS_VIOLATION', interpretation: 'SOURCED', interpretation_note: null, statement: 'Content violating the terms of use is reported to Trust & Safety. Any refund follows only from Thumbtack’s own determination.' },
      { rule_code: 'TT_OUT_OF_PREFERENCE_CONFLICT', scope: 'DEFINITION', gate_code: null, ground_code: 'TT_JOB_CHANGED', interpretation: 'INTERPRETED', interpretation_note: 'Two first-party Thumbtack sources disagree and neither supersedes the other. We record the conflict and route to a human rather than producing a confident answer either way.', statement: 'The help page reaches out-of-area leads only through "job changed significantly", while Thumbtack staff describe out-of-preference leads as baseline refundable. An initially out-of-preference lead with no later change is a policy conflict.' },
      { rule_code: 'TT_EXPLICIT_REFUSALS', scope: 'DEFINITION', gate_code: null, ground_code: 'CUSTOMER_UNRESPONSIVE', interpretation: 'SOURCED', interpretation_note: null, statement: 'Thumbtack publishes that it does not refund where the customer stopped responding, hired another pro, decided not to proceed, was comparing quotes, or where the pro lost the bid.' },
      { rule_code: 'TT_CASHOUT_WINDOW', scope: 'BOUNDARY', gate_code: null, ground_code: null, interpretation: 'SOURCED', interpretation_note: null, statement: 'A cash-out must be requested within 10 business days of the refund being approved. After that the value stays as account credit.' },
      { rule_code: 'TT_DISCRETION', scope: 'DEFINITION', gate_code: null, ground_code: null, interpretation: 'SOURCED', interpretation_note: null, statement: 'Thumbtack reserves sole discretion over every refund decision. Nothing in this product asserts entitlement.' },
    ],
  },
  {
    policy_version_id: 'pv-tt-2025-09',
    version_code: 'TT_LEAD_REFUND_2025_09',
    marketplace: 'THUMBTACK',
    status: 'SUPERSEDED',
    effective_from: '2025-09-08T00:00:00.000Z',
    effective_to: '2026-07-12T00:00:00.000Z',
    verified_at: '2026-07-12T00:00:00.000Z',
    simulated: true,
    sources: [
      {
        policy_source_id: 'src-tt-0',
        url: TT_SOURCE_URL,
        captured_at: '2025-09-08T00:00:00.000Z',
        published_at: '2025-08-30T00:00:00.000Z',
        content_sha256: 'de71048b2c95f3a6017e4b8d5290fc63a7148be05d3c92f671a840be2c5709d3',
        source_role: 'PRIMARY',
      },
    ],
    rules: [
      { rule_code: 'TT_NUMBERS_UNRESPONSIVE', scope: 'GROUND', gate_code: null, ground_code: 'TT_NUMBERS_UNRESPONSIVE', interpretation: 'SOURCED', interpretation_note: null, statement: 'The earlier capture required a response within two business hours rather than four.' },
      { rule_code: 'TT_FILING_WINDOW', scope: 'PREREQUISITE', gate_code: 'TT_FILING_WINDOW', ground_code: null, interpretation: 'SOURCED', interpretation_note: null, statement: 'The earlier capture set the window at 30 days.' },
    ],
  },
];
