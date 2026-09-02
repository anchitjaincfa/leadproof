/**
 * LEADPROOF — EVALUATION CONTRACT (CONTRACT.md §4, §4a, §4b, §4c)
 *
 * OWNER: Agent 1 (contracts) ONLY.
 *
 * This file freezes the evaluator's public signature and every payload shape that crosses an
 * agent boundary. Payload shapes are part of the contract, not just the types.
 */

import type {
  ActionCode,
  AnchorKind,
  Completeness,
  ConflictState,
  CoverageStatus,
  CoverageStream,
  Custodian,
  Directness,
  FilingWindowState,
  FundingKind,
  GroundCode,
  GroundResult,
  Integrity,
  Interpretation,
  Issuer,
  Marketplace,
  MatchState,
  NoteCode,
  PolicyBasis,
  PolicyState,
  PredicateCode,
  PredicateResult,
  PrerequisiteGate,
  PrerequisiteResult,
  PreventionOutcome,
  ResolutionPath,
  TemporalFit,
  TransactionKind,
  WorkflowState,
} from './enums';

/** ISO-8601 UTC instant, e.g. "2026-08-01T12:00:00.000Z". The ONLY time representation. */
export type Instant = string;

/** Integer minor units. NEVER a float. Always paired with a currency. */
export type Minor = number;
export type Currency = 'USD';

export interface Money {
  readonly amount_minor: Minor;
  readonly currency: Currency;
}

// ---------------------------------------------------------------------------
// EVIDENCE
// ---------------------------------------------------------------------------

/**
 * Fact-level provenance is mandatory (CONTRACT.md §4c). Without it, "typed evidence" is
 * merely typed assertion.
 */
export interface EvidenceFact {
  readonly fact_id: string;
  readonly artifact_id: string;
  readonly fact_type: string;
  /** WHO created the underlying record. Independent of custodian. */
  readonly issuer: Issuer;
  /** HOW it reached Leadproof. A marketplace PDF uploaded by hand stays issuer=MARKETPLACE. */
  readonly custodian: Custodian;
  readonly source_locator: string;
  /** When the described event happened. */
  readonly event_at: Instant | null;
  /** Validity interval of the described state (for settings observations). */
  readonly valid_from: Instant | null;
  readonly valid_to: Instant | null;
  /** When the artifact was captured. A later capture can never prove an earlier instant. */
  readonly captured_at: Instant;
  readonly extraction_method: 'MARKETPLACE_EXPORT' | 'CARRIER_RECORD' | 'OPERATOR_SELECTION' | 'LEADPROOF_CAPTURE';
  readonly extractor_version: string;
  readonly raw_value: unknown;
  readonly normalized_value: unknown;
  readonly supersedes_fact_id: string | null;
}

/**
 * Evidence assessment is a RELATIONSHIP between a fact and a predicate, never an intrinsic
 * property of an artifact (CONTRACT.md §4c). There is no scalar ordinal.
 */
export interface PredicateEvidence {
  readonly fact_id: string;
  readonly evidence_role: 'PRIMARY' | 'CORROBORATING' | 'CONTRADICTING';
  readonly issuer: Issuer;
  readonly custodian: Custodian;
  readonly directness: Directness;
  readonly temporal_fit: TemporalFit;
  readonly integrity: Integrity;
  readonly completeness: Completeness;
  readonly conflict_state: ConflictState;
}

// ---------------------------------------------------------------------------
// EVALUATION OUTPUT
// ---------------------------------------------------------------------------

export interface PredicateEvaluation {
  readonly predicate_code: PredicateCode;
  readonly result: PredicateResult;
  readonly mandatory: boolean;
  /** Disjunction group id; members of the same group resolve per §4a rule 5. */
  readonly disjunction_group: string | null;
  /** Set when this predicate gates the whole ground's applicability (§4a rule 4). */
  readonly is_applicability_predicate: boolean;
  readonly anchor_kind: AnchorKind;
  readonly anchor_at: Instant | null;
  readonly explanation_code: string;
  readonly evidence: readonly PredicateEvidence[];
}

export interface GroundEvaluation {
  readonly ground_code: GroundCode;
  readonly resolution_path: ResolutionPath;
  readonly policy_basis: PolicyBasis;
  /** Authoritative per ground — NOT per run (CONTRACT.md §4 P0-2 fix). */
  readonly policy_version_id: string;
  readonly policy_version_code: string;
  readonly policy_state: PolicyState;
  /** Computed ONLY by the §4a truth table. Nothing else may set this. */
  readonly result: GroundResult;
  readonly predicates: readonly PredicateEvaluation[];
  readonly missing_predicate_codes: readonly PredicateCode[];
  readonly refusal_explanation_code: string | null;
}

export interface PrerequisiteEvaluation {
  readonly gate_code: PrerequisiteGate;
  readonly result: PrerequisiteResult;
  readonly anchor_kind: AnchorKind;
  readonly anchor_at: Instant | null;
  readonly reason_code: string;
  /** Gates are scoped per (marketplace, resolution_path). */
  readonly applies_to_path: ResolutionPath;
}

export interface RecommendedAction {
  readonly action_code: ActionCode;
  readonly priority: number;
  readonly ground_code: GroundCode | null;
  readonly blocked_by_predicate_codes: readonly PredicateCode[];
  readonly due_at: Instant | null;
}

export interface PreventionAssessment {
  readonly outcome: PreventionOutcome;
  readonly setting_type: string | null;
  readonly rationale_code: string;
}

/**
 * An evaluation_run is IMMUTABLE. Re-evaluation writes a new run with supersedes_run_id.
 */
export interface EvaluationRun {
  readonly run_id: string;
  readonly tenant_id: string;
  readonly claim_case_id: string;
  readonly lead_fee_id: string;
  readonly engine_version: string;
  readonly evaluated_at: Instant;
  /** The injected clock. Every rule's `now`. Never Date.now(). */
  readonly clock_at: Instant;

  readonly filing_window_state: FilingWindowState;
  readonly filing_window_deadline_at: Instant | null;
  readonly filing_window_days_late: number | null;

  readonly match_state: MatchState;

  readonly prerequisites: readonly PrerequisiteEvaluation[];
  readonly grounds: readonly GroundEvaluation[];
  readonly recommended_actions: readonly RecommendedAction[];
  readonly prevention: PreventionAssessment | null;

  /**
   * DERIVED, never set by an agent. Consumes ground.result only — must not re-derive
   * predicate logic (CONTRACT.md §4c).
   */
  readonly submission_ready: boolean;
  readonly submission_ready_ground_code: GroundCode | null;

  /** A SET, never a scalar. */
  readonly policy_version_ids: readonly string[];
  readonly policy_version_codes: readonly string[];

  readonly supersedes_run_id: string | null;
  readonly output_hash: string;

  /** NON-NEGOTIABLE §0.2 — present in the payload, not just the UI. */
  readonly simulated: true;
}

// ---------------------------------------------------------------------------
// EVALUATION INPUT
// ---------------------------------------------------------------------------

export interface CoverageInterval {
  readonly marketplace_account_id: string;
  readonly stream: CoverageStream;
  readonly starts_at: Instant;
  readonly ends_at: Instant | null;
  readonly status: CoverageStatus;
  readonly gap_reason: string | null;
}

export interface MarketplaceAccountInput {
  readonly marketplace_account_id: string;
  readonly marketplace: Marketplace;
  /** Business-hour arithmetic uses THIS zone, not the project's (CONTRACT.md D5). */
  readonly iana_timezone: string;
  readonly connected_at: Instant;
  readonly disconnected_at: Instant | null;
  readonly subscription_plan: 'ANNUAL' | 'PAY_PER_LEAD' | 'UNKNOWN';
}

export interface CustomerProjectInput {
  readonly customer_project_id: string;
  readonly external_project_id: string;
  readonly customer_request_submitted_at: Instant | null;
  readonly project_timezone: string | null;
}

export interface LeadInput {
  readonly lead_id: string;
  readonly external_lead_id: string;
  readonly customer_project_id: string;
  readonly source_type: 'AUTOMATIC_DELIVERY' | 'OPPORTUNITY' | 'SEARCH' | 'SMART_MATCH' | 'UNKNOWN';
  readonly lead_delivered_at: Instant;
  readonly lead_accepted_at: Instant | null;
  readonly has_marketplace_number: boolean | null;
}

export interface LeadFeeInput {
  readonly lead_fee_id: string;
  readonly external_fee_id: string;
  readonly lead_id: string | null;
  readonly fee_incurred_at: Instant;
  readonly amount: Money;
  readonly fee_status: 'CHARGED' | 'FREE' | 'VOID';
}

export interface FeeFundingAllocationInput {
  readonly fee_funding_allocation_id: string;
  readonly lead_fee_id: string;
  readonly funding_kind: FundingKind;
  readonly amount: Money;
  /** Tie-break within one funding_kind is (created_at ASC, id ASC) — CONTRACT.md §5 3c. */
  readonly created_at: Instant;
}

export interface ContactEventInput {
  readonly contact_event_id: string;
  readonly customer_project_id: string;
  readonly lead_id: string | null;
  readonly fact_id: string;
  readonly actor_party: 'PRO' | 'CUSTOMER' | 'MARKETPLACE';
  /** THIS_PRO vs ANY_PRO — the 72h rule is project-wide (CONTRACT.md §3d). */
  readonly pro_scope: 'THIS_PRO' | 'ANY_PRO';
  readonly channel: 'PHONE' | 'SMS' | 'MESSENGER' | 'EMAIL';
  readonly event_type:
    | 'OUTBOUND_CALL_ATTEMPT'
    | 'OUTBOUND_MESSAGE'
    | 'INBOUND_CALL'
    | 'INBOUND_MESSAGE'
    | 'CALL_ANSWERED_BY_CUSTOMER';
  readonly occurred_at: Instant;
  readonly disposition:
    | 'INVALID_NUMBER'
    | 'DISCONNECTED'
    | 'SIT_TONE'
    | 'NO_ANSWER'
    | 'VOICEMAIL'
    | 'ANSWERED'
    | 'RELAY_FAILURE'
    | null;
  readonly contains_pro_personal_contact: boolean | null;
}

export interface SettingObservationInput {
  readonly setting_observation_id: string;
  readonly marketplace_account_id: string;
  readonly fact_id: string;
  readonly setting_type:
    | 'ENABLED_ZIPS'
    | 'ENABLED_SERVICES'
    | 'LEAD_FLOW_PAUSED'
    | 'CALENDAR_BLOCKED'
    | 'TRAVEL_AREA'
    | 'ACCOUNT_STANDING'
    | 'SUBSCRIPTION_PLAN';
  readonly normalized_value: unknown;
  readonly valid_from: Instant;
  readonly valid_to: Instant | null;
  readonly observed_at: Instant;
}

export interface FinancialTransactionInput {
  readonly financial_transaction_id: string;
  readonly transaction_kind: TransactionKind;
  readonly direction: 'DEBIT' | 'CREDIT';
  readonly occurred_at: Instant;
  readonly amount: Money;
  readonly expires_at: Instant | null;
  readonly reverses_transaction_id: string | null;
}

export interface EvaluationInput {
  readonly tenant_id: string;
  readonly claim_case_id: string;
  readonly account: MarketplaceAccountInput;
  readonly fee: LeadFeeInput;
  readonly lead: LeadInput | null;
  readonly project: CustomerProjectInput | null;
  readonly match_state: MatchState;
  readonly funding: readonly FeeFundingAllocationInput[];
  readonly contact_events: readonly ContactEventInput[];
  readonly settings: readonly SettingObservationInput[];
  readonly facts: readonly EvidenceFact[];
  readonly coverage: readonly CoverageInterval[];
  readonly transactions: readonly FinancialTransactionInput[];
  /** Candidate comparator fees for duplicate edges. Target is ALWAYS the later fee. */
  readonly comparator_fees: readonly LeadFeeInput[];
  readonly comparator_leads: readonly LeadInput[];
  readonly claim_staged_at: Instant | null;
  readonly claim_submitted_at: Instant | null;
  readonly prior_submission_count: number;
}

/**
 * THE frozen evaluator signature. Pure. No DB access, no I/O, no Date.now().
 * Agents 3 and 4 implement marketplace rule sets behind this.
 */
export type Evaluate = (input: EvaluationInput, clock: Instant) => EvaluationRun;

// ---------------------------------------------------------------------------
// NOTES
// ---------------------------------------------------------------------------

/** There is NO free text anywhere in the product (CONTRACT.md §0.3). */
export interface OperatorNote {
  readonly note_code: NoteCode;
  readonly registry_refs: readonly string[];
}

export interface Interpreted<T> {
  readonly value: T;
  readonly interpretation: Interpretation;
  readonly source_url: string;
  readonly captured_at: Instant;
  readonly content_sha256: string;
}

// ---------------------------------------------------------------------------
// MARKETPLACE RULE SET — the Agent 3 / Agent 4 plug-in seam
//
// FROZEN by Agent 1. Agents 3 (Thumbtack) and 4 (Angi) implement this interface VERBATIM and
// register it; they never edit src/engine/evaluate.ts. If your reading of CONTRACT.md requires a
// different shape here, raise it with Agent 1 — do not widen it locally.
// ---------------------------------------------------------------------------

/**
 * A ground evaluation BEFORE roll-up. `result` is deliberately absent: ONLY
 * `rollupGroundResult()` in src/contracts/rollup.ts may compute a GroundResult (CONTRACT.md §4a).
 * A rule module that computes its own `result` is the exact seam bug this contract exists to
 * prevent, so the type makes it unrepresentable.
 */
export type GroundEvaluationDraft = Omit<GroundEvaluation, 'result'>;

/** The filing-window verdict for the fee under evaluation (CONTRACT.md §2 boundary table). */
export interface FilingWindowAssessment {
  readonly state: FilingWindowState;
  /** The instant the window closes, in the marketplace's own boundary semantics. */
  readonly deadline_at: Instant | null;
  /** Whole elapsed days past `deadline_at`; null while the window is OPEN or unknowable. */
  readonly days_late: number | null;
}

/**
 * Everything a marketplace contributes to an evaluation. Pure: no DB, no I/O, no Date.now().
 * `clock` is the injected instant — every rule's `now`.
 *
 * CONTRACT for implementers:
 *  - `prerequisites()` returns one entry per gate in CONTRACT.md §3a/§3c for this marketplace,
 *    each tagged with the `applies_to_path` it gates. A gate never alters a ground_result; it
 *    acts only through submission_ready and recommended_actions (CONTRACT.md §4a).
 *  - `grounds()` returns EXACTLY ONE draft for EVERY ground_code whose GROUND_MARKETPLACE is this
 *    marketplace. Grounds are evaluated independently so no information is lost; a ground with no
 *    supporting evidence is UNPROVEN, never omitted. The five refusal grounds are appended by the
 *    orchestrator — do NOT emit them here.
 *  - `filingWindow()` applies the marketplace's own boundary: Angi is strict `<`, Thumbtack is `<=`.
 */
export interface MarketplaceRuleSet {
  readonly marketplace: Marketplace;
  prerequisites(input: EvaluationInput, clock: Instant): readonly PrerequisiteEvaluation[];
  grounds(input: EvaluationInput, clock: Instant): readonly GroundEvaluationDraft[];
  filingWindow(input: EvaluationInput, clock: Instant): FilingWindowAssessment;
}

/** Registry consumed by the orchestrator. Missing entries fall back to EMPTY_RULESET. */
export type MarketplaceRuleRegistry = {
  readonly [M in Marketplace]?: MarketplaceRuleSet;
};

// ---------------------------------------------------------------------------
// RECOVERY TOTALS (CONTRACT.md §5 P0-4, §6 fixture vector)
// ---------------------------------------------------------------------------

/**
 * Cashability is derived from recovery_funding_allocation, never from a fee-level flag.
 * `cashable_minor` counts ONLY amounts linked to CARD-funded fee_funding_allocations.
 * Conservation (§5 invariant 3a): cashable_minor + non_cashable_minor === recovered_minor.
 */
export interface RecoveryTotals {
  readonly recovered_minor: Minor;
  readonly cashable_minor: Minor;
  readonly non_cashable_minor: Minor;
  readonly currency: Currency;
}
