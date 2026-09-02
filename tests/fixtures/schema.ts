/**
 * LEADPROOF — THE EXECUTABLE GOLDEN-FIXTURE TYPE (CONTRACT.md §6)
 *
 * OWNER: Agent 1 (contracts / integration) ONLY.
 *
 * CONTRACT.md §6: "Every fixture asserts the COMPLETE output vector." A fixture that asserts one
 * label is worthless — it passes while the rest of the run is wrong. So `ExpectedOutputVector`
 * below is exhaustive and `diffOutputVector` checks it BIDIRECTIONALLY: an unexpected ground, an
 * unexpected predicate or an unexpected recommended action is a failure exactly like a missing one.
 *
 * This module deliberately imports NO test runner. It is a pure oracle, so `policy-golden`,
 * `state-projection`, `persistence-roundtrip` and the e2e suite can all share one comparator and
 * cannot drift from each other.
 */

import type {
  ActionCode,
  FilingWindowState,
  GroundCode,
  GroundResult,
  MatchState,
  PredicateCode,
  PredicateResult,
  PrerequisiteGate,
  PrerequisiteResult,
  WorkflowState,
} from '@/contracts/enums';
import type {
  EvaluationInput,
  EvaluationRun,
  Instant,
  RecoveryTotals,
} from '@/contracts/evaluation';

/** One recommended action, in rank order. `priority` is positional and never asserted directly. */
export interface ExpectedAction {
  readonly action_code: ActionCode;
  readonly ground_code: GroundCode | null;
  /** Asserted only when present — omit to ignore. */
  readonly blocked_by_predicate_codes?: readonly PredicateCode[] | undefined;
  /** Asserted only when present — omit to ignore. */
  readonly due_at?: Instant | null | undefined;
}

/**
 * THE COMPLETE OUTPUT VECTOR. Everything here is asserted; nothing is sampled.
 *
 * `prerequisite_results`, `ground_results` and `predicate_results` are checked in BOTH directions:
 * every key present in the run must be expected, and every expected key must be present.
 * `missing_predicate_codes` defaults to `[]` for a ground with no entry — absence is an assertion
 * of emptiness, not a licence to skip.
 */
export interface ExpectedOutputVector {
  readonly filing_window_state: FilingWindowState;
  readonly filing_window_deadline_at?: Instant | null | undefined;
  readonly filing_window_days_late?: number | null | undefined;

  readonly match_state: MatchState;

  /** gate_code -> result. Exhaustive. */
  readonly prerequisite_results: Readonly<Partial<Record<PrerequisiteGate, PrerequisiteResult>>>;

  /** ground_code -> result. Exhaustive, including the five refusal grounds. */
  readonly ground_results: Readonly<Partial<Record<GroundCode, GroundResult>>>;

  /** ground_code -> predicate_code -> result. Exhaustive per ground. */
  readonly predicate_results: Readonly<
    Partial<Record<GroundCode, Readonly<Partial<Record<PredicateCode, PredicateResult>>>>>
  >;

  /** ground_code -> the codes the engine says it could not find. Absent means []. */
  readonly missing_predicate_codes: Readonly<Partial<Record<GroundCode, readonly PredicateCode[]>>>;

  /** In rank order. Exact list — an extra action is a failure. */
  readonly recommended_actions: readonly ExpectedAction[];

  readonly submission_ready: boolean;
  readonly submission_ready_ground_code?: GroundCode | null | undefined;

  /** Sorted set of the distinct policy versions cited by the grounds. */
  readonly policy_version_codes: readonly string[];

  /** Asserted only for fixtures where money moved (CONTRACT.md §5 P0-4). */
  readonly recovery_totals?: RecoveryTotals | undefined;

  /** Lives on claim_case, not on the run; asserted only when the fixture projects it. */
  readonly workflow_state?: WorkflowState | undefined;
}

/**
 * A golden fixture is executable: `input` + `clock_at` go into the SAME public evaluator the app
 * calls, and the whole result is compared to `expect` (CONTRACT.md §6).
 */
export interface GoldenFixture {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly input: EvaluationInput;
  /** The injected clock. Every fixture date is relative to SEED_ANCHOR so demo data never expires. */
  readonly clock_at: Instant;
  readonly expect: ExpectedOutputVector;
}

/** What the fixture runner observed. Only `run` comes from the evaluator; the rest are projections. */
export interface ObservedProjection {
  readonly run: EvaluationRun;
  readonly workflow_state?: WorkflowState | undefined;
  readonly recovery_totals?: RecoveryTotals | undefined;
}

// ---------------------------------------------------------------------------
// THE COMPARATOR
// ---------------------------------------------------------------------------

function sortedCopy(values: readonly string[]): string[] {
  return [...values].sort();
}

function sameStringSet(a: readonly string[], b: readonly string[]): boolean {
  const left = sortedCopy(a);
  const right = sortedCopy(b);
  return left.length === right.length && left.every((v, i) => v === right[i]);
}

function compareKeySets(
  label: string,
  actual: readonly string[],
  expected: readonly string[],
  out: string[],
): void {
  const actualSet = new Set(actual);
  const expectedSet = new Set(expected);
  for (const key of sortedCopy(actual)) {
    if (!expectedSet.has(key)) out.push(`${label}: UNEXPECTED key "${key}" present in the run`);
  }
  for (const key of sortedCopy(expected)) {
    if (!actualSet.has(key)) out.push(`${label}: MISSING key "${key}" — expected but not in the run`);
  }
}

/**
 * Returns a list of human-readable mismatches. Empty means the run matches the complete vector.
 * Never throws on a shape difference — it reports every difference so one run shows every seam.
 */
export function diffOutputVector(
  observed: ObservedProjection,
  expected: ExpectedOutputVector,
): string[] {
  const out: string[] = [];
  const run = observed.run;

  // --- non-negotiables that every run must satisfy, asserted on every fixture ---------------
  if (run.simulated !== true) out.push('simulated: expected true on every payload (CONTRACT 0.2)');
  if (run.clock_at !== run.evaluated_at) {
    out.push(`clock_at/evaluated_at: expected the injected clock on both, got "${run.clock_at}" / "${run.evaluated_at}"`);
  }
  if (!/^[0-9a-f]{64}$/.test(run.output_hash)) {
    out.push(`output_hash: expected 64 hex chars, got "${run.output_hash}"`);
  }

  // --- filing window -------------------------------------------------------------------------
  if (run.filing_window_state !== expected.filing_window_state) {
    out.push(`filing_window_state: expected ${expected.filing_window_state}, got ${run.filing_window_state}`);
  }
  if (expected.filing_window_deadline_at !== undefined
    && run.filing_window_deadline_at !== expected.filing_window_deadline_at) {
    out.push(`filing_window_deadline_at: expected ${String(expected.filing_window_deadline_at)}, got ${String(run.filing_window_deadline_at)}`);
  }
  if (expected.filing_window_days_late !== undefined
    && run.filing_window_days_late !== expected.filing_window_days_late) {
    out.push(`filing_window_days_late: expected ${String(expected.filing_window_days_late)}, got ${String(run.filing_window_days_late)}`);
  }

  // --- match state ---------------------------------------------------------------------------
  if (run.match_state !== expected.match_state) {
    out.push(`match_state: expected ${expected.match_state}, got ${run.match_state}`);
  }

  // --- prerequisites (exhaustive) ------------------------------------------------------------
  const actualGates = new Map<PrerequisiteGate, PrerequisiteResult>();
  for (const p of run.prerequisites) {
    if (actualGates.has(p.gate_code)) {
      out.push(`prerequisite_results: gate ${p.gate_code} appears more than once in the run`);
    }
    actualGates.set(p.gate_code, p.result);
  }
  compareKeySets(
    'prerequisite_results',
    [...actualGates.keys()],
    Object.keys(expected.prerequisite_results),
    out,
  );
  for (const [gate, want] of Object.entries(expected.prerequisite_results)) {
    const got = actualGates.get(gate as PrerequisiteGate);
    if (got !== undefined && got !== want) {
      out.push(`prerequisite_results.${gate}: expected ${String(want)}, got ${got}`);
    }
  }

  // --- grounds (exhaustive) ------------------------------------------------------------------
  const actualGrounds = new Map<GroundCode, GroundResult>();
  for (const g of run.grounds) {
    if (actualGrounds.has(g.ground_code)) {
      out.push(`ground_results: ground ${g.ground_code} appears more than once in the run`);
    }
    actualGrounds.set(g.ground_code, g.result);
  }
  compareKeySets('ground_results', [...actualGrounds.keys()], Object.keys(expected.ground_results), out);
  for (const [ground, want] of Object.entries(expected.ground_results)) {
    const got = actualGrounds.get(ground as GroundCode);
    if (got !== undefined && got !== want) {
      out.push(`ground_results.${ground}: expected ${String(want)}, got ${got}`);
    }
  }

  // --- predicates, per ground (exhaustive both ways) ----------------------------------------
  compareKeySets(
    'predicate_results (ground keys)',
    run.grounds.map((g) => g.ground_code),
    Object.keys(expected.predicate_results),
    out,
  );
  for (const g of run.grounds) {
    const wantMap = expected.predicate_results[g.ground_code];
    if (wantMap === undefined) continue;
    const actualPredicates = new Map<PredicateCode, PredicateResult>();
    for (const p of g.predicates) actualPredicates.set(p.predicate_code, p.result);
    compareKeySets(
      `predicate_results.${g.ground_code}`,
      [...actualPredicates.keys()],
      Object.keys(wantMap),
      out,
    );
    for (const [code, want] of Object.entries(wantMap)) {
      const got = actualPredicates.get(code as PredicateCode);
      if (got !== undefined && got !== want) {
        out.push(`predicate_results.${g.ground_code}.${code}: expected ${String(want)}, got ${got}`);
      }
    }
  }

  // --- missing predicate codes (absent means []) --------------------------------------------
  for (const g of run.grounds) {
    const want = expected.missing_predicate_codes[g.ground_code] ?? [];
    if (!sameStringSet(g.missing_predicate_codes, want)) {
      out.push(
        `missing_predicate_codes.${g.ground_code}: expected [${sortedCopy(want).join(', ')}], got [${sortedCopy(g.missing_predicate_codes).join(', ')}]`,
      );
    }
  }
  for (const ground of Object.keys(expected.missing_predicate_codes)) {
    if (!actualGrounds.has(ground as GroundCode)) {
      out.push(`missing_predicate_codes: ground "${ground}" is expected but absent from the run`);
    }
  }

  // --- recommended actions, in rank order, exact list ----------------------------------------
  const actions = run.recommended_actions;
  if (actions.length !== expected.recommended_actions.length) {
    const gotList = actions.map((a) => `${a.action_code}(${a.ground_code ?? '-'})`).join(', ');
    const wantList = expected.recommended_actions.map((a) => `${a.action_code}(${a.ground_code ?? '-'})`).join(', ');
    out.push(`recommended_actions: expected ${expected.recommended_actions.length} [${wantList}], got ${actions.length} [${gotList}]`);
  }
  const pairs = Math.min(actions.length, expected.recommended_actions.length);
  for (let i = 0; i < pairs; i += 1) {
    const got = actions[i]!;
    const want = expected.recommended_actions[i]!;
    if (got.action_code !== want.action_code) {
      out.push(`recommended_actions[${i}].action_code: expected ${want.action_code}, got ${got.action_code}`);
    }
    if (got.ground_code !== want.ground_code) {
      out.push(`recommended_actions[${i}].ground_code: expected ${String(want.ground_code)}, got ${String(got.ground_code)}`);
    }
    if (want.blocked_by_predicate_codes !== undefined
      && !sameStringSet(got.blocked_by_predicate_codes, want.blocked_by_predicate_codes)) {
      out.push(
        `recommended_actions[${i}].blocked_by_predicate_codes: expected [${sortedCopy(want.blocked_by_predicate_codes).join(', ')}], got [${sortedCopy(got.blocked_by_predicate_codes).join(', ')}]`,
      );
    }
    if (want.due_at !== undefined && got.due_at !== want.due_at) {
      out.push(`recommended_actions[${i}].due_at: expected ${String(want.due_at)}, got ${String(got.due_at)}`);
    }
    if (got.priority !== i + 1) {
      out.push(`recommended_actions[${i}].priority: expected ${i + 1} (positional rank), got ${got.priority}`);
    }
  }

  // --- submission_ready ----------------------------------------------------------------------
  if (run.submission_ready !== expected.submission_ready) {
    out.push(`submission_ready: expected ${String(expected.submission_ready)}, got ${String(run.submission_ready)}`);
  }
  if (expected.submission_ready_ground_code !== undefined
    && run.submission_ready_ground_code !== expected.submission_ready_ground_code) {
    out.push(`submission_ready_ground_code: expected ${String(expected.submission_ready_ground_code)}, got ${String(run.submission_ready_ground_code)}`);
  }
  // The §4c invariant, re-asserted on EVERY fixture: only a SUPPORTED ground may stage.
  if (run.submission_ready) {
    const staged = run.grounds.find((g) => g.ground_code === run.submission_ready_ground_code);
    if (staged === undefined) {
      out.push('submission_ready: true but submission_ready_ground_code names no ground in the run');
    } else if (staged.result !== 'SUPPORTED') {
      out.push(`submission_ready: true on a ${staged.result} ground (${staged.ground_code}) — CONTRACT 4c violation`);
    }
  }

  // --- policy versions -----------------------------------------------------------------------
  if (!sameStringSet(run.policy_version_codes, expected.policy_version_codes)) {
    out.push(
      `policy_version_codes: expected [${sortedCopy(expected.policy_version_codes).join(', ')}], got [${sortedCopy(run.policy_version_codes).join(', ')}]`,
    );
  }

  // --- projections (only when the fixture declares them) -------------------------------------
  if (expected.workflow_state !== undefined && observed.workflow_state !== expected.workflow_state) {
    out.push(`workflow_state: expected ${expected.workflow_state}, got ${String(observed.workflow_state)}`);
  }
  if (expected.recovery_totals !== undefined) {
    const got = observed.recovery_totals;
    const want = expected.recovery_totals;
    if (got === undefined) {
      out.push('recovery_totals: expected by the fixture but not projected by the runner');
    } else {
      if (got.recovered_minor !== want.recovered_minor) {
        out.push(`recovery_totals.recovered_minor: expected ${want.recovered_minor}, got ${got.recovered_minor}`);
      }
      if (got.cashable_minor !== want.cashable_minor) {
        out.push(`recovery_totals.cashable_minor: expected ${want.cashable_minor}, got ${got.cashable_minor}`);
      }
      if (got.non_cashable_minor !== want.non_cashable_minor) {
        out.push(`recovery_totals.non_cashable_minor: expected ${want.non_cashable_minor}, got ${got.non_cashable_minor}`);
      }
      if (got.currency !== want.currency) {
        out.push(`recovery_totals.currency: expected ${want.currency}, got ${got.currency}`);
      }
      if (got.cashable_minor + got.non_cashable_minor !== got.recovered_minor) {
        out.push('recovery_totals: conservation broken — cashable + non_cashable !== recovered (CONTRACT 5, invariant 3a)');
      }
    }
  }

  return out;
}

/** Throws a single message naming every mismatch. Runner-agnostic on purpose. */
export function assertOutputVector(
  observed: ObservedProjection,
  expected: ExpectedOutputVector,
  fixtureId: string,
): void {
  const diffs = diffOutputVector(observed, expected);
  if (diffs.length > 0) {
    throw new Error(`GOLDEN FIXTURE ${fixtureId} — ${diffs.length} mismatch(es):\n  - ${diffs.join('\n  - ')}`);
  }
}
