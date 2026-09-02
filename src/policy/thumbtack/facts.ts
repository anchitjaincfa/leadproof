/**
 * LEADPROOF — THUMBTACK EVIDENCE FACT SHAPES
 *
 * OWNER: Agent 3.
 *
 * `EvidenceFact.normalized_value` is `unknown` in the contract, so every read of it goes through a
 * narrowing guard here. A malformed or absent value is never a `FAIL`; it is an absence of proof,
 * and the caller renders it `UNPROVEN` (CONTRACT.md §0.4 — the engine must refuse).
 *
 * `fact_type` matching is case-insensitive so the ingest seam cannot break adjudication over
 * `competition_insights` vs `COMPETITION_INSIGHTS`.
 */

import type { Completeness } from '@/contracts/enums';
import type { EvidenceFact, Instant } from '@/contracts/evaluation';

export const TT_FACT_TYPE = {
  /** Project-wide response status behind NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H (P0/D9). */
  COMPETITION_INSIGHTS: 'COMPETITION_INSIGHTS',
  MARKETPLACE_TRUST_AND_SAFETY_FLAG: 'MARKETPLACE_TRUST_AND_SAFETY_FLAG',
  MARKETPLACE_SMART_MATCH_DECLINE: 'MARKETPLACE_SMART_MATCH_DECLINE',
  MARKETPLACE_RELAY_FAILURE: 'MARKETPLACE_RELAY_FAILURE',
  JOB_CHANGE: 'JOB_CHANGE',
  LEAD_OUT_OF_PREFERENCE: 'LEAD_OUT_OF_PREFERENCE',
  FIRST_CUSTOMER_MESSAGE_CLASSIFICATION: 'FIRST_CUSTOMER_MESSAGE_CLASSIFICATION',
  REQUESTED_JOB_DATE: 'REQUESTED_JOB_DATE',
  LEAD_PHONE: 'LEAD_PHONE',
  WRONG_OWNER_STATEMENT: 'WRONG_OWNER_STATEMENT',
  DUPLICATE_COMPARISON: 'DUPLICATE_COMPARISON',
  VIOLATING_CONTENT: 'VIOLATING_CONTENT',
  TOS_CLAUSE_CITATION: 'TOS_CLAUSE_CITATION',
} as const;

export type TtFactType = (typeof TT_FACT_TYPE)[keyof typeof TT_FACT_TYPE];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readBoolean(source: Record<string, unknown>, key: string): boolean | null {
  const value = source[key];
  return typeof value === 'boolean' ? value : null;
}

function readString(source: Record<string, unknown>, key: string): string | null {
  const value = source[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function readNumber(source: Record<string, unknown>, key: string): number | null {
  const value = source[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function readStringArray(source: Record<string, unknown>, key: string): readonly string[] | null {
  const value = source[key];
  if (!Array.isArray(value)) return null;
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') return null;
    out.push(item);
  }
  return out;
}

function readCompleteness(source: Record<string, unknown>, key: string): Completeness | null {
  const value = source[key];
  if (value === 'COMPLETE_FOR_PREDICATE' || value === 'PARTIAL' || value === 'UNKNOWN') return value;
  return null;
}

/** Facts of `factType` on this input, newest capture first. Case-insensitive on `fact_type`. */
export function factsOfType(
  facts: readonly EvidenceFact[],
  factType: TtFactType,
): readonly EvidenceFact[] {
  const wanted = factType.toLowerCase();
  return facts
    .filter((f) => f.fact_type.toLowerCase() === wanted)
    .slice()
    .sort((a, b) => Date.parse(b.captured_at) - Date.parse(a.captured_at));
}

export function latestFactOfType(
  facts: readonly EvidenceFact[],
  factType: TtFactType,
): EvidenceFact | null {
  return factsOfType(facts, factType)[0] ?? null;
}

// ---------------------------------------------------------------------------
// COMPETITION INSIGHTS (the only thing that may PASS the 72h negative predicate)
// ---------------------------------------------------------------------------

export interface CompetitionInsightsValue {
  /** Project-keyed. A fact keyed to a different project can never speak for this one. */
  readonly external_project_id: string;
  /** Must be COMPLETE_FOR_PREDICATE for the negative predicate to PASS (CONTRACT.md §4c). */
  readonly completeness: Completeness;
  /** Must explicitly cover EVERY pro the customer contacted. */
  readonly covers_all_contacted_pros: boolean;
  readonly contacted_pro_count: number;
  readonly replied_pro_count: number;
}

export function readCompetitionInsights(fact: EvidenceFact): CompetitionInsightsValue | null {
  const raw = fact.normalized_value;
  if (!isRecord(raw)) return null;
  const externalProjectId = readString(raw, 'external_project_id');
  const completeness = readCompleteness(raw, 'completeness');
  const coversAll = readBoolean(raw, 'covers_all_contacted_pros');
  const contacted = readNumber(raw, 'contacted_pro_count');
  const replied = readNumber(raw, 'replied_pro_count');
  if (
    externalProjectId === null ||
    completeness === null ||
    coversAll === null ||
    contacted === null ||
    replied === null
  ) {
    return null;
  }
  return {
    external_project_id: externalProjectId,
    completeness,
    covers_all_contacted_pros: coversAll,
    contacted_pro_count: contacted,
    replied_pro_count: replied,
  };
}

// ---------------------------------------------------------------------------
// JOB CHANGE
// ---------------------------------------------------------------------------

export type ChangeAuthor = 'CUSTOMER' | 'PRO' | 'MARKETPLACE' | 'UNKNOWN';

export interface JobChangeValue {
  readonly original_field_values: Readonly<Record<string, unknown>> | null;
  readonly changed_field_values: Readonly<Record<string, unknown>> | null;
  readonly authored_by: ChangeAuthor;
  readonly changed_at: Instant | null;
  readonly material_to_preferences: boolean | null;
}

export function readJobChange(fact: EvidenceFact): JobChangeValue | null {
  const raw = fact.normalized_value;
  if (!isRecord(raw)) return null;
  const author = raw['authored_by'];
  const authoredBy: ChangeAuthor =
    author === 'CUSTOMER' || author === 'PRO' || author === 'MARKETPLACE' ? author : 'UNKNOWN';
  const original = raw['original_field_values'];
  const changed = raw['changed_field_values'];
  return {
    original_field_values: isRecord(original) ? original : null,
    changed_field_values: isRecord(changed) ? changed : null,
    authored_by: authoredBy,
    changed_at: readString(raw, 'changed_at'),
    material_to_preferences: readBoolean(raw, 'material_to_preferences'),
  };
}

// ---------------------------------------------------------------------------
// OUT-OF-PREFERENCE (drives the §3g first-party policy conflict)
// ---------------------------------------------------------------------------

export interface OutOfPreferenceValue {
  readonly out_of_preference_at_delivery: boolean;
  readonly preference_type: string | null;
}

export function readOutOfPreference(fact: EvidenceFact): OutOfPreferenceValue | null {
  const raw = fact.normalized_value;
  if (!isRecord(raw)) return null;
  const flag = readBoolean(raw, 'out_of_preference_at_delivery');
  if (flag === null) return null;
  return { out_of_preference_at_delivery: flag, preference_type: readString(raw, 'preference_type') };
}

// ---------------------------------------------------------------------------
// FIRST CUSTOMER MESSAGE CLASSIFICATION
// ---------------------------------------------------------------------------

export type FirstMessageClassification = 'DECLINE' | 'ENGAGEMENT' | 'OTHER';

export interface FirstMessageValue {
  readonly classification: FirstMessageClassification | null;
  readonly contact_event_id: string | null;
}

export function readFirstMessageClassification(fact: EvidenceFact): FirstMessageValue | null {
  const raw = fact.normalized_value;
  if (!isRecord(raw)) return null;
  const value = raw['classification'];
  const classification: FirstMessageClassification | null =
    value === 'DECLINE' || value === 'ENGAGEMENT' || value === 'OTHER' ? value : null;
  return { classification, contact_event_id: readString(raw, 'contact_event_id') };
}

// ---------------------------------------------------------------------------
// REQUESTED JOB DATE
// ---------------------------------------------------------------------------

export interface RequestedJobDateValue {
  /** Local calendar date, `YYYY-MM-DD`. */
  readonly requested_date: string | null;
  readonly is_specific_date: boolean | null;
  /** `true` encodes "open to other dates suggested by the pro" — a stated non-qualifier. */
  readonly customer_flexible: boolean | null;
}

export function readRequestedJobDate(fact: EvidenceFact): RequestedJobDateValue | null {
  const raw = fact.normalized_value;
  if (!isRecord(raw)) return null;
  return {
    requested_date: readString(raw, 'requested_date'),
    is_specific_date: readBoolean(raw, 'is_specific_date'),
    customer_flexible: readBoolean(raw, 'customer_flexible'),
  };
}

/** `setting_observation.normalized_value` for `setting_type = CALENDAR_BLOCKED`. */
export function readBlockedDates(normalizedValue: unknown): readonly string[] | null {
  if (Array.isArray(normalizedValue)) {
    const out: string[] = [];
    for (const item of normalizedValue) {
      if (typeof item !== 'string') return null;
      out.push(item);
    }
    return out;
  }
  if (!isRecord(normalizedValue)) return null;
  return readStringArray(normalizedValue, 'blocked_dates');
}

// ---------------------------------------------------------------------------
// DUPLICATE COMPARISON
// ---------------------------------------------------------------------------

export type IdentityBasis =
  | 'PHONE'
  | 'EMAIL'
  | 'NAME_AND_ADDRESS'
  | 'EXTERNAL_ACCOUNT_ID'
  | 'UNKNOWN';

export interface DuplicateComparisonValue {
  readonly comparator_external_fee_id: string | null;
  readonly same_customer_identity: boolean | null;
  readonly identity_basis: IdentityBasis;
  readonly compared_field_codes: readonly string[];
  readonly differing_field_codes: readonly string[];
  /** Any missing comparison field makes JOB_FIELDS_IDENTICAL UNPROVEN, never FAIL (§3e). */
  readonly missing_field_codes: readonly string[];
}

export function readDuplicateComparison(fact: EvidenceFact): DuplicateComparisonValue | null {
  const raw = fact.normalized_value;
  if (!isRecord(raw)) return null;
  const basisRaw = raw['identity_basis'];
  const identityBasis: IdentityBasis =
    basisRaw === 'PHONE' ||
    basisRaw === 'EMAIL' ||
    basisRaw === 'NAME_AND_ADDRESS' ||
    basisRaw === 'EXTERNAL_ACCOUNT_ID'
      ? basisRaw
      : 'UNKNOWN';
  return {
    comparator_external_fee_id: readString(raw, 'comparator_external_fee_id'),
    same_customer_identity: readBoolean(raw, 'same_customer_identity'),
    identity_basis: identityBasis,
    compared_field_codes: readStringArray(raw, 'compared_field_codes') ?? [],
    differing_field_codes: readStringArray(raw, 'differing_field_codes') ?? [],
    missing_field_codes: readStringArray(raw, 'missing_field_codes') ?? [],
  };
}
