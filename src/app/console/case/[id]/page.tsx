import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCase, listCases } from '@/app/_lib/source';
import type { EvidenceFact } from '@/app/_lib/view-model';
import {
  ACTION_LABEL,
  FILING_WINDOW_LABEL,
  FUNDING_LABEL,
  GROUND_LABEL,
  MARKETPLACE_LABEL,
  MATCH_STATE_LABEL,
  NOTE_CODE_LABEL,
  SERVICE_LABEL,
  WORKFLOW_LABEL,
  explain,
  formatDelta,
  formatInstant,
  formatMoney,
  toneForFilingWindow,
  toneForGround,
  toneForMatch,
} from '@/app/_lib/view-model';
import { Code, KV, Note, Panel, PanelBody, Pill, SimulatedBadge, Stat } from '@/components/ui';
import { DecisionRecord, EvidenceRequests, GroundCard, PrerequisiteTable } from '@/components/case-blocks';
import { DraftPanel } from '@/components/draft-panel';

export function generateStaticParams(): { id: string }[] {
  return listCases().map((c) => ({ id: c.claim_case_id }));
}

export default async function CasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = getCase(id);
  if (!c) notFound();

  const run = c.run;
  const facts: ReadonlyMap<string, EvidenceFact> = new Map(c.facts.map((f) => [f.fact_id, f]));

  const refusalGrounds = run.grounds.filter((g) => g.policy_basis === 'EXPLICITLY_INELIGIBLE');
  const otherGrounds = run.grounds.filter((g) => g.policy_basis !== 'EXPLICITLY_INELIGIBLE');
  const engaged = otherGrounds.filter((g) => g.result !== 'NOT_APPLICABLE');
  const notEngaged = otherGrounds.filter((g) => g.result === 'NOT_APPLICABLE');

  const promoGap =
    c.recovery.recoverable_if_approved.amount_minor > c.recovery.cashable_if_approved.amount_minor;

  return (
    <div className="space-y-5">
      {/* ------------------------------------------------------------- header */}
      <div>
        <Link href="/console" className="text-[12.5px] text-dim underline-offset-2 hover:underline">
          ← Triage queue
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-ink">
              {MARKETPLACE_LABEL[c.marketplace]} charge <span className="num">{c.fee.external_fee_id}</span>
            </h1>
            <p className="mt-1 text-[13px] text-dim">
              {c.project_summary
                ? `${c.project_summary.customer_display_name} · ${SERVICE_LABEL[c.project_summary.service_task_id] ?? c.project_summary.service_task_id} · ${c.project_summary.city}, ${c.project_summary.state} ${c.project_summary.zip}`
                : 'No matched lead or customer project'}
            </p>
          </div>
          <SimulatedBadge />
        </div>
      </div>

      {/* -------------------------------------------------------- verdict strip */}
      <div className="rounded-md border border-line bg-panel">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
          <div>
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-mute">Engine verdict</div>
            <div className="mt-1 flex items-center gap-2">
              <Pill
                tone={run.submission_ready ? 'supported' : 'unproven'}
                label={run.submission_ready ? 'SUBMISSION READY' : 'NOT SUBMISSION READY'}
              />
              {run.submission_ready_ground_code ? (
                <span className="code text-dim">{run.submission_ready_ground_code}</span>
              ) : null}
            </div>
          </div>
          <div>
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-mute">Filing window</div>
            <div className="mt-1 flex items-center gap-2">
              <Pill tone={toneForFilingWindow(run.filing_window_state)} label={run.filing_window_state} />
              <span className="num text-[12px] text-dim">
                {run.filing_window_deadline_at
                  ? run.filing_window_state === 'EXPIRED'
                    ? `${run.filing_window_days_late ?? 0}d late · closed ${formatInstant(run.filing_window_deadline_at)}`
                    : `${formatDelta(run.clock_at, run.filing_window_deadline_at)} left · ${formatInstant(run.filing_window_deadline_at)}`
                  : '—'}
              </span>
            </div>
          </div>
          <div>
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-mute">Match</div>
            <div className="mt-1 flex items-center gap-2">
              <Pill tone={toneForMatch(run.match_state)} label={run.match_state} />
              <span className="text-[12px] text-dim">{MATCH_STATE_LABEL[run.match_state]}</span>
            </div>
          </div>
          <div>
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-mute">Workflow</div>
            <div className="mt-1 text-[12.5px] text-ink">{WORKFLOW_LABEL[c.workflow_state]}</div>
          </div>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-line px-4 py-2 text-[11.5px] text-mute">
          <span>
            run <Code>{run.run_id}</Code>
          </span>
          <span>
            engine <Code>{run.engine_version}</Code>
          </span>
          <span>
            injected clock <span className="num text-dim">{formatInstant(run.clock_at)}</span>
          </span>
          <span>
            policy versions{' '}
            {run.policy_version_codes.map((v, i) => (
              <span key={v}>
                {i > 0 ? ' · ' : ''}
                <Code>{v}</Code>
              </span>
            ))}
          </span>
          <span>
            output hash <Code>{run.output_hash.slice(0, 16)}…</Code>
          </span>
          <span>
            payload carries <Code>simulated: true</Code>
          </span>
        </div>
      </div>

      {/* ------------------------------------------------- fee / lead / project */}
      <div className="grid gap-3 lg:grid-cols-3">
        <Panel title="The charge">
          <PanelBody>
            <div className="grid gap-3 sm:grid-cols-2">
              <KV label="External fee id" value={c.fee.external_fee_id} mono />
              <KV label="Status" value={c.fee.fee_status} />
              <KV label="Amount" value={formatMoney(c.fee.amount)} mono />
              <KV label="Incurred at" value={formatInstant(c.fee.fee_incurred_at)} mono />
              <div className="sm:col-span-2">
                <div className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-mute">How it was funded</div>
                <ul className="mt-1 space-y-0.5">
                  {c.funding.map((f) => (
                    <li key={f.fee_funding_allocation_id} className="flex justify-between gap-3 text-[12.5px]">
                      <span className="text-dim">{FUNDING_LABEL[f.funding_kind]}</span>
                      <span className="num text-ink">{formatMoney(f.amount)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </PanelBody>
        </Panel>

        <Panel title="The matched lead">
          <PanelBody>
            {c.lead ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <KV label="External lead id" value={c.lead.external_lead_id} mono />
                <KV label="Source" value={c.lead.source_type} />
                <KV label="Delivered at" value={formatInstant(c.lead.lead_delivered_at)} mono />
                <KV label="Accepted at" value={formatInstant(c.lead.lead_accepted_at)} mono />
                <KV
                  label="Marketplace number"
                  value={c.lead.has_marketplace_number === null ? 'unknown' : c.lead.has_marketplace_number ? 'yes' : 'no'}
                />
                <KV label="Account time zone" value={c.account.iana_timezone} />
              </div>
            ) : (
              <Note tone="failed">
                This charge has no matched lead. Without a lead there is no{' '}
                <Code>lead_delivered_at</Code>, so no ground anchored on delivery can resolve — and the
                filing window keeps running.
              </Note>
            )}
          </PanelBody>
        </Panel>

        <Panel title="The customer project">
          <PanelBody>
            {c.project && c.project_summary ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <KV label="External project id" value={c.project.external_project_id} mono />
                <KV label="Customer" value={c.project_summary.customer_display_name} />
                <KV
                  label="Requested at"
                  value={formatInstant(c.project.customer_request_submitted_at)}
                  mono
                />
                <KV
                  label="Location"
                  value={`${c.project_summary.city}, ${c.project_summary.state} ${c.project_summary.zip}`}
                />
                <KV
                  label="Service"
                  value={SERVICE_LABEL[c.project_summary.service_task_id] ?? c.project_summary.service_task_id}
                />
                <KV
                  label="Requested date"
                  value={
                    c.project_summary.requested_date
                      ? `${c.project_summary.requested_date}${c.project_summary.date_flexible === false ? ' (not flexible)' : ''}`
                      : '—'
                  }
                />
              </div>
            ) : (
              <Note tone="failed">No customer project is matched to this charge.</Note>
            )}
          </PanelBody>
        </Panel>
      </div>

      {/* ---------------------------------------------------------------- money */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Charged" value={formatMoney(c.recovery.charged)} sub="simulated" />
        <Stat
          label="Recoverable if approved"
          value={formatMoney(c.recovery.recoverable_if_approved)}
          sub="engine figure — not summed here"
        />
        <Stat
          label="Cashable if approved"
          value={formatMoney(c.recovery.cashable_if_approved)}
          sub="card-funded portion only"
          tone={promoGap ? 'unproven' : 'supported'}
        />
        <Stat label="Recovered so far" value={formatMoney(c.recovery.recovered)} sub="posted credits" />
      </div>

      {promoGap ? (
        <Note tone="unproven">
          <strong className="font-semibold text-ink">This is not all cash.</strong> A refund restores the
          value the way the fee was paid. Only the card-funded part of this charge can ever come back
          as money; the rest returns as account credit, and account credit expires. Leadproof will not
          show you a promotional or courtesy credit as a recovery figure.
        </Note>
      ) : null}

      {/* ---------------------------------------------------- recommended actions */}
      <Panel
        title="Recommended actions"
        subtitle="Ranked, plural, and emitted by the engine. The automatic lane outranks a manual ground but never suppresses it."
      >
        <PanelBody>
          {run.recommended_actions.length === 0 ? (
            <p className="text-[13px] text-dim">
              No action. The engine emitted an empty action list for this charge — that is a state, not
              a gap.
            </p>
          ) : (
            <ol className="space-y-2">
              {run.recommended_actions.map((a) => (
                <li key={`${a.action_code}-${a.priority}`} className="rounded-md border border-line bg-panel-2 px-3 py-2">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="num text-[11px] text-mute">P{a.priority}</span>
                    <span className="text-[13px] font-medium text-ink">{ACTION_LABEL[a.action_code]}</span>
                    <span className="code text-mute">{a.action_code}</span>
                    {a.ground_code ? <span className="code text-dim">{a.ground_code}</span> : null}
                    {a.due_at ? (
                      <span className="num ml-auto text-[11.5px] text-dim">due {formatInstant(a.due_at)}</span>
                    ) : null}
                  </div>
                  {a.blocked_by_predicate_codes.length > 0 ? (
                    <div className="mt-1 text-[12px] text-dim">
                      Blocked by{' '}
                      {a.blocked_by_predicate_codes.map((p, i) => (
                        <span key={p}>
                          {i > 0 ? ', ' : ''}
                          <Code>{p}</Code>
                        </span>
                      ))}
                    </div>
                  ) : null}
                </li>
              ))}
            </ol>
          )}

          {run.prevention ? (
            <div className="mt-3 border-t border-line pt-3">
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-mute">
                Could this have been prevented?
              </div>
              <p className="mt-1 text-[12.5px] text-dim">
                <span className="code text-ink">{run.prevention.outcome}</span>
                {run.prevention.setting_type ? (
                  <>
                    {' '}
                    · setting <Code>{run.prevention.setting_type}</Code>
                  </>
                ) : null}{' '}
                · <span className="code">{run.prevention.rationale_code}</span>
              </p>
            </div>
          ) : null}
        </PanelBody>
      </Panel>

      {/* --------------------------------------------------------- prerequisites */}
      <Panel
        title="Prerequisite gates"
        subtitle="Gates never change a ground result — grounds are evaluated independently so no information is lost. A gate acts only on whether a request can be staged, and on what you are told to do next."
      >
        <PrerequisiteTable gates={run.prerequisites} />
      </Panel>

      {/* --------------------------------------------------------------- grounds */}
      <div>
        <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
              Every ground, evaluated
            </h2>
            <p className="mt-0.5 max-w-[86ch] text-[13px] leading-relaxed text-dim">
              All {run.grounds.length} grounds published for this marketplace were evaluated against
              this charge, including the ones that failed. A refusal on one ground never suppresses
              another.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          {engaged.map((g) => (
            <GroundCard key={g.ground_code} g={g} facts={facts} defaultOpen />
          ))}
        </div>

        {notEngaged.length > 0 ? (
          <details className="mt-2 rounded-md border border-line bg-panel">
            <summary className="cursor-pointer px-4 py-2.5 text-[12.5px] text-dim">
              {notEngaged.length} ground{notEngaged.length === 1 ? '' : 's'} this charge does not engage
              — shown, not hidden
            </summary>
            <div className="space-y-2 border-t border-line px-3 py-3">
              {notEngaged.map((g) => (
                <GroundCard key={g.ground_code} g={g} facts={facts} defaultOpen={false} />
              ))}
            </div>
          </details>
        ) : null}
      </div>

      {/* -------------------------------------------------------------- refusals */}
      <div>
        <div className="mb-2">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
            Grounds we refuse to file — on this same charge
          </h2>
          <p className="mt-0.5 max-w-[86ch] text-[13px] leading-relaxed text-dim">
            These five are evaluated on every charge and are always <Code>FAILED</Code>, because both
            marketplaces publish them as reasons they do not credit. They sit here, next to whatever
            this charge does support, because that contrast is the product. A charge can be
            genuinely refundable on one ground and genuinely not on another.
          </p>
        </div>
        <div className="space-y-2">
          {refusalGrounds.map((g) => (
            <GroundCard key={g.ground_code} g={g} facts={facts} defaultOpen={false} />
          ))}
        </div>
      </div>

      {/* ------------------------------------------------------ evidence requests */}
      <EvidenceRequests c={c} />

      {/* -------------------------------------------------------- decision record */}
      <Panel
        title="Decision record"
        subtitle="Ordered: predicate → input anchor → evidence → rule version → result. This is the record the engine wrote, replayable against the same inputs and the same injected clock."
        right={<Code>{run.output_hash.slice(0, 16)}…</Code>}
      >
        <DecisionRecord c={c} />
      </Panel>

      {/* ----------------------------------------------------------------- draft */}
      {c.draft ? (
        <DraftPanel draft={c.draft} />
      ) : (
        <Panel
          title="No draft for this charge"
          subtitle="A draft is only compiled where the engine marked the charge submission-ready on a refund-request ground. Here is the record it produced instead."
        >
          <PanelBody className="space-y-3">
            <div className="scroll-x overflow-hidden rounded-md border border-line">
              <table className="lp-table">
                <tbody>
                  <tr>
                    <td className="bg-panel text-[12.5px] text-dim">Filing window</td>
                    <td className="bg-panel">
                      <Pill tone={toneForFilingWindow(run.filing_window_state)} label={run.filing_window_state} />{' '}
                      <span className="text-[12.5px] text-dim">{FILING_WINDOW_LABEL[run.filing_window_state]}</span>
                    </td>
                  </tr>
                  <tr>
                    <td className="bg-panel text-[12.5px] text-dim">Match state</td>
                    <td className="bg-panel">
                      <Pill tone={toneForMatch(run.match_state)} label={run.match_state} />{' '}
                      <span className="text-[12.5px] text-dim">{MATCH_STATE_LABEL[run.match_state]}</span>
                    </td>
                  </tr>
                  {run.prerequisites
                    .filter((g) => g.result !== 'PASS' && g.result !== 'NOT_APPLICABLE')
                    .map((g) => (
                      <tr key={g.gate_code}>
                        <td className="bg-panel text-[12.5px] text-dim">
                          Gate <Code>{g.gate_code}</Code>
                        </td>
                        <td className="bg-panel">
                          <Pill tone={g.result === 'FAIL' ? 'failed' : 'unproven'} label={g.result} />{' '}
                          <span className="text-[12.5px] text-dim">{explain(g.reason_code)}</span>
                        </td>
                      </tr>
                    ))}
                  {engaged.map((g) => (
                    <tr key={g.ground_code}>
                      <td className="bg-panel text-[12.5px] text-dim">
                        Ground <Code>{g.ground_code}</Code>
                      </td>
                      <td className="bg-panel">
                        <Pill tone={toneForGround(g.result)} label={g.result} />{' '}
                        <span className="text-[12.5px] text-dim">{GROUND_LABEL[g.ground_code]}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Note>
              Leadproof will not write a request it cannot back. Where the record above does not
              support a filing, the honest output is this page rather than a document that reads well
              and falls apart on review.
            </Note>
          </PanelBody>
        </Panel>
      )}

      {/* ----------------------------------------------------------------- notes */}
      <Panel
        title="Case notes"
        subtitle="Notes are a closed code list. There is no free-text field anywhere in Leadproof, so nothing a person types can carry data the system was not built to hold."
      >
        <PanelBody>
          {c.operator_notes.length === 0 ? (
            <p className="text-[13px] text-mute">No notes recorded on this case.</p>
          ) : (
            <ul className="space-y-1.5">
              {c.operator_notes.map((n) => (
                <li key={n.case_event_id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px]">
                  <span className="num text-mute">{formatInstant(n.occurred_at)}</span>
                  <span className="text-ink">{NOTE_CODE_LABEL[n.note_code]}</span>
                  <span className="code text-mute">{n.note_code}</span>
                  <span className="text-mute">· {n.actor_label}</span>
                </li>
              ))}
            </ul>
          )}
        </PanelBody>
      </Panel>
    </div>
  );
}
