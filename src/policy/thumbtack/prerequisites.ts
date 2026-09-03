/**
 * LEADPROOF — THUMBTACK PREREQUISITE GATES (CONTRACT.md §3c)
 *
 * OWNER: Agent 3. PURE.
 *
 * Gates are scoped to `(THUMBTACK, REFUND_REQUEST)`. They NEVER alter a `ground_result` (§4a); they
 * act only through `submission_ready` and `recommended_actions`. `AUTOMATIC`-path grounds are not
 * gated by them at all.
 */

import type { PrerequisiteResult } from '@/contracts/enums';
import type { Instant, PrerequisiteEvaluation } from '@/contracts/evaluation';
import type { ThumbtackGate } from './policy';
import { gateSpec } from './policy';
import { TT_EXPLANATION, ms, plusDays, type ThumbtackContext } from './support';

function evaluation(
  ctx: ThumbtackContext,
  gate: ThumbtackGate,
  result: PrerequisiteResult,
  reasonCode: string,
): PrerequisiteEvaluation {
  const spec = gateSpec(ctx.version, gate);
  return {
    gate_code: gate,
    result,
    anchor_kind: spec.anchor_kind,
    anchor_at: ctx.input.fee.fee_incurred_at,
    reason_code: reasonCode,
    applies_to_path: spec.applies_to_path,
  };
}

/** `now <= fee_incurred_at + 45d`. Inclusive: only ">45 days" is a stated denial. */
export function evaluateFilingWindow(ctx: ThumbtackContext): PrerequisiteEvaluation {
  const deadline = plusDays(ctx.input.fee.fee_incurred_at, ctx.version.filing_window_days);
  const open = ms(ctx.clock) <= ms(deadline);
  return evaluation(
    ctx,
    'TT_FILING_WINDOW',
    open ? 'PASS' : 'FAIL',
    open ? TT_EXPLANATION.FILING_WINDOW_OPEN : TT_EXPLANATION.FILING_WINDOW_EXPIRED,
  );
}

/** The deadline itself, so orchestration can render `filing_window_deadline_at`. */
export function filingWindowDeadline(ctx: ThumbtackContext): Instant {
  return plusDays(ctx.input.fee.fee_incurred_at, ctx.version.filing_window_days);
}

/** Fee amount > 0. "You weren't charged since it was a free lead" is a stated denial reason. */
export function evaluateFeeIsCharged(ctx: ThumbtackContext): PrerequisiteEvaluation {
  const fee = ctx.input.fee;
  if (fee.fee_status === 'FREE') {
    return evaluation(ctx, 'TT_FEE_IS_CHARGED', 'FAIL', TT_EXPLANATION.FEE_IS_FREE_LEAD);
  }
  if (fee.amount.amount_minor <= 0) {
    return evaluation(ctx, 'TT_FEE_IS_CHARGED', 'FAIL', TT_EXPLANATION.FEE_AMOUNT_NOT_POSITIVE);
  }
  // A VOID fee with a positive amount was never actually collected, so there is nothing to
  // refund. Only a genuinely CHARGED fee passes this gate.
  if (fee.fee_status !== 'CHARGED') {
    return evaluation(ctx, 'TT_FEE_IS_CHARGED', 'FAIL', TT_EXPLANATION.FEE_AMOUNT_NOT_POSITIVE);
  }
  return evaluation(ctx, 'TT_FEE_IS_CHARGED', 'PASS', TT_EXPLANATION.FEE_IS_CHARGED);
}

/**
 * No unreversed refund credit for this fee.
 *
 * A `REVERSAL` transaction naming a credit cancels it, so a credit that was posted and then
 * reversed leaves the gate PASSing. `COURTESY_CREDIT` is deliberately NOT treated as a refund:
 * the source describes courtesy credit as something granted for "situations outside of the refund
 * policy", so it neither is nor blocks a refund.
 */
export function evaluateNotAlreadyRefunded(ctx: ThumbtackContext): PrerequisiteEvaluation {
  const transactions = ctx.input.transactions;
  const reversed = new Set<string>();
  for (const t of transactions) {
    if (t.transaction_kind === 'REVERSAL' && t.reverses_transaction_id !== null) {
      reversed.add(t.reverses_transaction_id);
    }
  }
  const live = transactions.filter(
    (t) => t.transaction_kind === 'REFUND_CREDIT' && !reversed.has(t.financial_transaction_id),
  );
  return evaluation(
    ctx,
    'TT_NOT_ALREADY_REFUNDED',
    live.length > 0 ? 'FAIL' : 'PASS',
    live.length > 0 ? TT_EXPLANATION.ALREADY_REFUNDED : TT_EXPLANATION.NO_PRIOR_REFUND_RECORDED,
  );
}

export function evaluateThumbtackPrerequisites(
  ctx: ThumbtackContext,
): readonly PrerequisiteEvaluation[] {
  return [
    evaluateFilingWindow(ctx),
    evaluateFeeIsCharged(ctx),
    evaluateNotAlreadyRefunded(ctx),
  ];
}
