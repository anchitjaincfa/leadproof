/**
 * LEADPROOF — THUMBTACK `AUTOMATIC` LANE (CONTRACT.md §3d)
 *
 * OWNER: Agent 3. PURE — no DB, no I/O, no `Date.now()`.
 *
 * Grounds: TT_NUMBERS_UNRESPONSIVE, TT_TS_FLAGGED, TT_DECLINED_SMART_MATCH.
 *
 * This module emits `PredicateEvaluation[]` only. It never computes a `GroundResult`.
 */

import { addBusinessHours } from '@/engine/businessCalendar';
import type { PredicateEvaluation, Instant } from '@/contracts/evaluation';
import { groundSpec, predicateSpec, type ThumbtackGroundCode } from './policy';
import {
  TT_EXPLANATION,
  buildGroundDraft,
  buildPredicate,
  evidenceFor,
  evidenceForContactEvent,
  firstCustomerReply,
  firstProResponseAt,
  isCustomerReply,
  ms,
  msOrNull,
  plusHours,
  projectEvents,
  sortByOccurredAt,
  streamCompleteness,
  type GroundDraft,
  type ThumbtackContext,
} from './support';
import {
  TT_FACT_TYPE,
  factsOfType,
  latestFactOfType,
  readCompetitionInsights,
  type TtFactType,
} from './facts';

/**
 * THE four-business-hour deadline (CONTRACT.md §2).
 *
 * ONE deadline, anchored to `customer_request_submitted_at`, in the ACCOUNT's zone. Both the
 * acceptance and the response predicate compare against this same instant. There is no
 * `max(delivered, accepted)`.
 *
 * The source reads "accepted the lead and sent a response within four business hours OF THE
 * REQUEST" - the customer's request submission, which is also what the 72-hour rule runs from
 * ("within 72 hours of submitting their request"). Both Numbers clocks share one anchor.
 * An earlier revision of CONTRACT.md anchored this to `lead_delivered_at`; that was wrong.
 */
export function fourBusinessHourDeadline(ctx: ThumbtackContext): Instant | null {
  const submittedAt = ctx.input.project?.customer_request_submitted_at ?? null;
  if (submittedAt === null) return null;
  return addBusinessHours(
    submittedAt,
    ctx.version.response_business_hours,
    ctx.input.account.iana_timezone,
  );
}

/** `customer_request_submitted_at + 72h`. Exact elapsed time, never business hours. */
export function replyDeadline(ctx: ThumbtackContext): Instant | null {
  const submittedAt = ctx.input.project?.customer_request_submitted_at ?? null;
  if (submittedAt === null) return null;
  return plusHours(submittedAt, ctx.version.reply_window_hours);
}

// ---------------------------------------------------------------------------
// TT_NUMBERS_UNRESPONSIVE
// ---------------------------------------------------------------------------

export function evaluateNumbersUnresponsive(ctx: ThumbtackContext): GroundDraft {
  const spec = groundSpec(ctx.version, 'TT_NUMBERS_UNRESPONSIVE');
  const deliveredAt = ctx.input.lead?.lead_delivered_at ?? null;
  const deadline = fourBusinessHourDeadline(ctx);

  const predicates: PredicateEvaluation[] = [
    leadHasTtNumber(ctx, deliveredAt),
    proAcceptedWithinFourBusinessHours(ctx, deliveredAt, deadline),
    proRespondedWithinFourBusinessHours(ctx, deliveredAt, deadline),
    noPersonalContactShared(ctx, deliveredAt),
    noCustomerReplyToAnyProWithin72h(ctx),
  ];

  return buildGroundDraft(ctx, spec, predicates);
}

/**
 * APPLICABILITY PREDICATE. "Some services are excluded for legal or regulatory reasons, so these
 * leads aren't assigned Thumbtack numbers." No number ⇒ the whole ground is NOT_APPLICABLE
 * (§4a rule 4) — it is not a failure, the lane simply does not reach this lead.
 */
function leadHasTtNumber(ctx: ThumbtackContext, deliveredAt: Instant | null): PredicateEvaluation {
  const spec = predicateSpec(groundSpec(ctx.version, 'TT_NUMBERS_UNRESPONSIVE'), 'LEAD_HAS_TT_NUMBER');
  const lead = ctx.input.lead;
  if (lead === null) {
    return buildPredicate(spec, 'UNPROVEN', TT_EXPLANATION.MISSING_LEAD, deliveredAt);
  }
  if (lead.has_marketplace_number === null) {
    return buildPredicate(spec, 'UNPROVEN', TT_EXPLANATION.LEAD_TT_NUMBER_UNKNOWN, deliveredAt);
  }
  if (lead.has_marketplace_number === false) {
    return buildPredicate(
      spec,
      'NOT_APPLICABLE',
      TT_EXPLANATION.LEAD_HAS_NO_TT_NUMBER_SERVICE_EXCLUDED,
      deliveredAt,
    );
  }
  return buildPredicate(spec, 'PASS', TT_EXPLANATION.LEAD_HAS_TT_NUMBER, deliveredAt);
}

function proAcceptedWithinFourBusinessHours(
  ctx: ThumbtackContext,
  deliveredAt: Instant | null,
  deadline: Instant | null,
): PredicateEvaluation {
  const spec = predicateSpec(
    groundSpec(ctx.version, 'TT_NUMBERS_UNRESPONSIVE'),
    'PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS',
  );
  const acceptedAt = ctx.input.lead?.lead_accepted_at ?? null;
  // The anchor is the customer's request submission, so that is what we report.
  const anchorAt = ctx.input.project?.customer_request_submitted_at ?? null;
  if (deliveredAt === null || deadline === null) {
    return buildPredicate(spec, 'UNPROVEN', TT_EXPLANATION.MISSING_LEAD, anchorAt);
  }
  if (acceptedAt === null) {
    return buildPredicate(spec, 'UNPROVEN', TT_EXPLANATION.ACCEPTANCE_TIME_UNKNOWN, anchorAt);
  }
  // "at or before the deadline" passes (CONTRACT.md §2 boundary table).
  const withinDeadline = ms(acceptedAt) <= ms(deadline);
  return buildPredicate(
    spec,
    withinDeadline ? 'PASS' : 'FAIL',
    withinDeadline ? TT_EXPLANATION.ACCEPTED_WITHIN_DEADLINE : TT_EXPLANATION.ACCEPTED_AFTER_DEADLINE,
    anchorAt,
  );
}

function proRespondedWithinFourBusinessHours(
  ctx: ThumbtackContext,
  deliveredAt: Instant | null,
  deadline: Instant | null,
): PredicateEvaluation {
  const spec = predicateSpec(
    groundSpec(ctx.version, 'TT_NUMBERS_UNRESPONSIVE'),
    'PRO_RESPONDED_WITHIN_4_BUSINESS_HOURS',
  );
  const anchorAt = ctx.input.project?.customer_request_submitted_at ?? null;
  if (deliveredAt === null || deadline === null) {
    return buildPredicate(spec, 'UNPROVEN', TT_EXPLANATION.MISSING_LEAD, anchorAt);
  }
  // The response SEARCH still starts at delivery - a pro cannot respond to a lead before
  // receiving it - but the DEADLINE it is measured against is request-anchored.
  const response = firstProResponseAt(ctx.input, deliveredAt);
  if (response === null) {
    // Absence of a recorded response is absence of proof, not proof of silence.
    return buildPredicate(spec, 'UNPROVEN', TT_EXPLANATION.NO_PRO_RESPONSE_RECORDED, anchorAt);
  }
  const withinDeadline = ms(response.occurred_at) <= ms(deadline);
  return buildPredicate(
    spec,
    withinDeadline ? 'PASS' : 'FAIL',
    withinDeadline
      ? TT_EXPLANATION.RESPONDED_WITHIN_DEADLINE
      : TT_EXPLANATION.RESPONDED_AFTER_DEADLINE,
    // anchor_at must match the declared anchor_kind (CUSTOMER_REQUEST_SUBMITTED_AT). The
    // evidence helper below still takes deliveredAt - that is the response SEARCH window,
    // a different parameter with a different meaning.
    anchorAt,
    [evidenceForContactEvent(response, ctx.input, deliveredAt)],
  );
}

/**
 * NEGATIVE PREDICATE. No pro-authored phone number or email in this pro's own messages between
 * `lead_delivered_at` and `min(first_customer_reply_at, customer_request_submitted_at + 72h)`.
 *
 * §4c: a negative predicate may PASS only when the relevant stream (`OWN_MESSAGES`) is
 * `COMPLETE_FOR_PREDICATE` over the window. Otherwise silence in our copy of the thread proves
 * nothing and the result is UNPROVEN.
 */
function noPersonalContactShared(
  ctx: ThumbtackContext,
  deliveredAt: Instant | null,
): PredicateEvaluation {
  const spec = predicateSpec(
    groundSpec(ctx.version, 'TT_NUMBERS_UNRESPONSIVE'),
    'NO_PERSONAL_CONTACT_SHARED',
  );
  if (deliveredAt === null) {
    return buildPredicate(spec, 'UNPROVEN', TT_EXPLANATION.MISSING_LEAD, deliveredAt);
  }
  const seventyTwoHourDeadline = replyDeadline(ctx);
  if (seventyTwoHourDeadline === null) {
    return buildPredicate(
      spec,
      'UNPROVEN',
      TT_EXPLANATION.MISSING_CUSTOMER_REQUEST_TIME,
      deliveredAt,
    );
  }
  const reply = firstCustomerReply(ctx.input);
  const replyMs = msOrNull(reply?.occurred_at ?? null);
  const deadlineMs = ms(seventyTwoHourDeadline);
  const windowEndMs = replyMs === null ? deadlineMs : Math.min(replyMs, deadlineMs);
  const windowStartMs = ms(deliveredAt);
  const windowEnd = new Date(Math.max(windowEndMs, windowStartMs)).toISOString();

  const inWindow = projectEvents(ctx.input).filter((event) => {
    if (event.actor_party !== 'PRO' || event.pro_scope !== 'THIS_PRO') return false;
    const at = ms(event.occurred_at);
    return at >= windowStartMs && at <= windowEndMs;
  });

  const shared = inWindow.filter((e) => e.contains_pro_personal_contact === true);
  if (shared.length > 0) {
    return buildPredicate(
      spec,
      'FAIL',
      TT_EXPLANATION.PERSONAL_CONTACT_SHARED,
      deliveredAt,
      shared.map((e) => evidenceForContactEvent(e, ctx.input, deliveredAt)),
    );
  }

  const unclassified = inWindow.filter((e) => e.contains_pro_personal_contact === null);
  if (unclassified.length > 0) {
    return buildPredicate(
      spec,
      'UNPROVEN',
      TT_EXPLANATION.PERSONAL_CONTACT_UNKNOWN,
      deliveredAt,
      unclassified.map((e) => evidenceForContactEvent(e, ctx.input, deliveredAt)),
    );
  }

  const completeness = streamCompleteness(ctx.input, 'OWN_MESSAGES', deliveredAt, windowEnd);
  if (completeness !== 'COMPLETE_FOR_PREDICATE') {
    return buildPredicate(
      spec,
      'UNPROVEN',
      TT_EXPLANATION.OWN_MESSAGES_COVERAGE_INCOMPLETE,
      deliveredAt,
      inWindow.map((e) => evidenceForContactEvent(e, ctx.input, deliveredAt, { completeness })),
    );
  }

  return buildPredicate(
    spec,
    'PASS',
    TT_EXPLANATION.NO_PERSONAL_CONTACT_IN_WINDOW,
    deliveredAt,
    inWindow.map((e) =>
      evidenceForContactEvent(e, ctx.input, deliveredAt, {
        completeness: 'COMPLETE_FOR_PREDICATE',
      }),
    ),
  );
}

/**
 * P0/D9 — THE HARD ONE.
 *
 * FAIL is easy: any qualifying reply on THIS customer request at or before the 72h deadline
 * defeats the refund, whichever pro it went to. A reply on a DIFFERENT customer request is
 * filtered out by `projectEvents` and can never defeat this project.
 *
 * PASS is deliberately hard. It may rest ONLY on a `competition_insights` fact that is
 *   1. project-keyed to THIS customer request,
 *   2. captured AT OR AFTER the 72h deadline,
 *   3. explicitly covering EVERY contacted pro, and
 *   4. `completeness = COMPLETE_FOR_PREDICATE`,
 * and that reports zero replying pros. This pro's own empty thread is UNPROVEN, NEVER PASS — we
 * cannot see the other pros' inboxes, and the source's whole mechanism is the platform's
 * project-wide view.
 */
function noCustomerReplyToAnyProWithin72h(ctx: ThumbtackContext): PredicateEvaluation {
  const spec = predicateSpec(
    groundSpec(ctx.version, 'TT_NUMBERS_UNRESPONSIVE'),
    'NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H',
  );
  const submittedAt = ctx.input.project?.customer_request_submitted_at ?? null;
  const deadline = replyDeadline(ctx);
  if (submittedAt === null || deadline === null) {
    return buildPredicate(spec, 'UNPROVEN', TT_EXPLANATION.MISSING_CUSTOMER_REQUEST_TIME, submittedAt);
  }
  const deadlineMs = ms(deadline);

  // 1. An observed reply at or before the deadline defeats the refund outright.
  const replies = sortByOccurredAt(
    projectEvents(ctx.input).filter((e) => isCustomerReply(e) && ms(e.occurred_at) <= deadlineMs),
  );
  if (replies.length > 0) {
    return buildPredicate(
      spec,
      'FAIL',
      TT_EXPLANATION.CUSTOMER_REPLIED_WITHIN_72H,
      submittedAt,
      replies.map((e) => evidenceForContactEvent(e, ctx.input, submittedAt)),
    );
  }

  // 2. PASS requires the project-wide fact. Nothing else will do.
  const externalProjectId = ctx.input.project?.external_project_id ?? null;
  const candidates = factsOfType(ctx.input.facts, TT_FACT_TYPE.COMPETITION_INSIGHTS);
  if (candidates.length === 0 || externalProjectId === null) {
    return buildPredicate(
      spec,
      'UNPROVEN',
      TT_EXPLANATION.COMPETITION_INSIGHTS_ABSENT,
      submittedAt,
    );
  }

  let sawWrongProject = false;
  let sawTooEarly = false;
  let sawPartialPros = false;
  let sawIncomplete = false;
  let sawMalformed = false;

  for (const fact of candidates) {
    const value = readCompetitionInsights(fact);
    if (value === null) {
      sawMalformed = true;
      continue;
    }
    if (value.external_project_id !== externalProjectId) {
      sawWrongProject = true;
      continue;
    }
    if (ms(fact.captured_at) < deadlineMs) {
      // Captured before the window closed: it cannot speak for the whole 72 hours.
      sawTooEarly = true;
      continue;
    }
    if (!value.covers_all_contacted_pros) {
      sawPartialPros = true;
      continue;
    }
    if (value.completeness !== 'COMPLETE_FOR_PREDICATE') {
      sawIncomplete = true;
      continue;
    }
    const evidence = [
      evidenceFor(fact, submittedAt, {
        completeness: value.completeness,
        temporal_fit: 'COVERS_ANCHOR',
      }),
    ];
    if (value.replied_pro_count > 0) {
      return buildPredicate(
        spec,
        'FAIL',
        TT_EXPLANATION.COMPETITION_INSIGHTS_REPORT_REPLY,
        submittedAt,
        evidence,
      );
    }
    return buildPredicate(
      spec,
      'PASS',
      TT_EXPLANATION.COMPETITION_INSIGHTS_CONFIRM_NO_REPLY,
      submittedAt,
      evidence,
    );
  }

  const explanation = sawIncomplete
    ? TT_EXPLANATION.COMPETITION_INSIGHTS_INCOMPLETE
    : sawPartialPros
      ? TT_EXPLANATION.COMPETITION_INSIGHTS_NOT_ALL_PROS
      : sawTooEarly
        ? TT_EXPLANATION.COMPETITION_INSIGHTS_CAPTURED_TOO_EARLY
        : sawWrongProject
          ? TT_EXPLANATION.COMPETITION_INSIGHTS_NOT_PROJECT_KEYED
          : sawMalformed
            ? TT_EXPLANATION.EVIDENCE_MALFORMED
            : TT_EXPLANATION.OWN_THREAD_ONLY_NEVER_PROVES_PROJECT_WIDE;

  return buildPredicate(spec, 'UNPROVEN', explanation, submittedAt);
}

// ---------------------------------------------------------------------------
// TT_TS_FLAGGED / TT_DECLINED_SMART_MATCH — a marketplace-issued fact, nothing else
// ---------------------------------------------------------------------------

function marketplaceIssuedGround(
  ctx: ThumbtackContext,
  groundCode: Extract<ThumbtackGroundCode, 'TT_TS_FLAGGED' | 'TT_DECLINED_SMART_MATCH'>,
  factType: TtFactType,
): GroundDraft {
  const spec = groundSpec(ctx.version, groundCode);
  const predicateCode = spec.predicates[0]!.predicate_code;
  const pSpec = predicateSpec(spec, predicateCode);
  const anchorAt = ctx.input.lead?.lead_delivered_at ?? null;
  const fact = latestFactOfType(ctx.input.facts, factType);

  if (fact === null) {
    return buildGroundDraft(ctx, spec, [
      buildPredicate(pSpec, 'UNPROVEN', TT_EXPLANATION.MARKETPLACE_FACT_ABSENT, anchorAt),
    ]);
  }
  if (fact.issuer !== 'MARKETPLACE') {
    // Only Thumbtack can assert its own automatic determination.
    return buildGroundDraft(ctx, spec, [
      buildPredicate(
        pSpec,
        'UNPROVEN',
        TT_EXPLANATION.MARKETPLACE_FACT_NOT_MARKETPLACE_ISSUED,
        anchorAt,
        [evidenceFor(fact, anchorAt)],
      ),
    ]);
  }
  return buildGroundDraft(ctx, spec, [
    buildPredicate(pSpec, 'PASS', TT_EXPLANATION.MARKETPLACE_FACT_PRESENT, anchorAt, [
      evidenceFor(fact, anchorAt, { completeness: 'COMPLETE_FOR_PREDICATE' }),
    ]),
  ]);
}

export function evaluateTrustAndSafetyFlagged(ctx: ThumbtackContext): GroundDraft {
  return marketplaceIssuedGround(
    ctx,
    'TT_TS_FLAGGED',
    TT_FACT_TYPE.MARKETPLACE_TRUST_AND_SAFETY_FLAG,
  );
}

export function evaluateDeclinedSmartMatch(ctx: ThumbtackContext): GroundDraft {
  return marketplaceIssuedGround(
    ctx,
    'TT_DECLINED_SMART_MATCH',
    TT_FACT_TYPE.MARKETPLACE_SMART_MATCH_DECLINE,
  );
}

export function evaluateAutomaticLane(ctx: ThumbtackContext): readonly GroundDraft[] {
  return [
    evaluateNumbersUnresponsive(ctx),
    evaluateTrustAndSafetyFlagged(ctx),
    evaluateDeclinedSmartMatch(ctx),
  ];
}
