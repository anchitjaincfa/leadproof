/**
 * Fixture builders for the coverage suite (Agent 6). Not a test file — vitest only collects
 * `*.test.ts`, so this is compiled but never executed as a suite.
 */

import type { CoverageStatus, CoverageStream } from '@/contracts/enums';
import type { CoverageInterval, Instant } from '@/contracts/evaluation';
import { MARKETPLACE_ACCOUNTS } from '@/contracts/personas';

export const ANGI_ACCOUNT = MARKETPLACE_ACCOUNTS.ANGI.marketplace_account_id;
export const TT_ACCOUNT = MARKETPLACE_ACCOUNTS.THUMBTACK.marketplace_account_id;

export function interval(
  stream: CoverageStream,
  starts_at: Instant,
  ends_at: Instant | null,
  status: CoverageStatus = 'COMPLETE',
  gap_reason: string | null = null,
  marketplace_account_id: string = ANGI_ACCOUNT,
): CoverageInterval {
  return { marketplace_account_id, stream, starts_at, ends_at, status, gap_reason };
}
