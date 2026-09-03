/**
 * LEADPROOF — UI VIEW MODEL (Agent 8)
 *
 * NARROW LOCAL ADAPTER over the frozen contract types (CONTRACT.md §4).
 *
 * THE IRON RULE: the UI never reconstructs a verdict. Everything in this file is either
 *   (a) a re-export of a frozen contract type,
 *   (b) a *presentation* shape that carries engine output verbatim, or
 *   (c) a pure formatter (money, instants, elapsed time) that reads engine values.
 *
 * Nothing here computes a GroundResult, a PredicateResult, submission_ready, a filing window,
 * a recoverable amount or a cashable amount. Those are engine outputs and arrive already decided.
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
  SuppressionState,
  TemporalFit,
  TransactionKind,
  WorkflowState,
} from '@/contracts/enums';

import type {
  CoverageInterval,
  CustomerProjectInput,
  EvaluationRun,
  EvidenceFact,
  FeeFundingAllocationInput,
  FinancialTransactionInput,
  GroundEvaluation,
  Instant,
  LeadFeeInput,
  LeadInput,
  MarketplaceAccountInput,
  Money,
  PredicateEvaluation,
  PredicateEvidence,
  PrerequisiteEvaluation,
  RecommendedAction,
} from '@/contracts/evaluation';

export type {
  ActionCode,
  AnchorKind,
  Completeness,
  ConflictState,
  CoverageInterval,
  CoverageStatus,
  CoverageStream,
  Custodian,
  CustomerProjectInput,
  Directness,
  EvaluationRun,
  EvidenceFact,
  FeeFundingAllocationInput,
  FilingWindowState,
  FinancialTransactionInput,
  FundingKind,
  GroundCode,
  GroundEvaluation,
  GroundResult,
  Instant,
  Integrity,
  Interpretation,
  Issuer,
  LeadFeeInput,
  LeadInput,
  Marketplace,
  MarketplaceAccountInput,
  MatchState,
  Money,
  NoteCode,
  PolicyBasis,
  PolicyState,
  PredicateCode,
  PredicateEvaluation,
  PredicateEvidence,
  PredicateResult,
  PrerequisiteEvaluation,
  PrerequisiteGate,
  PrerequisiteResult,
  PreventionOutcome,
  RecommendedAction,
  ResolutionPath,
  SuppressionState,
  TemporalFit,
  TransactionKind,
  WorkflowState,
};

// ---------------------------------------------------------------------------
// PRESENTATION SHAPES — engine output carried verbatim
// ---------------------------------------------------------------------------

/** The customer-facing summary of the request the lead was sold against. */
export interface ProjectSummary {
  readonly customer_display_name: string;
  readonly city: string;
  readonly state: string;
  readonly zip: string;
  readonly service_task_id: string;
  readonly requested_date: string | null;
  readonly date_flexible: boolean | null;
  readonly source_channel: LeadInput['source_type'];
}

/** Engine-emitted: the artifact that would resolve a specific missing predicate. */
export interface EvidenceRequest {
  readonly predicate_code: PredicateCode;
  readonly ground_code: GroundCode;
  readonly artifact_label: string;
  readonly required_issuer: Issuer;
  readonly required_custodian: Custodian;
  /** Why the evidence already held cannot close the predicate. */
  readonly blocked_reason_code: string;
  readonly resolves_to: PredicateResult;
}

export interface DraftProvenanceRef {
  readonly predicate_code: PredicateCode | null;
  readonly fact_id: string | null;
  readonly policy_version_code: string | null;
  readonly kind: 'PREDICATE' | 'FACT' | 'POLICY' | 'FEE_RECORD';
}

export interface DraftSentence {
  readonly sentence_id: string;
  readonly text: string;
  readonly provenance: readonly DraftProvenanceRef[];
}

export interface SubmissionField {
  readonly field_label: string;
  readonly field_value: string;
  readonly source_code: string;
}

export interface DraftAttachment {
  readonly artifact_id: string;
  readonly label: string;
  readonly sha256: string;
  readonly required: boolean;
  readonly held: boolean;
}

export interface DraftRecord {
  readonly draft_version_id: string;
  readonly evaluation_run_id: string;
  readonly ground_code: GroundCode;
  readonly resolution_path: ResolutionPath;
  /** Where a human takes it. Leadproof never opens this channel itself. */
  readonly submission_channel_label: string;
  readonly submission_fields: readonly SubmissionField[];
  readonly sentences: readonly DraftSentence[];
  readonly attachments: readonly DraftAttachment[];
  readonly payload_hash: string;
  readonly simulated: true;
}

/** Per-fee money, recorded by the ledger engine. Never summed in a component. */
export interface FeeRecoverySummary {
  readonly charged: Money;
  readonly recovered: Money;
  readonly cashable: Money;
  readonly account_credit: Money;
  readonly credit_expires_at: Instant | null;
  readonly funding_mix: readonly { readonly funding_kind: FundingKind; readonly amount: Money }[];
  /** What the engine says is at stake if this ground is filed and approved. */
  readonly recoverable_if_approved: Money;
  readonly cashable_if_approved: Money;
}

export interface OperatorNoteRecord {
  readonly case_event_id: string;
  readonly note_code: NoteCode;
  readonly occurred_at: Instant;
  readonly actor_label: string;
}

export interface CaseRecord {
  readonly claim_case_id: string;
  readonly workflow_state: WorkflowState;
  readonly suppression_state: SuppressionState;
  readonly marketplace: Marketplace;
  readonly account: MarketplaceAccountInput;
  readonly fee: LeadFeeInput;
  readonly lead: LeadInput | null;
  readonly project: CustomerProjectInput | null;
  readonly project_summary: ProjectSummary | null;
  readonly funding: readonly FeeFundingAllocationInput[];
  readonly facts: readonly EvidenceFact[];
  readonly run: EvaluationRun;
  readonly draft: DraftRecord | null;
  readonly evidence_requests: readonly EvidenceRequest[];
  readonly recovery: FeeRecoverySummary;
  readonly operator_notes: readonly OperatorNoteRecord[];
  /**
   * Engine-ranked strongest ground on this charge. §4c: the derived ordinal exists ONLY for
   * queue ordering and may never determine a result. The UI does not pick it.
   */
  readonly best_ground_code: GroundCode | null;
  readonly evidentiary_strength: number;
  readonly simulated: true;
}

export interface QueueRow {
  readonly claim_case_id: string;
  readonly marketplace: Marketplace;
  readonly external_fee_id: string;
  readonly customer_display_name: string | null;
  readonly service_task_id: string | null;
  readonly amount: Money;
  readonly recoverable_if_approved: Money;
  readonly cashable_if_approved: Money;
  readonly fee_incurred_at: Instant;
  readonly filing_window_state: FilingWindowState;
  readonly filing_window_deadline_at: Instant | null;
  readonly filing_window_days_late: number | null;
  readonly match_state: MatchState;
  readonly workflow_state: WorkflowState;
  readonly best_ground_code: GroundCode | null;
  readonly best_ground_result: GroundResult | null;
  readonly submission_ready: boolean;
  readonly recommended_actions: readonly RecommendedAction[];
  readonly evidentiary_strength: number;
  readonly clock_at: Instant;
  readonly simulated: true;
}

// ---------------------------------------------------------------------------
// COVERAGE
// ---------------------------------------------------------------------------

export interface CoverageAccount {
  readonly marketplace_account_id: string;
  readonly marketplace: Marketplace;
  readonly external_account_id: string;
  readonly iana_timezone: string;
  readonly connected_at: Instant;
  readonly disconnected_at: Instant | null;
  readonly intervals: readonly CoverageInterval[];
  /** Engine-supplied: how far back the record actually reaches for this account. */
  readonly earliest_covered_at: Instant;
  readonly simulated: true;
}

// ---------------------------------------------------------------------------
// LEDGER
// ---------------------------------------------------------------------------

export interface LedgerLine {
  readonly transaction: FinancialTransactionInput;
  readonly marketplace: Marketplace;
  readonly lead_fee_external_id: string | null;
  readonly cashable: Money;
  readonly non_cashable: Money;
  readonly non_cashable_reason_code: string | null;
  readonly reversed: boolean;
}

export interface CashoutTask {
  readonly task_id: string;
  readonly task_type: 'REQUEST_CASHOUT' | 'CREDIT_EXPIRY_WARNING' | 'RECONCILE_AUTO_REFUND' | 'RECOVERY_OVER_ALLOCATED';
  readonly marketplace: Marketplace;
  readonly amount: Money;
  readonly due_at: Instant;
  readonly note_code: NoteCode;
  readonly status: 'OPEN' | 'DONE';
}

export interface LedgerTotals {
  readonly charged: Money;
  readonly recovered: Money;
  readonly cashable: Money;
  readonly account_credit: Money;
  readonly credit_expired: Money;
  readonly cashed_out: Money;
  readonly pending_expected: Money;
  readonly simulated: true;
}

export interface LedgerView {
  readonly clock_at: Instant;
  readonly totals: LedgerTotals;
  readonly by_marketplace: readonly { readonly marketplace: Marketplace; readonly totals: LedgerTotals }[];
  readonly lines: readonly LedgerLine[];
  readonly tasks: readonly CashoutTask[];
  readonly simulated: true;
}

// ---------------------------------------------------------------------------
// POLICY VIEWER
// ---------------------------------------------------------------------------

export interface PolicyRuleRecord {
  readonly rule_code: string;
  readonly scope: 'PREREQUISITE' | 'GROUND' | 'BOUNDARY' | 'DEFINITION';
  readonly statement: string;
  readonly interpretation: Interpretation;
  /** Present when the rule is an INTERPRETED reading of a vaguer source line. */
  readonly interpretation_note: string | null;
  readonly ground_code: GroundCode | null;
  readonly gate_code: PrerequisiteGate | null;
}

export interface PolicySourceRecord {
  readonly policy_source_id: string;
  readonly url: string;
  readonly captured_at: Instant;
  readonly published_at: Instant | null;
  readonly content_sha256: string;
  readonly source_role: 'PRIMARY' | 'CORROBORATING';
}

export interface PolicyVersionRecord {
  readonly policy_version_id: string;
  readonly version_code: string;
  readonly marketplace: Marketplace;
  readonly status: 'ACTIVE' | 'SUPERSEDED';
  readonly effective_from: Instant;
  readonly effective_to: Instant | null;
  readonly verified_at: Instant;
  readonly sources: readonly PolicySourceRecord[];
  readonly rules: readonly PolicyRuleRecord[];
  readonly simulated: true;
}

// ---------------------------------------------------------------------------
// LABELS — display strings only. No label may change a result.
// ---------------------------------------------------------------------------

export const MARKETPLACE_LABEL: Record<Marketplace, string> = {
  ANGI: 'Angi',
  THUMBTACK: 'Thumbtack',
};

export const SERVICE_LABEL: Record<string, string> = {
  'svc.roof.replacement': 'Roof replacement',
  'svc.roof.repair': 'Roof repair',
  'svc.roof.inspection': 'Roof inspection',
  'svc.gutter.install': 'Gutter installation',
  'svc.siding.install': 'Siding installation',
  'svc.solar.install': 'Solar panel installation',
  'svc.chimney.repair': 'Chimney repair',
};

export const RESOLUTION_PATH_LABEL: Record<ResolutionPath, string> = {
  AUTOMATIC: 'Automatic lane',
  REFUND_REQUEST: 'Refund request lane',
  T_AND_S_REPORT: 'Trust & Safety report lane',
};

export const RESOLUTION_PATH_BLURB: Record<ResolutionPath, string> = {
  AUTOMATIC:
    'The marketplace decides on its own. Nothing is filed. Leadproof watches for the credit and flags it if the credit never posts.',
  REFUND_REQUEST:
    'A human files this with the marketplace. Leadproof compiles the request; you submit it.',
  T_AND_S_REPORT:
    'Reported to Trust & Safety. Any refund follows from the marketplace’s own determination — never from this report.',
};

export const ACTION_LABEL: Record<ActionCode, string> = {
  STAGE_SUBMISSION: 'Stage submission',
  COLLECT_EVIDENCE: 'Collect evidence',
  WAIT_AUTO_REFUND: 'Wait for the automatic credit',
  RECONCILE_EXPECTED_AUTO_REFUND: 'Reconcile a missing automatic credit',
  ROUTE_TO_T_AND_S: 'Route to Trust & Safety',
  MANUAL_REVIEW: 'Manual review',
  REQUEST_CASHOUT: 'Request cash-out',
  NO_PREVENTABLE_ACTION: 'No preventable action',
};

export const GATE_LABEL: Record<PrerequisiteGate, string> = {
  ANGI_LEAD_AGE: 'Lead is less than 45 days old',
  ANGI_CALL_WITHIN_24H: 'A phone call was placed within 24h of delivery',
  ANGI_GOOD_STANDING: 'Account in good standing at submission',
  ANGI_NOT_ANNUAL_SUBSCRIPTION: 'Not on an annual subscription at delivery',
  TT_FILING_WINDOW: 'Charge is 45 days old or less',
  TT_FEE_IS_CHARGED: 'The lead was actually charged',
  TT_NOT_ALREADY_REFUNDED: 'No refund already recorded for this charge',
};

export const COVERAGE_STREAM_LABEL: Record<CoverageStream, string> = {
  BILLING: 'Billing',
  LEADS: 'Leads',
  SETTINGS: 'Settings',
  OWN_MESSAGES: 'Your own messages',
  PROJECT_RESPONSE_STATUS: 'Project response status',
  TELEPHONY: 'Telephony',
};

export const COVERAGE_STREAM_BLURB: Record<CoverageStream, string> = {
  BILLING: 'Which charges exist, when they posted, and how they were funded.',
  LEADS: 'Lead delivery and acceptance instants.',
  SETTINGS: 'Service-area, enabled-services, pause and calendar state over time.',
  OWN_MESSAGES: 'Messages you sent and received in the marketplace inbox.',
  PROJECT_RESPONSE_STATUS: 'Whether the customer replied to any pro — not just to you.',
  TELEPHONY: 'Carrier-level call dispositions.',
};

export const TEMPORAL_FIT_LABEL: Record<TemporalFit, string> = {
  AT_ANCHOR: 'At the anchor instant',
  COVERS_ANCHOR: 'Validity covers the anchor',
  BEFORE_ONLY: 'Only before the anchor',
  AFTER_ONLY: 'Captured after — cannot prove an earlier instant',
  UNKNOWN: 'Timing unknown',
};

export const COMPLETENESS_LABEL: Record<Completeness, string> = {
  COMPLETE_FOR_PREDICATE: 'Complete for this predicate',
  PARTIAL: 'Partial',
  UNKNOWN: 'Unknown',
};

export const ISSUER_LABEL: Record<Issuer, string> = {
  MARKETPLACE: 'Marketplace',
  CARRIER: 'Phone carrier',
  CUSTOMER: 'Customer',
  PRO: 'You',
  LEADPROOF: 'Leadproof',
};

export const CUSTODIAN_LABEL: Record<Custodian, string> = {
  MARKETPLACE: 'Marketplace export',
  CARRIER: 'Carrier record',
  USER_UPLOAD: 'Uploaded by hand',
  LEADPROOF_CAPTURE: 'Leadproof capture',
};

export const FUNDING_LABEL: Record<FundingKind, string> = {
  CARD: 'Card',
  BALANCE: 'Account balance',
  PREPAID_PACKAGE: 'Prepaid package',
  PROMOTIONAL: 'Promotional credit',
  COURTESY: 'Courtesy credit',
};

export const TRANSACTION_LABEL: Record<TransactionKind, string> = {
  LEAD_FEE: 'Lead fee',
  REFUND_CREDIT: 'Refund credit',
  COURTESY_CREDIT: 'Courtesy credit',
  CASHOUT: 'Cash-out',
  REVERSAL: 'Reversal',
  PACKAGE_PURCHASE: 'Package purchase',
  CREDIT_EXPIRY: 'Credit expiry',
};

export const WORKFLOW_LABEL: Record<WorkflowState, string> = {
  OPEN: 'Open',
  STAGED: 'Staged',
  SUBMITTED: 'You recorded this as submitted',
  PENDING_REVIEW: 'Awaiting marketplace response',
  RESOLVED: 'Resolved',
};

export const MATCH_STATE_LABEL: Record<MatchState, string> = {
  UNMATCHED: 'Unmatched charge',
  PROPOSED: 'Match proposed',
  CONFIRMED: 'Match confirmed',
};

export const FILING_WINDOW_LABEL: Record<FilingWindowState, string> = {
  OPEN: 'Filing window open',
  EXPIRED: 'Filing window expired',
  NOT_APPLICABLE: 'No filing window',
  UNPROVEN: 'Filing window unproven',
};

export const POLICY_STATE_LABEL: Record<PolicyState, string> = {
  CURRENT: 'Policy current',
  STALE: 'Policy capture is stale',
  UNSUPPORTED: 'No captured policy covers this anchor',
  CONFLICT: 'First-party policy conflict',
};

export const POLICY_BASIS_LABEL: Record<PolicyBasis, string> = {
  NAMED_GROUND: 'Named ground in published policy',
  EXPLICITLY_INELIGIBLE: 'Explicitly ineligible in published policy',
  UNLISTED_DISCRETIONARY: 'Not listed — discretionary',
  POLICY_CONFLICT: 'Sources disagree',
};

export const NOTE_CODE_LABEL: Record<NoteCode, string> = {
  EVIDENCE_REQUESTED_FROM_CLIENT: 'Evidence requested from the client',
  CUSTOMER_CONFIRMED_WRONG_ZIP: 'Customer confirmed the wrong ZIP',
  CUSTOMER_CONFIRMED_WRONG_SERVICE: 'Customer confirmed the wrong service',
  AWAITING_MARKETPLACE_RESPONSE: 'Awaiting marketplace response',
  MARKETPLACE_RESPONSE_RECORDED: 'Marketplace response recorded',
  OPERATOR_DISAGREES_WITH_ENGINE: 'Operator disagrees with the engine',
  EVIDENCE_SUPERSEDED: 'Evidence superseded',
  DUPLICATE_CONFIRMED_BY_OPERATOR: 'Duplicate confirmed by operator',
  MATCH_CONFIRMED_BY_OPERATOR: 'Match confirmed by operator',
  MATCH_REJECTED_BY_OPERATOR: 'Match rejected by operator',
  CLIENT_DECLINED_TO_FILE: 'Client declined to file',
  POLICY_STALE_HELD: 'Held: policy capture is stale',
  RECOVERY_OVER_ALLOCATED: 'Recovery over-allocated',
  CASHOUT_WINDOW_CLOSING: 'Cash-out window closing',
  CREDIT_EXPIRING_SOON: 'Credit expiring soon',
  NO_NOTE: 'No note',
};

export const ANCHOR_LABEL: Record<AnchorKind, string> = {
  CUSTOMER_REQUEST_SUBMITTED_AT: 'customer_request_submitted_at',
  LEAD_DELIVERED_AT: 'lead_delivered_at',
  LEAD_ACCEPTED_AT: 'lead_accepted_at',
  FEE_INCURRED_AT: 'fee_incurred_at',
  CLAIM_STAGED_AT: 'claim_staged_at',
  CLAIM_SUBMITTED_AT: 'claim_submitted_at',
  REFUND_APPROVED_AT: 'refund_approved_at',
  CREDIT_ISSUED_AT: 'credit_issued_at',
  CASHOUT_REQUESTED_AT: 'cashout_requested_at',
};

/** Human sentence for a ground code. Descriptive only — it never decides anything. */
export const GROUND_LABEL: Record<GroundCode, string> = {
  ANGI_INVALID_CONTACT: 'Contact information was invalid',
  ANGI_WRONG_LOCATION: 'Lead was outside your service area',
  ANGI_SERVICE_MISMATCH: 'Lead was for a service you do not offer',
  ANGI_DUPLICATE: 'Duplicate of an earlier charged lead',
  ANGI_PAUSED_LEADS: 'Lead was delivered while your leads were paused',
  ANGI_UNLISTED_EXCEPTION: 'Reason not listed in Angi’s published set',
  TT_NUMBERS_UNRESPONSIVE: 'Thumbtack Numbers: customer never replied to any pro',
  TT_TS_FLAGGED: 'Thumbtack flagged the customer for Trust & Safety',
  TT_DECLINED_SMART_MATCH: 'Thumbtack recorded a Smart Match decline',
  TT_JOB_CHANGED: 'Customer changed the job significantly after purchase',
  TT_FIRST_CONTACT_NO_THANKS: 'First customer message on an Opportunity was a decline',
  TT_CALENDAR_UNAVAILABLE: 'Requested date was blocked on your calendar',
  TT_INVALID_PHONE: 'Customer phone number was invalid',
  TT_DUPLICATE: 'Duplicate of an earlier charged lead',
  TT_TOS_VIOLATION: 'Content violates Thumbtack’s terms of service',
  CUSTOMER_UNRESPONSIVE: 'Customer stopped responding to you',
  HIRED_ANOTHER_PRO: 'Customer hired a different pro',
  DECIDED_NOT_TO_PROCEED: 'Customer decided not to do the job',
  COMPARING_QUOTES: 'Customer was only comparing quotes',
  LOST_THE_BID: 'You lost the bid',
};

export const PREDICATE_LABEL: Record<PredicateCode, string> = {
  LEAD_PHONE_KNOWN: 'The lead’s phone number is on record',
  CALL_ATTEMPTED_TO_LEAD_PHONE: 'You called that number',
  CARRIER_INVALID_RESULT: 'The carrier returned an invalid-number result',
  WRONG_OWNER_STATEMENT: 'The person reached stated it is the wrong number',
  RELAY_FAILURE_EXCLUDED: 'A marketplace relay malfunction has been ruled out',
  PROJECT_ZIP_KNOWN: 'The project ZIP is on record',
  ZIP_SET_COVERS_ANCHOR: 'A service-area snapshot covers the delivery instant',
  PROJECT_ZIP_NOT_IN_SET: 'The project ZIP is not in that service area',
  LEAD_SERVICE_IDS_KNOWN: 'The lead’s service ids are on record',
  TAXONOMY_VERSION_KNOWN: 'The service taxonomy version is known',
  ENABLED_SERVICES_COVER_ANCHOR: 'An enabled-services snapshot covers the delivery instant',
  LEAD_SERVICE_NOT_IN_ENABLED_SET: 'The lead’s service is not in your enabled set',
  COMPARATOR_FEE_IDENTIFIED: 'An earlier charged lead has been identified',
  SAME_CUSTOMER_IDENTITY: 'Both charges resolve to the same customer identity',
  SAME_LEAD_OR_HOMEOWNER: 'Both charges resolve to the same lead or homeowner',
  JOB_FIELDS_IDENTICAL: 'Every policy-relevant job field is identical',
  DUPLICATE_INTERVAL_WITHIN_45D: 'The two deliveries are 45 days apart or less',
  PAUSE_INTERVAL_KNOWN: 'The pause interval is on record',
  LEAD_DELIVERED_DURING_PAUSE: 'The lead was delivered inside that pause',
  LEAD_AUTOMATICALLY_DELIVERED: 'The lead was delivered automatically, not accepted by you',
  LEAD_HAS_TT_NUMBER: 'The lead used a Thumbtack Number',
  PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS: 'You accepted within 4 business hours of delivery',
  PRO_RESPONDED_WITHIN_4_BUSINESS_HOURS: 'You responded within 4 business hours of delivery',
  NO_PERSONAL_CONTACT_SHARED: 'You shared no personal phone or email before any reply',
  NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H: 'The customer replied to no pro within 72 hours',
  ORIGINAL_FIELD_VALUES_KNOWN: 'The original job fields are on record',
  CHANGED_FIELD_VALUES_KNOWN: 'The changed job fields are on record',
  CHANGE_AUTHORED_BY_CUSTOMER: 'The customer authored the change',
  CHANGE_OCCURRED_AFTER_PURCHASE: 'The change happened after you were charged',
  CHANGE_MATERIAL_TO_PREFERENCES: 'The change is material to your stated preferences',
  SOURCE_CHANNEL_IS_OPPORTUNITY: 'The lead came from Opportunities, not search',
  ORDERED_THREAD_COMPLETE: 'The message thread is complete and correctly ordered',
  FIRST_CUSTOMER_MESSAGE_IS_DECLINE: 'The customer’s first message declines',
  REQUESTED_DATE_SPECIFIC: 'The customer asked for a specific date',
  REQUESTED_DATE_NOT_FLEXIBLE: 'The customer was not open to other dates',
  CALENDAR_BLOCK_COVERS_ANCHOR: 'A calendar block covering that date was already in place',
  UNLISTED_REASON_DOCUMENTED: 'An anomaly outside the named reasons was documented',
  VIOLATING_CONTENT_IDENTIFIED: 'The violating content has been identified',
  TOS_CLAUSE_CITED: 'The specific terms-of-service clause is cited',
  MARKETPLACE_FLAGGED_TRUST_AND_SAFETY: 'The marketplace itself flagged this for Trust & Safety',
  MARKETPLACE_RECORDED_SMART_MATCH_DECLINE: 'The marketplace recorded a Smart Match decline',
  REASON_EXPLICITLY_INELIGIBLE: 'This reason is explicitly listed as not refundable',
};

// ---------------------------------------------------------------------------
// EXPLANATION CODES — a closed map. The engine emits the code; this renders it.
// ---------------------------------------------------------------------------

export const EXPLANATION_TEXT: Record<string, string> = {
  // passes
  FACT_ON_RECORD: 'A record on file states this directly.',
  CARRIER_DISPOSITION_DISCONNECTED: 'The carrier returned DISCONNECTED for the dialled number.',
  CARRIER_DISPOSITION_INVALID: 'The carrier returned INVALID_NUMBER for the dialled number.',
  CALL_LOGGED_TO_LEAD_NUMBER: 'An outbound call to the lead number is in the telephony record.',
  SETTINGS_SNAPSHOT_COVERS_ANCHOR: 'A settings snapshot valid across the anchor instant was captured.',
  ZIP_ABSENT_FROM_COMPLETE_SET: 'The ZIP is absent from a service-area set that is complete for this predicate.',
  SERVICE_ABSENT_FROM_COMPLETE_SET: 'The service id is absent from an enabled-services set that is complete for this predicate.',
  PAUSE_WINDOW_CONTAINS_DELIVERY: 'The delivery instant falls inside a recorded pause interval.',
  DELIVERY_FLAGGED_AUTOMATIC: 'The lead record marks this delivery as automatic.',
  COMPARATOR_MATCHED_BY_IDENTITY: 'An earlier charged lead resolves to the same customer identity.',
  INTERVAL_WITHIN_45D: 'The two deliveries are inside the 45-day duplicate interval.',
  ACCEPTED_BEFORE_DEADLINE: 'Acceptance is at or before the 4-business-hour deadline from delivery.',
  RESPONDED_BEFORE_DEADLINE: 'Your first response is at or before the 4-business-hour deadline from delivery.',
  NO_PERSONAL_CONTACT_IN_THREAD: 'No pro-authored phone or email appears in the covered message window.',
  PROJECT_WIDE_SILENCE_PROVEN: 'A project-keyed competition-insights record, captured after the 72-hour deadline and covering every contacted pro, shows no reply.',
  LEAD_NUMBER_IS_MARKETPLACE_RELAY: 'The lead record marks this as a Thumbtack Number.',
  CHANGE_RECORDED_AFTER_FEE: 'The recorded change instant is after fee_incurred_at.',
  CHANGE_AUTHOR_IS_CUSTOMER: 'The change record names the customer as author.',
  CHANGE_CROSSES_STATED_PREFERENCE: 'The changed value falls outside a preference you had set.',
  FIRST_MESSAGE_IS_DECLINE: 'The first customer message in the ordered thread is a decline.',
  MARKETPLACE_ISSUED_FACT: 'The marketplace issued this fact itself.',
  POLICY_LISTS_REASON_AS_INELIGIBLE: 'The published policy names this reason as one it does not refund.',
  RELAY_FAILURE_RULED_OUT: 'The telephony record shows a carrier disposition, not a relay failure.',
  TOS_CLAUSE_ON_RECORD: 'The cited clause is recorded against the captured terms.',
  CONTENT_ARTIFACT_ON_RECORD: 'The violating content is captured as an artifact.',
  SOURCE_CHANNEL_IS_OPPORTUNITY_FACT: 'The lead record marks the source channel as Opportunities.',
  REQUESTED_DATE_ON_RECORD: 'The project record carries a specific requested date.',
  NOT_FLEXIBLE_ON_RECORD: 'The project record shows the customer was not open to other dates.',

  ZIP_PRESENT_IN_SET: 'The project ZIP is inside the service area that was in force at delivery, so this ground does not reach the charge.',
  SERVICE_PRESENT_IN_SET: 'The lead\u2019s service is inside the enabled set that was in force at delivery.',
  NO_COMPARATOR_FEE: 'No earlier charged lead resolves to this customer inside the duplicate interval.',
  NO_PAUSE_RECORDED: 'No pause interval covering the delivery instant is on record.',
  REASON_IS_LISTED: 'The reason for this charge is covered by a named ground, so the discretionary path does not apply.',
  STANDING_PROVEN_AT_SUBMISSION: 'An account-standing snapshot valid at submission shows GOOD standing and no overdue balance.',
  PLAN_IS_PAY_PER_LEAD: 'The plan in force at delivery was pay-per-lead, not an annual subscription.',
  CALL_WITHIN_24H: 'An outbound phone call to the lead number is recorded inside 24 hours of delivery.',
  WINDOW_OPEN: 'The filing window is open at the injected clock.',
  FEE_CHARGED: 'The charge amount is greater than zero.',
  NO_PRIOR_REFUND: 'No unreversed recovery allocation and no automatic refund are recorded against this charge.',
  NO_MARKETPLACE_FLAG: 'The marketplace has issued no Trust & Safety flag on this project.',
  NO_SMART_MATCH_DECLINE: 'The marketplace has recorded no Smart Match decline on this lead.',
  CHANGE_NOT_RECORDED: 'No post-purchase job-field change is on record.',
  NO_DECLINE_MESSAGE: 'The first customer message in the thread is not a decline.',
  NO_SPECIFIC_DATE: 'The project record carries no specific requested date.',
  NO_VIOLATING_CONTENT: 'No content on this project has been identified as violating the terms of use.',

  // failures
  CARRIER_DISPOSITION_NO_ANSWER: 'The call went unanswered. No-answer and voicemail never prove an invalid number.',
  CARRIER_DISPOSITION_VOICEMAIL: 'The call reached voicemail. Voicemail never proves an invalid number.',
  REPLY_TO_ANOTHER_PRO_WITHIN_72H: 'The customer replied to another pro inside the 72-hour window, which defeats this ground.',
  PERSONAL_CONTACT_SHARED_BEFORE_REPLY: 'A pro-authored phone number appears in the thread before any customer reply.',
  SOURCE_CHANNEL_IS_SEARCH: 'This lead came from search, not Opportunities. The ground does not reach search-sourced leads.',
  CUSTOMER_OPEN_TO_OTHER_DATES: 'The project record shows the customer was open to other dates.',
  ACCEPTED_AFTER_DEADLINE: 'Acceptance is after the 4-business-hour deadline from delivery.',
  JOB_FIELDS_DIFFER: 'At least one policy-relevant job field differs between the two charges.',
  DELIVERY_MANUALLY_ACCEPTED: 'You accepted this opportunity by hand, so the paused-leads ground does not reach it.',
  CALL_AFTER_24H: 'The first phone call is later than 24 hours after delivery. An in-app message does not satisfy the gate.',
  WINDOW_ELAPSED: 'The filing window elapsed before this charge was reviewed.',
  FEE_NOT_CHARGED: 'This lead was free, which the published policy names as a denial reason.',

  // unproven
  NO_ARTIFACT_HELD: 'Nothing on file speaks to this predicate.',
  SNAPSHOT_CAPTURED_AFTER_ANCHOR: 'The only snapshot held was captured after the anchor instant, so it cannot prove the earlier state.',
  STREAM_INCOMPLETE_FOR_NEGATIVE: 'This is a negative predicate. It may only pass on a stream that is complete for the predicate, and this stream is not.',
  OWN_THREAD_ONLY: 'Only your own thread is on file. Your empty inbox does not prove the customer replied to nobody.',
  STANDING_NOT_PROVEN_AT_SUBMISSION: 'Account standing is proven at the charge but not at submission, and the gate anchors to submission.',
  COMPARATOR_FIELD_MISSING: 'A policy-relevant field is missing from one of the two charges, so identity cannot be established either way.',
  TAXONOMY_VERSION_MISSING: 'The service taxonomy version for the delivery instant is not on file.',
  NO_POLICY_VERSION_COVERS_ANCHOR: 'No captured policy version covers this ground’s primary anchor.',
  SOURCES_DISAGREE: 'Two first-party sources give different answers and neither supersedes the other.',
  REASON_NOT_IN_PUBLISHED_SET: 'The published set of reasons is non-exhaustive, so an unlisted reason is never an automatic refusal — it goes to a human.',
  MATCH_NOT_CONFIRMED: 'This charge is not yet matched to a lead, so no anchor instant can be established.',
  NOT_APPLICABLE_MARKETPLACE: 'This ground belongs to the other marketplace.',
  NOT_APPLICABLE_NO_SIGNAL: 'Nothing about this charge engages this ground.',
  NOT_APPLICABLE_NO_TT_NUMBER: 'This service is excluded from Thumbtack Numbers, so the lead carries no marketplace number.',
};

export function explain(code: string): string {
  return EXPLANATION_TEXT[code] ?? code;
}

// ---------------------------------------------------------------------------
// PURE FORMATTERS
// ---------------------------------------------------------------------------

export function formatMoney(m: Money): string {
  const sign = m.amount_minor < 0 ? '-' : '';
  const abs = Math.abs(m.amount_minor);
  const whole = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2, '0');
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}$${grouped}.${cents}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Renders an engine instant. Deterministic, UTC, no locale, no ambient clock. */
export function formatInstant(iso: Instant | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const day = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${day} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} ${hh}:${mm}Z`;
}

export function formatDateOnly(iso: Instant | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${String(d.getUTCDate()).padStart(2, '0')} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/**
 * Elapsed time between two ENGINE-SUPPLIED instants. `from` is always the run's injected
 * clock_at — never an ambient wall clock — so the demo cannot silently expire.
 */
export function formatDelta(fromIso: Instant, toIso: Instant): string {
  const from = new Date(fromIso).getTime();
  const to = new Date(toIso).getTime();
  if (Number.isNaN(from) || Number.isNaN(to)) return '—';
  const ms = Math.abs(to - from);
  const mins = Math.floor(ms / 60000);
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const minutes = mins % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function isBefore(a: Instant, b: Instant): boolean {
  return new Date(a).getTime() < new Date(b).getTime();
}

export type PillTone = 'supported' | 'failed' | 'unproven' | 'conflict' | 'neutral' | 'info';

/** Maps an engine result to a display tone. Presentation only. */
export function toneForGround(result: GroundResult): PillTone {
  if (result === 'SUPPORTED') return 'supported';
  if (result === 'FAILED') return 'failed';
  if (result === 'UNPROVEN') return 'unproven';
  if (result === 'CONFLICT') return 'conflict';
  return 'neutral';
}

export function toneForPredicate(result: PredicateResult): PillTone {
  if (result === 'PASS') return 'supported';
  if (result === 'FAIL') return 'failed';
  if (result === 'UNPROVEN') return 'unproven';
  if (result === 'CONFLICT') return 'conflict';
  return 'neutral';
}

export function toneForPrerequisite(result: PrerequisiteResult): PillTone {
  if (result === 'PASS') return 'supported';
  if (result === 'FAIL') return 'failed';
  if (result === 'UNPROVEN') return 'unproven';
  return 'neutral';
}

export function toneForFilingWindow(state: FilingWindowState): PillTone {
  if (state === 'OPEN') return 'supported';
  if (state === 'EXPIRED') return 'failed';
  if (state === 'UNPROVEN') return 'unproven';
  return 'neutral';
}

export function toneForMatch(state: MatchState): PillTone {
  if (state === 'CONFIRMED') return 'supported';
  if (state === 'PROPOSED') return 'unproven';
  return 'failed';
}

export function toneForPolicyState(state: PolicyState): PillTone {
  if (state === 'CURRENT') return 'supported';
  if (state === 'CONFLICT') return 'conflict';
  if (state === 'STALE') return 'unproven';
  return 'unproven';
}

export function toneForCoverage(status: CoverageStatus): PillTone {
  if (status === 'COMPLETE') return 'supported';
  if (status === 'PARTIAL') return 'unproven';
  if (status === 'GAP') return 'failed';
  return 'neutral';
}
