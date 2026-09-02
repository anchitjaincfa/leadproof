/**
 * LEADPROOF — recorded evidence coverage (Agent 8).
 *
 * The honest promise: Leadproof protects you from the day you connect it. It cannot rewrite
 * your back catalogue. Coverage is per (marketplace_account, stream) — never per tenant —
 * and it is consumed per predicate through temporal_fit + completeness, not as a
 * charge-level "covered" flag (CONTRACT.md §4c).
 */

import type { CoverageAccount } from '../view-model';

export const COVERAGE_ACCOUNTS: readonly CoverageAccount[] = [
  {
    marketplace_account_id: 'acct-angi-0001',
    marketplace: 'ANGI',
    external_account_id: 'ANGI-SIM-88120',
    iana_timezone: 'America/New_York',
    connected_at: '2026-06-14T00:00:00.000Z',
    disconnected_at: null,
    earliest_covered_at: '2026-06-14T00:00:00.000Z',
    simulated: true,
    intervals: [
      { marketplace_account_id: 'acct-angi-0001', stream: 'BILLING', starts_at: '2026-06-14T00:00:00.000Z', ends_at: null, status: 'COMPLETE', gap_reason: null },
      { marketplace_account_id: 'acct-angi-0001', stream: 'LEADS', starts_at: '2026-06-14T00:00:00.000Z', ends_at: null, status: 'COMPLETE', gap_reason: null },
      { marketplace_account_id: 'acct-angi-0001', stream: 'SETTINGS', starts_at: '2026-06-14T00:00:00.000Z', ends_at: '2026-08-02T00:00:00.000Z', status: 'COMPLETE', gap_reason: null },
      { marketplace_account_id: 'acct-angi-0001', stream: 'SETTINGS', starts_at: '2026-08-02T00:00:00.000Z', ends_at: '2026-08-30T04:00:00.000Z', status: 'GAP', gap_reason: 'SETTINGS_EXPORT_NOT_RETRIEVED' },
      { marketplace_account_id: 'acct-angi-0001', stream: 'SETTINGS', starts_at: '2026-08-30T04:00:00.000Z', ends_at: null, status: 'COMPLETE', gap_reason: null },
      { marketplace_account_id: 'acct-angi-0001', stream: 'OWN_MESSAGES', starts_at: '2026-06-14T00:00:00.000Z', ends_at: null, status: 'PARTIAL', gap_reason: 'ATTACHMENTS_NOT_EXPORTED' },
      { marketplace_account_id: 'acct-angi-0001', stream: 'PROJECT_RESPONSE_STATUS', starts_at: '2026-06-14T00:00:00.000Z', ends_at: null, status: 'UNSUPPORTED', gap_reason: 'ANGI_PUBLISHES_NO_PROJECT_WIDE_RESPONSE_SIGNAL' },
      { marketplace_account_id: 'acct-angi-0001', stream: 'TELEPHONY', starts_at: '2026-06-20T00:00:00.000Z', ends_at: null, status: 'COMPLETE', gap_reason: null },
    ],
  },
  {
    marketplace_account_id: 'acct-tt-0001',
    marketplace: 'THUMBTACK',
    external_account_id: 'TT-SIM-40771',
    iana_timezone: 'America/New_York',
    connected_at: '2026-07-01T00:00:00.000Z',
    disconnected_at: null,
    earliest_covered_at: '2026-07-01T00:00:00.000Z',
    simulated: true,
    intervals: [
      { marketplace_account_id: 'acct-tt-0001', stream: 'BILLING', starts_at: '2026-07-01T00:00:00.000Z', ends_at: null, status: 'COMPLETE', gap_reason: null },
      { marketplace_account_id: 'acct-tt-0001', stream: 'LEADS', starts_at: '2026-07-01T00:00:00.000Z', ends_at: null, status: 'COMPLETE', gap_reason: null },
      { marketplace_account_id: 'acct-tt-0001', stream: 'SETTINGS', starts_at: '2026-07-01T00:00:00.000Z', ends_at: '2026-09-01T09:00:00.000Z', status: 'PARTIAL', gap_reason: 'CALENDAR_SNAPSHOTS_START_2026_09_01' },
      { marketplace_account_id: 'acct-tt-0001', stream: 'SETTINGS', starts_at: '2026-09-01T09:00:00.000Z', ends_at: null, status: 'COMPLETE', gap_reason: null },
      { marketplace_account_id: 'acct-tt-0001', stream: 'OWN_MESSAGES', starts_at: '2026-07-01T00:00:00.000Z', ends_at: null, status: 'COMPLETE', gap_reason: null },
      { marketplace_account_id: 'acct-tt-0001', stream: 'PROJECT_RESPONSE_STATUS', starts_at: '2026-07-01T00:00:00.000Z', ends_at: '2026-08-18T00:00:00.000Z', status: 'GAP', gap_reason: 'COMPETITION_INSIGHTS_NOT_RETAINED_BEFORE_2026_08_18' },
      { marketplace_account_id: 'acct-tt-0001', stream: 'PROJECT_RESPONSE_STATUS', starts_at: '2026-08-18T00:00:00.000Z', ends_at: null, status: 'COMPLETE', gap_reason: null },
      { marketplace_account_id: 'acct-tt-0001', stream: 'TELEPHONY', starts_at: '2026-07-01T00:00:00.000Z', ends_at: null, status: 'COMPLETE', gap_reason: null },
    ],
  },
];

/** What each gap actually costs the contractor, in plain words. */
export const GAP_CONSEQUENCE: Record<string, string> = {
  SETTINGS_EXPORT_NOT_RETRIEVED:
    'Any wrong-location or service-mismatch ground anchored inside this window resolves UNPROVEN, because no snapshot proves what your service area was at delivery.',
  ATTACHMENTS_NOT_EXPORTED:
    'Message bodies are covered; attachments are not. A ground that depends on the content of an attachment cannot be proven.',
  ANGI_PUBLISHES_NO_PROJECT_WIDE_RESPONSE_SIGNAL:
    'Angi publishes no signal for whether a homeowner replied to any pro. No Angi ground depends on one, so nothing is lost — but we will not pretend to have it.',
  CALENDAR_SNAPSHOTS_START_2026_09_01:
    'A calendar-unavailable ground anchored before 01 Sep 2026 resolves UNPROVEN. A snapshot captured later cannot prove an earlier block.',
  COMPETITION_INSIGHTS_NOT_RETAINED_BEFORE_2026_08_18:
    'The Thumbtack Numbers ground needs a project-keyed record covering every contacted pro. Before this date we do not have one, and your own empty inbox is not a substitute.',
};
