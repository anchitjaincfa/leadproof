/**
 * Waitlist capture. CONTRACT.md §0.3: the waitlist is the SOLE exception to synthetic-only
 * input. It lives in its own schema (`leadproof_public.waitlist`), has no foreign key to any
 * domain table, and is insert-only through a dedicated RPC. Nothing joins it to tenant data.
 *
 * If waitlist storage is not configured on this deployment, we say so rather than returning a
 * green tick for a write that never happened.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function POST(request: Request): Promise<Response> {
  let email = '';
  try {
    const body: unknown = await request.json();
    if (typeof body === 'object' && body !== null) {
      const value = (body as { email?: unknown }).email;
      if (typeof value === 'string') email = value.trim().toLowerCase();
    }
  } catch {
    return Response.json({ stored: false, error: 'MALFORMED_BODY' }, { status: 400 });
  }

  if (!EMAIL.test(email) || email.length > 254) {
    return Response.json({ stored: false, error: 'INVALID_EMAIL' }, { status: 400 });
  }

  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    return Response.json({ stored: false, reason: 'WAITLIST_STORAGE_NOT_CONFIGURED' }, { status: 200 });
  }

  try {
    const res = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/waitlist_insert`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        apikey: key,
        authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({ p_email: email }),
    });
    if (!res.ok) {
      return Response.json({ stored: false, reason: 'WAITLIST_RPC_UNAVAILABLE' }, { status: 200 });
    }
    return Response.json({ stored: true }, { status: 200 });
  } catch {
    return Response.json({ stored: false, reason: 'WAITLIST_RPC_UNAVAILABLE' }, { status: 200 });
  }
}
