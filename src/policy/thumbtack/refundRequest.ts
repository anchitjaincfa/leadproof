/**
 * LEADPROOF — THUMBTACK `REFUND_REQUEST` LANE (CONTRACT.md §3e, §3g)
 *
 * OWNER: Agent 3. PURE — no DB, no I/O, no `Date.now()`.
 *
 * Grounds: TT_JOB_CHANGED · TT_FIRST_CONTACT_NO_THANKS · TT_CALENDAR_UNAVAILABLE ·
 *          TT_INVALID_PHONE · TT_DUPLICATE.
 *
 * Emits `PredicateEvaluation[]` only. Never computes a `GroundResult`.
 */

import type {
  ContactEventInput,
  EvaluationInput,
  Instant,
  LeadFeeInput,
  LeadInput,
  PredicateEvaluation,
  PredicateEvidence,
} from '@/contracts/evaluation';
import type { PolicyBasis, PolicyState } from '@/contracts/enums';
import type { ThumbtackPredicateSpec } from './policy';
import { groundSpec, predicateSpec } from './policy';
import {
  TT_EXPLANATION,
  buildGroundDraft,
  buildPredicate,
  evidenceFor,
  evidenceForContactEvent,
  MS_PER_DAY,
  fitSupportsAnchor,
  ms,
  observationTemporalFit,
  projectEvents,
  settingObservations,
  sortByOccurredAt,
  streamCompleteness,
  type GroundDraft,
  type ThumbtackContext,
} from './support';
import type { JobChangeValue } from './facts';
import {
  TT_FACT_TYPE,
  factsOfType,
  latestFactOfType,
  readBlockedDates,
  readDuplicateComparison,
  readFirstMessageClassification,
  readJobChange,
  readOutOfPreference,
  readRequestedJobDate,
} from './facts';

/**
 * Contact evidence is project-scoped wherever a project exists (that scoping is what keeps one
 * customer request's reply from defeating another's). When the fee has no matched project we fall
 * back to lead-scoped events rather than silently seeing nothing.
 */
function scopedEvents(input: EvaluationInput): readonly ContactEventInput[] {
  if (input.project !== null) return projectEvents(input);
  const leadId = input.lead?.lead_id ?? null;
  if (leadId === null) return [];
  return input.contact_events.filter((e) => e.lead_id === leadId);
}

// ---------------------------------------------------------------------------
// TT_JOB_CHANGED  (+ the §3g first-party policy conflict)
// ---------------------------------------------------------------------------

/**
 * CONTRACT.md §3g — KNOWN FIRST-PARTY CONFLICT.
 *
 * Thumbtack's help page reaches an out-of-area lead only through "the job changed significantly",
 * while Thumbtack staff describe out-of-preference leads as baseline-refundable. A lead that was
 * ALREADY out of preference at delivery, with NO later customer-authored change, sits exactly in
 * that gap. The conflict is unresolved, so we must not answer confidently: `policy_state =
 * CONFLICT` + `policy_basis = POLICY_CONFLICT`, which §4a rule 3 turns into `ground_result =
 * CONFLICT` and always MANUAL_REVIEW.
 */
export function jobChangedPolicyPosture(ctx: ThumbtackContext): {
  readonly policy_basis: PolicyBasis;
  readonly policy_state: PolicyState;
} {
  const outOfPreferenceFact = latestFactOfType(ctx.input.facts, TT_FACT_TYPE.LEAD_OUT_OF_PREFERENCE);
  const outOfPreference =
    outOfPreferenceFact === null ? null : readOutOfPreference(outOfPreferenceFact);
  if (outOfPreference === null || !outOfPreference.out_of_preference_at_delivery) {
    return { policy_basis: 'NAMED_GROUND', policy_state: 'CURRENT' };
  }
  const changeFact = latestFactOfType(ctx.input.facts, TT_FACT_TYPE.JOB_CHANGE);
  const change = changeFact === null ? null : readJobChange(changeFact);
  const feeAt = ms(ctx.input.fee.fee_incurred_at);
  const hasLaterChange =
    change !== null && change.changed_at !== null && ms(change.changed_at) > feeAt;
  if (hasLaterChange) return { policy_basis: 'NAMED_GROUND', policy_state: 'CURRENT' };
  return { policy_basis: 'POLICY_CONFLICT', policy_state: 'CONFLICT' };
}

export function evaluateJobChanged(ctx: ThumbtackContext): GroundDraft {
  const spec = groundSpec(ctx.version, 'TT_JOB_CHANGED');
  const deliveredAt = ctx.input.lead?.lead_delivered_at ?? null;
  const feeAt = ctx.input.fee.fee_incurred_at;
  const fact = latestFactOfType(ctx.input.facts, TT_FACT_TYPE.JOB_CHANGE);
  const change = fact === null ? null : readJobChange(fact);
  const evidence = fact === null ? [] : [evidenceFor(fact, feeAt)];

  const originalSpec = predicateSpec(spec, 'ORIGINAL_FIELD_VALUES_KNOWN');
  const changedSpec = predicateSpec(spec, 'CHANGED_FIELD_VALUES_KNOWN');
  const authorSpec = predicateSpec(spec, 'CHANGE_AUTHORED_BY_CUSTOMER');
  const afterSpec = predicateSpec(spec, 'CHANGE_OCCURRED_AFTER_PURCHASE');
  const materialSpec = predicateSpec(spec, 'CHANGE_MATERIAL_TO_PREFERENCES');

  const hasOriginal =
    change !== null &&
    change.original_field_values !== null &&
    Object.keys(change.original_field_values).length > 0;
  const hasChanged =
    change !== null &&
    change.changed_field_values !== null &&
    Object.keys(change.changed_field_values).length > 0;

  const predicates: PredicateEvaluation[] = [
    buildPredicate(
      originalSpec,
      hasOriginal ? 'PASS' : 'UNPROVEN',
      hasOriginal ? TT_EXPLANATION.ORIGINAL_FIELDS_KNOWN : TT_EXPLANATION.ORIGINAL_FIELDS_UNKNOWN,
      deliveredAt,
      evidence,
    ),
    buildPredicate(
      changedSpec,
      hasChanged ? 'PASS' : 'UNPROVEN',
      hasChanged ? TT_EXPLANATION.CHANGED_FIELDS_KNOWN : TT_EXPLANATION.CHANGED_FIELDS_UNKNOWN,
      feeAt,
      evidence,
    ),
    changeAuthorPredicate(authorSpec, change, feeAt, evidence),
    changeTimingPredicate(afterSpec, change, ctx.input.fee.fee_incurred_at, evidence),
    changeMaterialityPredicate(materialSpec, change, feeAt, evidence),
  ];

  const posture = jobChangedPolicyPosture(ctx);
  return buildGroundDraft(ctx, spec, predicates, posture);
}

function changeAuthorPredicate(
  spec: ThumbtackPredicateSpec,
  change: JobChangeValue | null,
  anchorAt: Instant | null,
  evidence: readonly PredicateEvidence[],
): PredicateEvaluation {
  if (change === null || change.authored_by === 'UNKNOWN') {
    return buildPredicate(spec, 'UNPROVEN', TT_EXPLANATION.CHANGE_AUTHOR_UNKNOWN, anchorAt, evidence);
  }
  if (change.authored_by === 'CUSTOMER') {
    return buildPredicate(
      spec,
      'PASS',
      TT_EXPLANATION.CHANGE_AUTHORED_BY_CUSTOMER,
      anchorAt,
      evidence,
    );
  }
  return buildPredicate(
    spec,
    'FAIL',
    TT_EXPLANATION.CHANGE_NOT_AUTHORED_BY_CUSTOMER,
    anchorAt,
    evidence,
  );
}

function changeTimingPredicate(
  spec: ThumbtackPredicateSpec,
  change: JobChangeValue | null,
  feeIncurredAt: Instant,
  evidence: readonly PredicateEvidence[],
): PredicateEvaluation {
  if (change === null || change.changed_at === null) {
    return buildPredicate(
      spec,
      'UNPROVEN',
      TT_EXPLANATION.CHANGE_TIME_UNKNOWN,
      feeIncurredAt,
      evidence,
    );
  }
  const after = ms(change.changed_at) > ms(feeIncurredAt);
  return buildPredicate(
    spec,
    after ? 'PASS' : 'FAIL',
    after ? TT_EXPLANATION.CHANGE_AFTER_PURCHASE : TT_EXPLANATION.CHANGE_NOT_AFTER_PURCHASE,
    feeIncurredAt,
    evidence,
  );
}

function changeMaterialityPredicate(
  spec: ThumbtackPredicateSpec,
  change: JobChangeValue | null,
  anchorAt: Instant | null,
  evidence: readonly PredicateEvidence[],
): PredicateEvaluation {
  if (change === null || change.material_to_preferences === null) {
    return buildPredicate(
      spec,
      'UNPROVEN',
      TT_EXPLANATION.CHANGE_MATERIALITY_UNKNOWN,
      anchorAt,
      evidence,
    );
  }
  return buildPredicate(
    spec,
    change.material_to_preferences ? 'PASS' : 'FAIL',
    change.material_to_preferences
      ? TT_EXPLANATION.CHANGE_MATERIAL
      : TT_EXPLANATION.CHANGE_NOT_MATERIAL,
    anchorAt,
    evidence,
  );
}

// ---------------------------------------------------------------------------
// TT_FIRST_CONTACT_NO_THANKS
// ---------------------------------------------------------------------------

export function evaluateFirstContactNoThanks(ctx: ThumbtackContext): GroundDraft {
  const spec = groundSpec(ctx.version, 'TT_FIRST_CONTACT_NO_THANKS');
  const deliveredAt = ctx.input.lead?.lead_delivered_at ?? null;

  const sourceSpec = predicateSpec(spec, 'SOURCE_CHANNEL_IS_OPPORTUNITY');
  const threadSpec = predicateSpec(spec, 'ORDERED_THREAD_COMPLETE');
  const declineSpec = predicateSpec(spec, 'FIRST_CUSTOMER_MESSAGE_IS_DECLINE');

  // MANDATORY. "This only applies to customers you meet through the Opportunities tab."
  // A search-sourced lead FAILS this ground; it does not merely go unproven.
  const sourceType = ctx.input.lead?.source_type ?? null;
  const sourcePredicate =
    sourceType === null || sourceType === 'UNKNOWN'
      ? buildPredicate(sourceSpec, 'UNPROVEN', TT_EXPLANATION.SOURCE_CHANNEL_UNKNOWN, deliveredAt)
      : sourceType === 'OPPORTUNITY'
        ? buildPredicate(
            sourceSpec,
            'PASS',
            TT_EXPLANATION.SOURCE_CHANNEL_IS_OPPORTUNITY,
            deliveredAt,
          )
        : buildPredicate(
            sourceSpec,
            'FAIL',
            TT_EXPLANATION.SOURCE_CHANNEL_IS_NOT_OPPORTUNITY,
            deliveredAt,
          );

  const firstCustomerMessage =
    sortByOccurredAt(
      scopedEvents(ctx.input).filter(
        (e) =>
          e.actor_party === 'CUSTOMER' &&
          e.event_type === 'INBOUND_MESSAGE' &&
          (deliveredAt === null || ms(e.occurred_at) >= ms(deliveredAt)),
      ),
    )[0] ?? null;

  const threadWindowEnd = firstCustomerMessage?.occurred_at ?? ctx.clock;
  const threadCompleteness =
    deliveredAt === null
      ? 'UNKNOWN'
      : streamCompleteness(ctx.input, 'OWN_MESSAGES', deliveredAt, threadWindowEnd);
  const threadPredicate = buildPredicate(
    threadSpec,
    threadCompleteness === 'COMPLETE_FOR_PREDICATE' ? 'PASS' : 'UNPROVEN',
    threadCompleteness === 'COMPLETE_FOR_PREDICATE'
      ? TT_EXPLANATION.ORDERED_THREAD_COMPLETE
      : TT_EXPLANATION.ORDERED_THREAD_INCOMPLETE,
    deliveredAt,
    firstCustomerMessage === null
      ? []
      : [
          evidenceForContactEvent(firstCustomerMessage, ctx.input, deliveredAt, {
            completeness: threadCompleteness,
          }),
        ],
  );

  const classificationFact = latestFactOfType(
    ctx.input.facts,
    TT_FACT_TYPE.FIRST_CUSTOMER_MESSAGE_CLASSIFICATION,
  );
  const classification =
    classificationFact === null ? null : readFirstMessageClassification(classificationFact);
  const classificationEvidence =
    classificationFact === null ? [] : [evidenceFor(classificationFact, deliveredAt)];
  const declinePredicate =
    classification === null || classification.classification === null
      ? buildPredicate(
          declineSpec,
          'UNPROVEN',
          TT_EXPLANATION.FIRST_MESSAGE_UNCLASSIFIED,
          deliveredAt,
          classificationEvidence,
        )
      : classification.classification === 'DECLINE'
        ? buildPredicate(
            declineSpec,
            'PASS',
            TT_EXPLANATION.FIRST_MESSAGE_IS_DECLINE,
            deliveredAt,
            classificationEvidence,
          )
        : buildPredicate(
            declineSpec,
            'FAIL',
            TT_EXPLANATION.FIRST_MESSAGE_IS_NOT_DECLINE,
            deliveredAt,
            classificationEvidence,
          );

  return buildGroundDraft(ctx, spec, [sourcePredicate, threadPredicate, declinePredicate]);
}

// ---------------------------------------------------------------------------
// TT_CALENDAR_UNAVAILABLE
// ---------------------------------------------------------------------------

export function evaluateCalendarUnavailable(ctx: ThumbtackContext): GroundDraft {
  const spec = groundSpec(ctx.version, 'TT_CALENDAR_UNAVAILABLE');
  const deliveredAt = ctx.input.lead?.lead_delivered_at ?? null;

  const specificSpec = predicateSpec(spec, 'REQUESTED_DATE_SPECIFIC');
  const flexibleSpec = predicateSpec(spec, 'REQUESTED_DATE_NOT_FLEXIBLE');
  const blockSpec = predicateSpec(spec, 'CALENDAR_BLOCK_COVERS_ANCHOR');

  const dateFact = latestFactOfType(ctx.input.facts, TT_FACT_TYPE.REQUESTED_JOB_DATE);
  const requested = dateFact === null ? null : readRequestedJobDate(dateFact);
  const dateEvidence = dateFact === null ? [] : [evidenceFor(dateFact, deliveredAt)];

  const specificPredicate =
    requested === null || requested.is_specific_date === null
      ? buildPredicate(
          specificSpec,
          'UNPROVEN',
          TT_EXPLANATION.REQUESTED_DATE_UNKNOWN,
          deliveredAt,
          dateEvidence,
        )
      : buildPredicate(
          specificSpec,
          requested.is_specific_date ? 'PASS' : 'FAIL',
          requested.is_specific_date
            ? TT_EXPLANATION.REQUESTED_DATE_SPECIFIC
            : TT_EXPLANATION.REQUESTED_DATE_NOT_SPECIFIC,
          deliveredAt,
          dateEvidence,
        );

  // "open to other dates suggested by the pro" is a stated NON-qualifier ⇒ FAIL, not UNPROVEN.
  const flexiblePredicate =
    requested === null || requested.customer_flexible === null
      ? buildPredicate(
          flexibleSpec,
          'UNPROVEN',
          TT_EXPLANATION.REQUESTED_DATE_FLEXIBILITY_UNKNOWN,
          deliveredAt,
          dateEvidence,
        )
      : buildPredicate(
          flexibleSpec,
          requested.customer_flexible ? 'FAIL' : 'PASS',
          requested.customer_flexible
            ? TT_EXPLANATION.REQUESTED_DATE_FLEXIBLE
            : TT_EXPLANATION.REQUESTED_DATE_NOT_FLEXIBLE,
          deliveredAt,
          dateEvidence,
        );

  return buildGroundDraft(ctx, spec, [
    specificPredicate,
    flexiblePredicate,
    calendarBlockPredicate(ctx, blockSpec, deliveredAt, requested?.requested_date ?? null),
  ]);
}

/**
 * The block must be provably IN FORCE AT `lead_delivered_at`. A snapshot of today's calendar is
 * `AFTER_ONLY` and, per §4c, can never support a predicate about that earlier instant — so it is
 * UNPROVEN, NOT `FAIL` (CONTRACT.md fixture T6).
 */
function calendarBlockPredicate(
  ctx: ThumbtackContext,
  spec: ThumbtackPredicateSpec,
  deliveredAt: Instant | null,
  requestedDate: string | null,
): PredicateEvaluation {
  const observations = settingObservations(ctx.input, 'CALENDAR_BLOCKED');
  if (observations.length === 0) {
    return buildPredicate(spec, 'UNPROVEN', TT_EXPLANATION.CALENDAR_OBSERVATION_ABSENT, deliveredAt);
  }
  const covering = observations.filter((o) =>
    fitSupportsAnchor(observationTemporalFit(o, deliveredAt)),
  );
  if (covering.length === 0) {
    const anyAfterOnly = observations.some(
      (o) => observationTemporalFit(o, deliveredAt) === 'AFTER_ONLY',
    );
    return buildPredicate(
      spec,
      'UNPROVEN',
      anyAfterOnly
        ? TT_EXPLANATION.CALENDAR_SNAPSHOT_AFTER_ANCHOR_ONLY
        : TT_EXPLANATION.CALENDAR_OBSERVATION_ABSENT,
      deliveredAt,
    );
  }
  if (requestedDate === null) {
    return buildPredicate(spec, 'UNPROVEN', TT_EXPLANATION.REQUESTED_DATE_UNKNOWN, deliveredAt);
  }

  const evidence: PredicateEvidence[] = covering.map((o) => {
    const backing = ctx.input.facts.find((f) => f.fact_id === o.fact_id) ?? null;
    return backing === null
      ? {
          fact_id: o.fact_id,
          evidence_role: 'PRIMARY' as const,
          issuer: 'MARKETPLACE' as const,
          custodian: 'MARKETPLACE' as const,
          directness: 'DIRECT' as const,
          temporal_fit: observationTemporalFit(o, deliveredAt),
          integrity: 'UNVERIFIED' as const,
          completeness: 'COMPLETE_FOR_PREDICATE' as const,
          conflict_state: 'NONE' as const,
        }
      : evidenceFor(backing, deliveredAt, {
          temporal_fit: observationTemporalFit(o, deliveredAt),
          completeness: 'COMPLETE_FOR_PREDICATE',
        });
  });

  let sawMalformed = false;
  for (const observation of covering) {
    const blocked = readBlockedDates(observation.normalized_value);
    if (blocked === null) {
      sawMalformed = true;
      continue;
    }
    if (blocked.includes(requestedDate)) {
      return buildPredicate(
        spec,
        'PASS',
        TT_EXPLANATION.CALENDAR_BLOCK_COVERS_ANCHOR,
        deliveredAt,
        evidence,
      );
    }
  }
  if (sawMalformed) {
    return buildPredicate(spec, 'UNPROVEN', TT_EXPLANATION.EVIDENCE_MALFORMED, deliveredAt, evidence);
  }
  return buildPredicate(
    spec,
    'FAIL',
    TT_EXPLANATION.CALENDAR_BLOCK_DOES_NOT_COVER_DATE,
    deliveredAt,
    evidence,
  );
}

// ---------------------------------------------------------------------------
// TT_INVALID_PHONE
// ---------------------------------------------------------------------------

const CARRIER_INVALID_DISPOSITIONS: readonly ContactEventInput['disposition'][] = [
  'INVALID_NUMBER',
  'DISCONNECTED',
  'SIT_TONE',
];

export function evaluateInvalidPhone(ctx: ThumbtackContext): GroundDraft {
  const spec = groundSpec(ctx.version, 'TT_INVALID_PHONE');
  const deliveredAt = ctx.input.lead?.lead_delivered_at ?? null;

  const phoneSpec = predicateSpec(spec, 'LEAD_PHONE_KNOWN');
  const callSpec = predicateSpec(spec, 'CALL_ATTEMPTED_TO_LEAD_PHONE');
  const carrierSpec = predicateSpec(spec, 'CARRIER_INVALID_RESULT');
  const ownerSpec = predicateSpec(spec, 'WRONG_OWNER_STATEMENT');
  const relaySpec = predicateSpec(spec, 'RELAY_FAILURE_EXCLUDED');

  const callAttempts = sortByOccurredAt(
    scopedEvents(ctx.input).filter(
      (e) =>
        e.actor_party === 'PRO' &&
        e.channel === 'PHONE' &&
        e.event_type === 'OUTBOUND_CALL_ATTEMPT',
    ),
  );

  const phoneFact = latestFactOfType(ctx.input.facts, TT_FACT_TYPE.LEAD_PHONE);
  const phoneKnown = phoneFact !== null || callAttempts.length > 0;
  const phonePredicate = buildPredicate(
    phoneSpec,
    phoneKnown ? 'PASS' : 'UNPROVEN',
    phoneKnown ? TT_EXPLANATION.LEAD_PHONE_KNOWN : TT_EXPLANATION.LEAD_PHONE_UNKNOWN,
    deliveredAt,
    phoneFact === null ? [] : [evidenceFor(phoneFact, deliveredAt)],
  );

  const callPredicate = buildPredicate(
    callSpec,
    callAttempts.length > 0 ? 'PASS' : 'UNPROVEN',
    callAttempts.length > 0
      ? TT_EXPLANATION.CALL_ATTEMPTED
      : TT_EXPLANATION.NO_CALL_ATTEMPT_RECORDED,
    deliveredAt,
    callAttempts.map((e) => evidenceForContactEvent(e, ctx.input, deliveredAt)),
  );

  // NO_ANSWER / VOICEMAIL never satisfy invalid-phone: "we can't guarantee that customers will
  // answer when you call."
  const invalidCalls = callAttempts.filter((e) =>
    CARRIER_INVALID_DISPOSITIONS.includes(e.disposition),
  );
  const carrierPredicate =
    invalidCalls.length > 0
      ? buildPredicate(
          carrierSpec,
          'PASS',
          TT_EXPLANATION.CARRIER_INVALID_DISPOSITION,
          deliveredAt,
          invalidCalls.map((e) => evidenceForContactEvent(e, ctx.input, deliveredAt)),
        )
      : callAttempts.length > 0
        ? buildPredicate(
            carrierSpec,
            'FAIL',
            TT_EXPLANATION.CARRIER_DISPOSITIONS_NOT_INVALID,
            deliveredAt,
            callAttempts.map((e) => evidenceForContactEvent(e, ctx.input, deliveredAt)),
          )
        : buildPredicate(
            carrierSpec,
            'UNPROVEN',
            TT_EXPLANATION.NO_CALL_ATTEMPT_RECORDED,
            deliveredAt,
          );

  // Must be COUNTERPARTY-authored. A pro asserting the number is wrong is not a statement by the
  // number's owner.
  const ownerFacts = factsOfType(ctx.input.facts, TT_FACT_TYPE.WRONG_OWNER_STATEMENT);
  const counterpartyStatement = ownerFacts.find((f) => f.issuer === 'CUSTOMER') ?? null;
  const ownerPredicate =
    counterpartyStatement !== null
      ? buildPredicate(
          ownerSpec,
          'PASS',
          TT_EXPLANATION.WRONG_OWNER_STATEMENT_PRESENT,
          deliveredAt,
          [evidenceFor(counterpartyStatement, deliveredAt)],
        )
      : ownerFacts.length > 0
        ? buildPredicate(
            ownerSpec,
            'UNPROVEN',
            TT_EXPLANATION.WRONG_OWNER_STATEMENT_NOT_COUNTERPARTY_AUTHORED,
            deliveredAt,
            ownerFacts.map((f) => evidenceFor(f, deliveredAt)),
          )
        : buildPredicate(
            ownerSpec,
            'UNPROVEN',
            TT_EXPLANATION.WRONG_OWNER_STATEMENT_ABSENT,
            deliveredAt,
          );

  // A Thumbtack relay malfunction is Thumbtack's failure, not the customer's number being invalid.
  const relayFailureEvents = scopedEvents(ctx.input).filter(
    (e) => e.disposition === 'RELAY_FAILURE',
  );
  const relayFailureFact = latestFactOfType(ctx.input.facts, TT_FACT_TYPE.MARKETPLACE_RELAY_FAILURE);
  const relayFailed = relayFailureEvents.length > 0 || relayFailureFact !== null;
  const relayEvidence = [
    ...relayFailureEvents.map((e) => evidenceForContactEvent(e, ctx.input, deliveredAt)),
    ...(relayFailureFact === null ? [] : [evidenceFor(relayFailureFact, deliveredAt)]),
  ];
  const relayPredicate = buildPredicate(
    relaySpec,
    relayFailed ? 'FAIL' : 'PASS',
    relayFailed
      ? TT_EXPLANATION.RELAY_FAILURE_RECORDED
      : TT_EXPLANATION.NO_RELAY_FAILURE_RECORDED,
    deliveredAt,
    relayEvidence,
  );

  return buildGroundDraft(ctx, spec, [
    phonePredicate,
    callPredicate,
    carrierPredicate,
    ownerPredicate,
    relayPredicate,
  ]);
}

// ---------------------------------------------------------------------------
// TT_DUPLICATE
// ---------------------------------------------------------------------------

interface ComparatorPair {
  readonly fee: LeadFeeInput;
  readonly lead: LeadInput;
}

/**
 * THE TARGET IS ALWAYS THE LATER FEE. We therefore only ever look BACKWARDS, and we pick the
 * NEAREST earlier comparator. That is what makes duplicate edges non-transitive: with A(d0),
 * B(d30), C(d60), C's comparator is B (30d apart, inside 45d) — never A (60d apart).
 */
export function selectComparator(input: EvaluationInput): ComparatorPair | null {
  const targetDelivered = input.lead?.lead_delivered_at ?? null;
  if (targetDelivered === null) return null;
  const targetMs = ms(targetDelivered);
  let best: ComparatorPair | null = null;
  for (const fee of input.comparator_fees) {
    if (fee.lead_id === null) continue;
    const lead = input.comparator_leads.find((l) => l.lead_id === fee.lead_id);
    if (lead === undefined) continue;
    const deliveredMs = ms(lead.lead_delivered_at);
    if (deliveredMs >= targetMs) continue;
    if (best === null || deliveredMs > ms(best.lead.lead_delivered_at)) {
      best = { fee, lead };
    }
  }
  return best;
}

export function evaluateDuplicate(ctx: ThumbtackContext): GroundDraft {
  const spec = groundSpec(ctx.version, 'TT_DUPLICATE');
  const feeAt = ctx.input.fee.fee_incurred_at;
  const deliveredAt = ctx.input.lead?.lead_delivered_at ?? null;

  const comparatorSpec = predicateSpec(spec, 'COMPARATOR_FEE_IDENTIFIED');
  const identitySpec = predicateSpec(spec, 'SAME_CUSTOMER_IDENTITY');
  const fieldsSpec = predicateSpec(spec, 'JOB_FIELDS_IDENTICAL');
  const intervalSpec = predicateSpec(spec, 'DUPLICATE_INTERVAL_WITHIN_45D');

  const comparator = selectComparator(ctx.input);
  if (comparator === null) {
    return buildGroundDraft(ctx, spec, [
      buildPredicate(comparatorSpec, 'UNPROVEN', TT_EXPLANATION.NO_EARLIER_COMPARATOR_FEE, feeAt),
      buildPredicate(identitySpec, 'UNPROVEN', TT_EXPLANATION.CUSTOMER_IDENTITY_UNPROVEN, deliveredAt),
      buildPredicate(fieldsSpec, 'UNPROVEN', TT_EXPLANATION.JOB_FIELD_MISSING, deliveredAt),
      buildPredicate(intervalSpec, 'UNPROVEN', TT_EXPLANATION.DUPLICATE_INTERVAL_UNKNOWN, deliveredAt),
    ]);
  }

  const comparisonFacts = factsOfType(ctx.input.facts, TT_FACT_TYPE.DUPLICATE_COMPARISON);
  const comparisonFact =
    comparisonFacts.find((f) => {
      const value = readDuplicateComparison(f);
      return value !== null && value.comparator_external_fee_id === comparator.fee.external_fee_id;
    }) ??
    comparisonFacts.find((f) => {
      const value = readDuplicateComparison(f);
      return value !== null && value.comparator_external_fee_id === null;
    }) ??
    null;
  const comparison = comparisonFact === null ? null : readDuplicateComparison(comparisonFact);
  const comparisonEvidence = comparisonFact === null ? [] : [evidenceFor(comparisonFact, deliveredAt)];

  const identityPredicate =
    comparison === null || comparison.same_customer_identity === null
      ? buildPredicate(
          identitySpec,
          'UNPROVEN',
          TT_EXPLANATION.CUSTOMER_IDENTITY_UNPROVEN,
          deliveredAt,
          comparisonEvidence,
        )
      : comparison.same_customer_identity === false
        ? buildPredicate(
            identitySpec,
            'FAIL',
            TT_EXPLANATION.DIFFERENT_CUSTOMER_IDENTITY,
            deliveredAt,
            comparisonEvidence,
          )
        : comparison.identity_basis === 'UNKNOWN'
          ? // "same name, different external id" — an unstated basis is not an identity proof.
            buildPredicate(
              identitySpec,
              'UNPROVEN',
              TT_EXPLANATION.CUSTOMER_IDENTITY_UNPROVEN,
              deliveredAt,
              comparisonEvidence,
            )
          : buildPredicate(
              identitySpec,
              'PASS',
              TT_EXPLANATION.SAME_CUSTOMER_IDENTITY,
              deliveredAt,
              comparisonEvidence,
            );

  // ANY missing comparison field ⇒ UNPROVEN, never FAIL (CONTRACT.md §3e).
  const fieldsPredicate =
    comparison === null || comparison.compared_field_codes.length === 0
      ? buildPredicate(
          fieldsSpec,
          'UNPROVEN',
          TT_EXPLANATION.JOB_FIELD_MISSING,
          deliveredAt,
          comparisonEvidence,
        )
      : comparison.missing_field_codes.length > 0
        ? buildPredicate(
            fieldsSpec,
            'UNPROVEN',
            TT_EXPLANATION.JOB_FIELD_MISSING,
            deliveredAt,
            comparisonEvidence,
          )
        : comparison.differing_field_codes.length > 0
          ? buildPredicate(
              fieldsSpec,
              'FAIL',
              TT_EXPLANATION.JOB_FIELDS_DIFFER,
              deliveredAt,
              comparisonEvidence,
            )
          : buildPredicate(
              fieldsSpec,
              'PASS',
              TT_EXPLANATION.JOB_FIELDS_IDENTICAL,
              deliveredAt,
              comparisonEvidence,
            );

  // `abs(delivered_A - delivered_B) <= 45d`, inclusive at the exact boundary.
  const intervalLimitMs = ctx.version.duplicate_interval_days * MS_PER_DAY;
  const withinInterval =
    deliveredAt !== null &&
    Math.abs(ms(deliveredAt) - ms(comparator.lead.lead_delivered_at)) <= intervalLimitMs;

  return buildGroundDraft(ctx, spec, [
    buildPredicate(comparatorSpec, 'PASS', TT_EXPLANATION.COMPARATOR_FEE_IDENTIFIED, feeAt),
    identityPredicate,
    fieldsPredicate,
    buildPredicate(
      intervalSpec,
      withinInterval ? 'PASS' : 'FAIL',
      withinInterval
        ? TT_EXPLANATION.DUPLICATE_INTERVAL_WITHIN_45D
        : TT_EXPLANATION.DUPLICATE_INTERVAL_EXCEEDS_45D,
      deliveredAt,
    ),
  ]);
}

export function evaluateRefundRequestLane(ctx: ThumbtackContext): readonly GroundDraft[] {
  return [
    evaluateJobChanged(ctx),
    evaluateFirstContactNoThanks(ctx),
    evaluateCalendarUnavailable(ctx),
    evaluateInvalidPhone(ctx),
    evaluateDuplicate(ctx),
  ];
}
