/**
 * LEADPROOF — THUMBTACK RULE SUPPORT
 *
 * OWNER: Agent 3.
 *
 * Shared, PURE helpers for the three Thumbtack lanes. No DB access, no I/O, no `Date.now()`:
 * `now` is always the injected clock passed into `ThumbtackContext`.
 *
 * This module NEVER computes a `GroundResult`. It produces `PredicateEvaluation[]`; the §4a truth
 * table in `src/contracts/rollup.ts` (Agent 1) turns them into a result.
 */

import type {
  AnchorKind,
  Completeness,
  CoverageStream,
  GroundResult,
  PredicateCode,
  PredicateResult,
  TemporalFit,
} from '@/contracts/enums';
import type {
  ContactEventInput,
  CoverageInterval,
  EvaluationInput,
  EvidenceFact,
  GroundEvaluationDraft,
  Instant,
  PredicateEvaluation,
  PredicateEvidence,
  SettingObservationInput,
} from '@/contracts/evaluation';
import type { ThumbtackGroundSpec, ThumbtackPolicyVersion, ThumbtackPredicateSpec } from './policy';

/**
 * A ground as produced by this agent — the contract's own draft type. `result` is deliberately
 * absent: only `rollupGroundResult` (Agent 1) may set it.
 */
export type GroundDraft = GroundEvaluationDraft;

/** Convenience for callers that have already rolled a draft up. */
export type GroundDraftWithResult = GroundDraft & { readonly result: GroundResult };

export interface ThumbtackContext {
  readonly input: EvaluationInput;
  /** The injected clock (CONTRACT.md §0.8). Every rule's `now`. */
  readonly clock: Instant;
  readonly version: ThumbtackPolicyVersion;
}

export const MS_PER_HOUR = 3_600_000;
export const MS_PER_DAY = 86_400_000;

export function ms(instant: Instant): number {
  const parsed = Date.parse(instant);
  if (Number.isNaN(parsed)) throw new RangeError(`thumbtack: unparseable instant "${instant}"`);
  return parsed;
}

export function msOrNull(instant: Instant | null): number | null {
  return instant === null ? null : ms(instant);
}

export function plusHours(from: Instant, hours: number): Instant {
  return new Date(ms(from) + Math.round(hours * MS_PER_HOUR)).toISOString();
}

export function plusDays(from: Instant, days: number): Instant {
  return new Date(ms(from) + Math.round(days * MS_PER_DAY)).toISOString();
}

// ---------------------------------------------------------------------------
// EXPLANATION CODES — closed set, no free text anywhere (CONTRACT.md §0.3)
// ---------------------------------------------------------------------------

export const TT_EXPLANATION = {
  // shared
  MISSING_LEAD: 'TT_MISSING_LEAD',
  MISSING_PROJECT: 'TT_MISSING_PROJECT',
  MISSING_CUSTOMER_REQUEST_TIME: 'TT_MISSING_CUSTOMER_REQUEST_TIME',
  NO_EVIDENCE_RECORDED: 'TT_NO_EVIDENCE_RECORDED',
  EVIDENCE_MALFORMED: 'TT_EVIDENCE_MALFORMED',

  // gates
  FILING_WINDOW_OPEN: 'TT_FILING_WINDOW_OPEN',
  FILING_WINDOW_EXPIRED: 'TT_FILING_WINDOW_EXPIRED',
  FEE_IS_CHARGED: 'TT_FEE_IS_CHARGED',
  FEE_IS_FREE_LEAD: 'TT_FEE_IS_FREE_LEAD',
  FEE_AMOUNT_NOT_POSITIVE: 'TT_FEE_AMOUNT_NOT_POSITIVE',
  NO_PRIOR_REFUND_RECORDED: 'TT_NO_PRIOR_REFUND_RECORDED',
  ALREADY_REFUNDED: 'TT_ALREADY_REFUNDED',

  // numbers lane
  LEAD_HAS_TT_NUMBER: 'TT_LEAD_HAS_TT_NUMBER',
  LEAD_HAS_NO_TT_NUMBER_SERVICE_EXCLUDED: 'TT_LEAD_HAS_NO_TT_NUMBER_SERVICE_EXCLUDED',
  LEAD_TT_NUMBER_UNKNOWN: 'TT_LEAD_TT_NUMBER_UNKNOWN',
  ACCEPTED_WITHIN_DEADLINE: 'TT_ACCEPTED_WITHIN_DEADLINE',
  ACCEPTED_AFTER_DEADLINE: 'TT_ACCEPTED_AFTER_DEADLINE',
  ACCEPTANCE_TIME_UNKNOWN: 'TT_ACCEPTANCE_TIME_UNKNOWN',
  RESPONDED_WITHIN_DEADLINE: 'TT_RESPONDED_WITHIN_DEADLINE',
  RESPONDED_AFTER_DEADLINE: 'TT_RESPONDED_AFTER_DEADLINE',
  NO_PRO_RESPONSE_RECORDED: 'TT_NO_PRO_RESPONSE_RECORDED',
  NO_PERSONAL_CONTACT_IN_WINDOW: 'TT_NO_PERSONAL_CONTACT_IN_WINDOW',
  PERSONAL_CONTACT_SHARED: 'TT_PERSONAL_CONTACT_SHARED',
  PERSONAL_CONTACT_UNKNOWN: 'TT_PERSONAL_CONTACT_UNKNOWN',
  OWN_MESSAGES_COVERAGE_INCOMPLETE: 'TT_OWN_MESSAGES_COVERAGE_INCOMPLETE',
  CUSTOMER_REPLIED_WITHIN_72H: 'TT_CUSTOMER_REPLIED_WITHIN_72H',
  COMPETITION_INSIGHTS_CONFIRM_NO_REPLY: 'TT_COMPETITION_INSIGHTS_CONFIRM_NO_REPLY',
  COMPETITION_INSIGHTS_REPORT_REPLY: 'TT_COMPETITION_INSIGHTS_REPORT_REPLY',
  COMPETITION_INSIGHTS_ABSENT: 'TT_COMPETITION_INSIGHTS_ABSENT',
  COMPETITION_INSIGHTS_NOT_PROJECT_KEYED: 'TT_COMPETITION_INSIGHTS_NOT_PROJECT_KEYED',
  COMPETITION_INSIGHTS_CAPTURED_TOO_EARLY: 'TT_COMPETITION_INSIGHTS_CAPTURED_TOO_EARLY',
  COMPETITION_INSIGHTS_NOT_ALL_PROS: 'TT_COMPETITION_INSIGHTS_NOT_ALL_PROS',
  COMPETITION_INSIGHTS_INCOMPLETE: 'TT_COMPETITION_INSIGHTS_INCOMPLETE',
  OWN_THREAD_ONLY_NEVER_PROVES_PROJECT_WIDE: 'TT_OWN_THREAD_ONLY_NEVER_PROVES_PROJECT_WIDE',
  MARKETPLACE_FACT_PRESENT: 'TT_MARKETPLACE_FACT_PRESENT',
  MARKETPLACE_FACT_ABSENT: 'TT_MARKETPLACE_FACT_ABSENT',
  MARKETPLACE_FACT_NOT_MARKETPLACE_ISSUED: 'TT_MARKETPLACE_FACT_NOT_MARKETPLACE_ISSUED',

  // job changed
  ORIGINAL_FIELDS_KNOWN: 'TT_ORIGINAL_FIELDS_KNOWN',
  ORIGINAL_FIELDS_UNKNOWN: 'TT_ORIGINAL_FIELDS_UNKNOWN',
  CHANGED_FIELDS_KNOWN: 'TT_CHANGED_FIELDS_KNOWN',
  CHANGED_FIELDS_UNKNOWN: 'TT_CHANGED_FIELDS_UNKNOWN',
  CHANGE_AUTHORED_BY_CUSTOMER: 'TT_CHANGE_AUTHORED_BY_CUSTOMER',
  CHANGE_NOT_AUTHORED_BY_CUSTOMER: 'TT_CHANGE_NOT_AUTHORED_BY_CUSTOMER',
  CHANGE_AUTHOR_UNKNOWN: 'TT_CHANGE_AUTHOR_UNKNOWN',
  CHANGE_AFTER_PURCHASE: 'TT_CHANGE_AFTER_PURCHASE',
  CHANGE_NOT_AFTER_PURCHASE: 'TT_CHANGE_NOT_AFTER_PURCHASE',
  CHANGE_TIME_UNKNOWN: 'TT_CHANGE_TIME_UNKNOWN',
  CHANGE_MATERIAL: 'TT_CHANGE_MATERIAL',
  CHANGE_NOT_MATERIAL: 'TT_CHANGE_NOT_MATERIAL',
  CHANGE_MATERIALITY_UNKNOWN: 'TT_CHANGE_MATERIALITY_UNKNOWN',

  // first contact no thanks
  SOURCE_CHANNEL_IS_OPPORTUNITY: 'TT_SOURCE_CHANNEL_IS_OPPORTUNITY',
  SOURCE_CHANNEL_IS_NOT_OPPORTUNITY: 'TT_SOURCE_CHANNEL_IS_NOT_OPPORTUNITY',
  SOURCE_CHANNEL_UNKNOWN: 'TT_SOURCE_CHANNEL_UNKNOWN',
  ORDERED_THREAD_COMPLETE: 'TT_ORDERED_THREAD_COMPLETE',
  ORDERED_THREAD_INCOMPLETE: 'TT_ORDERED_THREAD_INCOMPLETE',
  FIRST_MESSAGE_IS_DECLINE: 'TT_FIRST_MESSAGE_IS_DECLINE',
  FIRST_MESSAGE_IS_NOT_DECLINE: 'TT_FIRST_MESSAGE_IS_NOT_DECLINE',
  FIRST_MESSAGE_UNCLASSIFIED: 'TT_FIRST_MESSAGE_UNCLASSIFIED',

  // calendar
  REQUESTED_DATE_SPECIFIC: 'TT_REQUESTED_DATE_SPECIFIC',
  REQUESTED_DATE_NOT_SPECIFIC: 'TT_REQUESTED_DATE_NOT_SPECIFIC',
  REQUESTED_DATE_UNKNOWN: 'TT_REQUESTED_DATE_UNKNOWN',
  REQUESTED_DATE_NOT_FLEXIBLE: 'TT_REQUESTED_DATE_NOT_FLEXIBLE',
  REQUESTED_DATE_FLEXIBLE: 'TT_REQUESTED_DATE_FLEXIBLE',
  REQUESTED_DATE_FLEXIBILITY_UNKNOWN: 'TT_REQUESTED_DATE_FLEXIBILITY_UNKNOWN',
  CALENDAR_BLOCK_COVERS_ANCHOR: 'TT_CALENDAR_BLOCK_COVERS_ANCHOR',
  CALENDAR_BLOCK_DOES_NOT_COVER_DATE: 'TT_CALENDAR_BLOCK_DOES_NOT_COVER_DATE',
  CALENDAR_SNAPSHOT_AFTER_ANCHOR_ONLY: 'TT_CALENDAR_SNAPSHOT_AFTER_ANCHOR_ONLY',
  CALENDAR_OBSERVATION_ABSENT: 'TT_CALENDAR_OBSERVATION_ABSENT',

  // invalid phone
  LEAD_PHONE_KNOWN: 'TT_LEAD_PHONE_KNOWN',
  LEAD_PHONE_UNKNOWN: 'TT_LEAD_PHONE_UNKNOWN',
  CALL_ATTEMPTED: 'TT_CALL_ATTEMPTED',
  NO_CALL_ATTEMPT_RECORDED: 'TT_NO_CALL_ATTEMPT_RECORDED',
  CARRIER_INVALID_DISPOSITION: 'TT_CARRIER_INVALID_DISPOSITION',
  CARRIER_DISPOSITIONS_NOT_INVALID: 'TT_CARRIER_DISPOSITIONS_NOT_INVALID',
  WRONG_OWNER_STATEMENT_PRESENT: 'TT_WRONG_OWNER_STATEMENT_PRESENT',
  WRONG_OWNER_STATEMENT_NOT_COUNTERPARTY_AUTHORED: 'TT_WRONG_OWNER_STATEMENT_NOT_COUNTERPARTY_AUTHORED',
  WRONG_OWNER_STATEMENT_ABSENT: 'TT_WRONG_OWNER_STATEMENT_ABSENT',
  NO_RELAY_FAILURE_RECORDED: 'TT_NO_RELAY_FAILURE_RECORDED',
  RELAY_FAILURE_RECORDED: 'TT_RELAY_FAILURE_RECORDED',

  // duplicate
  COMPARATOR_FEE_IDENTIFIED: 'TT_COMPARATOR_FEE_IDENTIFIED',
  NO_EARLIER_COMPARATOR_FEE: 'TT_NO_EARLIER_COMPARATOR_FEE',
  SAME_CUSTOMER_IDENTITY: 'TT_SAME_CUSTOMER_IDENTITY',
  DIFFERENT_CUSTOMER_IDENTITY: 'TT_DIFFERENT_CUSTOMER_IDENTITY',
  CUSTOMER_IDENTITY_UNPROVEN: 'TT_CUSTOMER_IDENTITY_UNPROVEN',
  JOB_FIELDS_IDENTICAL: 'TT_JOB_FIELDS_IDENTICAL',
  JOB_FIELDS_DIFFER: 'TT_JOB_FIELDS_DIFFER',
  JOB_FIELD_MISSING: 'TT_JOB_FIELD_MISSING',
  DUPLICATE_INTERVAL_WITHIN_45D: 'TT_DUPLICATE_INTERVAL_WITHIN_45D',
  DUPLICATE_INTERVAL_EXCEEDS_45D: 'TT_DUPLICATE_INTERVAL_EXCEEDS_45D',
  DUPLICATE_INTERVAL_UNKNOWN: 'TT_DUPLICATE_INTERVAL_UNKNOWN',

  // t&s
  VIOLATING_CONTENT_IDENTIFIED: 'TT_VIOLATING_CONTENT_IDENTIFIED',
  VIOLATING_CONTENT_ABSENT: 'TT_VIOLATING_CONTENT_ABSENT',
  TOS_CLAUSE_CITED: 'TT_TOS_CLAUSE_CITED',
  TOS_CLAUSE_NOT_CITED: 'TT_TOS_CLAUSE_NOT_CITED',
} as const;

export type TtExplanationCode = (typeof TT_EXPLANATION)[keyof typeof TT_EXPLANATION];

// ---------------------------------------------------------------------------
// PREDICATE CONSTRUCTION
// ---------------------------------------------------------------------------

/**
 * Build a `PredicateEvaluation` from its POLICY SPEC. Mandatory-ness, disjunction membership and
 * the applicability flag come from the pack, never from rule code, so §4a always sees exactly what
 * the policy declared.
 */
export function buildPredicate(
  spec: ThumbtackPredicateSpec,
  result: PredicateResult,
  explanationCode: TtExplanationCode,
  anchorAt: Instant | null,
  evidence: readonly PredicateEvidence[] = [],
): PredicateEvaluation {
  return {
    predicate_code: spec.predicate_code,
    result,
    mandatory: spec.mandatory,
    disjunction_group: spec.disjunction_group,
    is_applicability_predicate: spec.is_applicability_predicate,
    anchor_kind: spec.anchor_kind,
    anchor_at: anchorAt,
    explanation_code: explanationCode,
    evidence,
  };
}

export function anchorInstant(input: EvaluationInput, anchor: AnchorKind): Instant | null {
  switch (anchor) {
    case 'CUSTOMER_REQUEST_SUBMITTED_AT':
      return input.project?.customer_request_submitted_at ?? null;
    case 'LEAD_DELIVERED_AT':
      return input.lead?.lead_delivered_at ?? null;
    case 'LEAD_ACCEPTED_AT':
      return input.lead?.lead_accepted_at ?? null;
    case 'FEE_INCURRED_AT':
      return input.fee.fee_incurred_at;
    case 'CLAIM_STAGED_AT':
      return input.claim_staged_at;
    case 'CLAIM_SUBMITTED_AT':
      return input.claim_submitted_at;
    case 'REFUND_APPROVED_AT':
    case 'CREDIT_ISSUED_AT':
    case 'CASHOUT_REQUESTED_AT':
      return null;
    default:
      return null;
  }
}

/** UNPROVEN predicates are what the operator must go collect. */
export function missingPredicateCodes(
  predicates: readonly PredicateEvaluation[],
): readonly PredicateCode[] {
  return predicates.filter((p) => p.result === 'UNPROVEN').map((p) => p.predicate_code);
}

export function buildGroundDraft(
  ctx: ThumbtackContext,
  spec: ThumbtackGroundSpec,
  predicates: readonly PredicateEvaluation[],
  overrides?: {
    readonly policy_basis?: GroundDraft['policy_basis'];
    readonly policy_state?: GroundDraft['policy_state'];
    readonly refusal_explanation_code?: string | null;
  },
): GroundDraft {
  return {
    ground_code: spec.ground_code,
    resolution_path: spec.resolution_path,
    policy_basis: overrides?.policy_basis ?? 'NAMED_GROUND',
    policy_version_id: ctx.version.policy_version_id,
    policy_version_code: ctx.version.version_code,
    policy_state: overrides?.policy_state ?? 'CURRENT',
    predicates,
    missing_predicate_codes: missingPredicateCodes(predicates),
    refusal_explanation_code: overrides?.refusal_explanation_code ?? null,
  };
}

// ---------------------------------------------------------------------------
// EVIDENCE ASSESSMENT (per (fact, predicate) — CONTRACT.md §4c)
// ---------------------------------------------------------------------------

/**
 * A capture can only speak for an instant it actually covers. A snapshot taken after the anchor is
 * `AFTER_ONLY` and can never support a predicate about that earlier instant (§4c).
 */
export function temporalFitFor(
  validFrom: Instant | null,
  validTo: Instant | null,
  anchorAt: Instant | null,
): TemporalFit {
  if (anchorAt === null) return 'UNKNOWN';
  const anchor = ms(anchorAt);
  const from = msOrNull(validFrom);
  const to = msOrNull(validTo);
  if (from === null && to === null) return 'UNKNOWN';
  if (from !== null && from > anchor) return 'AFTER_ONLY';
  if (to !== null && to <= anchor) return 'BEFORE_ONLY';
  if (from !== null && to !== null && from === anchor) return 'AT_ANCHOR';
  return 'COVERS_ANCHOR';
}

export function integrityFor(fact: EvidenceFact): PredicateEvidence['integrity'] {
  switch (fact.extraction_method) {
    case 'MARKETPLACE_EXPORT':
    case 'CARRIER_RECORD':
      return 'SOURCE_VERIFIED';
    case 'LEADPROOF_CAPTURE':
      return 'HASH_VERIFIED';
    case 'OPERATOR_SELECTION':
      return 'UNVERIFIED';
    default:
      return 'UNVERIFIED';
  }
}

export function evidenceFor(
  fact: EvidenceFact,
  anchorAt: Instant | null,
  options?: {
    readonly evidence_role?: PredicateEvidence['evidence_role'];
    readonly directness?: PredicateEvidence['directness'];
    readonly completeness?: Completeness;
    readonly temporal_fit?: TemporalFit;
    readonly conflict_state?: PredicateEvidence['conflict_state'];
  },
): PredicateEvidence {
  return {
    fact_id: fact.fact_id,
    evidence_role: options?.evidence_role ?? 'PRIMARY',
    issuer: fact.issuer,
    custodian: fact.custodian,
    directness: options?.directness ?? 'DIRECT',
    temporal_fit:
      options?.temporal_fit ??
      temporalFitFor(fact.valid_from ?? fact.event_at, fact.valid_to, anchorAt),
    integrity: integrityFor(fact),
    completeness: options?.completeness ?? 'UNKNOWN',
    conflict_state: options?.conflict_state ?? 'NONE',
  };
}

/** Contact events are facts too; they carry a `fact_id` back to the artifact they came from. */
export function evidenceForContactEvent(
  event: ContactEventInput,
  input: EvaluationInput,
  anchorAt: Instant | null,
  options?: {
    readonly evidence_role?: PredicateEvidence['evidence_role'];
    readonly completeness?: Completeness;
  },
): PredicateEvidence {
  const backingFact = input.facts.find((f) => f.fact_id === event.fact_id) ?? null;
  return {
    fact_id: event.fact_id,
    evidence_role: options?.evidence_role ?? 'PRIMARY',
    issuer: backingFact?.issuer ?? (event.actor_party === 'MARKETPLACE' ? 'MARKETPLACE' : event.actor_party),
    custodian: backingFact?.custodian ?? 'MARKETPLACE',
    directness: 'DIRECT',
    temporal_fit: anchorAt === null ? 'UNKNOWN' : 'AT_ANCHOR',
    integrity: backingFact === null ? 'UNVERIFIED' : integrityFor(backingFact),
    completeness: options?.completeness ?? 'UNKNOWN',
    conflict_state: 'NONE',
  };
}

// ---------------------------------------------------------------------------
// COVERAGE (CONTRACT.md §4c — a negative predicate needs COMPLETE_FOR_PREDICATE)
// ---------------------------------------------------------------------------

/**
 * `COMPLETE_FOR_PREDICATE` only when a single COMPLETE interval for the stream spans the whole
 * `[from, to]` window. A gap, a partial, an unsupported stream or no interval at all is not proof
 * of absence.
 */
export function streamCompleteness(
  input: EvaluationInput,
  stream: CoverageStream,
  from: Instant,
  to: Instant,
): Completeness {
  const windowStart = ms(from);
  const windowEnd = ms(to);
  const intervals = input.coverage.filter(
    (c) => c.stream === stream && c.marketplace_account_id === input.account.marketplace_account_id,
  );
  if (intervals.length === 0) return 'UNKNOWN';
  for (const interval of intervals) {
    if (interval.status !== 'COMPLETE') continue;
    const start = ms(interval.starts_at);
    const end = interval.ends_at === null ? Number.POSITIVE_INFINITY : ms(interval.ends_at);
    if (start <= windowStart && end >= windowEnd) return 'COMPLETE_FOR_PREDICATE';
  }
  return 'PARTIAL';
}

export function coverageIntervalsFor(
  input: EvaluationInput,
  stream: CoverageStream,
): readonly CoverageInterval[] {
  return input.coverage.filter(
    (c) => c.stream === stream && c.marketplace_account_id === input.account.marketplace_account_id,
  );
}

// ---------------------------------------------------------------------------
// CONTACT EVENT SELECTORS
// ---------------------------------------------------------------------------

/** Events belonging to THIS customer request. A reply on another project must never leak in. */
export function projectEvents(input: EvaluationInput): readonly ContactEventInput[] {
  const projectId = input.project?.customer_project_id ?? null;
  if (projectId === null) return [];
  return input.contact_events.filter((e) => e.customer_project_id === projectId);
}

export function sortByOccurredAt(events: readonly ContactEventInput[]): readonly ContactEventInput[] {
  return events.slice().sort((a, b) => ms(a.occurred_at) - ms(b.occurred_at));
}

/**
 * CONTRACT.md §3d — a customer "reply":
 *   - customer SMS or Thumbtack Messenger message;
 *   - customer CALLS the pro, EVEN IF UNANSWERED;
 *   - customer ANSWERS when the pro calls.
 *
 * A pro reaching voicemail (or no answer) is NOT a reply. Scope is project-wide: a reply to ANY
 * contacted pro defeats the refund, but only on THIS customer request.
 */
export function isCustomerReply(event: ContactEventInput): boolean {
  // The customer picked up a call the pro placed.
  if (event.event_type === 'CALL_ANSWERED_BY_CUSTOMER') return true;
  if (event.event_type === 'OUTBOUND_CALL_ATTEMPT') {
    // A pro-placed call only counts when the customer actually answered.
    // NO_ANSWER / VOICEMAIL / RELAY_FAILURE never count.
    return event.disposition === 'ANSWERED';
  }
  if (event.actor_party !== 'CUSTOMER') return false;
  // A customer-placed call counts even when the pro never picked up.
  if (event.event_type === 'INBOUND_CALL') return true;
  if (event.event_type === 'INBOUND_MESSAGE') {
    return event.channel === 'SMS' || event.channel === 'MESSENGER';
  }
  return false;
}

/** Pro-authored outbound contact on this project: a message or a call attempt. */
export function isProResponse(event: ContactEventInput): boolean {
  if (event.actor_party !== 'PRO') return false;
  if (event.pro_scope !== 'THIS_PRO') return false;
  return event.event_type === 'OUTBOUND_MESSAGE' || event.event_type === 'OUTBOUND_CALL_ATTEMPT';
}

export function firstProResponseAt(
  input: EvaluationInput,
  notBefore: Instant | null,
): ContactEventInput | null {
  const floor = msOrNull(notBefore);
  const candidates = sortByOccurredAt(
    projectEvents(input).filter(
      (e) => isProResponse(e) && (floor === null || ms(e.occurred_at) >= floor),
    ),
  );
  return candidates[0] ?? null;
}

export function firstCustomerReply(input: EvaluationInput): ContactEventInput | null {
  return sortByOccurredAt(projectEvents(input).filter(isCustomerReply))[0] ?? null;
}

// ---------------------------------------------------------------------------
// SETTING OBSERVATIONS
// ---------------------------------------------------------------------------

export function settingObservations(
  input: EvaluationInput,
  settingType: SettingObservationInput['setting_type'],
): readonly SettingObservationInput[] {
  return input.settings.filter(
    (s) =>
      s.setting_type === settingType &&
      s.marketplace_account_id === input.account.marketplace_account_id,
  );
}

export function observationTemporalFit(
  observation: SettingObservationInput,
  anchorAt: Instant | null,
): TemporalFit {
  return temporalFitFor(observation.valid_from, observation.valid_to, anchorAt);
}

export function fitSupportsAnchor(fit: TemporalFit): boolean {
  return fit === 'AT_ANCHOR' || fit === 'COVERS_ANCHOR';
}
