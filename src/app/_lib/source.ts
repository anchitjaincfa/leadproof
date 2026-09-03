/**
 * LEADPROOF — THE ENGINE ADAPTER (Agent 8)
 *
 * This is the ONLY module the UI reads data from, and it is the single swap point.
 *
 * Today it returns RECORDED ENGINE OUTPUT held under `./data`: EvaluationRun objects and ledger
 * / coverage / policy records shaped by the frozen contract in `src/contracts`. When the
 * persisted evaluator path lands (Agent 1 orchestration over Agents 3–7), the bodies of these
 * functions call it and nothing else in `src/app` or `src/components` changes — because no page
 * or component derives a verdict, a money figure or a window state for itself.
 *
 * What this module must never do, and does not do:
 *   - import the contracts roll-up helper, or otherwise compute a GroundResult
 *   - decide `submission_ready`
 *   - read an ambient clock. `getClock()` returns the run's injected `clock_at`.
 */

import type {
  CaseRecord,
  CoverageAccount,
  GroundResult,
  Instant,
  LedgerView,
  PolicyVersionRecord,
  QueueRow,
} from './view-model';
import { CLOCK } from './data/build';
import { ANGI_CASES } from './data/cases-angi';
import { TT_CASES } from './data/cases-thumbtack';
import { COVERAGE_ACCOUNTS } from './data/coverage';
import { LEDGER } from './data/ledger';
import { POLICY_VERSIONS } from './data/policy-packs';

const ALL_CASES: readonly CaseRecord[] = [...ANGI_CASES, ...TT_CASES];

/** The injected clock. Never reads a wall clock — the demo must not silently expire. */
export function getClock(): Instant {
  return CLOCK;
}

export function listCases(): readonly CaseRecord[] {
  return ALL_CASES;
}

export function getCase(claimCaseId: string): CaseRecord | null {
  return ALL_CASES.find((c) => c.claim_case_id === claimCaseId) ?? null;
}

/** The featured case for the landing page's deep link. */
export function featuredCaseId(): string {
  return 'case-a-0001';
}

/** Ordering rank for a filing window. Presentation ordering only — never a verdict. */
const WINDOW_RANK: Record<QueueRow['filing_window_state'], number> = {
  OPEN: 0,
  UNPROVEN: 1,
  NOT_APPLICABLE: 2,
  EXPIRED: 3,
};

function toQueueRow(c: CaseRecord): QueueRow {
  const best = c.best_ground_code
    ? c.run.grounds.find((g) => g.ground_code === c.best_ground_code)
    : undefined;
  const bestResult: GroundResult | null = best ? best.result : null;
  return {
    claim_case_id: c.claim_case_id,
    marketplace: c.marketplace,
    external_fee_id: c.fee.external_fee_id,
    customer_display_name: c.project_summary ? c.project_summary.customer_display_name : null,
    service_task_id: c.project_summary ? c.project_summary.service_task_id : null,
    amount: c.fee.amount,
    recoverable_if_approved: c.recovery.recoverable_if_approved,
    cashable_if_approved: c.recovery.cashable_if_approved,
    fee_incurred_at: c.fee.fee_incurred_at,
    filing_window_state: c.run.filing_window_state,
    filing_window_deadline_at: c.run.filing_window_deadline_at,
    filing_window_days_late: c.run.filing_window_days_late,
    match_state: c.run.match_state,
    workflow_state: c.workflow_state,
    best_ground_code: c.best_ground_code,
    best_ground_result: bestResult,
    submission_ready: c.run.submission_ready,
    recommended_actions: c.run.recommended_actions,
    evidentiary_strength: c.evidentiary_strength,
    clock_at: c.run.clock_at,
    simulated: true,
  };
}

/**
 * Triage order: soonest deadline first, then the larger recoverable amount, then the stronger
 * evidence. The strength ordinal exists ONLY for this ordering (CONTRACT.md §4c) and never
 * determines a result.
 */
export function listQueue(): readonly QueueRow[] {
  const rows = ALL_CASES.map(toQueueRow);
  return [...rows].sort((a, b) => {
    const wr = WINDOW_RANK[a.filing_window_state] - WINDOW_RANK[b.filing_window_state];
    if (wr !== 0) return wr;
    const ad = a.filing_window_deadline_at;
    const bd = b.filing_window_deadline_at;
    if (ad && bd && ad !== bd) return ad < bd ? -1 : 1;
    if (ad && !bd) return -1;
    if (!ad && bd) return 1;
    const amt = b.recoverable_if_approved.amount_minor - a.recoverable_if_approved.amount_minor;
    if (amt !== 0) return amt;
    return b.evidentiary_strength - a.evidentiary_strength;
  });
}

export function getCoverage(): readonly CoverageAccount[] {
  return COVERAGE_ACCOUNTS;
}

export function getLedger(): LedgerView {
  return LEDGER;
}

export function getPolicyVersions(): readonly PolicyVersionRecord[] {
  return POLICY_VERSIONS;
}
