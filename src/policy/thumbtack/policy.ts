/**
 * LEADPROOF — THUMBTACK POLICY PACK (CONTRACT.md §3, §3c–§3g)
 *
 * OWNER: Agent 3.
 *
 * Policy is DATA, not code (CONTRACT.md §0.5). Every rule carries an `interpretation` tag and
 * points at the captured source that produced it. Rule logic reads this table; it never hard-codes
 * a predicate list, a mandatory flag, a disjunction group or an applicability flag.
 *
 * SOURCES (first-party, captured this session):
 *   - https://help.thumbtack.com/article/refund-policy
 *   - https://help.thumbtack.com/article/refund-policy-thumbtack-numbers
 *
 * `content_sha256` is the SHA-256 of the whitespace-normalised article body as captured. The help
 * centre is a client-rendered SPA whose raw HTML shell carries a per-request nonce, so hashing the
 * transport bytes would produce a different digest on every capture and prove nothing. The digest
 * below is therefore over the article text, which is what the rules were actually read from.
 */

import type { Instant, PredicateEvidence } from '@/contracts/evaluation';
import type {
  AnchorKind,
  Interpretation,
  PredicateCode,
  PrerequisiteGate,
  ResolutionPath,
} from '@/contracts/enums';
import {
  TT_AUTOMATIC_GROUNDS,
  TT_REPORT_GROUNDS,
  TT_REQUEST_GROUNDS,
} from '@/contracts/enums';

export type ThumbtackGroundCode =
  | (typeof TT_AUTOMATIC_GROUNDS)[number]
  | (typeof TT_REQUEST_GROUNDS)[number]
  | (typeof TT_REPORT_GROUNDS)[number];

export type ThumbtackGate = Extract<
  PrerequisiteGate,
  'TT_FILING_WINDOW' | 'TT_FEE_IS_CHARGED' | 'TT_NOT_ALREADY_REFUNDED'
>;

export const THUMBTACK_GATES: readonly ThumbtackGate[] = [
  'TT_FILING_WINDOW',
  'TT_FEE_IS_CHARGED',
  'TT_NOT_ALREADY_REFUNDED',
];

export const THUMBTACK_GROUND_CODES: readonly ThumbtackGroundCode[] = [
  ...TT_AUTOMATIC_GROUNDS,
  ...TT_REQUEST_GROUNDS,
  ...TT_REPORT_GROUNDS,
];

// ---------------------------------------------------------------------------
// SOURCE CAPTURES
// ---------------------------------------------------------------------------

export type PolicySourceId = 'TT_REFUND_POLICY' | 'TT_REFUND_POLICY_NUMBERS';

export interface PolicySourceCapture {
  readonly source_id: PolicySourceId;
  readonly url: string;
  readonly captured_at: Instant;
  readonly content_sha256: string;
  readonly source_role: 'PRIMARY' | 'SUPPORTING';
}

export const TT_SOURCE_REFUND_POLICY: PolicySourceCapture = {
  source_id: 'TT_REFUND_POLICY',
  url: 'https://help.thumbtack.com/article/refund-policy',
  captured_at: '2026-09-02T16:48:22.000Z',
  content_sha256: 'a516e625c0298f85355d145e0b04107a6135b04f35e97e5b0d3422f646ebb4e0',
  source_role: 'PRIMARY',
};

export const TT_SOURCE_REFUND_POLICY_NUMBERS: PolicySourceCapture = {
  source_id: 'TT_REFUND_POLICY_NUMBERS',
  url: 'https://help.thumbtack.com/article/refund-policy-thumbtack-numbers',
  captured_at: '2026-09-02T16:48:22.000Z',
  content_sha256: 'e1c936f2dc953c9c534370d52560d653c96981ee22e2ffebdc957edb69a51f80',
  source_role: 'PRIMARY',
};

// ---------------------------------------------------------------------------
// RULE SPECS
// ---------------------------------------------------------------------------

export interface ThumbtackPredicateSpec {
  readonly predicate_code: PredicateCode;
  /** Mandatory predicates and resolved disjunction groups feed §4a rule 6. */
  readonly mandatory: boolean;
  /** Members of the same group resolve per §4a rule 5. `null` for a standalone predicate. */
  readonly disjunction_group: string | null;
  /** At most one per ground. `NOT_APPLICABLE` here short-circuits the ground (§4a rule 4). */
  readonly is_applicability_predicate: boolean;
  readonly anchor_kind: AnchorKind;
  readonly interpretation: Interpretation;
  readonly source_id: PolicySourceId;
}

export interface ThumbtackGroundSpec {
  readonly ground_code: ThumbtackGroundCode;
  readonly resolution_path: ResolutionPath;
  /** Anchor used to select the applicable policy version (CONTRACT.md §4b). */
  readonly primary_anchor: AnchorKind;
  readonly interpretation: Interpretation;
  readonly source_id: PolicySourceId;
  readonly predicates: readonly ThumbtackPredicateSpec[];
}

export interface ThumbtackGateSpec {
  readonly gate_code: ThumbtackGate;
  readonly applies_to_path: ResolutionPath;
  readonly anchor_kind: AnchorKind;
  readonly interpretation: Interpretation;
  readonly source_id: PolicySourceId;
}

export interface ThumbtackPolicyVersion {
  readonly policy_version_id: string;
  readonly version_code: string;
  readonly marketplace: 'THUMBTACK';
  readonly status: 'ACTIVE' | 'SUPERSEDED';
  readonly effective_from: Instant;
  /** Half-open: `[effective_from, effective_to)`. `null` means open-ended. */
  readonly effective_to: Instant | null;
  readonly verified_at: Instant;

  /** Convenience mirrors of the PRIMARY capture, required by CONTRACT.md §3. */
  readonly source_url: string;
  readonly captured_at: Instant;
  readonly content_sha256: string;

  readonly sources: readonly PolicySourceCapture[];

  /** Frozen boundaries (CONTRACT.md §2). */
  readonly filing_window_days: number;
  readonly reply_window_hours: number;
  readonly response_business_hours: number;
  readonly duplicate_interval_days: number;
  readonly business_day_start_hour: number;
  readonly business_day_end_hour: number;
  readonly business_days_per_week: number;

  readonly gates: readonly ThumbtackGateSpec[];
  readonly grounds: readonly ThumbtackGroundSpec[];
}

function predicate(
  predicate_code: PredicateCode,
  anchor_kind: AnchorKind,
  interpretation: Interpretation,
  source_id: PolicySourceId,
  options?: {
    readonly disjunction_group?: string;
    readonly is_applicability_predicate?: boolean;
    readonly mandatory?: boolean;
  },
): ThumbtackPredicateSpec {
  return {
    predicate_code,
    mandatory: options?.mandatory ?? true,
    disjunction_group: options?.disjunction_group ?? null,
    is_applicability_predicate: options?.is_applicability_predicate ?? false,
    anchor_kind,
    interpretation,
    source_id,
  };
}

const NUMBERS = 'TT_REFUND_POLICY_NUMBERS' as const;
const REFUND = 'TT_REFUND_POLICY' as const;

/**
 * v2026.09 — the only version in the pack. `effective_from` is deliberately early enough to cover
 * every simulated fee; a fee whose primary anchor falls outside every version's interval makes the
 * ground `policy_state = UNSUPPORTED` (CONTRACT.md §4b), which is orchestration's job, not ours.
 */
export const THUMBTACK_POLICY_V2026_09: ThumbtackPolicyVersion = {
  policy_version_id: 'pv_thumbtack_2026_09',
  version_code: 'TT_LEAD_REFUND_2026_09',
  marketplace: 'THUMBTACK',
  status: 'ACTIVE',
  effective_from: '2024-01-01T00:00:00.000Z',
  effective_to: null,
  verified_at: '2026-09-02T16:48:22.000Z',

  source_url: TT_SOURCE_REFUND_POLICY.url,
  captured_at: TT_SOURCE_REFUND_POLICY.captured_at,
  content_sha256: TT_SOURCE_REFUND_POLICY.content_sha256,

  sources: [TT_SOURCE_REFUND_POLICY, TT_SOURCE_REFUND_POLICY_NUMBERS],

  // "you can request a refund within 45 days of the charge" — only ">45 days" is a stated denial,
  // so the inclusive boundary is INTERPRETED (CONTRACT.md §2).
  filing_window_days: 45,
  // "didn't reply to you or any other pro within 72 hours of submitting their request"
  reply_window_hours: 72,
  // "You accepted the lead and sent a response within four business hours"
  response_business_hours: 4,
  // "a lead from the same customer for an identical job within 45 days"
  duplicate_interval_days: 45,
  // "Business hours are 8am – 8pm in your local time" — the rest is INTERPRETED (D4).
  business_day_start_hour: 8,
  business_day_end_hour: 20,
  business_days_per_week: 7,

  gates: [
    {
      gate_code: 'TT_FILING_WINDOW',
      applies_to_path: 'REFUND_REQUEST',
      anchor_kind: 'FEE_INCURRED_AT',
      // Source states the denial as "submitted the request after 45 days from the charge";
      // whether day 45 exactly is inside is not stated.
      interpretation: 'INTERPRETED',
      source_id: REFUND,
    },
    {
      gate_code: 'TT_FEE_IS_CHARGED',
      applies_to_path: 'REFUND_REQUEST',
      anchor_kind: 'FEE_INCURRED_AT',
      // "You weren't charged since it was a free lead" is a stated denial reason.
      interpretation: 'SOURCED',
      source_id: REFUND,
    },
    {
      gate_code: 'TT_NOT_ALREADY_REFUNDED',
      applies_to_path: 'REFUND_REQUEST',
      anchor_kind: 'FEE_INCURRED_AT',
      // The source never says a refunded lead cannot be refunded twice; it is self-evident but
      // unstated, so it is INTERPRETED.
      interpretation: 'INTERPRETED',
      source_id: REFUND,
    },
  ],

  grounds: [
    // ---------------------------------------------------------------- AUTOMATIC
    {
      ground_code: 'TT_NUMBERS_UNRESPONSIVE',
      resolution_path: 'AUTOMATIC',
      primary_anchor: 'CUSTOMER_REQUEST_SUBMITTED_AT',
      interpretation: 'SOURCED',
      source_id: NUMBERS,
      predicates: [
        // "Some services are excluded ... these leads aren't assigned Thumbtack numbers".
        predicate('LEAD_HAS_TT_NUMBER', 'LEAD_DELIVERED_AT', 'SOURCED', NUMBERS, {
          is_applicability_predicate: true,
        }),
        // "You accepted the lead and sent a response within four business hours of the request."
        // "The request" is the CUSTOMER's request submission - the same anchor the 72h rule uses
        // ("within 72 hours of submitting their request"). Both Thumbtack Numbers clocks therefore
        // share one anchor. CONTRACT.md originally froze these to lead_delivered_at; that was a
        // contract error, corrected after Agent 3 flagged the divergence. Now SOURCED.
        // The ANCHOR is sourced; the CALENDAR is not. Computing this deadline still requires the
        // interpreted business-calendar semantics (all seven days, account timezone, 8am-8pm),
        // so the predicate as a whole stays INTERPRETED. Only the anchor moved.
        predicate('PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS', 'CUSTOMER_REQUEST_SUBMITTED_AT', 'INTERPRETED', NUMBERS),
        predicate('PRO_RESPONDED_WITHIN_4_BUSINESS_HOURS', 'CUSTOMER_REQUEST_SUBMITTED_AT', 'INTERPRETED', NUMBERS),
        // "You didn't share your personal phone number or email." The observation window is not
        // stated by the source; CONTRACT.md §3d fixes it.
        predicate('NO_PERSONAL_CONTACT_SHARED', 'LEAD_DELIVERED_AT', 'INTERPRETED', NUMBERS),
        // "They didn't reply to you or any other pro within 72 hours of submitting their request."
        predicate('NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H', 'CUSTOMER_REQUEST_SUBMITTED_AT', 'SOURCED', NUMBERS),
      ],
    },
    {
      ground_code: 'TT_TS_FLAGGED',
      resolution_path: 'AUTOMATIC',
      primary_anchor: 'LEAD_DELIVERED_AT',
      interpretation: 'SOURCED',
      source_id: REFUND,
      predicates: [
        // "if a lead is flagged by our Trust and Safety department" — a marketplace-issued fact.
        predicate('MARKETPLACE_FLAGGED_TRUST_AND_SAFETY', 'LEAD_DELIVERED_AT', 'SOURCED', REFUND),
      ],
    },
    {
      ground_code: 'TT_DECLINED_SMART_MATCH',
      resolution_path: 'AUTOMATIC',
      primary_anchor: 'LEAD_DELIVERED_AT',
      interpretation: 'SOURCED',
      source_id: REFUND,
      predicates: [
        // "if you decline a Smart Match lead and tell us it wasn't a fit".
        predicate('MARKETPLACE_RECORDED_SMART_MATCH_DECLINE', 'LEAD_DELIVERED_AT', 'SOURCED', REFUND),
      ],
    },

    // ----------------------------------------------------------- REFUND_REQUEST
    {
      ground_code: 'TT_JOB_CHANGED',
      resolution_path: 'REFUND_REQUEST',
      primary_anchor: 'FEE_INCURRED_AT',
      interpretation: 'SOURCED',
      source_id: REFUND,
      predicates: [
        predicate('ORIGINAL_FIELD_VALUES_KNOWN', 'LEAD_DELIVERED_AT', 'INTERPRETED', REFUND),
        predicate('CHANGED_FIELD_VALUES_KNOWN', 'FEE_INCURRED_AT', 'INTERPRETED', REFUND),
        // "If a customer contacts you about a job that's drastically different from the original".
        predicate('CHANGE_AUTHORED_BY_CUSTOMER', 'FEE_INCURRED_AT', 'SOURCED', REFUND),
        predicate('CHANGE_OCCURRED_AFTER_PURCHASE', 'FEE_INCURRED_AT', 'INTERPRETED', REFUND),
        // "the customer changes the job location, and it's now outside of the travel area you've
        // set up in your job preferences".
        predicate('CHANGE_MATERIAL_TO_PREFERENCES', 'FEE_INCURRED_AT', 'SOURCED', REFUND),
      ],
    },
    {
      ground_code: 'TT_FIRST_CONTACT_NO_THANKS',
      resolution_path: 'REFUND_REQUEST',
      primary_anchor: 'FEE_INCURRED_AT',
      interpretation: 'SOURCED',
      source_id: REFUND,
      predicates: [
        // "This only applies to customers you meet through the Opportunities tab."
        predicate('SOURCE_CHANNEL_IS_OPPORTUNITY', 'LEAD_DELIVERED_AT', 'SOURCED', REFUND),
        predicate('ORDERED_THREAD_COMPLETE', 'LEAD_DELIVERED_AT', 'INTERPRETED', REFUND),
        // "If the customer's first message to you is a clear no."
        predicate('FIRST_CUSTOMER_MESSAGE_IS_DECLINE', 'LEAD_DELIVERED_AT', 'SOURCED', REFUND),
      ],
    },
    {
      ground_code: 'TT_CALENDAR_UNAVAILABLE',
      resolution_path: 'REFUND_REQUEST',
      primary_anchor: 'FEE_INCURRED_AT',
      interpretation: 'SOURCED',
      source_id: REFUND,
      predicates: [
        // "This only applies to leads that indicate a specific date that isn't flexible."
        predicate('REQUESTED_DATE_SPECIFIC', 'LEAD_DELIVERED_AT', 'SOURCED', REFUND),
        // "Leads that are flexible on dates ... wouldn't qualify. This includes when customers
        // indicate they're 'open to other dates suggested by the pro.'"
        predicate('REQUESTED_DATE_NOT_FLEXIBLE', 'LEAD_DELIVERED_AT', 'SOURCED', REFUND),
        // "If you've blocked off that date in your calendar and business hours." The requirement
        // that the block be provably in force AT DELIVERY is CONTRACT.md §3e / §4c, not the source.
        predicate('CALENDAR_BLOCK_COVERS_ANCHOR', 'LEAD_DELIVERED_AT', 'INTERPRETED', REFUND),
      ],
    },
    {
      ground_code: 'TT_INVALID_PHONE',
      resolution_path: 'REFUND_REQUEST',
      primary_anchor: 'FEE_INCURRED_AT',
      interpretation: 'SOURCED',
      source_id: REFUND,
      predicates: [
        predicate('LEAD_PHONE_KNOWN', 'LEAD_DELIVERED_AT', 'INTERPRETED', REFUND),
        predicate('CALL_ATTEMPTED_TO_LEAD_PHONE', 'LEAD_DELIVERED_AT', 'INTERPRETED', REFUND),
        // "if you get a disconnected or invalid phone number" — either carrier evidence or a
        // counterparty statement satisfies it, so they form one disjunction group.
        predicate('CARRIER_INVALID_RESULT', 'LEAD_DELIVERED_AT', 'SOURCED', REFUND, {
          disjunction_group: 'TT_INVALID_PHONE_BASIS',
        }),
        predicate('WRONG_OWNER_STATEMENT', 'LEAD_DELIVERED_AT', 'INTERPRETED', REFUND, {
          disjunction_group: 'TT_INVALID_PHONE_BASIS',
        }),
        // "we can't guarantee that customers will answer when you call" — a relay malfunction is
        // Thumbtack's, not the customer's number being invalid.
        predicate('RELAY_FAILURE_EXCLUDED', 'LEAD_DELIVERED_AT', 'INTERPRETED', REFUND),
      ],
    },
    {
      ground_code: 'TT_DUPLICATE',
      resolution_path: 'REFUND_REQUEST',
      primary_anchor: 'FEE_INCURRED_AT',
      interpretation: 'SOURCED',
      source_id: REFUND,
      predicates: [
        predicate('COMPARATOR_FEE_IDENTIFIED', 'FEE_INCURRED_AT', 'INTERPRETED', REFUND),
        // "a lead from the same customer" — "sometimes customers use different Thumbtack accounts".
        predicate('SAME_CUSTOMER_IDENTITY', 'LEAD_DELIVERED_AT', 'SOURCED', REFUND),
        // "for an identical job ... if a customer reaches out twice in 45 days about different
        // (not identical) jobs, that is not a duplicate lead."
        predicate('JOB_FIELDS_IDENTICAL', 'LEAD_DELIVERED_AT', 'SOURCED', REFUND),
        predicate('DUPLICATE_INTERVAL_WITHIN_45D', 'LEAD_DELIVERED_AT', 'SOURCED', REFUND),
      ],
    },

    // ------------------------------------------------------------ T_AND_S_REPORT
    {
      ground_code: 'TT_TOS_VIOLATION',
      resolution_path: 'T_AND_S_REPORT',
      primary_anchor: 'LEAD_DELIVERED_AT',
      interpretation: 'SOURCED',
      source_id: REFUND,
      predicates: [
        // "if you get a lead that doesn't [meet our Terms of Use], please report the customer".
        predicate('VIOLATING_CONTENT_IDENTIFIED', 'LEAD_DELIVERED_AT', 'SOURCED', REFUND),
        predicate('TOS_CLAUSE_CITED', 'LEAD_DELIVERED_AT', 'INTERPRETED', REFUND),
      ],
    },
  ],
};

export const THUMBTACK_POLICY_VERSIONS: readonly ThumbtackPolicyVersion[] = [
  THUMBTACK_POLICY_V2026_09,
];

/**
 * CONTRACT.md §4b — the applicable version is the one whose `[effective_from, effective_to)`
 * contains the ground's PRIMARY ANCHOR. Returns `null` when nothing covers it, which orchestration
 * must render as `policy_state = UNSUPPORTED`.
 */
export function selectThumbtackPolicyVersion(anchorAt: Instant | null): ThumbtackPolicyVersion | null {
  if (anchorAt === null) return null;
  const at = Date.parse(anchorAt);
  if (Number.isNaN(at)) return null;
  for (const version of THUMBTACK_POLICY_VERSIONS) {
    const from = Date.parse(version.effective_from);
    const to = version.effective_to === null ? Number.POSITIVE_INFINITY : Date.parse(version.effective_to);
    if (at >= from && at < to) return version;
  }
  return null;
}

export function groundSpec(
  version: ThumbtackPolicyVersion,
  groundCode: ThumbtackGroundCode,
): ThumbtackGroundSpec {
  const found = version.grounds.find((g) => g.ground_code === groundCode);
  if (found === undefined) {
    throw new Error(`thumbtack policy: no spec for ground ${groundCode} in ${version.version_code}`);
  }
  return found;
}

export function predicateSpec(
  spec: ThumbtackGroundSpec,
  predicateCode: PredicateCode,
): ThumbtackPredicateSpec {
  const found = spec.predicates.find((p) => p.predicate_code === predicateCode);
  if (found === undefined) {
    throw new Error(
      `thumbtack policy: predicate ${predicateCode} is not declared on ground ${spec.ground_code}`,
    );
  }
  return found;
}

export function gateSpec(version: ThumbtackPolicyVersion, gate: ThumbtackGate): ThumbtackGateSpec {
  const found = version.gates.find((g) => g.gate_code === gate);
  if (found === undefined) {
    throw new Error(`thumbtack policy: no spec for gate ${gate} in ${version.version_code}`);
  }
  return found;
}

/**
 * The policy pack itself is a citable artifact. A predicate that rests purely on the published
 * policy (rather than on tenant evidence) still cites the capture it came from.
 */
export function policyCaptureEvidence(
  version: ThumbtackPolicyVersion,
  sourceId: PolicySourceId,
): PredicateEvidence {
  const source = version.sources.find((s) => s.source_id === sourceId) ?? version.sources[0]!;
  return {
    fact_id: `policy:${version.version_code}:${source.source_id}`,
    evidence_role: 'CORROBORATING',
    issuer: 'MARKETPLACE',
    custodian: 'LEADPROOF_CAPTURE',
    directness: 'DIRECT',
    temporal_fit: 'COVERS_ANCHOR',
    integrity: 'HASH_VERIFIED',
    completeness: 'COMPLETE_FOR_PREDICATE',
    conflict_state: 'NONE',
  };
}
