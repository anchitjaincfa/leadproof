/**
 * LEADPROOF — ANGI EVIDENCE READERS
 *
 * OWNER: Agent 4. Pure. No DB, no I/O, no `Date.now()`.
 *
 * Everything in this file turns the frozen `EvaluationInput` shapes into narrowed, typed answers.
 * `normalized_value` is `unknown` in the contract, so every read goes through a type guard and an
 * unrecognised shape degrades to `null` — which downstream becomes UNPROVEN, never a guess.
 */

import type {
  Completeness,
  Custodian,
  Directness,
  Integrity,
  Issuer,
  TemporalFit,
} from '@/contracts/enums';
import type {
  ContactEventInput,
  EvaluationInput,
  EvidenceFact,
  Instant,
  LeadInput,
  PredicateEvidence,
  SettingObservationInput,
} from '@/contracts/evaluation';
import { coversInstant, epochMs } from './time';

// ---------------------------------------------------------------------------
// FACT TYPES this pack reads. Closed set, SCREAMING_SNAKE so they survive assertSynthetic().
// ---------------------------------------------------------------------------

export const ANGI_FACT_TYPE = {
  /** The homeowner phone number Angi delivered with the lead. */
  LEAD_PHONE: 'LEAD_PHONE',
  /** The project ZIP Angi delivered with the lead. */
  PROJECT_ZIP: 'PROJECT_ZIP',
  /** Marketplace service/task ids on the lead. */
  LEAD_SERVICE_IDS: 'LEAD_SERVICE_IDS',
  /** Taxonomy version the lead's service ids belong to. */
  LEAD_TAXONOMY_VERSION: 'LEAD_TAXONOMY_VERSION',
  /** A statement that the number does not belong to the homeowner listed. */
  WRONG_OWNER_STATEMENT: 'WRONG_OWNER_STATEMENT',
  /** { lead_fee_id, identity_key } — links a fee to a homeowner identity for duplicate edges. */
  CUSTOMER_IDENTITY: 'CUSTOMER_IDENTITY',
  /** { reason_code } — a documented reason outside Angi's five named grounds. */
  UNLISTED_REASON_DOCUMENTED: 'UNLISTED_REASON_DOCUMENTED',
} as const;

export type AngiFactType = (typeof ANGI_FACT_TYPE)[keyof typeof ANGI_FACT_TYPE];

/** Carrier dispositions Angi's wording ("disconnected, not in service") actually covers. */
export type CallDisposition = NonNullable<ContactEventInput['disposition']>;

export const ANGI_CARRIER_INVALID_DISPOSITIONS: readonly CallDisposition[] = [
  'INVALID_NUMBER',
  'DISCONNECTED',
  'SIT_TONE',
];

/**
 * Dispositions that positively CONTRADICT invalidity: the line worked, nobody useful answered.
 * NO_ANSWER and VOICEMAIL live here and can never satisfy ANGI_INVALID_CONTACT.
 */
export const ANGI_WORKING_NUMBER_DISPOSITIONS: readonly CallDisposition[] = [
  'NO_ANSWER',
  'VOICEMAIL',
  'ANSWERED',
];

// ---------------------------------------------------------------------------
// unknown -> narrowed
// ---------------------------------------------------------------------------

export function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function asNonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export function asStringArray(value: unknown): readonly string[] | null {
  if (!Array.isArray(value)) return null;
  return value.every((v) => typeof v === 'string') ? (value as readonly string[]) : null;
}

/** Reads `string[]`, or `{ [key]: string[] }`. Anything else is null (=> UNPROVEN). */
export function readStringList(value: unknown, key: string): readonly string[] | null {
  const direct = asStringArray(value);
  if (direct !== null) return direct;
  const record = asRecord(value);
  if (record === null) return null;
  return asStringArray(record[key]);
}

export function readTaxonomyVersion(value: unknown): string | null {
  const record = asRecord(value);
  if (record === null) return null;
  return asNonEmptyString(record.taxonomy_version);
}

export interface AccountStandingValue {
  readonly standing: string;
  readonly overdue_balance_minor: number;
}

/** `{ standing, overdue_balance_minor }`. Any other shape is UNRECOGNISED, never assumed GOOD. */
export function readAccountStanding(value: unknown): AccountStandingValue | null {
  const record = asRecord(value);
  if (record === null) return null;
  const standing = asNonEmptyString(record.standing);
  const overdue = record.overdue_balance_minor;
  if (standing === null) return null;
  if (typeof overdue !== 'number' || !Number.isFinite(overdue)) return null;
  return { standing, overdue_balance_minor: overdue };
}

/** `'ANNUAL' | 'PAY_PER_LEAD' | { plan: ... }`. */
export function readSubscriptionPlan(value: unknown): string | null {
  const direct = asNonEmptyString(value);
  if (direct !== null) return direct;
  const record = asRecord(value);
  if (record === null) return null;
  return asNonEmptyString(record.plan);
}

/** `true | { paused: true }`. Anything else is not a proven pause. */
export function readPaused(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value;
  const record = asRecord(value);
  if (record === null) return null;
  const paused = record.paused;
  return typeof paused === 'boolean' ? paused : null;
}

// ---------------------------------------------------------------------------
// SELECTORS
// ---------------------------------------------------------------------------

export function factsOfType(input: EvaluationInput, factType: string): readonly EvidenceFact[] {
  return input.facts.filter((f) => f.fact_type === factType);
}

export function firstFactOfType(input: EvaluationInput, factType: string): EvidenceFact | null {
  return factsOfType(input, factType)[0] ?? null;
}

export function factById(input: EvaluationInput, factId: string | null): EvidenceFact | null {
  if (factId === null) return null;
  return input.facts.find((f) => f.fact_id === factId) ?? null;
}

export function settingsOfType(
  input: EvaluationInput,
  settingType: SettingObservationInput['setting_type'],
): readonly SettingObservationInput[] {
  return input.settings.filter(
    (s) =>
      s.setting_type === settingType &&
      s.marketplace_account_id === input.account.marketplace_account_id,
  );
}

/**
 * The observation whose VALIDITY covers the anchor. Validity, not capture time, is what makes an
 * observation speak to an instant; a later capture of an earlier validity interval is legitimate,
 * a later SNAPSHOT with a later validity interval is not (CONTRACT.md §4c).
 * When several cover the anchor, the most recently observed wins.
 */
export function settingCoveringAnchor(
  input: EvaluationInput,
  settingType: SettingObservationInput['setting_type'],
  anchorMs: number,
): SettingObservationInput | null {
  const covering = settingsOfType(input, settingType).filter((s) =>
    coversInstant(s.valid_from, s.valid_to, anchorMs),
  );
  if (covering.length === 0) return null;
  let best = covering[0];
  for (const candidate of covering) {
    const a = epochMs(candidate.observed_at) ?? 0;
    const b = epochMs(best.observed_at) ?? 0;
    if (a > b) best = candidate;
  }
  return best;
}

/** How an observation relates in time to the anchor. Drives `temporal_fit` honestly. */
export function settingTemporalFit(
  observation: SettingObservationInput,
  anchorMs: number,
): TemporalFit {
  const from = epochMs(observation.valid_from);
  const to = epochMs(observation.valid_to);
  if (from === null) return 'UNKNOWN';
  if (from > anchorMs) return 'AFTER_ONLY';
  if (to !== null && to <= anchorMs) return 'BEFORE_ONLY';
  if (from === anchorMs) return 'AT_ANCHOR';
  return 'COVERS_ANCHOR';
}

// ---------------------------------------------------------------------------
// COVERAGE
// ---------------------------------------------------------------------------

function coverageForStream(
  input: EvaluationInput,
  stream: 'SETTINGS' | 'TELEPHONY' | 'LEADS' | 'BILLING' | 'OWN_MESSAGES' | 'PROJECT_RESPONSE_STATUS',
) {
  return input.coverage.filter(
    (c) =>
      c.stream === stream && c.marketplace_account_id === input.account.marketplace_account_id,
  );
}

/**
 * A declared SETTINGS gap/partial/unsupported interval over the anchor demotes completeness.
 * The ABSENCE of any declared coverage does not: coverage is a claim the connector makes, and
 * silence is not a claim. What silence does mean is that we never upgrade to
 * COMPLETE_FOR_PREDICATE on coverage alone — that always needs the observation itself.
 */
export function settingsCoverageDemoted(input: EvaluationInput, anchorMs: number): boolean {
  return coverageForStream(input, 'SETTINGS').some(
    (c) => c.status !== 'COMPLETE' && coversInstant(c.starts_at, c.ends_at, anchorMs),
  );
}

/** True when the connector claims a COMPLETE telephony record across the whole window. */
export function telephonyCompleteOver(
  input: EvaluationInput,
  fromMs: number,
  toMs: number,
): boolean {
  return coverageForStream(input, 'TELEPHONY').some((c) => {
    if (c.status !== 'COMPLETE') return false;
    const start = epochMs(c.starts_at);
    if (start === null || start > fromMs) return false;
    const end = epochMs(c.ends_at);
    return end === null || end >= toMs;
  });
}

// ---------------------------------------------------------------------------
// CONTACT EVENTS
// ---------------------------------------------------------------------------

export function contactEventsForLead(
  input: EvaluationInput,
  lead: LeadInput,
): readonly ContactEventInput[] {
  return input.contact_events.filter(
    (e) =>
      e.lead_id === lead.lead_id ||
      (e.lead_id === null && e.customer_project_id === lead.customer_project_id),
  );
}

function isPhoneCall(event: ContactEventInput): boolean {
  return (
    event.channel === 'PHONE' &&
    (event.event_type === 'OUTBOUND_CALL_ATTEMPT' ||
      event.event_type === 'CALL_ANSWERED_BY_CUSTOMER')
  );
}

export interface ProCallSelection {
  /** Calls this pro certainly made, ascending by `occurred_at`. */
  readonly calls: readonly ContactEventInput[];
  /**
   * True when a qualifying call exists but is scoped ANY_PRO, so it cannot be attributed to THIS
   * pro. Such a call may never PASS a gate; it downgrades an otherwise-FAIL to UNPROVEN.
   */
  readonly hasUnattributableCall: boolean;
}

/**
 * Pro -> customer PHONE CALLS, and nothing else. An in-app message, SMS or email is not a call:
 * Angi's requirement says "attempted to call" (CONTRACT.md §3a).
 */
export function proCallsForLead(input: EvaluationInput, lead: LeadInput): ProCallSelection {
  const events = contactEventsForLead(input, lead).filter(
    (e) => e.actor_party === 'PRO' && isPhoneCall(e),
  );
  const calls = events
    .filter((e) => e.pro_scope === 'THIS_PRO')
    .slice()
    .sort((a, b) => (epochMs(a.occurred_at) ?? 0) - (epochMs(b.occurred_at) ?? 0));
  return {
    calls,
    hasUnattributableCall: events.some((e) => e.pro_scope !== 'THIS_PRO'),
  };
}

// ---------------------------------------------------------------------------
// PREDICATE EVIDENCE
// ---------------------------------------------------------------------------

/**
 * `integrity` from how the record was extracted. A hash proves only non-mutation after ingestion,
 * never authenticity and never capture time (CONTRACT.md §4c) — so our own capture is at best
 * HASH_VERIFIED, and an operator selection is UNVERIFIED however confident the operator was.
 */
function integrityOf(fact: EvidenceFact): Integrity {
  switch (fact.extraction_method) {
    case 'MARKETPLACE_EXPORT':
    case 'CARRIER_RECORD':
      return 'SOURCE_VERIFIED';
    case 'LEADPROOF_CAPTURE':
      return 'HASH_VERIFIED';
    case 'OPERATOR_SELECTION':
      return 'UNVERIFIED';
  }
}

function factTemporalFit(fact: EvidenceFact, anchorMs: number | null): TemporalFit {
  if (anchorMs === null) return 'UNKNOWN';
  const from = epochMs(fact.valid_from);
  const to = epochMs(fact.valid_to);
  if (from !== null) {
    if (from > anchorMs) return 'AFTER_ONLY';
    if (to !== null && to <= anchorMs) return 'BEFORE_ONLY';
    return from === anchorMs ? 'AT_ANCHOR' : 'COVERS_ANCHOR';
  }
  const eventAt = epochMs(fact.event_at);
  if (eventAt !== null) {
    if (eventAt === anchorMs) return 'AT_ANCHOR';
    return eventAt < anchorMs ? 'BEFORE_ONLY' : 'AFTER_ONLY';
  }
  return 'UNKNOWN';
}

export interface EvidenceOverrides {
  readonly evidence_role?: PredicateEvidence['evidence_role'];
  readonly directness?: Directness;
  readonly temporal_fit?: TemporalFit;
  readonly completeness?: Completeness;
  readonly issuer?: Issuer;
  readonly custodian?: Custodian;
  readonly integrity?: Integrity;
  readonly conflict_state?: PredicateEvidence['conflict_state'];
}

/**
 * Builds the (fact, predicate) relationship. `issuer` and `custodian` stay INDEPENDENT: a
 * marketplace-issued export uploaded by hand remains issuer = MARKETPLACE, custodian = USER_UPLOAD.
 */
export function evidenceFromFact(
  fact: EvidenceFact,
  anchorAt: Instant | null,
  overrides: EvidenceOverrides = {},
): PredicateEvidence {
  const anchorMs = epochMs(anchorAt);
  return {
    fact_id: fact.fact_id,
    evidence_role: overrides.evidence_role ?? 'PRIMARY',
    issuer: overrides.issuer ?? fact.issuer,
    custodian: overrides.custodian ?? fact.custodian,
    directness: overrides.directness ?? 'DIRECT',
    temporal_fit: overrides.temporal_fit ?? factTemporalFit(fact, anchorMs),
    integrity: overrides.integrity ?? integrityOf(fact),
    completeness: overrides.completeness ?? 'UNKNOWN',
    conflict_state: overrides.conflict_state ?? 'NONE',
  };
}

/**
 * Evidence for a record referenced by `fact_id` that did not arrive with a matching
 * `EvidenceFact`. It is deliberately pessimistic: unverified, and issued by us, because an
 * unbacked reference is Leadproof's assertion and nothing more.
 */
export function evidenceFromReference(
  factId: string,
  overrides: EvidenceOverrides = {},
): PredicateEvidence {
  return {
    fact_id: factId,
    evidence_role: overrides.evidence_role ?? 'PRIMARY',
    issuer: overrides.issuer ?? 'LEADPROOF',
    custodian: overrides.custodian ?? 'LEADPROOF_CAPTURE',
    directness: overrides.directness ?? 'DERIVED',
    temporal_fit: overrides.temporal_fit ?? 'UNKNOWN',
    integrity: overrides.integrity ?? 'UNVERIFIED',
    completeness: overrides.completeness ?? 'UNKNOWN',
    conflict_state: overrides.conflict_state ?? 'NONE',
  };
}

/** Evidence for a contact event, backed by its fact when one is present. */
export function evidenceFromContactEvent(
  input: EvaluationInput,
  event: ContactEventInput,
  overrides: EvidenceOverrides = {},
): PredicateEvidence {
  const fact = factById(input, event.fact_id);
  if (fact === null) return evidenceFromReference(event.fact_id, overrides);
  return evidenceFromFact(fact, event.occurred_at, {
    temporal_fit: 'AT_ANCHOR',
    ...overrides,
  });
}

/** Evidence for a settings observation, backed by its fact when one is present. */
export function evidenceFromSetting(
  input: EvaluationInput,
  observation: SettingObservationInput,
  anchorMs: number,
  completeness: Completeness,
  overrides: EvidenceOverrides = {},
): PredicateEvidence {
  const fit = settingTemporalFit(observation, anchorMs);
  const fact = factById(input, observation.fact_id);
  if (fact === null) {
    return evidenceFromReference(observation.fact_id, {
      temporal_fit: fit,
      completeness,
      ...overrides,
    });
  }
  return evidenceFromFact(fact, null, {
    temporal_fit: fit,
    completeness,
    ...overrides,
  });
}
