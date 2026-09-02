import { getClock, getCoverage } from '@/app/_lib/source';
import { GAP_CONSEQUENCE } from '@/app/_lib/data/coverage';
import {
  COVERAGE_STREAM_BLURB,
  COVERAGE_STREAM_LABEL,
  MARKETPLACE_LABEL,
  formatDateOnly,
  formatInstant,
  toneForCoverage,
} from '@/app/_lib/view-model';
import type { CoverageInterval, CoverageStream } from '@/app/_lib/view-model';
import { Code, Note, Panel, PanelBody, Pill, SimulatedBadge } from '@/components/ui';

const STREAM_ORDER: readonly CoverageStream[] = [
  'BILLING',
  'LEADS',
  'SETTINGS',
  'OWN_MESSAGES',
  'PROJECT_RESPONSE_STATUS',
  'TELEPHONY',
];

const DOMAIN_START = '2026-06-01T00:00:00.000Z';

const SEG_CLASS: Record<CoverageInterval['status'], string> = {
  COMPLETE: 'bg-[color:var(--st-supported-bd)]',
  PARTIAL: 'bg-[color:var(--st-unproven-bd)]',
  GAP: 'bg-[color:var(--st-failed-bd)]',
  UNSUPPORTED: 'bg-[color:var(--st-neutral-bd)]',
};

/** Pure layout arithmetic over two engine instants. No ambient clock is read. */
function position(start: string, end: string | null, domainStart: string, domainEnd: string) {
  const d0 = new Date(domainStart).getTime();
  const d1 = new Date(domainEnd).getTime();
  const span = d1 - d0;
  const s = Math.max(new Date(start).getTime(), d0);
  const e = Math.min(end ? new Date(end).getTime() : d1, d1);
  const left = ((s - d0) / span) * 100;
  const width = Math.max(((e - s) / span) * 100, 0.6);
  return { left, width: Math.min(width, 100 - left) };
}

export default function CoveragePage() {
  const clock = getClock();
  const accounts = getCoverage();
  const gapReasons = new Set<string>();
  for (const a of accounts) for (const i of a.intervals) if (i.gap_reason) gapReasons.add(i.gap_reason);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[19px] font-semibold tracking-[-0.02em] text-ink">Evidence coverage</h1>
          <p className="mt-1 max-w-[86ch] text-[13px] leading-relaxed text-dim">
            Leadproof protects you from the day you connect it. It cannot rewrite your back
            catalogue. Coverage is tracked per marketplace account and per stream — never as one
            number for the business — because a predicate consumes the stream it actually depends on.
          </p>
        </div>
        <SimulatedBadge />
      </div>

      <div className="flex flex-wrap gap-2">
        <Pill tone="supported" label="COMPLETE" />
        <Pill tone="unproven" label="PARTIAL" />
        <Pill tone="failed" label="GAP" />
        <Pill tone="neutral" label="UNSUPPORTED" />
        <span className="text-[12px] text-mute">
          Window {formatDateOnly(DOMAIN_START)} → {formatDateOnly(clock)} (engine clock)
        </span>
      </div>

      {accounts.map((a) => (
        <Panel
          key={a.marketplace_account_id}
          title={`${MARKETPLACE_LABEL[a.marketplace]} · ${a.external_account_id}`}
          subtitle={
            <>
              Connected <span className="num">{formatInstant(a.connected_at)}</span> · time zone{' '}
              <Code>{a.iana_timezone}</Code> · the record starts at{' '}
              <span className="num">{formatInstant(a.earliest_covered_at)}</span> and nothing before that
              can be proven from this account.
            </>
          }
          right={<SimulatedBadge />}
        >
          <PanelBody className="space-y-4">
            {STREAM_ORDER.map((stream) => {
              const intervals = a.intervals.filter((i) => i.stream === stream);
              if (intervals.length === 0) return null;
              return (
                <div key={stream}>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <div>
                      <span className="text-[13px] font-medium text-ink">{COVERAGE_STREAM_LABEL[stream]}</span>{' '}
                      <span className="code text-mute">{stream}</span>
                    </div>
                    <span className="max-w-[60ch] text-[11.5px] text-mute">{COVERAGE_STREAM_BLURB[stream]}</span>
                  </div>

                  <div className="relative mt-1.5 h-6 overflow-hidden rounded-[3px] border border-line bg-panel-2">
                    {intervals.map((i) => {
                      const p = position(i.starts_at, i.ends_at, DOMAIN_START, clock);
                      return (
                        <div
                          key={`${i.stream}-${i.starts_at}`}
                          className={`absolute top-0 h-full ${SEG_CLASS[i.status]}`}
                          style={{ left: `${p.left}%`, width: `${p.width}%` }}
                          title={`${i.status} · ${formatInstant(i.starts_at)} → ${i.ends_at ? formatInstant(i.ends_at) : 'open'}`}
                        />
                      );
                    })}
                  </div>

                  <ul className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1">
                    {intervals.map((i) => (
                      <li key={`lg-${i.stream}-${i.starts_at}`} className="flex items-center gap-2">
                        <Pill tone={toneForCoverage(i.status)} label={i.status} />
                        <span className="num text-[11.5px] text-dim">
                          {formatDateOnly(i.starts_at)} → {i.ends_at ? formatDateOnly(i.ends_at) : 'now'}
                        </span>
                        {i.gap_reason ? <span className="code text-mute">{i.gap_reason}</span> : null}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </PanelBody>
        </Panel>
      ))}

      <Panel
        title="What each gap actually costs you"
        subtitle="A gap is not an outage notice. It is the reason a specific ground will read UNPROVEN on a specific charge."
      >
        <PanelBody className="space-y-2">
          {[...gapReasons].map((r) => (
            <div key={r} className="rounded-md border border-line bg-panel-2 px-3 py-2">
              <span className="code text-ink">{r}</span>
              <p className="mt-1 max-w-[92ch] text-[12.5px] leading-relaxed text-dim">
                {GAP_CONSEQUENCE[r] ?? 'No consequence recorded for this gap.'}
              </p>
            </div>
          ))}
        </PanelBody>
      </Panel>

      <Note>
        There is no charge-level &ldquo;covered&rdquo; flag anywhere in this product. Coverage is
        consumed one predicate at a time, through how well an artifact fits the anchor instant and
        whether the stream is complete enough to carry a negative claim. That is why a lead delivered
        before you connected can still be partly provable, and why a settings snapshot taken today
        proves nothing about last month.
      </Note>
    </div>
  );
}
