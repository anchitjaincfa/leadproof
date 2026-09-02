/**
 * CONTRACT.md §6 "Coverage" fixtures — the per-anchor half.
 *
 * Every case here exists because a plausible implementation gets it wrong by treating coverage as
 * a tenant-level or charge-level boolean.
 */

import { describe, expect, it } from 'vitest';
import {
  coverageForAnchor,
  coverageForInterval,
  coverageDecisionForAnchor,
} from '@/engine/coverage/status';
import { ANGI_ACCOUNT, TT_ACCOUNT, interval } from './_factories';

// The account connected at 09:00 on 2026-08-01.
const CONNECTED_AT = '2026-08-01T09:00:00.000Z';
const LEAD_BEFORE_CONNECTION = '2026-07-20T14:00:00.000Z';
const FEE_AFTER_CONNECTION = '2026-08-02T13:00:00.000Z';

describe('coverageForAnchor — lead delivered BEFORE connection, fee posted AFTER', () => {
  // Every stream begins at connection. Billing back-fills 90 days; leads and settings do not.
  const coverage = [
    interval('BILLING', '2026-05-03T09:00:00.000Z', null),
    interval('LEADS', CONNECTED_AT, null),
    interval('SETTINGS', CONNECTED_AT, null),
  ];

  it('covers the fee for BILLING predicates', () => {
    expect(coverageForAnchor(coverage, ANGI_ACCOUNT, 'BILLING', FEE_AFTER_CONNECTION)).toBe('COMPLETE');
  });

  it('does NOT cover the delivery for LEADS predicates, even though the fee is covered', () => {
    expect(coverageForAnchor(coverage, ANGI_ACCOUNT, 'LEADS', LEAD_BEFORE_CONNECTION)).toBe('GAP');
  });

  it('does NOT cover the delivery for SETTINGS predicates', () => {
    expect(coverageForAnchor(coverage, ANGI_ACCOUNT, 'SETTINGS', LEAD_BEFORE_CONNECTION)).toBe('GAP');
  });

  it('is consumed per predicate — there is no single "this charge is covered" answer', () => {
    const billing = coverageForAnchor(coverage, ANGI_ACCOUNT, 'BILLING', FEE_AFTER_CONNECTION);
    const leads = coverageForAnchor(coverage, ANGI_ACCOUNT, 'LEADS', LEAD_BEFORE_CONNECTION);
    expect(billing).not.toBe(leads);
  });
});

describe('coverageForAnchor — billing covered while settings has a GAP', () => {
  const anchor = '2026-08-10T12:00:00.000Z';
  const coverage = [
    interval('BILLING', '2026-08-01T00:00:00.000Z', null),
    interval('SETTINGS', '2026-08-01T00:00:00.000Z', '2026-08-09T00:00:00.000Z'),
    interval('SETTINGS', '2026-08-09T00:00:00.000Z', '2026-08-11T00:00:00.000Z', 'GAP', 'CONNECTOR_AUTH_EXPIRED'),
    interval('SETTINGS', '2026-08-11T00:00:00.000Z', null),
  ];

  it('reports BILLING complete', () => {
    expect(coverageForAnchor(coverage, ANGI_ACCOUNT, 'BILLING', anchor)).toBe('COMPLETE');
  });

  it('reports SETTINGS as a GAP and surfaces the reason', () => {
    const decision = coverageDecisionForAnchor(coverage, ANGI_ACCOUNT, 'SETTINGS', anchor);
    expect(decision.status).toBe('GAP');
    expect(decision.gap_reason).toBe('CONNECTOR_AUTH_EXPIRED');
  });
});

describe('coverageForAnchor — settings covered but PROJECT_RESPONSE_STATUS UNSUPPORTED', () => {
  const anchor = '2026-08-10T12:00:00.000Z';
  const coverage = [interval('SETTINGS', '2026-08-01T00:00:00.000Z', null, 'COMPLETE', null, TT_ACCOUNT)];

  it('covers settings', () => {
    expect(coverageForAnchor(coverage, TT_ACCOUNT, 'SETTINGS', anchor)).toBe('COMPLETE');
  });

  it('reports an undeclared stream as UNSUPPORTED, not as a GAP', () => {
    // A never-declared stream is a capability we never had. That is a different fact from
    // "we were watching and saw nothing", and the two must not be conflated.
    expect(coverageForAnchor(coverage, TT_ACCOUNT, 'PROJECT_RESPONSE_STATUS', anchor)).toBe('UNSUPPORTED');
  });
});

describe('coverageForAnchor — exact coverage start/end boundary', () => {
  const coverage = [
    interval('LEADS', '2026-08-01T00:00:00.000Z', '2026-08-08T00:00:00.000Z'),
  ];

  it('includes the exact start instant', () => {
    expect(coverageForAnchor(coverage, ANGI_ACCOUNT, 'LEADS', '2026-08-01T00:00:00.000Z')).toBe('COMPLETE');
  });

  it('excludes the exact end instant — intervals are half-open [starts_at, ends_at)', () => {
    expect(coverageForAnchor(coverage, ANGI_ACCOUNT, 'LEADS', '2026-08-08T00:00:00.000Z')).toBe('GAP');
  });

  it('includes one millisecond before the end', () => {
    expect(coverageForAnchor(coverage, ANGI_ACCOUNT, 'LEADS', '2026-08-07T23:59:59.999Z')).toBe('COMPLETE');
  });

  it('excludes one millisecond before the start', () => {
    expect(coverageForAnchor(coverage, ANGI_ACCOUNT, 'LEADS', '2026-07-31T23:59:59.999Z')).toBe('GAP');
  });
});

describe('coverageForAnchor — connector starts 10:00, first successful snapshot 10:15, lead at 10:05', () => {
  // The connector was authorised at 10:00 but the first settings snapshot that actually succeeded
  // landed at 10:15. Between them we hold NOTHING about the service area.
  const coverage = [
    interval('SETTINGS', '2026-08-01T10:00:00.000Z', '2026-08-01T10:15:00.000Z', 'GAP', 'AWAITING_FIRST_SNAPSHOT'),
    interval('SETTINGS', '2026-08-01T10:15:00.000Z', null),
    interval('LEADS', '2026-08-01T10:00:00.000Z', null),
  ];

  it('leaves settings un-provable at 10:05', () => {
    const decision = coverageDecisionForAnchor(coverage, ANGI_ACCOUNT, 'SETTINGS', '2026-08-01T10:05:00.000Z');
    expect(decision.status).toBe('GAP');
    expect(decision.gap_reason).toBe('AWAITING_FIRST_SNAPSHOT');
  });

  it('still covers settings from 10:15 onward', () => {
    expect(coverageForAnchor(coverage, ANGI_ACCOUNT, 'SETTINGS', '2026-08-01T10:15:00.000Z')).toBe('COMPLETE');
  });

  it('covers the lead stream at 10:05 — one gapped stream does not gap the others', () => {
    expect(coverageForAnchor(coverage, ANGI_ACCOUNT, 'LEADS', '2026-08-01T10:05:00.000Z')).toBe('COMPLETE');
  });
});

describe('coverage is per (marketplace_account_id, stream), never per tenant', () => {
  const coverage = [interval('LEADS', '2026-08-01T00:00:00.000Z', null, 'COMPLETE', null, ANGI_ACCOUNT)];

  it('does not leak the Angi account coverage to the Thumbtack account', () => {
    expect(coverageForAnchor(coverage, ANGI_ACCOUNT, 'LEADS', '2026-08-02T00:00:00.000Z')).toBe('COMPLETE');
    expect(coverageForAnchor(coverage, TT_ACCOUNT, 'LEADS', '2026-08-02T00:00:00.000Z')).toBe('UNSUPPORTED');
  });
});

describe('coverageForInterval — a window must be observed end to end', () => {
  const from = '2026-08-01T00:00:00.000Z';
  const to = '2026-08-04T00:00:00.000Z';

  it('is COMPLETE when contiguous complete intervals tile the whole window', () => {
    const coverage = [
      interval('OWN_MESSAGES', '2026-07-30T00:00:00.000Z', '2026-08-02T00:00:00.000Z'),
      interval('OWN_MESSAGES', '2026-08-02T00:00:00.000Z', null),
    ];
    expect(coverageForInterval(coverage, ANGI_ACCOUNT, 'OWN_MESSAGES', from, to)).toBe('COMPLETE');
  });

  it('is PARTIAL when a hole sits inside the window', () => {
    const coverage = [
      interval('OWN_MESSAGES', '2026-07-30T00:00:00.000Z', '2026-08-02T00:00:00.000Z'),
      interval('OWN_MESSAGES', '2026-08-03T00:00:00.000Z', null),
    ];
    expect(coverageForInterval(coverage, ANGI_ACCOUNT, 'OWN_MESSAGES', from, to)).toBe('PARTIAL');
  });

  it('is PARTIAL when an explicit GAP interval sits inside the window', () => {
    const coverage = [
      interval('OWN_MESSAGES', '2026-07-30T00:00:00.000Z', '2026-08-02T00:00:00.000Z'),
      interval('OWN_MESSAGES', '2026-08-02T00:00:00.000Z', '2026-08-03T00:00:00.000Z', 'GAP', 'CONNECTOR_DOWN'),
      interval('OWN_MESSAGES', '2026-08-03T00:00:00.000Z', null),
    ];
    expect(coverageForInterval(coverage, ANGI_ACCOUNT, 'OWN_MESSAGES', from, to)).toBe('PARTIAL');
  });

  it('is GAP when the window falls entirely outside every interval', () => {
    const coverage = [interval('OWN_MESSAGES', '2026-09-01T00:00:00.000Z', null)];
    expect(coverageForInterval(coverage, ANGI_ACCOUNT, 'OWN_MESSAGES', from, to)).toBe('GAP');
  });

  it('is UNSUPPORTED when the stream was never declared', () => {
    expect(coverageForInterval([], ANGI_ACCOUNT, 'PROJECT_RESPONSE_STATUS', from, to)).toBe('UNSUPPORTED');
  });

  it('treats a window ending exactly at the interval end as fully covered', () => {
    const coverage = [interval('OWN_MESSAGES', from, to)];
    expect(coverageForInterval(coverage, ANGI_ACCOUNT, 'OWN_MESSAGES', from, to)).toBe('COMPLETE');
  });

  it('is PARTIAL when the interval ends one millisecond early', () => {
    const coverage = [interval('OWN_MESSAGES', from, '2026-08-03T23:59:59.999Z')];
    expect(coverageForInterval(coverage, ANGI_ACCOUNT, 'OWN_MESSAGES', from, to)).toBe('PARTIAL');
  });
});
