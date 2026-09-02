/**
 * LEADPROOF — THE EVALUATOR ORCHESTRATOR (CONTRACT.md §4)
 *
 * OWNER: Agent 1 (contracts / integration) ONLY.
 *
 * This file implements the frozen `Evaluate` signature and NOTHING ELSE. It is:
 *   - PURE. No I/O, no DB, no Date.now(). `clock` is the injected instant.
 *   - DUMB about policy. Every marketplace rule lives behind `MarketplaceRuleSet`, so Agents 3
 *     (Thumbtack) and 4 (Angi) plug in WITHOUT editing this file.
 *   - THE ONLY caller of `rollupGroundResult` and `computeSubmissionReady`. It never computes a
 *     GroundResult itself and never re-derives predicate logic (CONTRACT.md §4a, §4c).
 *
 * WIRING NOTE FOR AGENTS 3 AND 4: export your rule set and call
 * `registerMarketplaceRuleSet(YOUR_RULE_SET)` at module load in `src/policy/<marketplace>/index.ts`,
 * then tell Agent 1 to add the one-line side-effect import to the composition root. Until you land,
 * `EMPTY_RULESET` keeps this module compiling, running and green.
 */

import {
  GROUND_PRIMARY_ANCHOR,
  GROUND_RESOLUTION_PATH,
  REFUSAL_GROUNDS,
} from '@/contracts/enums';
import type {
  ActionCode,
  AnchorKind,
  GroundCode,
  Marketplace,
  PredicateCode,
  TransactionKind,
} from '@/contracts/enums';
import type {
  Evaluate,
  EvaluationInput,
  EvaluationRun,
  FilingWindowAssessment,
  GroundEvaluation,
  GroundEvaluationDraft,
  Instant,
  MarketplaceRuleRegistry,
  MarketplaceRuleSet,
  PrerequisiteEvaluation,
  RecommendedAction,
} from '@/contracts/evaluation';
import { computeSubmissionReady, rollupGroundResult } from '@/contracts/rollup';
import { addHours, isAfter, isBeforeOrEqual } from './clock';

export const ENGINE_VERSION = 'LEADPROOF_ENGINE_1_0_0';

/**
 * The refusal grounds are policy facts published by both marketplaces, not a marketplace-specific
 * pack, so the orchestrator owns their version identity.
 */
export const REFUSAL_POLICY_VERSION_ID = '00000000-0000-4000-8000-0000000000f1';
export const REFUSAL_POLICY_VERSION_CODE = 'REFUSAL_BASELINE_V1';

/** CONTRACT.md §3d — a reply at or before +72h defeats the Numbers auto-refund. */
export const TT_AUTO_REFUND_WINDOW_HOURS = 72;

// ---------------------------------------------------------------------------
// FALLBACK RULE SETS — so this module compiles, runs and is testable BEFORE agents 3/4 land.
// ---------------------------------------------------------------------------

/**
 * A rule set that knows no policy. It asserts nothing: no gates, no grounds, and a filing window
 * of UNPROVEN (we cannot prove a window we have no policy for). It is NOT a permissive default —
 * with it, `submission_ready` can never be true.
 */
export function emptyRuleSet(marketplace: Marketplace): MarketplaceRuleSet {
  return {
    marketplace,
    prerequisites: (): readonly PrerequisiteEvaluation[] => [],
    grounds: (): readonly GroundEvaluationDraft[] => [],
    filingWindow: (): FilingWindowAssessment => ({
      state: 'UNPROVEN',
      deadline_at: null,
      days_late: null,
    }),
  };
}

export const EMPTY_RULESET: Readonly<Record<Marketplace, MarketplaceRuleSet>> = {
  ANGI: emptyRuleSet('ANGI'),
  THUMBTACK: emptyRuleSet('THUMBTACK'),
};

// ---------------------------------------------------------------------------
// REGISTRY
// ---------------------------------------------------------------------------

const defaultRegistry: { [M in Marketplace]?: MarketplaceRuleSet } = {};

/** Agents 3 and 4 call this at module load. Idempotent; a later call replaces an earlier one. */
export function registerMarketplaceRuleSet(ruleSet: MarketplaceRuleSet): void {
  defaultRegistry[ruleSet.marketplace] = ruleSet;
}

export function hasRuleSet(marketplace: Marketplace): boolean {
  return defaultRegistry[marketplace] !== undefined;
}

/**
 * The rule set actually registered for a marketplace, or undefined when none has landed yet.
 * Used by the `ruleset-coverage` suite to hold Agents 3 and 4 to the grounds() obligation the
 * moment they register — it fails closed, not open.
 */
export function getRegisteredRuleSet(marketplace: Marketplace): MarketplaceRuleSet | undefined {
  return defaultRegistry[marketplace];
}

export function registeredMarketplaces(): readonly Marketplace[] {
  return (Object.keys(defaultRegistry) as Marketplace[]).filter((m) => hasRuleSet(m)).sort();
}

/** Test-only escape hatch so a suite can restore a pristine registry. */
export function clearMarketplaceRuleSets(): void {
  for (const key of Object.keys(defaultRegistry) as Marketplace[]) {
    delete defaultRegistry[key];
  }
}

export function resolveRuleSet(
  registry: MarketplaceRuleRegistry,
  marketplace: Marketplace,
): MarketplaceRuleSet {
  return registry[marketplace] ?? EMPTY_RULESET[marketplace];
}

// ---------------------------------------------------------------------------
// ANCHORS
// ---------------------------------------------------------------------------

function firstTransactionAt(input: EvaluationInput, kind: TransactionKind): Instant | null {
  let earliest: Instant | null = null;
  for (const t of input.transactions) {
    if (t.transaction_kind !== kind) continue;
    if (earliest === null || isAfter(earliest, t.occurred_at)) earliest = t.occurred_at;
  }
  return earliest;
}

/** Resolves a frozen anchor name (CONTRACT.md §2) against the input. Never invents a time field. */
export function anchorInstant(input: EvaluationInput, kind: AnchorKind): Instant | null {
  switch (kind) {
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
      return firstTransactionAt(input, 'REFUND_CREDIT');
    case 'CASHOUT_REQUESTED_AT':
      return firstTransactionAt(input, 'CASHOUT');
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// REFUSAL GROUNDS — appended to EVERY evaluation so the refusal is always visible (§4a)
// ---------------------------------------------------------------------------

/**
 * CONTRACT.md §4a: the refusal grounds carry the single predicate REASON_EXPLICITLY_INELIGIBLE
 * (always PASS — it is a policy fact issued by the marketplace) and
 * policy_basis = EXPLICITLY_INELIGIBLE, so rule 1 always yields FAILED. They are evaluated on
 * EVERY fee, whatever the marketplace: naming the refusal is the product's whole point.
 */
export function refusalGroundDrafts(input: EvaluationInput): readonly GroundEvaluationDraft[] {
  return REFUSAL_GROUNDS.map((code): GroundEvaluationDraft => {
    const anchorKind = GROUND_PRIMARY_ANCHOR[code];
    return {
      ground_code: code,
      resolution_path: GROUND_RESOLUTION_PATH[code],
      policy_basis: 'EXPLICITLY_INELIGIBLE',
      policy_version_id: REFUSAL_POLICY_VERSION_ID,
      policy_version_code: REFUSAL_POLICY_VERSION_CODE,
      policy_state: 'CURRENT',
      predicates: [
        {
          predicate_code: 'REASON_EXPLICITLY_INELIGIBLE',
          result: 'PASS',
          mandatory: true,
          disjunction_group: null,
          is_applicability_predicate: false,
          anchor_kind: anchorKind,
          anchor_at: anchorInstant(input, anchorKind),
          explanation_code: 'REASON_LISTED_AS_INELIGIBLE_BY_MARKETPLACE',
          evidence: [],
        },
      ],
      missing_predicate_codes: [],
      refusal_explanation_code: `REFUSAL_${code}`,
    };
  });
}

// ---------------------------------------------------------------------------
// AUTOMATIC LANE
// ---------------------------------------------------------------------------

/**
 * The instant an AUTOMATIC-lane ground stops being "still pending" and becomes reconcilable.
 * Only TT_NUMBERS_UNRESPONSIVE has a stated window (72h from the customer's request,
 * CONTRACT.md §2/§3d). The other automatic grounds refund on a marketplace determination with no
 * published delay, so they have no window.
 */
export function automaticWindowDeadline(input: EvaluationInput, ground: GroundCode): Instant | null {
  if (ground !== 'TT_NUMBERS_UNRESPONSIVE') return null;
  const requestedAt = anchorInstant(input, 'CUSTOMER_REQUEST_SUBMITTED_AT');
  return requestedAt === null ? null : addHours(requestedAt, TT_AUTO_REFUND_WINDOW_HOURS);
}

/** An unreversed credit already posted against this fee. */
export function hasMatchedAutoRefundCredit(input: EvaluationInput): boolean {
  const reversed = new Set<string>();
  for (const t of input.transactions) {
    if (t.reverses_transaction_id !== null) reversed.add(t.reverses_transaction_id);
  }
  return input.transactions.some(
    (t) =>
      (t.transaction_kind === 'REFUND_CREDIT' || t.transaction_kind === 'COURTESY_CREDIT') &&
      t.direction === 'CREDIT' &&
      !reversed.has(t.financial_transaction_id),
  );
}

// ---------------------------------------------------------------------------
// RECOMMENDED ACTIONS — plural, ranked (CONTRACT.md §4c)
// ---------------------------------------------------------------------------

/**
 * Lower rank sorts first. The automatic lane OUTRANKS a supported manual ground but never
 * suppresses it (CONTRACT.md §4c).
 */
export const ACTION_RANK: Readonly<Record<ActionCode, number>> = {
  WAIT_AUTO_REFUND: 10,
  RECONCILE_EXPECTED_AUTO_REFUND: 20,
  ROUTE_TO_T_AND_S: 30,
  STAGE_SUBMISSION: 40,
  MANUAL_REVIEW: 50,
  COLLECT_EVIDENCE: 60,
  REQUEST_CASHOUT: 70,
  NO_PREVENTABLE_ACTION: 80,
};

interface DraftAction {
  readonly action_code: ActionCode;
  readonly ground_code: GroundCode | null;
  readonly blocked_by_predicate_codes: readonly PredicateCode[];
  readonly due_at: Instant | null;
}

/** Predicate codes a human must go and prove for this ground to move. Sorted, deduped. */
function blockedPredicateCodes(ground: GroundEvaluation): readonly PredicateCode[] {
  const codes = new Set<PredicateCode>(ground.missing_predicate_codes);
  for (const p of ground.predicates) {
    if (!p.mandatory) continue;
    if (p.result === 'UNPROVEN' || p.result === 'CONFLICT') codes.add(p.predicate_code);
  }
  return [...codes].sort();
}

function needsManualReview(ground: GroundEvaluation): boolean {
  return (
    ground.policy_state === 'CONFLICT' ||
    ground.policy_state === 'UNSUPPORTED' ||
    ground.policy_state === 'STALE' ||
    ground.policy_basis === 'UNLISTED_DISCRETIONARY' ||
    ground.policy_basis === 'POLICY_CONFLICT' ||
    ground.result === 'CONFLICT'
  );
}

function deriveActions(
  input: EvaluationInput,
  clock: Instant,
  grounds: readonly GroundEvaluation[],
  prerequisites: readonly PrerequisiteEvaluation[],
  submissionReadyGround: GroundCode | null,
): readonly RecommendedAction[] {
  const drafts: DraftAction[] = [];
  const automaticLaneGrounds = new Set<GroundCode>();

  // CONTRACT.md §4a — a NOT_APPLICABLE ground produces NO action at all. Not MANUAL_REVIEW, not
  // COLLECT_EVIDENCE: silence is the correct output for a ground that does not apply to this fee.
  // Without this, ANGI_UNLISTED_EXCEPTION (policy_basis = UNLISTED_DISCRETIONARY) would still be
  // caught by needsManualReview() and nag on every Angi fee even once it is inapplicable.
  const actionable = grounds.filter((g) => g.result !== 'NOT_APPLICABLE');

  // --- automatic lane: WAIT_AUTO_REFUND while the window is open, then RECONCILE. ------------
  const creditMatched = hasMatchedAutoRefundCredit(input);
  for (const g of actionable) {
    if (g.resolution_path !== 'AUTOMATIC') continue;
    if (g.result === 'FAILED') continue;
    const deadline = automaticWindowDeadline(input, g.ground_code);
    if (deadline !== null && isBeforeOrEqual(clock, deadline)) {
      drafts.push({
        action_code: 'WAIT_AUTO_REFUND',
        ground_code: g.ground_code,
        blocked_by_predicate_codes: [],
        due_at: deadline,
      });
      automaticLaneGrounds.add(g.ground_code);
      continue;
    }
    if (creditMatched) continue;
    // Window passed with no matched credit, or an automatic ground already SUPPORTED that should
    // have produced a credit outright.
    if (deadline !== null || g.result === 'SUPPORTED') {
      drafts.push({
        action_code: 'RECONCILE_EXPECTED_AUTO_REFUND',
        ground_code: g.ground_code,
        blocked_by_predicate_codes: [],
        due_at: deadline,
      });
      automaticLaneGrounds.add(g.ground_code);
    }
  }

  // --- trust & safety: a report is the only honest move; Leadproof never asserts the refund. --
  for (const g of actionable) {
    if (g.ground_code !== 'TT_TOS_VIOLATION') continue;
    if (g.result !== 'SUPPORTED' && g.result !== 'CONFLICT') continue;
    drafts.push({
      action_code: 'ROUTE_TO_T_AND_S',
      ground_code: g.ground_code,
      blocked_by_predicate_codes: [],
      due_at: null,
    });
  }

  // --- staging: ONLY when the formula in rollup.ts said so. ----------------------------------
  if (submissionReadyGround !== null) {
    drafts.push({
      action_code: 'STAGE_SUBMISSION',
      ground_code: submissionReadyGround,
      blocked_by_predicate_codes: [],
      due_at: null,
    });
  }

  // --- manual review: conflict, unlisted discretionary, stale or unsupported policy. ---------
  for (const g of actionable) {
    if (!needsManualReview(g)) continue;
    drafts.push({
      action_code: 'MANUAL_REVIEW',
      ground_code: g.ground_code,
      blocked_by_predicate_codes: blockedPredicateCodes(g),
      due_at: null,
    });
  }

  // --- collect evidence: name the predicates that are actually blocking. ---------------------
  for (const g of actionable) {
    if (g.result !== 'UNPROVEN') continue;
    if (needsManualReview(g)) continue; // already surfaced as MANUAL_REVIEW; policy, not evidence
    if (automaticLaneGrounds.has(g.ground_code)) continue; // waiting out the window IS the action
    const blocked = blockedPredicateCodes(g);
    if (blocked.length === 0) continue;
    drafts.push({
      action_code: 'COLLECT_EVIDENCE',
      ground_code: g.ground_code,
      blocked_by_predicate_codes: blocked,
      due_at: null,
    });
  }

  // --- collect evidence for an UNPROVEN gate (CONTRACT.md §4a). ------------------------------
  // The gate names live in prerequisites[]; RecommendedAction has no gate column, so this is one
  // ground-less action pointing the operator at the unproven gates.
  if (prerequisites.some((p) => p.result === 'UNPROVEN')) {
    drafts.push({
      action_code: 'COLLECT_EVIDENCE',
      ground_code: null,
      blocked_by_predicate_codes: [],
      due_at: null,
    });
  }

  return rankActions(drafts);
}

function actionSortKey(a: DraftAction): string {
  return [
    String(ACTION_RANK[a.action_code]).padStart(3, '0'),
    a.ground_code ?? '',
    a.blocked_by_predicate_codes.join('|'),
  ].join(' ');
}

/** Deterministic: dedupe on identity, sort by (rank, ground_code, blocked codes), then number. */
function rankActions(drafts: readonly DraftAction[]): readonly RecommendedAction[] {
  const unique = new Map<string, DraftAction>();
  for (const d of drafts) {
    const key = actionSortKey(d);
    if (!unique.has(key)) unique.set(key, d);
  }
  return [...unique.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, d], index): RecommendedAction => ({
      action_code: d.action_code,
      priority: index + 1,
      ground_code: d.ground_code,
      blocked_by_predicate_codes: d.blocked_by_predicate_codes,
      due_at: d.due_at,
    }));
}

// ---------------------------------------------------------------------------
// DETERMINISTIC OUTPUT HASH — pure, no node:crypto, identical in node and the browser
// ---------------------------------------------------------------------------

/** JSON with every object key sorted, so two structurally equal runs hash identically. */
export function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'null';
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return 'null';
}

const DIGEST_SEEDS: readonly number[] = [
  0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35, 0x27d4eb2f, 0x165667b1, 0xd3a2646c,
];

function fnv1a32(input: string, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h = Math.imul(h ^ (code & 0xff), 0x01000193) >>> 0;
    h = Math.imul(h ^ (code >>> 8), 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * 64 hex characters, deterministic, dependency-free. NOT cryptographic — it exists to answer
 * "did this evaluation change?", never to prove authenticity. Artifact authenticity uses the real
 * sha256 recorded on artifact.sha256.
 */
export function deterministicDigest(input: string): string {
  return DIGEST_SEEDS.map((s) => fnv1a32(input, s).toString(16).padStart(8, '0')).join('');
}

// ---------------------------------------------------------------------------
// THE ORCHESTRATOR
// ---------------------------------------------------------------------------

function sortedUnique(values: readonly string[]): readonly string[] {
  return [...new Set(values)].sort();
}

export function evaluateWith(
  registry: MarketplaceRuleRegistry,
  input: EvaluationInput,
  clock: Instant,
): EvaluationRun {
  const ruleSet = resolveRuleSet(registry, input.account.marketplace);

  // 1. Marketplace contributions. Pure calls; the orchestrator adds no policy of its own.
  const prerequisites: readonly PrerequisiteEvaluation[] = [...ruleSet.prerequisites(input, clock)];
  const filingWindow = ruleSet.filingWindow(input, clock);

  // 2. Grounds: the marketplace's own, then the refusals — ALWAYS, on every fee.
  const drafts: GroundEvaluationDraft[] = [...ruleSet.grounds(input, clock)];
  const emitted = new Set<GroundCode>(drafts.map((d) => d.ground_code));
  for (const refusal of refusalGroundDrafts(input)) {
    if (!emitted.has(refusal.ground_code)) drafts.push(refusal);
  }

  // 3. Roll-up. rollupGroundResult is the ONLY thing in the codebase that may produce a
  //    GroundResult (CONTRACT.md §4a). The orchestrator never decides one.
  const grounds: readonly GroundEvaluation[] = drafts.map((d): GroundEvaluation => ({
    ...d,
    result: rollupGroundResult({
      policy_basis: d.policy_basis,
      policy_state: d.policy_state,
      predicates: d.predicates,
    }),
  }));

  // 4. submission_ready is a formula over ground.result — never re-derived here (§4c).
  const submission = computeSubmissionReady(
    grounds,
    prerequisites,
    filingWindow.state,
    input.match_state,
  );

  const recommendedActions = deriveActions(
    input,
    clock,
    grounds,
    prerequisites,
    submission.ground_code,
  );

  const policyVersionIds = sortedUnique(grounds.map((g) => g.policy_version_id));
  const policyVersionCodes = sortedUnique(grounds.map((g) => g.policy_version_code));

  const body = {
    tenant_id: input.tenant_id,
    claim_case_id: input.claim_case_id,
    lead_fee_id: input.fee.lead_fee_id,
    engine_version: ENGINE_VERSION,
    clock_at: clock,
    filing_window_state: filingWindow.state,
    filing_window_deadline_at: filingWindow.deadline_at,
    filing_window_days_late: filingWindow.days_late,
    match_state: input.match_state,
    prerequisites,
    grounds,
    recommended_actions: recommendedActions,
    submission_ready: submission.ready,
    submission_ready_ground_code: submission.ground_code,
    policy_version_ids: policyVersionIds,
    policy_version_codes: policyVersionCodes,
  };

  const outputHash = deterministicDigest(canonicalJson(body));

  return {
    run_id: `run-${outputHash.slice(0, 32)}`,
    tenant_id: input.tenant_id,
    claim_case_id: input.claim_case_id,
    lead_fee_id: input.fee.lead_fee_id,
    engine_version: ENGINE_VERSION,
    evaluated_at: clock,
    clock_at: clock,
    filing_window_state: filingWindow.state,
    filing_window_deadline_at: filingWindow.deadline_at,
    filing_window_days_late: filingWindow.days_late,
    match_state: input.match_state,
    prerequisites,
    grounds,
    recommended_actions: recommendedActions,
    prevention: null,
    submission_ready: submission.ready,
    submission_ready_ground_code: submission.ground_code,
    policy_version_ids: policyVersionIds,
    policy_version_codes: policyVersionCodes,
    supersedes_run_id: null,
    output_hash: outputHash,
    simulated: true,
  };
}

/** Binds a registry to the frozen `Evaluate` signature. Use this in tests and fixtures. */
export function createEvaluator(registry: MarketplaceRuleRegistry): Evaluate {
  return (input: EvaluationInput, clock: Instant): EvaluationRun =>
    evaluateWith(registry, input, clock);
}

/**
 * THE public evaluator the app calls, bound to the process-wide registry. `policy-golden` drives
 * fixtures through THIS function so the tested path is the shipped path (CONTRACT.md §6).
 */
export const evaluate: Evaluate = (input: EvaluationInput, clock: Instant): EvaluationRun =>
  evaluateWith(defaultRegistry, input, clock);
