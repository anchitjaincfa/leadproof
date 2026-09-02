/**
 * LEADPROOF — CREDIT EXPIRY (CONTRACT.md §2)
 *
 * OWNER: Agent 7.
 *
 * Angi credits expire six months from issue. `now` is always the injected clock, never
 * `Date.now()`.
 *
 * BOUNDARY (resolved): a credit is usable while `now < expires_at`. At exactly `expires_at` it is
 * EXPIRED — the same strict convention CONTRACT.md §2 applies to the Angi filing window.
 */

import type { Marketplace } from '@/contracts/enums';
import type { Instant, Minor } from '@/contracts/evaluation';
import type { CreditPosition } from './recovery';
import { addMonthsUtc, elapsedDays, isStrictlyBefore, toEpochMs } from './time';

export const ANGI_CREDIT_EXPIRY_MONTHS = 6;
export const CREDIT_EXPIRY_WARNING_DAYS = 30;

export type CreditExpiryState = 'NOT_APPLICABLE' | 'ACTIVE' | 'EXPIRING_SOON' | 'EXPIRED';

export interface CreditExpiryAssessment {
  readonly financial_transaction_id: string;
  readonly state: CreditExpiryState;
  readonly issued_at: Instant;
  readonly expires_at: Instant | null;
  readonly days_until_expiry: number | null;
  readonly at_risk_minor: Minor;
}

/** An explicit `expires_at` on the transaction always wins; otherwise Angi's six months. */
export function creditExpiresAt(credit: CreditPosition, marketplace: Marketplace): Instant | null {
  if (credit.expires_at !== null) return credit.expires_at;
  if (marketplace === 'ANGI') return addMonthsUtc(credit.issued_at, ANGI_CREDIT_EXPIRY_MONTHS);
  return null;
}

export function assessCreditExpiry(
  credit: CreditPosition,
  marketplace: Marketplace,
  clock: Instant,
): CreditExpiryAssessment {
  const expiresAt = creditExpiresAt(credit, marketplace);
  if (expiresAt === null) {
    return {
      financial_transaction_id: credit.financial_transaction_id,
      state: 'NOT_APPLICABLE',
      issued_at: credit.issued_at,
      expires_at: null,
      days_until_expiry: null,
      at_risk_minor: 0,
    };
  }

  const atRisk = credit.net_minor > 0 ? credit.net_minor : 0;
  const daysRemaining = elapsedDays(clock, expiresAt);

  if (!isStrictlyBefore(clock, expiresAt)) {
    return {
      financial_transaction_id: credit.financial_transaction_id,
      state: 'EXPIRED',
      issued_at: credit.issued_at,
      expires_at: expiresAt,
      days_until_expiry: daysRemaining,
      at_risk_minor: atRisk,
    };
  }

  const warningStart = toEpochMs(expiresAt) - CREDIT_EXPIRY_WARNING_DAYS * 86_400_000;
  const state: CreditExpiryState = toEpochMs(clock) >= warningStart ? 'EXPIRING_SOON' : 'ACTIVE';
  return {
    financial_transaction_id: credit.financial_transaction_id,
    state,
    issued_at: credit.issued_at,
    expires_at: expiresAt,
    days_until_expiry: daysRemaining,
    at_risk_minor: atRisk,
  };
}
