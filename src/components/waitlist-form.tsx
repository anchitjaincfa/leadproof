'use client';

import { useState } from 'react';

type Result =
  | { kind: 'idle' }
  | { kind: 'sending' }
  | { kind: 'stored' }
  | { kind: 'not_configured' }
  | { kind: 'error'; message: string };

export function WaitlistForm() {
  const [email, setEmail] = useState('');
  const [result, setResult] = useState<Result>({ kind: 'idle' });

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setResult({ kind: 'sending' });
    try {
      const res = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const body: unknown = await res.json();
      const stored = typeof body === 'object' && body !== null && (body as { stored?: unknown }).stored === true;
      if (res.ok && stored) setResult({ kind: 'stored' });
      else if (res.ok) setResult({ kind: 'not_configured' });
      else {
        const code =
          typeof body === 'object' && body !== null && typeof (body as { error?: unknown }).error === 'string'
            ? (body as { error: string }).error
            : 'REQUEST_FAILED';
        setResult({ kind: 'error', message: code });
      }
    } catch {
      setResult({ kind: 'error', message: 'NETWORK_ERROR' });
    }
  }

  return (
    <div>
      <form onSubmit={onSubmit} className="flex flex-wrap gap-2">
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@yourcompany.com"
          aria-label="Email address"
          className="min-w-[240px] flex-1 rounded-[4px] border border-line-strong bg-panel px-3 py-2 text-[13px] text-ink"
        />
        <button
          type="submit"
          disabled={result.kind === 'sending'}
          className="rounded-[4px] border border-line-strong bg-accent px-4 py-2 text-[13px] font-medium text-accent-ink disabled:opacity-60"
        >
          {result.kind === 'sending' ? 'Sending…' : 'Join the waitlist'}
        </button>
      </form>

      <div className="mt-2 min-h-[1.5rem] text-[12.5px] leading-relaxed text-dim">
        {result.kind === 'stored' ? (
          <span>Recorded. Your address is stored on its own, with no link to any other data.</span>
        ) : null}
        {result.kind === 'not_configured' ? (
          <span>
            Waitlist storage is not connected on this deployment, so nothing was saved — we would
            rather say that than show you a green tick. Email{' '}
            <a className="underline" href="mailto:hello@leadproof.example">hello@leadproof.example</a> instead.
          </span>
        ) : null}
        {result.kind === 'error' ? <span>Could not record that ({result.message}). Please try again.</span> : null}
        {result.kind === 'idle' ? (
          <span>Email only. The waitlist lives in its own table with no foreign key to anything else.</span>
        ) : null}
      </div>
    </div>
  );
}
