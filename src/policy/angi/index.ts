/**
 * LEADPROOF — ANGI RULE SET (CONTRACT.md §3a, §3b, §7 row 4)
 *
 * OWNER: Agent 4. Exclusive path `src/policy/angi/**`.
 *
 * The whole pack is PURE: no DB, no I/O, no `Date.now()`. `now` is always the injected clock
 * (CONTRACT.md §0.8). Nothing here computes a `GroundResult` — §4a in `src/contracts/rollup.ts`
 * does that, and `evaluateAngiGrounds` imports it rather than re-deriving it.
 *
 * Importing this module REGISTERS the Angi rule set with the process-wide registry in
 * `src/engine/evaluate.ts`, exactly as that module's contract for implementers asks.
 */

export * from './policy';
export * from './time';
export * from './facts';
export * from './prerequisites';
export * from './grounds';

import type {
  EvaluationInput,
  FilingWindowAssessment,
  GroundEvaluationDraft,
  Instant,
  MarketplaceRuleSet,
  PrerequisiteEvaluation,
} from '@/contracts/evaluation';
import { registerMarketplaceRuleSet } from '@/engine/evaluate';
import { angiGroundDrafts } from './grounds';
import { ANGI_POLICY_PACK } from './policy';
import { angiFilingWindow, evaluateAngiPrerequisites } from './prerequisites';

/**
 * `MarketplaceRuleSet` implemented VERBATIM (CONTRACT.md §7; the interface is frozen by Agent 1).
 *
 * - `prerequisites()` emits all four §3a gates, each scoped to REFUND_REQUEST.
 * - `grounds()` emits exactly one draft for every ground_code whose GROUND_MARKETPLACE is ANGI —
 *   all six, always. A ground with no supporting evidence is UNPROVEN, never omitted, so no
 *   information is lost. The five refusal grounds belong to the orchestrator and are NOT emitted
 *   here; none of the Angi grounds can be satisfied by one of those reasons.
 * - `filingWindow()` applies Angi's own boundary: STRICT `<`, anchored to `lead_delivered_at`.
 */
export const ANGI_RULE_SET: MarketplaceRuleSet = {
  marketplace: 'ANGI',
  prerequisites: (input: EvaluationInput, clock: Instant): readonly PrerequisiteEvaluation[] =>
    evaluateAngiPrerequisites(input, clock),
  grounds: (input: EvaluationInput, clock: Instant): readonly GroundEvaluationDraft[] =>
    angiGroundDrafts(input, clock),
  filingWindow: (input: EvaluationInput, clock: Instant): FilingWindowAssessment =>
    angiFilingWindow(input, clock),
};

/** The versioned policy data this rule set cites on every ground it emits. */
export const ANGI_RULE_SET_POLICY = {
  policy_version_id: ANGI_POLICY_PACK.policy_version_id,
  policy_version_code: ANGI_POLICY_PACK.version_code,
  source_url: ANGI_POLICY_PACK.source_url,
  content_sha256: ANGI_POLICY_PACK.content_sha256,
  captured_at: ANGI_POLICY_PACK.captured_at,
} as const;

registerMarketplaceRuleSet(ANGI_RULE_SET);
