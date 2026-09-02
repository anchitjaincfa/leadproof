/**
 * LEADPROOF — ANGI PREREQUISITE GATES (CONTRACT.md §3a)
 *
 * OWNER: Agent 4. Pure. No DB, no I/O, no `Date.now()` — `now` is always the injected clock.
 *
 * All four gates are scoped to (ANGI, REFUND_REQUEST). Per CONTRACT.md §4a a failing gate NEVER
 * alters `ground_result`; it acts only through `submission_ready` and `recommended_actions`, so
 * that a blocked claim still shows the operator exactly which grounds it could otherwise prove.
 */

import type { ActionCode, AnchorKind, PrerequisiteResult } from '@/contracts/enums';
import type {
  EvaluationInput,
  FilingWindowAssessment,
  Instant,
  PrerequisiteEvaluation,
} from '@/contracts/evaluation';
import {
  ANGI_CALL_WINDOW_HOURS,
  ANGI_FILING_WINDOW_DAYS,
} from './policy';
import {
  proCallsForLead,
  readAccountStanding,
  readSubscriptionPlan,
  settingCoveringAnchor,
  settingsOfType,
  telephonyCompleteOver,
} from './facts';
import { MS_PER_DAY, MS_PER_HOUR, epochMs, toInstant } from './time';

type Gate = PrerequisiteEvaluation['gate_code'];

function gate(
  gate_code: Gate,
  result: PrerequisiteResult,
  anchor_kind: AnchorKind,
  anchor_at: Instant | null,
  reason_code: string,
): PrerequisiteEvaluation {
  return {
    gate_code,
    result,
    anchor_kind,
    anchor_at,
    reason_code,
    applies_to_path: 'REFUND_REQUEST',
  };
}

// ---------------------------------------------------------------------------
// FILING WINDOW — shared by the gate and by EvaluationRun.filing_window_state
// ---------------------------------------------------------------------------

/**
 * `now < lead_delivered_at + 45d`, STRICT, anchored to the LEAD.
 *
 * Two things are easy to get wrong and are both load-bearing:
 *   1. The anchor is the LEAD, not the charge. Angi says "the lead must be less than 45 days old";
 *      a fee that posts days after delivery does not restart the clock.
 *   2. The comparison is strict. Filing at exactly +45d is EXPIRED, because a lead that is exactly
 *      45 days old is not "less than 45 days old".
 */
export function angiFilingWindow(
  input: EvaluationInput,
  clock: Instant,
): FilingWindowAssessment {
  const deliveredAt = input.lead?.lead_delivered_at ?? null;
  const deliveredMs = epochMs(deliveredAt);
  const nowMs = epochMs(clock);
  if (deliveredMs === null || nowMs === null) {
    return { state: 'UNPROVEN', deadline_at: null, days_late: null };
  }
  const deadlineMs = deliveredMs + ANGI_FILING_WINDOW_DAYS * MS_PER_DAY;
  const deadline_at = toInstant(deadlineMs);
  if (nowMs < deadlineMs) return { state: 'OPEN', deadline_at, days_late: null };
  return {
    state: 'EXPIRED',
    deadline_at,
    days_late: Math.floor((nowMs - deadlineMs) / MS_PER_DAY),
  };
}

export function angiLeadAgeGate(input: EvaluationInput, clock: Instant): PrerequisiteEvaluation {
  const anchorAt = input.lead?.lead_delivered_at ?? null;
  const window = angiFilingWindow(input, clock);
  if (window.state === 'UNPROVEN') {
    return gate('ANGI_LEAD_AGE', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'LEAD_DELIVERY_INSTANT_UNKNOWN');
  }
  if (window.state === 'OPEN') {
    return gate('ANGI_LEAD_AGE', 'PASS', 'LEAD_DELIVERED_AT', anchorAt, 'LEAD_LESS_THAN_45_DAYS_OLD');
  }
  return gate('ANGI_LEAD_AGE', 'FAIL', 'LEAD_DELIVERED_AT', anchorAt, 'LEAD_AT_OR_OVER_45_DAYS_OLD');
}

// ---------------------------------------------------------------------------
// CALL WITHIN 24H
// ---------------------------------------------------------------------------

/**
 * A PHONE CALL, pro -> customer, at or before `lead_delivered_at + 24h`.
 *
 * An in-app MESSAGE does not satisfy this gate. Angi's requirement is "attempted to call", and a
 * message — however fast — is not a call attempt. This is the whole point of fixture A2: a message
 * at +2h with the first actual call at +25h is a FAIL, not a pass and not an UNPROVEN.
 *
 * FAIL vs UNPROVEN is decided by whether we can see the pro's calls at all:
 *   - a call exists but is late            -> FAIL (positive evidence the first call missed)
 *   - no call, telephony record COMPLETE   -> FAIL (a complete record showing no call is proof)
 *   - no call, record incomplete           -> UNPROVEN (absence of evidence is not evidence)
 *   - only ANY_PRO-scoped calls            -> UNPROVEN (not attributable to this pro)
 */
export function angiCallWithin24hGate(input: EvaluationInput): PrerequisiteEvaluation {
  const lead = input.lead;
  const anchorAt = lead?.lead_delivered_at ?? null;
  const deliveredMs = epochMs(anchorAt);
  if (lead === null || deliveredMs === null) {
    return gate('ANGI_CALL_WITHIN_24H', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'LEAD_DELIVERY_INSTANT_UNKNOWN');
  }

  const deadlineMs = deliveredMs + ANGI_CALL_WINDOW_HOURS * MS_PER_HOUR;
  const { calls, hasUnattributableCall } = proCallsForLead(input, lead);
  const withinWindow = calls.filter((c) => {
    const at = epochMs(c.occurred_at);
    return at !== null && at <= deadlineMs;
  });

  if (withinWindow.length > 0) {
    return gate('ANGI_CALL_WITHIN_24H', 'PASS', 'LEAD_DELIVERED_AT', anchorAt, 'PRO_CALL_WITHIN_24H_OF_DELIVERY');
  }
  if (calls.length > 0) {
    return gate('ANGI_CALL_WITHIN_24H', 'FAIL', 'LEAD_DELIVERED_AT', anchorAt, 'FIRST_PRO_CALL_AFTER_24H_DEADLINE');
  }
  if (hasUnattributableCall) {
    return gate('ANGI_CALL_WITHIN_24H', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'CALL_NOT_ATTRIBUTABLE_TO_THIS_PRO');
  }
  if (telephonyCompleteOver(input, deliveredMs, deadlineMs)) {
    return gate('ANGI_CALL_WITHIN_24H', 'FAIL', 'LEAD_DELIVERED_AT', anchorAt, 'NO_PRO_CALL_IN_COMPLETE_TELEPHONY_RECORD');
  }
  return gate('ANGI_CALL_WITHIN_24H', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'NO_PRO_CALL_RECORD_WITHIN_24H');
}

// ---------------------------------------------------------------------------
// GOOD STANDING
// ---------------------------------------------------------------------------

/**
 * Standing GOOD and no overdue balance, proven at `claim_staged_at` / `claim_submitted_at`.
 *
 * Angi writes that the account "remains in good standing" — a present-tense condition at the
 * moment the credit is considered, not at the moment the fee posted. A charge-time snapshot is
 * therefore NEVER a PASS: it is evidence about a different instant. With no submission-time
 * artifact the gate is UNPROVEN and the operator is told to collect one (fixture A3).
 */
export function angiGoodStandingGate(input: EvaluationInput): PrerequisiteEvaluation {
  const submittedAt = input.claim_submitted_at;
  const stagedAt = input.claim_staged_at;
  const anchorKind: AnchorKind = submittedAt !== null ? 'CLAIM_SUBMITTED_AT' : 'CLAIM_STAGED_AT';
  const anchorAt = submittedAt ?? stagedAt;
  const anchorMs = epochMs(anchorAt);

  if (anchorMs === null) {
    return gate('ANGI_GOOD_STANDING', 'UNPROVEN', anchorKind, anchorAt, 'NO_SUBMISSION_TIME_ANCHOR');
  }

  const covering = settingCoveringAnchor(input, 'ACCOUNT_STANDING', anchorMs);
  if (covering === null) {
    const anyObservation = settingsOfType(input, 'ACCOUNT_STANDING').length > 0;
    return gate(
      'ANGI_GOOD_STANDING',
      'UNPROVEN',
      anchorKind,
      anchorAt,
      anyObservation ? 'STANDING_NOT_PROVEN_AT_SUBMISSION_TIME' : 'NO_ACCOUNT_STANDING_ARTIFACT',
    );
  }

  const standing = readAccountStanding(covering.normalized_value);
  if (standing === null) {
    return gate('ANGI_GOOD_STANDING', 'UNPROVEN', anchorKind, anchorAt, 'ACCOUNT_STANDING_VALUE_UNRECOGNISED');
  }
  if (standing.standing !== 'GOOD') {
    return gate('ANGI_GOOD_STANDING', 'FAIL', anchorKind, anchorAt, 'ACCOUNT_NOT_IN_GOOD_STANDING');
  }
  if (standing.overdue_balance_minor > 0) {
    return gate('ANGI_GOOD_STANDING', 'FAIL', anchorKind, anchorAt, 'OVERDUE_BALANCE_AT_SUBMISSION');
  }
  return gate('ANGI_GOOD_STANDING', 'PASS', anchorKind, anchorAt, 'ACCOUNT_IN_GOOD_STANDING_AT_SUBMISSION');
}

// ---------------------------------------------------------------------------
// NOT AN ANNUAL SUBSCRIPTION
// ---------------------------------------------------------------------------

/**
 * Plan in force at `lead_delivered_at` must not be ANNUAL. Angi is explicit that annual
 * subscribers may report leads but receive no credits at all, so this gate blocks the entire
 * REFUND_REQUEST path rather than any single ground. A SUBSCRIPTION_PLAN observation covering
 * delivery beats the account's current plan field, because the plan can have changed since.
 */
export function angiNotAnnualSubscriptionGate(input: EvaluationInput): PrerequisiteEvaluation {
  const anchorAt = input.lead?.lead_delivered_at ?? null;
  const deliveredMs = epochMs(anchorAt);

  const observed =
    deliveredMs === null ? null : settingCoveringAnchor(input, 'SUBSCRIPTION_PLAN', deliveredMs);
  const plan =
    (observed === null ? null : readSubscriptionPlan(observed.normalized_value)) ??
    input.account.subscription_plan;

  if (plan === 'ANNUAL') {
    return gate('ANGI_NOT_ANNUAL_SUBSCRIPTION', 'FAIL', 'LEAD_DELIVERED_AT', anchorAt, 'ANNUAL_SUBSCRIPTION_NOT_ELIGIBLE_FOR_CREDITS');
  }
  if (plan === 'PAY_PER_LEAD') {
    return gate('ANGI_NOT_ANNUAL_SUBSCRIPTION', 'PASS', 'LEAD_DELIVERED_AT', anchorAt, 'NOT_AN_ANNUAL_SUBSCRIPTION');
  }
  return gate('ANGI_NOT_ANNUAL_SUBSCRIPTION', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'SUBSCRIPTION_PLAN_UNKNOWN');
}

// ---------------------------------------------------------------------------
// ALL FOUR
// ---------------------------------------------------------------------------

export function evaluateAngiPrerequisites(
  input: EvaluationInput,
  clock: Instant,
): readonly PrerequisiteEvaluation[] {
  return [
    angiLeadAgeGate(input, clock),
    angiCallWithin24hGate(input),
    angiGoodStandingGate(input),
    angiNotAnnualSubscriptionGate(input),
  ];
}

/**
 * A SUGGESTION for the orchestrator, which owns the final ranked `recommended_actions[]`.
 * CONTRACT.md §4a: a gate FAIL removes STAGE_SUBMISSION; a gate UNPROVEN asks for the evidence
 * that would settle it. A PASS asks for nothing.
 */
export function angiSuggestedActionForGate(
  prerequisite: PrerequisiteEvaluation,
): ActionCode | null {
  if (prerequisite.result === 'UNPROVEN') return 'COLLECT_EVIDENCE';
  if (prerequisite.result === 'FAIL') return 'MANUAL_REVIEW';
  return null;
}
