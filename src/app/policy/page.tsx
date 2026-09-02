import { SiteHeader } from '@/components/site-header';
import { getClock, getPolicyVersions } from '@/app/_lib/source';
import { MARKETPLACE_LABEL, formatDateOnly, formatInstant } from '@/app/_lib/view-model';
import type { PolicyRuleRecord } from '@/app/_lib/view-model';
import { Code, Note, Panel, PanelBody, Pill, SimulatedBadge } from '@/components/ui';

const SCOPE_ORDER: readonly PolicyRuleRecord['scope'][] = ['PREREQUISITE', 'GROUND', 'BOUNDARY', 'DEFINITION'];

const SCOPE_LABEL: Record<PolicyRuleRecord['scope'], string> = {
  PREREQUISITE: 'Prerequisite gates',
  GROUND: 'Grounds',
  BOUNDARY: 'Boundaries and arithmetic',
  DEFINITION: 'Definitions and refusals',
};

export default function PolicyPage() {
  const clock = getClock();
  const versions = getPolicyVersions();

  return (
    <div className="min-h-dvh">
      <SiteHeader clockAt={clock} />
      <main className="mx-auto max-w-[1200px] space-y-5 px-4 py-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-[19px] font-semibold tracking-[-0.02em] text-ink">Policy viewer</h1>
            <p className="mt-1 max-w-[92ch] text-[13px] leading-relaxed text-dim">
              Policy is versioned data with a source capture, not a rule someone typed into the code.
              Every ground evaluation on a case page cites the version code you see here, and each
              version cites the URL it was captured from, the date of capture and the hash of the
              captured content — so you can check exactly which reading of the published policy
              produced a verdict.
            </p>
          </div>
          <SimulatedBadge />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-md border border-line bg-panel px-4 py-3">
            <Pill tone="supported" label="SOURCED" />
            <p className="mt-2 text-[13px] leading-relaxed text-dim">
              The published text says this. We are repeating it, not reading anything into it.
            </p>
          </div>
          <div className="rounded-md border border-line bg-panel px-4 py-3">
            <Pill tone="unproven" label="INTERPRETED" />
            <p className="mt-2 text-[13px] leading-relaxed text-dim">
              The published text is vaguer than a rule needs to be, and we had to choose a reading.
              Every one of these carries the reasoning for the choice, so you can disagree with it
              specifically rather than in general.
            </p>
          </div>
        </div>

        {versions.map((v) => (
          <Panel
            key={v.policy_version_id}
            id={v.version_code}
            title={`${MARKETPLACE_LABEL[v.marketplace]} · ${v.version_code}`}
            subtitle={
              <>
                Effective <span className="num">{formatDateOnly(v.effective_from)}</span> →{' '}
                <span className="num">{v.effective_to ? formatDateOnly(v.effective_to) : 'open'}</span> · last
                verified <span className="num">{formatDateOnly(v.verified_at)}</span> · id{' '}
                <Code>{v.policy_version_id}</Code>
              </>
            }
            right={<Pill tone={v.status === 'ACTIVE' ? 'supported' : 'neutral'} label={v.status} />}
          >
            <PanelBody className="space-y-4">
              <div>
                <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-mute">
                  Captured sources
                </h3>
                <ul className="mt-1.5 space-y-1.5">
                  {v.sources.map((s) => (
                    <li key={s.policy_source_id} className="rounded-[4px] border border-line bg-panel-2 px-3 py-2">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <Pill tone="neutral" label={s.source_role} />
                        <a
                          href={s.url}
                          rel="noreferrer noopener nofollow"
                          target="_blank"
                          className="break-all text-[12.5px] text-accent underline underline-offset-2"
                        >
                          {s.url}
                        </a>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-[11.5px] text-mute">
                        <span>
                          captured <span className="num text-dim">{formatInstant(s.captured_at)}</span>
                        </span>
                        <span>
                          published{' '}
                          <span className="num text-dim">{s.published_at ? formatDateOnly(s.published_at) : 'unstated'}</span>
                        </span>
                        <span>
                          sha256 <Code>{s.content_sha256}</Code>
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              {SCOPE_ORDER.map((scope) => {
                const rules = v.rules.filter((r) => r.scope === scope);
                if (rules.length === 0) return null;
                return (
                  <div key={scope}>
                    <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-mute">
                      {SCOPE_LABEL[scope]}
                    </h3>
                    <div className="scroll-x mt-1.5 overflow-hidden rounded-md border border-line">
                      <table className="lp-table">
                        <thead>
                          <tr>
                            <th style={{ width: '20%' }}>Rule</th>
                            <th>What it says</th>
                            <th style={{ width: '13%' }}>Tag</th>
                            <th style={{ width: '28%' }}>Where the reading came from</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rules.map((r) => (
                            <tr key={`${v.policy_version_id}-${r.rule_code}-${r.scope}`}>
                              <td className="bg-panel">
                                <span className="code text-ink">{r.rule_code}</span>
                                {r.ground_code ? <div className="code mt-0.5 text-mute">{r.ground_code}</div> : null}
                                {r.gate_code ? <div className="code mt-0.5 text-mute">{r.gate_code}</div> : null}
                              </td>
                              <td className="bg-panel max-w-[60ch] text-[12.5px] leading-relaxed text-ink">
                                {r.statement}
                              </td>
                              <td className="bg-panel">
                                <Pill
                                  tone={r.interpretation === 'SOURCED' ? 'supported' : 'unproven'}
                                  label={r.interpretation}
                                />
                              </td>
                              <td className="bg-panel max-w-[48ch] text-[12px] leading-relaxed text-dim">
                                {r.interpretation_note ?? (
                                  <span className="text-mute">Repeated from the captured text.</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </PanelBody>
          </Panel>
        ))}

        <Note>
          Policy applicability is per ground, not per run. Different grounds anchor to different
          instants — an Angi ground to lead delivery, a Thumbtack refund-request ground to the charge,
          the Thumbtack Numbers ground to when the customer submitted the request — so one charge can
          legitimately be evaluated against more than one policy version at once. That is why a case
          page lists policy versions as a set and never as a single number.
        </Note>

        <p className="pb-10 text-[12px] leading-relaxed text-mute">
          The URLs, capture dates and hashes on this page are simulated alongside everything else in
          this demo. In a live deployment each capture is an artifact with a stored hash, and a
          verdict produced under a superseded capture is marked stale and blocked from staging rather
          than quietly re-run under today&rsquo;s text.
        </p>
      </main>
    </div>
  );
}
