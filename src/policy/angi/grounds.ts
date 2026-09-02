/**
 * LEADPROOF — ANGI GROUNDS (CONTRACT.md §3b)
 *
 * OWNER: Agent 4. Pure. No DB, no I/O, no `Date.now()`.
 *
 * THIS FILE DOES NOT COMPUTE `ground_result`. It emits `PredicateEvaluation[]` and hands them to
 * `rollupGroundResult` in `src/contracts/rollup.ts`, which is the single source of roll-up truth
 * (CONTRACT.md §4a). Re-deriving that table here is exactly the seam bug the contract exists to
 * prevent, so the aggregation is imported, never re-implemented.
 */

import {
  ANGI_GROUNDS,
  GROUND_RESOLUTION_PATH,
  type ActionCode,
  type AnchorKind,
  type Completeness,
  type PolicyBasis,
  type PolicyState,
  type PredicateCode,
  type PredicateResult,
} from '@/contracts/enums';
import type {
  EvaluationInput,
  GroundEvaluation,
  GroundEvaluationDraft,
  Instant,
  LeadFeeInput,
  LeadInput,
  PredicateEvaluation,
  PredicateEvidence,
} from '@/contracts/evaluation';
import { rollupGroundResult } from '@/contracts/rollup';

import {
  ANGI_CARRIER_INVALID_DISPOSITIONS,
  ANGI_FACT_TYPE,
  ANGI_WORKING_NUMBER_DISPOSITIONS,
  asNonEmptyString,
  asRecord,
  evidenceFromContactEvent,
  evidenceFromFact,
  evidenceFromSetting,
  factsOfType,
  firstFactOfType,
  proCallsForLead,
  type ProCallSelection,
  readPaused,
  readStringList,
  readTaxonomyVersion,
  settingCoveringAnchor,
  settingTemporalFit,
  settingsCoverageDemoted,
  settingsOfType,
  telephonyCompleteOver,
} from './facts';
import {
  ANGI_DUPLICATE_INTERVAL_DAYS,
  ANGI_EXPLICITLY_INELIGIBLE_REASON_CODES,
  ANGI_POLICY_PACK,
} from './policy';
import { MS_PER_DAY, coversInstant, epochMs } from './time';

export type AngiGroundCode = (typeof ANGI_GROUNDS)[number];

/**
 * Agent 1's `GroundEvaluationDraft` (everything except `result`, which only §4a may set),
 * narrowed to the Angi ground codes. Aliased rather than re-declared so the two cannot drift.
 */
export type AngiGroundDraft = Omit<GroundEvaluationDraft, 'ground_code'> & {
  readonly ground_code: AngiGroundCode;
};

// ---------------------------------------------------------------------------
// BUILDERS
// ---------------------------------------------------------------------------

interface PredicateOptions {
  readonly mandatory?: boolean;
  readonly disjunction_group?: string | null;
  readonly is_applicability_predicate?: boolean;
  readonly evidence?: readonly PredicateEvidence[];
}

function predicate(
  predicate_code: PredicateCode,
  result: PredicateResult,
  anchor_kind: AnchorKind,
  anchor_at: Instant | null,
  explanation_code: string,
  options: PredicateOptions = {},
): PredicateEvaluation {
  return {
    predicate_code,
    result,
    mandatory: options.mandatory ?? true,
    disjunction_group: options.disjunction_group ?? null,
    is_applicability_predicate: options.is_applicability_predicate ?? false,
    anchor_kind,
    anchor_at,
    explanation_code,
    evidence: options.evidence ?? [],
  };
}

/**
 * Every Angi ground's primary policy anchor is LEAD_DELIVERED_AT (CONTRACT.md §4b). If no policy
 * version covers that anchor the ground is UNSUPPORTED, which §4a turns into UNPROVEN — never a
 * confident answer produced by a policy we cannot show applied.
 */
export function angiPolicyStateForAnchor(anchorAt: Instant | null): PolicyState {
  const anchorMs = epochMs(anchorAt);
  if (anchorMs === null) return 'UNSUPPORTED';
  return coversInstant(ANGI_POLICY_PACK.effective_from, ANGI_POLICY_PACK.effective_to, anchorMs)
    ? 'CURRENT'
    : 'UNSUPPORTED';
}

function draft(
  ground_code: AngiGroundCode,
  policy_basis: PolicyBasis,
  predicates: readonly PredicateEvaluation[],
  anchorAt: Instant | null,
): AngiGroundDraft {
  return {
    ground_code,
    resolution_path: GROUND_RESOLUTION_PATH[ground_code],
    policy_basis,
    policy_version_id: ANGI_POLICY_PACK.policy_version_id,
    policy_version_code: ANGI_POLICY_PACK.version_code,
    policy_state: angiPolicyStateForAnchor(anchorAt),
    predicates,
    missing_predicate_codes: predicates
      .filter((p) => p.result === 'UNPROVEN')
      .map((p) => p.predicate_code),
    refusal_explanation_code: null,
  };
}

function deliveredAt(input: EvaluationInput): Instant | null {
  return input.lead?.lead_delivered_at ?? null;
}

// ---------------------------------------------------------------------------
// ANGI_INVALID_CONTACT
// ---------------------------------------------------------------------------

const INVALID_CONTACT_PROOF_GROUP = 'ANGI_INVALID_CONTACT_PROOF';

/**
 * "The phone number is disconnected, not in service, or does not belong to the homeowner listed."
 *
 * Two mandatory predicates plus ONE disjunction group holding the two proofs Angi actually names.
 * NO_ANSWER and VOICEMAIL are a WORKING number that nobody picked up — they positively contradict
 * invalidity, so they FAIL the carrier predicate and can never satisfy this ground. That
 * distinction is the difference between an evidence compiler and a complaint generator.
 */
export function angiInvalidContactGround(input: EvaluationInput): AngiGroundDraft {
  const anchorAt = deliveredAt(input);
  const lead = input.lead;
  const predicates: PredicateEvaluation[] = [];

  // --- LEAD_PHONE_KNOWN -----------------------------------------------------
  const phoneFact = firstFactOfType(input, ANGI_FACT_TYPE.LEAD_PHONE);
  const calls: ProCallSelection =
    lead === null ? { calls: [], hasUnattributableCall: false } : proCallsForLead(input, lead);
  if (phoneFact !== null && asNonEmptyString(phoneFact.normalized_value) !== null) {
    predicates.push(
      predicate('LEAD_PHONE_KNOWN', 'PASS', 'LEAD_DELIVERED_AT', anchorAt, 'LEAD_PHONE_ON_FILE', {
        evidence: [evidenceFromFact(phoneFact, anchorAt)],
      }),
    );
  } else if (calls.calls.length > 0) {
    // A recorded outbound call to the lead is derived proof that a number existed to dial.
    predicates.push(
      predicate('LEAD_PHONE_KNOWN', 'PASS', 'LEAD_DELIVERED_AT', anchorAt, 'LEAD_PHONE_DERIVED_FROM_CALL_RECORD', {
        evidence: [evidenceFromContactEvent(input, calls.calls[0], { directness: 'DERIVED' })],
      }),
    );
  } else {
    predicates.push(
      predicate('LEAD_PHONE_KNOWN', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'LEAD_PHONE_NOT_ON_FILE'),
    );
  }

  // --- CALL_ATTEMPTED_TO_LEAD_PHONE ----------------------------------------
  const deliveredMs = epochMs(anchorAt);
  if (calls.calls.length > 0) {
    predicates.push(
      predicate('CALL_ATTEMPTED_TO_LEAD_PHONE', 'PASS', 'LEAD_DELIVERED_AT', anchorAt, 'PRO_CALL_ATTEMPT_RECORDED', {
        evidence: calls.calls.map((c) => evidenceFromContactEvent(input, c)),
      }),
    );
  } else if (calls.hasUnattributableCall) {
    predicates.push(
      predicate('CALL_ATTEMPTED_TO_LEAD_PHONE', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'CALL_NOT_ATTRIBUTABLE_TO_THIS_PRO'),
    );
  } else if (deliveredMs !== null && telephonyCompleteOver(input, deliveredMs, deliveredMs)) {
    predicates.push(
      predicate('CALL_ATTEMPTED_TO_LEAD_PHONE', 'FAIL', 'LEAD_DELIVERED_AT', anchorAt, 'NO_CALL_IN_COMPLETE_TELEPHONY_RECORD'),
    );
  } else {
    predicates.push(
      predicate('CALL_ATTEMPTED_TO_LEAD_PHONE', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'NO_CALL_ATTEMPT_RECORDED'),
    );
  }

  // --- disjunction: CARRIER_INVALID_RESULT -----------------------------------
  const invalidCall = calls.calls.find(
    (c) => c.disposition !== null && ANGI_CARRIER_INVALID_DISPOSITIONS.includes(c.disposition),
  );
  const workingNumberCall = calls.calls.find(
    (c) => c.disposition !== null && ANGI_WORKING_NUMBER_DISPOSITIONS.includes(c.disposition),
  );
  if (invalidCall !== undefined) {
    predicates.push(
      predicate('CARRIER_INVALID_RESULT', 'PASS', 'LEAD_DELIVERED_AT', anchorAt, `CARRIER_DISPOSITION_${invalidCall.disposition ?? 'UNKNOWN'}`, {
        disjunction_group: INVALID_CONTACT_PROOF_GROUP,
        evidence: [evidenceFromContactEvent(input, invalidCall, { issuer: 'CARRIER' })],
      }),
    );
  } else if (workingNumberCall !== undefined) {
    // NO_ANSWER / VOICEMAIL / ANSWERED: the line worked. This is contradicting evidence.
    predicates.push(
      predicate('CARRIER_INVALID_RESULT', 'FAIL', 'LEAD_DELIVERED_AT', anchorAt, 'CARRIER_DISPOSITION_SHOWS_WORKING_NUMBER', {
        disjunction_group: INVALID_CONTACT_PROOF_GROUP,
        evidence: [
          evidenceFromContactEvent(input, workingNumberCall, {
            evidence_role: 'CONTRADICTING',
            issuer: 'CARRIER',
          }),
        ],
      }),
    );
  } else {
    predicates.push(
      predicate('CARRIER_INVALID_RESULT', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'NO_CARRIER_DISPOSITION_RECORDED', {
        disjunction_group: INVALID_CONTACT_PROOF_GROUP,
      }),
    );
  }

  // --- disjunction: WRONG_OWNER_STATEMENT ------------------------------------
  const statements = factsOfType(input, ANGI_FACT_TYPE.WRONG_OWNER_STATEMENT);
  // "Counterparty-authored" means authored by someone other than the pro claiming the credit.
  // A pro-authored note that the number is wrong is an assertion, not evidence.
  const counterparty = statements.find((f) => f.issuer !== 'PRO' && f.issuer !== 'LEADPROOF');
  if (counterparty !== undefined) {
    predicates.push(
      predicate('WRONG_OWNER_STATEMENT', 'PASS', 'LEAD_DELIVERED_AT', anchorAt, 'COUNTERPARTY_STATED_WRONG_OWNER', {
        disjunction_group: INVALID_CONTACT_PROOF_GROUP,
        evidence: [evidenceFromFact(counterparty, anchorAt)],
      }),
    );
  } else if (statements.length > 0) {
    predicates.push(
      predicate('WRONG_OWNER_STATEMENT', 'FAIL', 'LEAD_DELIVERED_AT', anchorAt, 'WRONG_OWNER_STATEMENT_NOT_COUNTERPARTY_AUTHORED', {
        disjunction_group: INVALID_CONTACT_PROOF_GROUP,
        evidence: statements.map((f) =>
          evidenceFromFact(f, anchorAt, { evidence_role: 'CONTRADICTING', directness: 'DERIVED' }),
        ),
      }),
    );
  } else {
    predicates.push(
      predicate('WRONG_OWNER_STATEMENT', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'NO_WRONG_OWNER_STATEMENT', {
        disjunction_group: INVALID_CONTACT_PROOF_GROUP,
      }),
    );
  }

  return draft('ANGI_INVALID_CONTACT', 'NAMED_GROUND', predicates, anchorAt);
}

// ---------------------------------------------------------------------------
// ANGI_WRONG_LOCATION
// ---------------------------------------------------------------------------

/**
 * "The project location is outside the ZIP codes you have set in your profile."
 *
 * Eligibility is SET MEMBERSHIP in the configured ZIP list — the marketplace's own semantics.
 * There is NO geocoding and NO radius in this ground: how far the project is from the service
 * area is never proof, because Angi bills on the ZIP list and not on miles.
 *
 * PROJECT_ZIP_NOT_IN_SET is a NEGATIVE predicate. Per CONTRACT.md §4c it may PASS only when the
 * settings stream is COMPLETE_FOR_PREDICATE; a partial ZIP list cannot prove a ZIP is absent.
 */
export function angiWrongLocationGround(input: EvaluationInput): AngiGroundDraft {
  const anchorAt = deliveredAt(input);
  const anchorMs = epochMs(anchorAt);
  const predicates: PredicateEvaluation[] = [];

  const zipFact = firstFactOfType(input, ANGI_FACT_TYPE.PROJECT_ZIP);
  const projectZip = zipFact === null ? null : asNonEmptyString(zipFact.normalized_value);
  if (projectZip !== null && zipFact !== null) {
    predicates.push(
      predicate('PROJECT_ZIP_KNOWN', 'PASS', 'LEAD_DELIVERED_AT', anchorAt, 'PROJECT_ZIP_ON_FILE', {
        evidence: [evidenceFromFact(zipFact, anchorAt)],
      }),
    );
  } else {
    predicates.push(
      predicate('PROJECT_ZIP_KNOWN', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'PROJECT_ZIP_NOT_ON_FILE'),
    );
  }

  const covering = anchorMs === null ? null : settingCoveringAnchor(input, 'ENABLED_ZIPS', anchorMs);
  const zipSet = covering === null ? null : readStringList(covering.normalized_value, 'zips');
  const complete: Completeness =
    covering !== null && zipSet !== null && anchorMs !== null && !settingsCoverageDemoted(input, anchorMs)
      ? 'COMPLETE_FOR_PREDICATE'
      : 'PARTIAL';

  if (covering !== null && zipSet !== null && complete === 'COMPLETE_FOR_PREDICATE' && anchorMs !== null) {
    predicates.push(
      predicate('ZIP_SET_COVERS_ANCHOR', 'PASS', 'LEAD_DELIVERED_AT', anchorAt, 'ZIP_SET_OBSERVATION_COVERS_DELIVERY', {
        evidence: [evidenceFromSetting(input, covering, anchorMs, complete)],
      }),
    );
  } else if (covering !== null && anchorMs !== null) {
    predicates.push(
      predicate('ZIP_SET_COVERS_ANCHOR', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, zipSet === null ? 'ZIP_SET_VALUE_UNRECOGNISED' : 'ZIP_SET_NOT_COMPLETE_FOR_PREDICATE', {
        evidence: [evidenceFromSetting(input, covering, anchorMs, complete)],
      }),
    );
  } else {
    // A snapshot that does not cover delivery is AFTER_ONLY / BEFORE_ONLY and proves nothing
    // about the ZIP list in force when the lead was sent.
    const nearest = settingsOfType(input, 'ENABLED_ZIPS')[0] ?? null;
    predicates.push(
      predicate('ZIP_SET_COVERS_ANCHOR', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, nearest === null ? 'NO_ZIP_SET_OBSERVATION' : 'ZIP_SET_OBSERVATION_DOES_NOT_COVER_DELIVERY', {
        evidence:
          nearest === null || anchorMs === null
            ? []
            : [
                evidenceFromSetting(input, nearest, anchorMs, 'UNKNOWN', {
                  temporal_fit: settingTemporalFit(nearest, anchorMs),
                }),
              ],
      }),
    );
  }

  const setUsable = zipSet !== null && complete === 'COMPLETE_FOR_PREDICATE';
  if (projectZip === null || !setUsable || zipSet === null) {
    predicates.push(
      predicate('PROJECT_ZIP_NOT_IN_SET', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'ZIP_MEMBERSHIP_NOT_DECIDABLE'),
    );
  } else if (zipSet.includes(projectZip)) {
    predicates.push(
      predicate('PROJECT_ZIP_NOT_IN_SET', 'FAIL', 'LEAD_DELIVERED_AT', anchorAt, 'PROJECT_ZIP_IS_IN_ENABLED_SET'),
    );
  } else {
    predicates.push(
      predicate('PROJECT_ZIP_NOT_IN_SET', 'PASS', 'LEAD_DELIVERED_AT', anchorAt, 'PROJECT_ZIP_OUTSIDE_ENABLED_SET'),
    );
  }

  return draft('ANGI_WRONG_LOCATION', 'NAMED_GROUND', predicates, anchorAt);
}

// ---------------------------------------------------------------------------
// ANGI_SERVICE_MISMATCH
// ---------------------------------------------------------------------------

/**
 * "The project type does not match the specific services or tasks in your profile."
 *
 * Compare marketplace service/task IDs, under one known taxonomy version. Leadproof never argues
 * that a repair is "adjacent to" a replacement: an opinion about trade adjacency is not a fact
 * about Angi's taxonomy. Two different taxonomy versions make the ids incomparable, which is a
 * CONFLICT rather than a FAIL.
 */
export function angiServiceMismatchGround(input: EvaluationInput): AngiGroundDraft {
  const anchorAt = deliveredAt(input);
  const anchorMs = epochMs(anchorAt);
  const predicates: PredicateEvaluation[] = [];

  const serviceFact = firstFactOfType(input, ANGI_FACT_TYPE.LEAD_SERVICE_IDS);
  const leadServices =
    serviceFact === null ? null : readStringList(serviceFact.normalized_value, 'service_ids');
  if (leadServices !== null && leadServices.length > 0 && serviceFact !== null) {
    predicates.push(
      predicate('LEAD_SERVICE_IDS_KNOWN', 'PASS', 'LEAD_DELIVERED_AT', anchorAt, 'LEAD_SERVICE_IDS_ON_FILE', {
        evidence: [evidenceFromFact(serviceFact, anchorAt)],
      }),
    );
  } else {
    predicates.push(
      predicate('LEAD_SERVICE_IDS_KNOWN', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'LEAD_SERVICE_IDS_NOT_ON_FILE'),
    );
  }

  const covering =
    anchorMs === null ? null : settingCoveringAnchor(input, 'ENABLED_SERVICES', anchorMs);
  const enabledServices =
    covering === null ? null : readStringList(covering.normalized_value, 'service_ids');

  const taxonomyFact = firstFactOfType(input, ANGI_FACT_TYPE.LEAD_TAXONOMY_VERSION);
  const leadTaxonomy =
    (taxonomyFact === null ? null : asNonEmptyString(taxonomyFact.normalized_value)) ??
    (serviceFact === null ? null : readTaxonomyVersion(serviceFact.normalized_value));
  const settingsTaxonomy = covering === null ? null : readTaxonomyVersion(covering.normalized_value);

  if (leadTaxonomy === null && settingsTaxonomy === null) {
    predicates.push(
      predicate('TAXONOMY_VERSION_KNOWN', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'TAXONOMY_VERSION_NOT_ON_FILE'),
    );
  } else if (leadTaxonomy !== null && settingsTaxonomy !== null && leadTaxonomy !== settingsTaxonomy) {
    // Ids from two taxonomies are not comparable. Saying "not in the set" here would be a
    // vocabulary error dressed up as a finding.
    predicates.push(
      predicate('TAXONOMY_VERSION_KNOWN', 'CONFLICT', 'LEAD_DELIVERED_AT', anchorAt, 'LEAD_AND_SETTINGS_TAXONOMY_VERSIONS_DIFFER'),
    );
  } else {
    predicates.push(
      predicate('TAXONOMY_VERSION_KNOWN', 'PASS', 'LEAD_DELIVERED_AT', anchorAt, 'TAXONOMY_VERSION_ON_FILE', {
        evidence: taxonomyFact === null ? [] : [evidenceFromFact(taxonomyFact, anchorAt)],
      }),
    );
  }

  const complete: Completeness =
    covering !== null &&
    enabledServices !== null &&
    anchorMs !== null &&
    !settingsCoverageDemoted(input, anchorMs)
      ? 'COMPLETE_FOR_PREDICATE'
      : 'PARTIAL';

  if (covering !== null && enabledServices !== null && complete === 'COMPLETE_FOR_PREDICATE' && anchorMs !== null) {
    predicates.push(
      predicate('ENABLED_SERVICES_COVER_ANCHOR', 'PASS', 'LEAD_DELIVERED_AT', anchorAt, 'ENABLED_SERVICES_OBSERVATION_COVERS_DELIVERY', {
        evidence: [evidenceFromSetting(input, covering, anchorMs, complete)],
      }),
    );
  } else if (covering !== null && anchorMs !== null) {
    predicates.push(
      predicate('ENABLED_SERVICES_COVER_ANCHOR', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, enabledServices === null ? 'ENABLED_SERVICES_VALUE_UNRECOGNISED' : 'ENABLED_SERVICES_NOT_COMPLETE_FOR_PREDICATE', {
        evidence: [evidenceFromSetting(input, covering, anchorMs, complete)],
      }),
    );
  } else {
    predicates.push(
      predicate('ENABLED_SERVICES_COVER_ANCHOR', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'ENABLED_SERVICES_OBSERVATION_DOES_NOT_COVER_DELIVERY'),
    );
  }

  const comparable =
    leadServices !== null &&
    leadServices.length > 0 &&
    enabledServices !== null &&
    complete === 'COMPLETE_FOR_PREDICATE' &&
    !(leadTaxonomy !== null && settingsTaxonomy !== null && leadTaxonomy !== settingsTaxonomy);

  if (!comparable || leadServices === null || enabledServices === null) {
    predicates.push(
      predicate('LEAD_SERVICE_NOT_IN_ENABLED_SET', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'SERVICE_MEMBERSHIP_NOT_DECIDABLE'),
    );
  } else if (leadServices.some((id) => enabledServices.includes(id))) {
    predicates.push(
      predicate('LEAD_SERVICE_NOT_IN_ENABLED_SET', 'FAIL', 'LEAD_DELIVERED_AT', anchorAt, 'LEAD_SERVICE_IS_IN_ENABLED_SET'),
    );
  } else {
    predicates.push(
      predicate('LEAD_SERVICE_NOT_IN_ENABLED_SET', 'PASS', 'LEAD_DELIVERED_AT', anchorAt, 'LEAD_SERVICE_OUTSIDE_ENABLED_SET'),
    );
  }

  return draft('ANGI_SERVICE_MISMATCH', 'NAMED_GROUND', predicates, anchorAt);
}

// ---------------------------------------------------------------------------
// ANGI_DUPLICATE
// ---------------------------------------------------------------------------

export interface AngiDuplicateComparator {
  readonly fee: LeadFeeInput;
  readonly lead: LeadInput;
  readonly delivered_ms: number;
}

function identityKeyForFee(input: EvaluationInput, leadFeeId: string): string | null {
  for (const fact of factsOfType(input, ANGI_FACT_TYPE.CUSTOMER_IDENTITY)) {
    const record = asRecord(fact.normalized_value);
    if (record === null) continue;
    if (asNonEmptyString(record.lead_fee_id) !== leadFeeId) continue;
    const key = asNonEmptyString(record.identity_key);
    if (key !== null) return key;
  }
  return null;
}

/**
 * The comparator is ALWAYS an EARLIER fee: the target of a duplicate claim is the later charge,
 * because that is the one Angi would credit. When several earlier fees exist we take the NEAREST
 * predecessor, which is the comparator most likely to fall inside 45 days.
 *
 * This is what makes the relation NON-TRANSITIVE and it must stay that way. With A at day 0, B at
 * day 30 and C at day 60, B->A and C->B are both inside 45 days, but C->A is 60 days apart and
 * does not qualify. Closing the relation transitively would invent a claim Angi never allowed.
 */
export function selectAngiDuplicateComparator(
  input: EvaluationInput,
  clock: Instant,
): AngiDuplicateComparator | null {
  const targetLead = input.lead;
  const targetMs = epochMs(targetLead?.lead_delivered_at ?? null);
  if (targetLead === null || targetMs === null) return null;
  const clockMs = epochMs(clock);

  let best: AngiDuplicateComparator | null = null;
  for (const fee of input.comparator_fees) {
    const lead = input.comparator_leads.find((l) => l.lead_id === fee.lead_id) ?? null;
    if (lead === null) continue;
    const ms = epochMs(lead.lead_delivered_at);
    if (ms === null) continue;
    if (ms >= targetMs) continue; // the target is always the LATER fee
    if (clockMs !== null && ms > clockMs) continue; // never reason about a future delivery
    if (best === null || ms > best.delivered_ms) best = { fee, lead, delivered_ms: ms };
  }
  return best;
}

/**
 * "You were charged twice for the same lead/homeowner within 45 days."
 */
export function angiDuplicateGround(input: EvaluationInput, clock: Instant): AngiGroundDraft {
  const anchorAt = deliveredAt(input);
  const targetMs = epochMs(anchorAt);
  const comparator = selectAngiDuplicateComparator(input, clock);
  const predicates: PredicateEvaluation[] = [];

  if (comparator === null) {
    const hasUnresolvable = input.comparator_fees.some(
      (f) =>
        !input.comparator_leads.some(
          (l) => l.lead_id === f.lead_id && epochMs(l.lead_delivered_at) !== null,
        ),
    );
    const reason =
      input.comparator_fees.length === 0
        ? 'NO_COMPARATOR_FEE_SUPPLIED'
        : hasUnresolvable
          ? 'COMPARATOR_LEAD_DELIVERY_UNKNOWN'
          : 'NO_EARLIER_COMPARATOR_FEE';
    const identified: PredicateResult =
      input.comparator_fees.length > 0 && !hasUnresolvable ? 'FAIL' : 'UNPROVEN';
    predicates.push(
      predicate('COMPARATOR_FEE_IDENTIFIED', identified, 'LEAD_DELIVERED_AT', anchorAt, reason),
      predicate('SAME_CUSTOMER_IDENTITY', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'NO_COMPARATOR_SELECTED'),
      predicate('SAME_LEAD_OR_HOMEOWNER', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'NO_COMPARATOR_SELECTED'),
      predicate('DUPLICATE_INTERVAL_WITHIN_45D', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'NO_COMPARATOR_SELECTED'),
    );
    return draft('ANGI_DUPLICATE', 'NAMED_GROUND', predicates, anchorAt);
  }

  predicates.push(
    predicate('COMPARATOR_FEE_IDENTIFIED', 'PASS', 'LEAD_DELIVERED_AT', anchorAt, 'EARLIER_COMPARATOR_FEE_SELECTED'),
  );

  const targetIdentity = identityKeyForFee(input, input.fee.lead_fee_id);
  const comparatorIdentity = identityKeyForFee(input, comparator.fee.lead_fee_id);
  const sameProject =
    input.lead !== null && input.lead.customer_project_id === comparator.lead.customer_project_id;

  if (targetIdentity !== null && comparatorIdentity !== null) {
    predicates.push(
      targetIdentity === comparatorIdentity
        ? predicate('SAME_CUSTOMER_IDENTITY', 'PASS', 'LEAD_DELIVERED_AT', anchorAt, 'CUSTOMER_IDENTITY_MATCHES')
        : predicate('SAME_CUSTOMER_IDENTITY', 'FAIL', 'LEAD_DELIVERED_AT', anchorAt, 'CUSTOMER_IDENTITY_DIFFERS'),
    );
  } else if (sameProject) {
    predicates.push(
      predicate('SAME_CUSTOMER_IDENTITY', 'PASS', 'LEAD_DELIVERED_AT', anchorAt, 'SAME_CUSTOMER_PROJECT'),
    );
  } else {
    // Same name, different external id is NOT the same homeowner until something says so.
    predicates.push(
      predicate('SAME_CUSTOMER_IDENTITY', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'CUSTOMER_IDENTITY_NOT_ESTABLISHED'),
    );
  }

  const sameLead =
    input.lead !== null && input.lead.external_lead_id === comparator.lead.external_lead_id;
  if (sameLead) {
    predicates.push(
      predicate('SAME_LEAD_OR_HOMEOWNER', 'PASS', 'LEAD_DELIVERED_AT', anchorAt, 'SAME_EXTERNAL_LEAD_ID'),
    );
  } else if (sameProject) {
    predicates.push(
      predicate('SAME_LEAD_OR_HOMEOWNER', 'PASS', 'LEAD_DELIVERED_AT', anchorAt, 'SAME_CUSTOMER_PROJECT'),
    );
  } else if (targetIdentity !== null && comparatorIdentity !== null) {
    predicates.push(
      targetIdentity === comparatorIdentity
        ? predicate('SAME_LEAD_OR_HOMEOWNER', 'PASS', 'LEAD_DELIVERED_AT', anchorAt, 'SAME_HOMEOWNER_IDENTITY')
        : predicate('SAME_LEAD_OR_HOMEOWNER', 'FAIL', 'LEAD_DELIVERED_AT', anchorAt, 'DIFFERENT_HOMEOWNER_IDENTITY'),
    );
  } else {
    predicates.push(
      predicate('SAME_LEAD_OR_HOMEOWNER', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'LEAD_OR_HOMEOWNER_SAMENESS_NOT_ESTABLISHED'),
    );
  }

  if (targetMs === null) {
    predicates.push(
      predicate('DUPLICATE_INTERVAL_WITHIN_45D', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'LEAD_DELIVERY_INSTANT_UNKNOWN'),
    );
  } else {
    const intervalMs = Math.abs(targetMs - comparator.delivered_ms);
    // "within 45 days" is inclusive: exactly 45 days apart still qualifies (CONTRACT.md §2).
    predicates.push(
      intervalMs <= ANGI_DUPLICATE_INTERVAL_DAYS * MS_PER_DAY
        ? predicate('DUPLICATE_INTERVAL_WITHIN_45D', 'PASS', 'LEAD_DELIVERED_AT', anchorAt, 'DUPLICATE_INTERVAL_WITHIN_45_DAYS')
        : predicate('DUPLICATE_INTERVAL_WITHIN_45D', 'FAIL', 'LEAD_DELIVERED_AT', anchorAt, 'DUPLICATE_INTERVAL_EXCEEDS_45_DAYS'),
    );
  }

  return draft('ANGI_DUPLICATE', 'NAMED_GROUND', predicates, anchorAt);
}

// ---------------------------------------------------------------------------
// ANGI_PAUSED_LEADS
// ---------------------------------------------------------------------------

export interface AngiPauseInterval {
  readonly start_at: Instant;
  readonly end_at: Instant | null;
  readonly fact_id: string;
}

export function angiPauseIntervals(input: EvaluationInput): readonly AngiPauseInterval[] {
  return settingsOfType(input, 'LEAD_FLOW_PAUSED')
    .filter((s) => readPaused(s.normalized_value) === true)
    .map((s) => ({ start_at: s.valid_from, end_at: s.valid_to, fact_id: s.fact_id }));
}

/**
 * "You were charged for a lead while your lead flow was paused."
 *
 * THE ANCHOR IS LEAD_DELIVERED_AT, NOT FEE_INCURRED_AT. Angi's wording is about being charged for
 * a lead that arrived during a pause; billing routinely posts after the pause has ended. Fixture
 * A5 is precisely this trap: pause 09:00-12:00, lead delivered 10:00, fee posts 13:00 after the
 * unpause. Anchoring on the fee would refuse a claim Angi's own wording supports.
 *
 * The delivery must also have been AUTOMATIC. An opportunity the pro chose to accept during a
 * pause is the pro's own act, not a delivery the pause should have prevented.
 */
export function angiPausedLeadsGround(input: EvaluationInput): AngiGroundDraft {
  const anchorAt = deliveredAt(input);
  const deliveredMs = epochMs(anchorAt);
  const intervals = angiPauseIntervals(input);
  const predicates: PredicateEvaluation[] = [];

  if (intervals.length === 0) {
    predicates.push(
      predicate('PAUSE_INTERVAL_KNOWN', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'NO_PAUSE_OBSERVATION'),
    );
  } else {
    predicates.push(
      predicate('PAUSE_INTERVAL_KNOWN', 'PASS', 'LEAD_DELIVERED_AT', anchorAt, 'PAUSE_INTERVAL_OBSERVED', {
        evidence: settingsOfType(input, 'LEAD_FLOW_PAUSED')
          .filter((s) => readPaused(s.normalized_value) === true)
          .map((s) => evidenceFromSetting(input, s, deliveredMs ?? 0, 'COMPLETE_FOR_PREDICATE')),
      }),
    );
  }

  if (deliveredMs === null) {
    predicates.push(
      predicate('LEAD_DELIVERED_DURING_PAUSE', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'LEAD_DELIVERY_INSTANT_UNKNOWN'),
    );
  } else if (intervals.length === 0) {
    predicates.push(
      predicate('LEAD_DELIVERED_DURING_PAUSE', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'NO_PAUSE_OBSERVATION'),
    );
  } else if (intervals.some((i) => coversInstant(i.start_at, i.end_at, deliveredMs))) {
    predicates.push(
      predicate('LEAD_DELIVERED_DURING_PAUSE', 'PASS', 'LEAD_DELIVERED_AT', anchorAt, 'DELIVERY_INSIDE_PAUSE_INTERVAL'),
    );
  } else {
    predicates.push(
      predicate('LEAD_DELIVERED_DURING_PAUSE', 'FAIL', 'LEAD_DELIVERED_AT', anchorAt, 'DELIVERY_OUTSIDE_PAUSE_INTERVAL'),
    );
  }

  const sourceType = input.lead?.source_type ?? 'UNKNOWN';
  if (sourceType === 'AUTOMATIC_DELIVERY') {
    predicates.push(
      predicate('LEAD_AUTOMATICALLY_DELIVERED', 'PASS', 'LEAD_DELIVERED_AT', anchorAt, 'LEAD_AUTOMATICALLY_DELIVERED'),
    );
  } else if (sourceType === 'UNKNOWN') {
    predicates.push(
      predicate('LEAD_AUTOMATICALLY_DELIVERED', 'UNPROVEN', 'LEAD_DELIVERED_AT', anchorAt, 'LEAD_SOURCE_TYPE_UNKNOWN'),
    );
  } else {
    predicates.push(
      predicate('LEAD_AUTOMATICALLY_DELIVERED', 'FAIL', 'LEAD_DELIVERED_AT', anchorAt, 'LEAD_MANUALLY_ACCEPTED_DURING_PAUSE'),
    );
  }

  return draft('ANGI_PAUSED_LEADS', 'NAMED_GROUND', predicates, anchorAt);
}

// ---------------------------------------------------------------------------
// ANGI_UNLISTED_EXCEPTION
// ---------------------------------------------------------------------------

/**
 * The reason codes documented for this fee that are genuinely UNLISTED — Angi's five explicitly
 * ineligible reasons are filtered out, so a refused reason can never be laundered into discretion.
 */
export function angiDocumentedUnlistedReasonCodes(input: EvaluationInput): readonly string[] {
  const codes: string[] = [];
  for (const fact of factsOfType(input, ANGI_FACT_TYPE.UNLISTED_REASON_DOCUMENTED)) {
    const record = asRecord(fact.normalized_value);
    const reason =
      record === null
        ? asNonEmptyString(fact.normalized_value)
        : asNonEmptyString(record.reason_code);
    if (reason === null) continue;
    if (ANGI_EXPLICITLY_INELIGIBLE_REASON_CODES.includes(reason)) continue;
    if (!codes.includes(reason)) codes.push(reason);
  }
  return codes;
}

/**
 * "Angi also may offer credits for exceptional circumstances not listed below."
 *
 * Angi's five named reasons are NON-EXHAUSTIVE, so an unlisted reason can never be an automatic
 * refusal — refusing would be Leadproof asserting a rule Angi did not write. CONTRACT.md §3b
 * fixes this ground at `policy_basis = UNLISTED_DISCRETIONARY`, which §4a turns into UNPROVEN and
 * the orchestrator turns into MANUAL_REVIEW. A human decides; the engine does not.
 *
 * The basis is UNCONDITIONAL, and so is emitting the ground: `MarketplaceRuleSet.grounds()` owes
 * exactly one draft per Angi ground_code. What varies is APPLICABILITY. Angi reserves this
 * discretion for "exceptional circumstances", and a fee with nothing exceptional documented is
 * not one — so `UNLISTED_REASON_DOCUMENTED` is the applicability predicate, and §4a (which now
 * resolves applicability BEFORE the basis) short-circuits the ground to NOT_APPLICABLE. That
 * keeps it silent on ordinary fees and firing only on a real documented anomaly, which is what
 * fixture A4 is actually for: a standing reservation shouted on every fee would drown the
 * findings that are real.
 */
export function angiUnlistedExceptionGround(input: EvaluationInput): AngiGroundDraft {
  const anchorAt = deliveredAt(input);
  const documented = angiDocumentedUnlistedReasonCodes(input);
  const applicable = documented.length > 0;
  const applicability = predicate(
    'UNLISTED_REASON_DOCUMENTED',
    applicable ? 'PASS' : 'NOT_APPLICABLE',
    'LEAD_DELIVERED_AT',
    anchorAt,
    applicable ? 'UNLISTED_REASON_ON_FILE' : 'NO_UNLISTED_REASON_DOCUMENTED',
    {
      is_applicability_predicate: true,
      evidence: applicable
        ? factsOfType(input, ANGI_FACT_TYPE.UNLISTED_REASON_DOCUMENTED).map((f) =>
            evidenceFromFact(f, anchorAt),
          )
        : [],
    },
  );
  return draft('ANGI_UNLISTED_EXCEPTION', 'UNLISTED_DISCRETIONARY', [applicability], anchorAt);
}

// ---------------------------------------------------------------------------
// ALL GROUNDS
// ---------------------------------------------------------------------------

export function angiGroundDrafts(
  input: EvaluationInput,
  clock: Instant,
): readonly AngiGroundDraft[] {
  return [
    angiInvalidContactGround(input),
    angiWrongLocationGround(input),
    angiServiceMismatchGround(input),
    angiDuplicateGround(input, clock),
    angiPausedLeadsGround(input),
    angiUnlistedExceptionGround(input),
  ];
}

/**
 * Attaches the §4a result. `rollupGroundResult` is IMPORTED, never re-implemented: it is the
 * single source of roll-up truth and duplicating it is the seam bug the contract exists to stop.
 */
export function evaluateAngiGrounds(
  input: EvaluationInput,
  clock: Instant,
): readonly GroundEvaluation[] {
  return angiGroundDrafts(input, clock).map((d) => ({
    ...d,
    result: rollupGroundResult({
      policy_basis: d.policy_basis,
      policy_state: d.policy_state,
      predicates: d.predicates,
    }),
  }));
}

/**
 * A SUGGESTION for the orchestrator, which owns the final ranked `recommended_actions[]`.
 * Nothing here re-derives a ground result; it reads the one §4a already produced.
 */
export function angiSuggestedActionForGround(ground: GroundEvaluation): ActionCode | null {
  if (ground.policy_basis === 'UNLISTED_DISCRETIONARY') return 'MANUAL_REVIEW';
  if (ground.policy_state !== 'CURRENT') return 'MANUAL_REVIEW';
  switch (ground.result) {
    case 'SUPPORTED':
      return 'STAGE_SUBMISSION';
    case 'UNPROVEN':
      return 'COLLECT_EVIDENCE';
    case 'CONFLICT':
      return 'MANUAL_REVIEW';
    case 'FAILED':
    case 'NOT_APPLICABLE':
      return null;
  }
}
