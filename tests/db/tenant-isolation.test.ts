/**
 * CI SUITE: tenant-isolation (CONTRACT.md §8)
 *
 * The rule under test: `requested tenant -> server resolves current memberships ->
 * authorize or reject`. A tenant id in the route is fine; TRUSTING it is not.
 *
 * `authorizeTenant()` is the TypeScript twin of `leadproof.authorize_tenant(uuid)` — same
 * check order, same rejection codes, same treatment of `revoked_at`. Testing it pure means
 * the hostile-input matrix runs on every commit with no database, no credentials and no
 * flakiness, while the database keeps the actual enforcement (every RPC is SECURITY DEFINER
 * with `search_path` pinned, `anon`/`authenticated` hold zero table grants, and every table
 * has a RESTRICTIVE deny-all RLS policy).
 */

import { describe, expect, it } from 'vitest';

import { activeTenantIds, authorizeTenant, type Membership } from '@/server/db/authorize';

const ACME = 'a1b2c3d4-0000-4000-8000-00000000ace1';
const BRAVO = 'b2c3d4e5-0000-4000-8000-0000000b4a02';
const CHARLIE = 'c3d4e5f6-0000-4000-8000-00000000c4a3';

const OPERATOR = 'aaaaaaaa-0000-0000-0000-00000000000a';
const OWNER = 'bbbbbbbb-0000-0000-0000-00000000000b';
const OUTSIDER = 'cccccccc-0000-0000-0000-00000000000c';

/** One operator servicing several clients, one single-tenant owner, one revoked seat. */
const MEMBERSHIPS: readonly Membership[] = [
  { tenant_id: ACME, user_id: OPERATOR, role: 'OPERATOR', revoked_at: null },
  { tenant_id: BRAVO, user_id: OPERATOR, role: 'OPERATOR', revoked_at: null },
  // Revoked yesterday. Revocation takes effect immediately — this is not a membership.
  { tenant_id: CHARLIE, user_id: OPERATOR, role: 'OPERATOR', revoked_at: '2026-09-01T00:00:00.000Z' },
  { tenant_id: ACME, user_id: OWNER, role: 'OWNER', revoked_at: null },
];

interface Case {
  readonly name: string;
  readonly userId: string | null | undefined;
  readonly requestedTenantId: string | null | undefined;
  readonly expected: 'ALLOW' | 'TENANT_REQUIRED' | 'UNAUTHENTICATED' | 'TENANT_FORBIDDEN';
  readonly role?: Membership['role'];
}

const CASES: readonly Case[] = [
  // --- the happy paths -----------------------------------------------------------------
  { name: 'operator on their first client', userId: OPERATOR, requestedTenantId: ACME, expected: 'ALLOW', role: 'OPERATOR' },
  { name: 'operator on their second client', userId: OPERATOR, requestedTenantId: BRAVO, expected: 'ALLOW', role: 'OPERATOR' },
  { name: 'owner on their own tenant', userId: OWNER, requestedTenantId: ACME, expected: 'ALLOW', role: 'OWNER' },

  // --- the whole point: a well-formed id you are not a member of ------------------------
  { name: 'owner reaching into a tenant they do not belong to', userId: OWNER, requestedTenantId: BRAVO, expected: 'TENANT_FORBIDDEN' },
  { name: 'outsider with a real tenant id', userId: OUTSIDER, requestedTenantId: ACME, expected: 'TENANT_FORBIDDEN' },
  { name: 'revoked membership', userId: OPERATOR, requestedTenantId: CHARLIE, expected: 'TENANT_FORBIDDEN' },

  // --- session validation --------------------------------------------------------------
  { name: 'no session at all', userId: null, requestedTenantId: ACME, expected: 'UNAUTHENTICATED' },
  { name: 'undefined session', userId: undefined, requestedTenantId: ACME, expected: 'UNAUTHENTICATED' },
  { name: 'empty-string session', userId: '', requestedTenantId: ACME, expected: 'UNAUTHENTICATED' },

  // --- missing tenant ------------------------------------------------------------------
  { name: 'null tenant', userId: OPERATOR, requestedTenantId: null, expected: 'TENANT_REQUIRED' },
  { name: 'undefined tenant', userId: OPERATOR, requestedTenantId: undefined, expected: 'TENANT_REQUIRED' },
  { name: 'empty-string tenant', userId: OPERATOR, requestedTenantId: '', expected: 'TENANT_REQUIRED' },

  // --- hostile ids: nothing here may be normalised into a match -------------------------
  { name: 'sql fragment appended to a real id', userId: OPERATOR, requestedTenantId: `${ACME}' OR '1'='1`, expected: 'TENANT_FORBIDDEN' },
  { name: 'boolean tautology', userId: OPERATOR, requestedTenantId: "' OR 1=1 --", expected: 'TENANT_FORBIDDEN' },
  { name: 'sql wildcard', userId: OPERATOR, requestedTenantId: '%', expected: 'TENANT_FORBIDDEN' },
  { name: 'regex wildcard', userId: OPERATOR, requestedTenantId: '.*', expected: 'TENANT_FORBIDDEN' },
  { name: 'trailing whitespace on a real id', userId: OPERATOR, requestedTenantId: `${ACME} `, expected: 'TENANT_FORBIDDEN' },
  { name: 'leading whitespace on a real id', userId: OPERATOR, requestedTenantId: ` ${ACME}`, expected: 'TENANT_FORBIDDEN' },
  // Postgres uuid comparison is by value, but these ids never round-trip through a uuid
  // cast before the membership lookup, so case must be compared exactly.
  { name: 'uppercased real id', userId: OPERATOR, requestedTenantId: ACME.toUpperCase(), expected: 'TENANT_FORBIDDEN' },
  { name: 'real id with braces', userId: OPERATOR, requestedTenantId: `{${ACME}}`, expected: 'TENANT_FORBIDDEN' },
  { name: 'unhyphenated real id', userId: OPERATOR, requestedTenantId: ACME.replace(/-/g, ''), expected: 'TENANT_FORBIDDEN' },
  { name: 'nil uuid', userId: OPERATOR, requestedTenantId: '00000000-0000-0000-0000-000000000000', expected: 'TENANT_FORBIDDEN' },
  { name: 'prototype-pollution key', userId: OPERATOR, requestedTenantId: '__proto__', expected: 'TENANT_FORBIDDEN' },
  { name: 'constructor key', userId: OPERATOR, requestedTenantId: 'constructor', expected: 'TENANT_FORBIDDEN' },
  { name: 'newline-smuggled second id', userId: OPERATOR, requestedTenantId: `${BRAVO}\n${CHARLIE}`, expected: 'TENANT_FORBIDDEN' },

  // --- hostile SESSION ids: the user side must be exact too -----------------------------
  { name: 'uppercased user id', userId: OPERATOR.toUpperCase(), requestedTenantId: ACME, expected: 'TENANT_FORBIDDEN' },
  { name: 'user id wildcard', userId: '%', requestedTenantId: ACME, expected: 'TENANT_FORBIDDEN' },
];

describe('tenant-isolation: authorizeTenant()', () => {
  it.each(CASES)('$name -> $expected', (testCase) => {
    const result = authorizeTenant({
      userId: testCase.userId,
      requestedTenantId: testCase.requestedTenantId,
      memberships: MEMBERSHIPS,
    });

    if (testCase.expected === 'ALLOW') {
      expect(result.allowed).toBe(true);
      if (result.allowed) {
        expect(result.tenantId).toBe(testCase.requestedTenantId);
        expect(result.role).toBe(testCase.role);
      }
      return;
    }

    expect(result.allowed).toBe(false);
    if (!result.allowed) {
      expect(result.reason).toBe(testCase.expected);
    }
  });

  it('never returns a tenant id other than the one requested', () => {
    for (const membership of MEMBERSHIPS) {
      const result = authorizeTenant({
        userId: membership.user_id,
        requestedTenantId: membership.tenant_id,
        memberships: MEMBERSHIPS,
      });
      if (result.allowed) {
        expect(result.tenantId).toBe(membership.tenant_id);
      }
    }
  });

  it('rejects every tenant when the membership set is empty', () => {
    for (const tenant of [ACME, BRAVO, CHARLIE]) {
      expect(
        authorizeTenant({ userId: OPERATOR, requestedTenantId: tenant, memberships: [] }),
      ).toEqual({ allowed: false, reason: 'TENANT_FORBIDDEN' });
    }
  });

  it('treats a revoked membership as gone the instant revoked_at is set', () => {
    const active: Membership = { tenant_id: CHARLIE, user_id: OPERATOR, role: 'OPERATOR', revoked_at: null };
    const revoked: Membership = { ...active, revoked_at: '2026-09-02T12:00:00.000Z' };

    expect(
      authorizeTenant({ userId: OPERATOR, requestedTenantId: CHARLIE, memberships: [active] }).allowed,
    ).toBe(true);
    expect(
      authorizeTenant({ userId: OPERATOR, requestedTenantId: CHARLIE, memberships: [revoked] }).allowed,
    ).toBe(false);
  });

  it('does not let one user borrow another user’s membership row', () => {
    // OWNER is a member of ACME; OUTSIDER is not, even though a row for ACME exists.
    expect(
      authorizeTenant({ userId: OUTSIDER, requestedTenantId: ACME, memberships: MEMBERSHIPS }),
    ).toEqual({ allowed: false, reason: 'TENANT_FORBIDDEN' });
  });
});

describe('tenant-isolation: activeTenantIds()', () => {
  it('lists exactly the operator’s live clients', () => {
    expect(activeTenantIds(OPERATOR, MEMBERSHIPS)).toEqual([ACME, BRAVO].slice().sort());
  });

  it('lists nothing for an outsider or a missing session', () => {
    expect(activeTenantIds(OUTSIDER, MEMBERSHIPS)).toEqual([]);
    expect(activeTenantIds(null, MEMBERSHIPS)).toEqual([]);
    expect(activeTenantIds(undefined, MEMBERSHIPS)).toEqual([]);
    expect(activeTenantIds('', MEMBERSHIPS)).toEqual([]);
  });

  it('agrees with authorizeTenant for every user/tenant pair', () => {
    const users = [OPERATOR, OWNER, OUTSIDER];
    const tenants = [ACME, BRAVO, CHARLIE];
    for (const user of users) {
      const allowed = new Set(activeTenantIds(user, MEMBERSHIPS));
      for (const tenant of tenants) {
        const result = authorizeTenant({
          userId: user,
          requestedTenantId: tenant,
          memberships: MEMBERSHIPS,
        });
        expect(result.allowed).toBe(allowed.has(tenant));
      }
    }
  });
});
