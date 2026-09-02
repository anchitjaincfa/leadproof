/**
 * LEADPROOF — TENANT AUTHORIZATION (CONTRACT.md §5 "Authorization")
 *
 * OWNER: Agent 2 (database / security).
 *
 * The rule, in full:
 *
 *   requested tenant -> server resolves current memberships -> authorize or reject
 *
 * A tenant id in the route is fine. TRUSTING it is not. This module is the TypeScript twin
 * of `leadproof.authorize_tenant(uuid)`: same order of checks, same rejection codes, same
 * treatment of `revoked_at`. It is a PURE function so `tests/db/tenant-isolation.test.ts`
 * can hammer it with hostile inputs without a database — but it is a mirror, not the
 * enforcement point. The database is the enforcement point. Membership never crosses the
 * wire as a parameter: the RPC resolves it from the verified JWT `sub`.
 */

import type { MembershipRole } from './types';

export interface Membership {
  readonly tenant_id: string;
  readonly user_id: string;
  readonly role: MembershipRole;
  readonly granted_at?: string;
  /** Non-null means the membership is GONE. Revocation takes effect immediately. */
  readonly revoked_at: string | null;
}

/** Mirrors the exceptions raised by leadproof.authorize_tenant(uuid). */
export type AuthorizationDenialCode = 'TENANT_REQUIRED' | 'UNAUTHENTICATED' | 'TENANT_FORBIDDEN';

export type AuthorizationResult =
  | { readonly allowed: true; readonly tenantId: string; readonly role: MembershipRole }
  | { readonly allowed: false; readonly reason: AuthorizationDenialCode };

export interface AuthorizeTenantInput {
  /** Resolved server-side from the verified JWT `sub`. Never taken from the request body. */
  readonly userId: string | null | undefined;
  /** Taken from the request. Untrusted by construction. */
  readonly requestedTenantId: string | null | undefined;
  /** The caller's memberships as stored, including revoked ones. */
  readonly memberships: readonly Membership[];
}

function isPresent(value: string | null | undefined): value is string {
  return typeof value === 'string' && value.length > 0;
}

/**
 * Exact string equality only. No trimming, no case folding, no normalisation — a hostile id
 * such as `"<uuid> OR 1=1"`, `"<uuid> "` or `"%"` must fail to match, and any "helpful"
 * coercion here would be the hole.
 */
export function authorizeTenant(input: AuthorizeTenantInput): AuthorizationResult {
  const { userId, requestedTenantId, memberships } = input;

  // Order mirrors the SQL exactly, so a test of this function is also a test of the RPC.
  if (!isPresent(requestedTenantId)) {
    return { allowed: false, reason: 'TENANT_REQUIRED' };
  }
  if (!isPresent(userId)) {
    return { allowed: false, reason: 'UNAUTHENTICATED' };
  }

  const match = memberships.find(
    (m) =>
      m.user_id === userId &&
      m.tenant_id === requestedTenantId &&
      m.revoked_at === null,
  );

  if (!match) {
    return { allowed: false, reason: 'TENANT_FORBIDDEN' };
  }

  return { allowed: true, tenantId: match.tenant_id, role: match.role };
}

/** The tenants a caller may act on, in stable order. Revoked memberships are not memberships. */
export function activeTenantIds(
  userId: string | null | undefined,
  memberships: readonly Membership[],
): readonly string[] {
  if (!isPresent(userId)) return [];
  return memberships
    .filter((m) => m.user_id === userId && m.revoked_at === null)
    .map((m) => m.tenant_id)
    .sort();
}
