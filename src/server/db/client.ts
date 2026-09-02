/**
 * LEADPROOF — SUPABASE CLIENT FACTORY
 *
 * OWNER: Agent 2 (database / security).
 *
 * Two hard requirements shaped this file:
 *
 * 1. **It must not crash at import time when env is missing.** The UI has to render without
 *    a database — a missing key is a degraded mode, not a boot failure. Nothing here reads
 *    `process.env` at module scope; `isDbConfigured()` is the guard every caller checks
 *    first, and `getLeadproofDb()` returns `null` rather than throwing when unconfigured.
 *
 * 2. **No new dependency.** `package.json` belongs to Agent 1 and `@supabase/supabase-js`
 *    is not in it, so this is a thin PostgREST client over `fetch`. Every call is an RPC —
 *    which is all the schema permits anyway: `anon` and `authenticated` hold ZERO table
 *    privileges, and every table carries a RESTRICTIVE deny-all RLS policy. If Agent 1 ever
 *    adds the SDK, swap the transport; the RPC surface in `./types` does not change.
 */

import {
  DB_PUBLIC_SCHEMA,
  DB_SCHEMA,
  LEADPROOF_PUBLIC_RPCS,
  LEADPROOF_RPCS,
} from './types';

export interface DbConfig {
  readonly url: string;
  readonly publishableKey: string;
}

/** Read lazily, never at module scope, so importing this file can never throw. */
function readEnv(name: string): string | undefined {
  const raw = typeof process === 'undefined' ? undefined : process.env?.[name];
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  return trimmed.length > 0 ? trimmed : undefined;
}

export function getDbConfig(): DbConfig | null {
  const url = readEnv('NEXT_PUBLIC_SUPABASE_URL');
  const publishableKey =
    readEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY') ?? readEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY');

  if (!url || !publishableKey) return null;
  return { url: url.replace(/\/+$/, ''), publishableKey };
}

/**
 * THE guard. Call this before every database path; render the un-configured state when it
 * returns false. The product is a demo over simulated data — it must still be a working URL
 * a human can open with no database at all.
 */
export function isDbConfigured(): boolean {
  return getDbConfig() !== null;
}

export class DbError extends Error {
  readonly status: number;
  readonly code: string | null;

  constructor(message: string, status: number, code: string | null) {
    super(message);
    this.name = 'DbError';
    this.status = status;
    this.code = code;
  }
}

export interface RpcOptions {
  /**
   * The end user's Supabase access token. Without it the request runs as `anon`, and every
   * tenant-scoped RPC raises UNAUTHENTICATED — by design. The RPCs resolve the caller from
   * the verified JWT `sub`; a user id is NEVER a parameter.
   */
  readonly accessToken?: string;
  readonly signal?: AbortSignal;
}

type Json = Record<string, unknown>;

async function callRpc<T>(
  schema: string,
  fn: string,
  args: Json,
  options: RpcOptions = {},
): Promise<T> {
  const config = getDbConfig();
  if (!config) {
    throw new DbError('DATABASE_NOT_CONFIGURED', 0, 'DATABASE_NOT_CONFIGURED');
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    apikey: config.publishableKey,
    Authorization: `Bearer ${options.accessToken ?? config.publishableKey}`,
    // PostgREST routes the call to the isolated schema. This database is shared with
    // sibling projects; without the profile header the call would land in `public`.
    'Content-Profile': schema,
    'Accept-Profile': schema,
  };

  const response = await fetch(`${config.url}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(args),
    signal: options.signal,
    cache: 'no-store',
  });

  const text = await response.text();
  const parsed: unknown = text.length > 0 ? safeParse(text) : null;

  if (!response.ok) {
    const body = (parsed ?? {}) as { message?: string; code?: string };
    throw new DbError(body.message ?? `RPC_FAILED_${fn}`, response.status, body.code ?? null);
  }

  return parsed as T;
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/**
 * The Leadproof data client. Every method is a SECURITY DEFINER RPC that resolves tenant
 * membership server-side; passing a tenant id you are not a member of is rejected in the
 * database, not here.
 */
export interface LeadproofDb {
  readonly rpc: <T>(fn: string, args: Json, options?: RpcOptions) => Promise<T>;
  readonly publicRpc: <T>(fn: string, args: Json, options?: RpcOptions) => Promise<T>;
  readonly names: typeof LEADPROOF_RPCS;
  readonly publicNames: typeof LEADPROOF_PUBLIC_RPCS;
}

/** Returns null when the database is not configured. Never throws. */
export function getLeadproofDb(): LeadproofDb | null {
  if (!isDbConfigured()) return null;
  return {
    rpc: (fn, args, options) => callRpc(DB_SCHEMA, fn, args, options),
    publicRpc: (fn, args, options) => callRpc(DB_PUBLIC_SCHEMA, fn, args, options),
    names: LEADPROOF_RPCS,
    publicNames: LEADPROOF_PUBLIC_RPCS,
  };
}

/**
 * Waitlist join — the one anonymous write in the product, and the sole exception to
 * synthetic-only input (CONTRACT.md §0.3). It lives in its own schema with no foreign key
 * to any domain table, and it answers identically whether or not the address was already
 * present, so it cannot be used as an existence oracle.
 */
export async function joinWaitlist(
  email: string,
  options: RpcOptions = {},
): Promise<{ ok: boolean; configured: boolean }> {
  if (!isDbConfigured()) return { ok: false, configured: false };
  await callRpc<{ ok: boolean }>(
    DB_PUBLIC_SCHEMA,
    LEADPROOF_PUBLIC_RPCS.joinWaitlist,
    { p_email: email },
    options,
  );
  return { ok: true, configured: true };
}
