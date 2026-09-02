/**
 * LEADPROOF — ANGI POLICY PACK (CONTRACT.md §3, §3a, §3b)
 *
 * OWNER: Agent 4 (Angi evaluator). Exclusive path `src/policy/angi/**`.
 *
 * THE PACK IS DATA. Nothing in this file evaluates anything. It records, verbatim where possible,
 * what Angi's first-party help centre article says, which of our rules are `SOURCED` from it and
 * which are `INTERPRETED` by Leadproof, and the capture provenance (`source_url`, `captured_at`,
 * `content_sha256`) that every ground evaluation must cite (CONTRACT.md §0.5).
 *
 * SOURCE (verified first-party, fetched and read in full during this build):
 *   https://intercom.help/angi/en/articles/11403440-how-to-request-a-lead-credit
 *   "How to Request a Lead Credit | Angi Help Center"
 *
 * `content_sha256` hashes the NORMALISED policy body (tags stripped, whitespace collapsed, from
 * "Homeowners create service requests" through the end of the browser instructions), not the raw
 * HTML. The raw page carries per-request analytics tokens, so its hash is not reproducible and
 * would be provenance theatre. A hash proves only non-mutation after capture — never authenticity
 * and never capture time (CONTRACT.md §4c).
 */

import type { Interpretation } from '@/contracts/enums';
import type { Instant } from '@/contracts/evaluation';

// ---------------------------------------------------------------------------
// CAPTURE PROVENANCE
// ---------------------------------------------------------------------------

export const ANGI_POLICY_SOURCE_URL =
  'https://intercom.help/angi/en/articles/11403440-how-to-request-a-lead-credit';

/** sha256 of the normalised policy body captured at `ANGI_POLICY_CAPTURED_AT`. */
export const ANGI_POLICY_CONTENT_SHA256 =
  '25b622718c3f7a7280c5b624065c29e65d4f683c941c780bedf75ed5af907297';

export const ANGI_POLICY_CAPTURED_AT: Instant = '2026-09-02T00:00:00.000Z';

/**
 * `version_code` is SCREAMING_SNAKE on purpose: it travels inside `EvaluationRun`, and
 * `assertSynthetic()`'s structural allowlist accepts `^[A-Z][A-Z0-9_]*$` but not dots or dashes
 * (CONTRACT.md §0.3). A version code that cannot survive the synthetic-only gate is a latent bug.
 */
export const ANGI_POLICY_VERSION_CODE = 'ANGI_LEAD_CREDIT_2026_08';

/** uuid form so the id also survives the structural allowlist. */
export const ANGI_POLICY_VERSION_ID = '20000000-0000-4000-8000-000000000001';

/**
 * Angi publishes no effective date — the article states only "Updated over 2 weeks ago".
 * `effective_from` is therefore INTERPRETED, deliberately conservative, and is NOT evidence that
 * the wording was identical on that date. `ANGI_POLICY_ATTESTED_FROM` is the earliest instant the
 * capture itself can speak to; anything before it is our inference, not Angi's statement.
 */
export const ANGI_POLICY_EFFECTIVE_FROM: Instant = '2026-01-01T00:00:00.000Z';
export const ANGI_POLICY_EFFECTIVE_TO: Instant | null = null;
export const ANGI_POLICY_ATTESTED_FROM: Instant = '2026-08-19T00:00:00.000Z';

// ---------------------------------------------------------------------------
// RULE RECORDS
// ---------------------------------------------------------------------------

export type AngiRuleKind = 'PREREQUISITE' | 'GROUND' | 'REMEDY' | 'INELIGIBLE';

export interface AngiPolicyRule {
  /** A gate_code, ground_code, or a remedy/ineligibility code. */
  readonly rule_code: string;
  readonly kind: AngiRuleKind;
  /** Whether the RULE itself is stated by Angi or inferred by Leadproof. */
  readonly interpretation: Interpretation;
  /** Verbatim from the captured source. Empty string when the rule is purely INTERPRETED. */
  readonly source_excerpt: string;
  /** Leadproof's own words: how the excerpt becomes a testable predicate. */
  readonly implementation_note: string;
  /**
   * Boundary inclusivity is classified SEPARATELY from the rule. Angi says "less than 45 days"
   * (an inclusivity Angi itself states) but says only "within 24 hours" (inclusivity is ours).
   * Null when the rule has no temporal boundary.
   */
  readonly boundary_interpretation: Interpretation | null;
}

export const ANGI_PREREQUISITE_RULES: readonly AngiPolicyRule[] = [
  {
    rule_code: 'ANGI_LEAD_AGE',
    kind: 'PREREQUISITE',
    interpretation: 'SOURCED',
    source_excerpt: 'The lead must be less than 45 days old.',
    implementation_note:
      'now < lead_delivered_at + 45d, STRICT. Anchored to the LEAD, never to the charge: Angi ' +
      'measures the age of the lead, and a fee can post days after delivery. Filing at exactly ' +
      '+45d is EXPIRED because "less than" excludes the boundary.',
    boundary_interpretation: 'SOURCED',
  },
  {
    rule_code: 'ANGI_CALL_WITHIN_24H',
    kind: 'PREREQUISITE',
    interpretation: 'SOURCED',
    source_excerpt:
      'You should have attempted to call the homeowner within 24 hours of being sent the lead.',
    implementation_note:
      'A PHONE CALL, pro to customer, at or before lead_delivered_at + 24h. Angi says "attempted ' +
      'to call", so an in-app message, SMS or email does NOT satisfy the gate no matter how ' +
      'prompt it was. "of being sent the lead" anchors to lead_delivered_at.',
    boundary_interpretation: 'INTERPRETED',
  },
  {
    rule_code: 'ANGI_GOOD_STANDING',
    kind: 'PREREQUISITE',
    interpretation: 'SOURCED',
    source_excerpt: 'Your account remains in good standing without overdue balances.',
    implementation_note:
      'Angi writes "remains", i.e. a present-tense condition at the moment the credit is ' +
      'considered. The gate must therefore be proven at claim_staged_at / claim_submitted_at. ' +
      'A charge-time snapshot proves nothing about submission time: with no submission-time ' +
      'artifact the gate is UNPROVEN and NEVER PASS. That evidentiary rule is INTERPRETED; the ' +
      'condition itself is SOURCED.',
    boundary_interpretation: null,
  },
  {
    rule_code: 'ANGI_NOT_ANNUAL_SUBSCRIPTION',
    kind: 'PREREQUISITE',
    interpretation: 'SOURCED',
    source_excerpt:
      'Note: If you have an annual subscription, you can report leads, but credits are not ' +
      'offered for those leads.',
    implementation_note:
      'Plan in force at lead_delivered_at must not be ANNUAL. An annual subscriber can report a ' +
      'lead but can never receive a credit for it, so this gate fails the whole REFUND_REQUEST ' +
      'path rather than any single ground.',
    boundary_interpretation: null,
  },
];

export const ANGI_GROUND_RULES: readonly AngiPolicyRule[] = [
  {
    rule_code: 'ANGI_INVALID_CONTACT',
    kind: 'GROUND',
    interpretation: 'SOURCED',
    source_excerpt:
      'Invalid contact info: The phone number is disconnected, not in service, or does not ' +
      'belong to the homeowner listed.',
    implementation_note:
      'Two independent proofs, in one disjunction group: a CARRIER disposition of ' +
      'INVALID_NUMBER / DISCONNECTED / SIT_TONE ("disconnected, not in service"), or a ' +
      'counterparty-authored wrong-owner statement ("does not belong to the homeowner listed"). ' +
      'NO_ANSWER and VOICEMAIL are a working number that nobody picked up — they can never ' +
      'satisfy this ground, and a pro-authored wrong-owner claim is an assertion, not evidence.',
    boundary_interpretation: null,
  },
  {
    rule_code: 'ANGI_WRONG_LOCATION',
    kind: 'GROUND',
    interpretation: 'SOURCED',
    source_excerpt:
      'Wrong location: The project location is outside the ZIP codes you have set in your profile.',
    implementation_note:
      'Eligibility is SET MEMBERSHIP in the configured ZIP list — the marketplace’s own ' +
      'semantics. There is NO geocoding and NO radius anywhere in this ground: distance from the ' +
      'service area is never proof, because Angi bills on the ZIP list, not on miles. ' +
      'PROJECT_ZIP_NOT_IN_SET is a NEGATIVE predicate and may only PASS when the settings ' +
      'observation covers lead_delivered_at with completeness = COMPLETE_FOR_PREDICATE; a ' +
      'partial ZIP list cannot prove absence (CONTRACT.md §4c).',
    boundary_interpretation: null,
  },
  {
    rule_code: 'ANGI_SERVICE_MISMATCH',
    kind: 'GROUND',
    interpretation: 'SOURCED',
    source_excerpt:
      'Service mismatch: The project type does not match the specific services or tasks in your ' +
      'profile.',
    implementation_note:
      'Compare marketplace service/task IDs under a single known taxonomy version. Leadproof ' +
      'never argues that a repair is "adjacent to" a replacement: an opinion about trade ' +
      'adjacency is not a fact about Angi’s taxonomy. Two different taxonomy versions make ' +
      'the ids incomparable, which is a CONFLICT, not a FAIL.',
    boundary_interpretation: null,
  },
  {
    rule_code: 'ANGI_DUPLICATE',
    kind: 'GROUND',
    interpretation: 'SOURCED',
    source_excerpt:
      'Duplicate lead: You were charged twice for the same lead/homeowner within 45 days.',
    implementation_note:
      'Directional and NON-TRANSITIVE. The target is ALWAYS the later fee and the comparator the ' +
      'earlier one, and the 45-day interval is measured between the two lead deliveries. With A ' +
      'at day 0, B at day 30 and C at day 60: B->A and C->B qualify, C->A does not. The relation ' +
      'is not an equivalence class and must never be closed transitively.',
    boundary_interpretation: 'SOURCED',
  },
  {
    rule_code: 'ANGI_PAUSED_LEADS',
    kind: 'GROUND',
    interpretation: 'SOURCED',
    source_excerpt: 'Paused leads: You were charged for a lead while your lead flow was paused.',
    implementation_note:
      'The anchor is LEAD_DELIVERED_AT, not FEE_INCURRED_AT. Angi’s wording is "charged for ' +
      'a lead while your lead flow was paused" — the pause has to cover the moment the lead was ' +
      'sent, not the moment billing posted, and billing routinely posts after the pause ends. ' +
      'The lead must also have been AUTOMATICALLY delivered: an opportunity the pro chose to ' +
      'accept during a pause is the pro’s own act, not a delivery the pause should have ' +
      'blocked.',
    boundary_interpretation: 'INTERPRETED',
  },
  {
    rule_code: 'ANGI_UNLISTED_EXCEPTION',
    kind: 'GROUND',
    interpretation: 'SOURCED',
    source_excerpt:
      'Angi also may offer credits for exceptional circumstances not listed below.',
    implementation_note:
      'Angi’s five named reasons are explicitly NON-EXHAUSTIVE. A documented reason that is ' +
      'not one of the five (a billing error, say) is therefore policy_basis = ' +
      'UNLISTED_DISCRETIONARY and always MANUAL_REVIEW — never an automatic refusal. Refusing ' +
      'here would be Leadproof asserting a rule Angi did not write. The mapping of "exceptional ' +
      'circumstances" onto UNLISTED_DISCRETIONARY + MANUAL_REVIEW is INTERPRETED; the ' +
      'non-exhaustiveness is SOURCED. This ground is never emitted for one of the five ' +
      'explicitly ineligible reasons — those keep their honest refusal.',
    boundary_interpretation: null,
  },
];

/**
 * Angi states these outright as NOT eligible. They are `EXPLICITLY_INELIGIBLE` refusal grounds,
 * appended by the orchestrator (CONTRACT.md §4a rule 1). They are recorded here so the Angi pack
 * carries the whole policy, and so a test can assert that no Angi ground and no discretionary
 * exception can ever be satisfied by one of them.
 */
export const ANGI_INELIGIBLE_RULES: readonly AngiPolicyRule[] = [
  {
    rule_code: 'CUSTOMER_UNRESPONSIVE',
    kind: 'INELIGIBLE',
    interpretation: 'SOURCED',
    source_excerpt: 'The homeowner does not answer your calls or return your messages.',
    implementation_note: 'Explicitly priced in by Angi. Never a credit ground.',
    boundary_interpretation: null,
  },
  {
    rule_code: 'HIRED_ANOTHER_PRO',
    kind: 'INELIGIBLE',
    interpretation: 'SOURCED',
    source_excerpt: 'The homeowner hired another pro before you reached them.',
    implementation_note: 'Explicitly priced in by Angi. Never a credit ground.',
    boundary_interpretation: null,
  },
  {
    rule_code: 'DECIDED_NOT_TO_PROCEED',
    kind: 'INELIGIBLE',
    interpretation: 'SOURCED',
    source_excerpt:
      'The homeowner decided not to move forward with the project at this time.',
    implementation_note: 'Explicitly priced in by Angi. Never a credit ground.',
    boundary_interpretation: null,
  },
  {
    rule_code: 'COMPARING_QUOTES',
    kind: 'INELIGIBLE',
    interpretation: 'SOURCED',
    source_excerpt:
      'The homeowner is gathering multiple quotes or is in the “shopping phase.”',
    implementation_note: 'Explicitly priced in by Angi. Never a credit ground.',
    boundary_interpretation: null,
  },
  {
    rule_code: 'LOST_THE_BID',
    kind: 'INELIGIBLE',
    interpretation: 'SOURCED',
    source_excerpt: 'You provided a quote but did not win the job.',
    implementation_note: 'Explicitly priced in by Angi. Never a credit ground.',
    boundary_interpretation: null,
  },
];

/**
 * The five explicitly ineligible reason codes, as a closed set. `ANGI_UNLISTED_EXCEPTION` checks
 * this set so a refused reason can never be laundered into a discretionary exception.
 */
export const ANGI_EXPLICITLY_INELIGIBLE_REASON_CODES: readonly string[] = [
  'CUSTOMER_UNRESPONSIVE',
  'HIRED_ANOTHER_PRO',
  'DECIDED_NOT_TO_PROCEED',
  'COMPARING_QUOTES',
  'LOST_THE_BID',
];

// ---------------------------------------------------------------------------
// REMEDY — consumed by the ledger/workflow agent, never by a ground
// ---------------------------------------------------------------------------

export const ANGI_CREDIT_EXPIRY_MONTHS = 6;
export const ANGI_REVIEW_BUSINESS_DAYS = 5;

export const ANGI_REMEDY_RULES: readonly AngiPolicyRule[] = [
  {
    rule_code: 'ANGI_CREDIT_AUTO_APPLIED',
    kind: 'REMEDY',
    interpretation: 'SOURCED',
    source_excerpt:
      'Credits issued to an account are automatically applied toward future lead charges.',
    implementation_note:
      'The remedy is a credit against future lead charges, not a cash refund. Nothing in ' +
      'Leadproof may present an Angi credit as cash.',
    boundary_interpretation: null,
  },
  {
    rule_code: 'ANGI_CREDIT_EXPIRY',
    kind: 'REMEDY',
    interpretation: 'SOURCED',
    source_excerpt:
      'Please note that credits will expire if not used within six months from the date issued.',
    implementation_note:
      'Expiry is credit_issued_at + 6 calendar months (CONTRACT.md §2). Calendar months, not ' +
      '180 days — Angi says "six months".',
    boundary_interpretation: 'INTERPRETED',
  },
  {
    rule_code: 'ANGI_REVIEW_SLA',
    kind: 'REMEDY',
    interpretation: 'SOURCED',
    source_excerpt:
      'Your lead credit request will be reviewed by the Angi team within 5 business days.',
    implementation_note:
      'A review SLA, not an entitlement. It sets a follow-up due date; it never implies approval.',
    boundary_interpretation: 'INTERPRETED',
  },
];

/** Structured remedy facts for the ledger agent. */
export const ANGI_REMEDY = {
  /** Credits offset future lead charges. They are not cash. */
  credit_application: 'AUTO_APPLIED_TO_FUTURE_LEAD_CHARGES',
  credit_expiry_months: ANGI_CREDIT_EXPIRY_MONTHS,
  credit_expiry_anchor: 'CREDIT_ISSUED_AT',
  review_business_days: ANGI_REVIEW_BUSINESS_DAYS,
  review_anchor: 'CLAIM_SUBMITTED_AT',
} as const;

// ---------------------------------------------------------------------------
// THE PACK
// ---------------------------------------------------------------------------

export interface AngiPolicyPack {
  readonly marketplace: 'ANGI';
  readonly policy_version_id: string;
  readonly version_code: string;
  readonly effective_from: Instant;
  readonly effective_to: Instant | null;
  readonly attested_from: Instant;
  readonly source_url: string;
  readonly captured_at: Instant;
  readonly content_sha256: string;
  readonly filing_window_days: number;
  readonly call_window_hours: number;
  readonly duplicate_interval_days: number;
  readonly rules: readonly AngiPolicyRule[];
  readonly remedy: typeof ANGI_REMEDY;
}

export const ANGI_FILING_WINDOW_DAYS = 45;
export const ANGI_CALL_WINDOW_HOURS = 24;
export const ANGI_DUPLICATE_INTERVAL_DAYS = 45;

export const ANGI_POLICY_PACK: AngiPolicyPack = {
  marketplace: 'ANGI',
  policy_version_id: ANGI_POLICY_VERSION_ID,
  version_code: ANGI_POLICY_VERSION_CODE,
  effective_from: ANGI_POLICY_EFFECTIVE_FROM,
  effective_to: ANGI_POLICY_EFFECTIVE_TO,
  attested_from: ANGI_POLICY_ATTESTED_FROM,
  source_url: ANGI_POLICY_SOURCE_URL,
  captured_at: ANGI_POLICY_CAPTURED_AT,
  content_sha256: ANGI_POLICY_CONTENT_SHA256,
  filing_window_days: ANGI_FILING_WINDOW_DAYS,
  call_window_hours: ANGI_CALL_WINDOW_HOURS,
  duplicate_interval_days: ANGI_DUPLICATE_INTERVAL_DAYS,
  rules: [
    ...ANGI_PREREQUISITE_RULES,
    ...ANGI_GROUND_RULES,
    ...ANGI_INELIGIBLE_RULES,
    ...ANGI_REMEDY_RULES,
  ],
  remedy: ANGI_REMEDY,
};

export function angiRule(rule_code: string): AngiPolicyRule | null {
  return ANGI_POLICY_PACK.rules.find((r) => r.rule_code === rule_code) ?? null;
}
