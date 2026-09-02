/**
 * LEADPROOF — SUCCESS FEE PREVIEW (CONTRACT.md §0.1, §9)
 *
 * OWNER: Agent 7.
 *
 * A success fee is computed ONLY on VERIFIED recovery — recovery allocated against a transaction
 * imported from a marketplace statement. A self-reported outcome can never produce an invoice.
 * The result is a PREVIEW and is structurally not invoiceable: there is no code path here that
 * emits an invoice, and the shape carries `invoiceable: false`.
 *
 * There is NO assumed rate. `rate_bps` is always supplied by the caller.
 */

import type { Currency, Instant, Minor } from '@/contracts/evaluation';
import { applyBps } from './money';
import { computeRecoveryTotals, type AccountRecoveryTotals } from './recovery';
import type { LedgerSnapshot } from './rows';

export interface SuccessFeePreview {
  readonly basis: 'VERIFIED_RECOVERY_ONLY';
  readonly rate_bps: number;
  readonly verified_recovery_minor: Minor;
  /** Shown for transparency and EXCLUDED from the basis. */
  readonly self_reported_recovery_minor: Minor;
  readonly fee_minor: Minor;
  readonly currency: Currency;
  readonly computed_at: Instant;
  readonly is_preview: true;
  readonly invoiceable: false;
  readonly simulated: true;
}

export function previewSuccessFee(args: {
  readonly snapshot: LedgerSnapshot;
  readonly rate_bps: number;
  readonly clock: Instant;
  readonly totals?: AccountRecoveryTotals;
}): SuccessFeePreview {
  const totals = args.totals ?? computeRecoveryTotals(args.snapshot);
  const verified = totals.verified_recovered_minor > 0 ? totals.verified_recovered_minor : 0;
  return {
    basis: 'VERIFIED_RECOVERY_ONLY',
    rate_bps: args.rate_bps,
    verified_recovery_minor: verified,
    self_reported_recovery_minor: totals.self_reported_recovered_minor,
    fee_minor: applyBps(verified, args.rate_bps),
    currency: totals.currency,
    computed_at: args.clock,
    is_preview: true,
    invoiceable: false,
    simulated: true,
  };
}
