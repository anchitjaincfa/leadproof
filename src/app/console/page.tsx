import Link from 'next/link';
import { getClock, listQueue } from '@/app/_lib/source';
import {
  ACTION_LABEL,
  FILING_WINDOW_LABEL,
  GROUND_LABEL,
  MARKETPLACE_LABEL,
  SERVICE_LABEL,
  formatDelta,
  formatInstant,
  formatMoney,
  toneForFilingWindow,
  toneForGround,
  toneForMatch,
} from '@/app/_lib/view-model';
import type { QueueRow } from '@/app/_lib/view-model';
import { Note, Panel, Pill, SimulatedBadge, Stat } from '@/components/ui';

function Deadline({ row }: { row: QueueRow }) {
  if (!row.filing_window_deadline_at) {
    return <span className="text-mute">—</span>;
  }
  const expired = row.filing_window_state === 'EXPIRED';
  return (
    <div>
      <div className="num text-[12.5px] text-ink">
        {expired
          ? `${row.filing_window_days_late ?? 0}d late`
          : `${formatDelta(row.clock_at, row.filing_window_deadline_at)} left`}
      </div>
      <div className="num text-[11px] text-mute">{formatInstant(row.filing_window_deadline_at)}</div>
    </div>
  );
}

function QueueTable({ rows }: { rows: readonly QueueRow[] }) {
  return (
    <div className="scroll-x">
      <table className="lp-table">
        <thead>
          <tr>
            <th>Marketplace</th>
            <th>Charge</th>
            <th className="text-right">Charged</th>
            <th className="text-right">Recoverable</th>
            <th>Deadline</th>
            <th>Window</th>
            <th>Match</th>
            <th>Strongest ground</th>
            <th>Next action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.claim_case_id}>
              <td className="whitespace-nowrap bg-panel">
                <span className="text-[12.5px] font-medium text-ink">{MARKETPLACE_LABEL[row.marketplace]}</span>
              </td>
              <td className="bg-panel">
                <Link href={`/console/case/${row.claim_case_id}`} className="block min-w-[190px]">
                  <span className="num text-[12.5px] font-medium text-ink underline-offset-2 hover:underline">
                    {row.external_fee_id}
                  </span>
                  <span className="block text-[11.5px] text-mute">
                    {row.customer_display_name ?? 'No matched customer'}
                    {row.service_task_id ? ` · ${SERVICE_LABEL[row.service_task_id] ?? row.service_task_id}` : ''}
                  </span>
                </Link>
              </td>
              <td className="num whitespace-nowrap bg-panel text-right text-[12.5px] text-ink">
                {formatMoney(row.amount)}
              </td>
              <td className="whitespace-nowrap bg-panel text-right">
                <div className="num text-[12.5px] text-ink">{formatMoney(row.recoverable_if_approved)}</div>
                <div className="num text-[11px] text-mute">
                  {formatMoney(row.cashable_if_approved)} cashable
                </div>
              </td>
              <td className="whitespace-nowrap bg-panel">
                <Deadline row={row} />
              </td>
              <td className="whitespace-nowrap bg-panel">
                <Pill tone={toneForFilingWindow(row.filing_window_state)} label={row.filing_window_state} />
                <div className="mt-0.5 text-[11px] text-mute">{FILING_WINDOW_LABEL[row.filing_window_state]}</div>
              </td>
              <td className="whitespace-nowrap bg-panel">
                <Pill tone={toneForMatch(row.match_state)} label={row.match_state} />
              </td>
              <td className="bg-panel">
                {row.best_ground_code && row.best_ground_result ? (
                  <div className="min-w-[220px]">
                    <Pill tone={toneForGround(row.best_ground_result)} label={row.best_ground_result} />
                    <div className="mt-0.5 text-[11.5px] leading-snug text-dim">
                      {GROUND_LABEL[row.best_ground_code]}
                    </div>
                    <div className="code mt-0.5 text-mute">{row.best_ground_code}</div>
                  </div>
                ) : (
                  <span className="text-[12px] text-mute">No ground reaches this charge yet</span>
                )}
              </td>
              <td className="bg-panel">
                {row.recommended_actions.length === 0 ? (
                  <span className="text-[12px] text-mute">Nothing to do</span>
                ) : (
                  <ul className="min-w-[190px] space-y-1">
                    {row.recommended_actions.map((a) => (
                      <li key={`${row.claim_case_id}-${a.action_code}-${a.priority}`}>
                        <span className="text-[12.5px] font-medium text-ink">{ACTION_LABEL[a.action_code]}</span>
                        {a.blocked_by_predicate_codes.length > 0 ? (
                          <span className="code block text-mute">
                            blocked by {a.blocked_by_predicate_codes.join(', ')}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ConsolePage() {
  const clock = getClock();
  const rows = listQueue();
  const matched = rows.filter((r) => r.match_state !== 'UNMATCHED');
  const unmatched = rows.filter((r) => r.match_state === 'UNMATCHED');

  const ready = rows.filter((r) => r.submission_ready).length;
  const needsEvidence = rows.filter((r) =>
    r.recommended_actions.some((a) => a.action_code === 'COLLECT_EVIDENCE'),
  ).length;
  const review = rows.filter((r) => r.recommended_actions.some((a) => a.action_code === 'MANUAL_REVIEW')).length;
  const automatic = rows.filter((r) =>
    r.recommended_actions.some(
      (a) => a.action_code === 'WAIT_AUTO_REFUND' || a.action_code === 'RECONCILE_EXPECTED_AUTO_REFUND',
    ),
  ).length;
  const expired = rows.filter((r) => r.filing_window_state === 'EXPIRED').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[19px] font-semibold tracking-[-0.02em] text-ink">Triage queue</h1>
          <p className="mt-1 max-w-[80ch] text-[13px] leading-relaxed text-dim">
            Ordered by filing deadline, then by what is recoverable, then by how strong the evidence
            already is. Deadlines are measured from the engine&rsquo;s injected clock,{' '}
            <span className="num">{formatInstant(clock)}</span> — not from your browser.
          </p>
        </div>
        <SimulatedBadge />
      </div>

      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Stat label="Ready to file" value={String(ready)} sub="supported, in window, gates pass" tone="supported" />
        <Stat label="Needs evidence" value={String(needsEvidence)} sub="a named predicate is unproven" tone="unproven" />
        <Stat label="Manual review" value={String(review)} sub="conflict or discretionary" />
        <Stat label="Automatic lane" value={String(automatic)} sub="nothing to file — watch for the credit" />
        <Stat label="Window closed" value={String(expired)} sub="kept visible, not deleted" tone="failed" />
      </div>

      <Panel
        title={`Matched charges (${matched.length})`}
        subtitle="A charge with a confirmed lead has an anchor instant, so every ground can be evaluated against the policy version in force at that instant."
      >
        <QueueTable rows={matched} />
      </Panel>

      <Panel
        title={`Unmatched charges (${unmatched.length})`}
        subtitle="These are not hidden, and they are not zero-value. A charge with no matched lead has no anchor, so no ground can resolve — but the filing window is still running down."
        right={<Pill tone="failed" label="FIRST-CLASS QUEUE" />}
      >
        <QueueTable rows={unmatched} />
      </Panel>

      <Note>
        Nothing on this page is recomputed by the interface. The window state, the match state, the
        ground result, the recoverable amount and the recommended actions are all read from the
        evaluation run exactly as the engine emitted them. The only thing the console decides is the
        order of the rows.
      </Note>
    </div>
  );
}
