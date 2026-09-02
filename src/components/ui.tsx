/**
 * LEADPROOF — shared presentation primitives (Agent 8).
 * Server components. Nothing here reads a clock or computes a result.
 */

import type { ReactNode } from 'react';
import type { PillTone } from '@/app/_lib/view-model';

const TONE_CLASS: Record<PillTone, string> = {
  supported: 'pill-supported',
  failed: 'pill-failed',
  unproven: 'pill-unproven',
  conflict: 'pill-conflict',
  neutral: 'pill-neutral',
  info: 'pill-info',
};

const RAIL_CLASS: Record<PillTone, string> = {
  supported: 'rail-supported',
  failed: 'rail-failed',
  unproven: 'rail-unproven',
  conflict: 'rail-conflict',
  neutral: 'rail-neutral',
  info: 'rail-neutral',
};

/** Colour is never the only signal — a Pill always carries its label text. */
export function Pill({ tone, label }: { tone: PillTone; label: string }) {
  return <span className={`pill ${TONE_CLASS[tone]}`}>{label}</span>;
}

export function railClass(tone: PillTone): string {
  return RAIL_CLASS[tone];
}

/**
 * Present anywhere money, an outcome or a verdict appears. The same flag rides in the payload
 * (`simulated: true` on every run, ledger view and coverage account) — this badge is the chrome,
 * not the enforcement.
 */
export function SimulatedBadge({ note }: { note?: string }) {
  return (
    <span className="pill pill-sim" title={note ?? 'All data in Leadproof is simulated.'}>
      SIMULATED
    </span>
  );
}

export function Panel({
  title,
  subtitle,
  right,
  children,
  id,
}: {
  title?: string;
  subtitle?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  id?: string;
}) {
  return (
    <section id={id} className="rounded-md border border-line bg-panel">
      {title ? (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-[13px] font-semibold tracking-[0.02em] text-ink">{title}</h2>
            {subtitle ? <div className="mt-1 max-w-[70ch] text-[12.5px] leading-relaxed text-dim">{subtitle}</div> : null}
          </div>
          {right ? <div className="flex shrink-0 items-center gap-2">{right}</div> : null}
        </header>
      ) : null}
      {children}
    </section>
  );
}

export function PanelBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={`px-4 py-3 ${className ?? ''}`}>{children}</div>;
}

export function KV({
  label,
  value,
  mono,
  hint,
}: {
  label: string;
  value: ReactNode;
  mono?: boolean;
  hint?: string;
}) {
  return (
    <div className="min-w-0">
      <div className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-mute">{label}</div>
      <div className={`mt-0.5 break-words text-[13px] text-ink ${mono ? 'num' : ''}`}>{value}</div>
      {hint ? <div className="mt-0.5 text-[11.5px] leading-snug text-mute">{hint}</div> : null}
    </div>
  );
}

export function Code({ children }: { children: ReactNode }) {
  return <span className="code rounded-[3px] border border-line bg-panel-2 px-1 py-px text-dim">{children}</span>;
}

export function Note({ children, tone = 'neutral' }: { children: ReactNode; tone?: PillTone }) {
  const border =
    tone === 'failed'
      ? 'border-l-[3px] border-l-[color:var(--st-failed-bd)]'
      : tone === 'unproven'
        ? 'border-l-[3px] border-l-[color:var(--st-unproven-bd)]'
        : tone === 'supported'
          ? 'border-l-[3px] border-l-[color:var(--st-supported-bd)]'
          : tone === 'conflict'
            ? 'border-l-[3px] border-l-[color:var(--st-conflict-bd)]'
            : 'border-l-[3px] border-l-[color:var(--line-strong)]';
  return (
    <div className={`rounded-r-[3px] bg-panel-2 px-3 py-2 text-[12.5px] leading-relaxed text-dim ${border}`}>
      {children}
    </div>
  );
}

export function SectionHeading({ n, title, blurb }: { n: string; title: string; blurb?: string }) {
  return (
    <div className="mb-3">
      <div className="flex items-baseline gap-2">
        <span className="num text-[11px] font-semibold text-mute">{n}</span>
        <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">{title}</h2>
      </div>
      {blurb ? <p className="mt-1 max-w-[78ch] text-[13px] leading-relaxed text-dim">{blurb}</p> : null}
    </div>
  );
}

export function Stat({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: PillTone;
}) {
  const color =
    tone === 'supported'
      ? 'text-[color:var(--st-supported-fg)]'
      : tone === 'failed'
        ? 'text-[color:var(--st-failed-fg)]'
        : tone === 'unproven'
          ? 'text-[color:var(--st-unproven-fg)]'
          : 'text-ink';
  return (
    <div className="rounded-md border border-line bg-panel px-3 py-2.5">
      <div className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-mute">{label}</div>
      <div className={`num mt-1 text-[19px] font-semibold tracking-[-0.01em] ${color}`}>{value}</div>
      {sub ? <div className="mt-0.5 text-[11.5px] leading-snug text-mute">{sub}</div> : null}
    </div>
  );
}
