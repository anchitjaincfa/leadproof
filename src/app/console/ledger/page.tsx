import { getLedger } from '@/app/_lib/source';
import { NON_CASHABLE_REASON_TEXT, TASK_TYPE_TEXT } from '@/app/_lib/data/ledger';
import {
  MARKETPLACE_LABEL,
  NOTE_CODE_LABEL,
  TRANSACTION_LABEL,
  formatDelta,
  formatInstant,
  formatMoney,
} from '@/app/_lib/view-model';
import { Code, Note, Panel, PanelBody, Pill, SimulatedBadge, Stat } from '@/components/ui';

export default function LedgerPage() {
  const l = getLedger();

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[19px] font-semibold tracking-[-0.02em] text-ink">Recovery ledger</h1>
          <p className="mt-1 max-w-[88ch] text-[13px] leading-relaxed text-dim">
            Every figure here is derived from financial transactions and their funding links, by the
            ledger engine — not summed by this page. The distinction that matters is{' '}
            <strong className="font-semibold text-ink">cashable</strong> against{' '}
            <strong className="font-semibold text-ink">account credit</strong>: a refund restores value
            the way the fee was paid, so only the card-funded portion can ever come back as money.
          </p>
        </div>
        <SimulatedBadge />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Charged (90 days)" value={formatMoney(l.totals.charged)} sub="all lead fees" />
        <Stat label="Recovered" value={formatMoney(l.totals.recovered)} sub="net of reversals" tone="supported" />
        <Stat
          label="Cashable"
          value={formatMoney(l.totals.cashable)}
          sub="card-funded portion only"
          tone="supported"
        />
        <Stat
          label="Account credit"
          value={formatMoney(l.totals.account_credit)}
          sub="not cash — and it expires"
          tone="unproven"
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Already cashed out" value={formatMoney(l.totals.cashed_out)} />
        <Stat label="Expected, not yet posted" value={formatMoney(l.totals.pending_expected)} sub="automatic lane" />
        <Stat label="Credit expired unused" value={formatMoney(l.totals.credit_expired)} />
      </div>

      <Note tone="unproven">
        <strong className="font-semibold text-ink">A promotional credit is never cash.</strong> Where a
        fee was paid with promotional or courtesy credit, or drawn from a prepaid package, a
        successful refund puts that value back where it came from. Leadproof allocates every recovered
        cent against the specific funding it came from, most-cashable first, so a partial recovery of
        a mixed-funded fee splits the same way every time.
      </Note>

      <Panel title="By marketplace">
        <div className="scroll-x">
          <table className="lp-table">
            <thead>
              <tr>
                <th>Marketplace</th>
                <th className="text-right">Charged</th>
                <th className="text-right">Recovered</th>
                <th className="text-right">Cashable</th>
                <th className="text-right">Account credit</th>
                <th className="text-right">Cashed out</th>
                <th className="text-right">Expected</th>
              </tr>
            </thead>
            <tbody>
              {l.by_marketplace.map((m) => (
                <tr key={m.marketplace}>
                  <td className="bg-panel text-[12.5px] font-medium text-ink">{MARKETPLACE_LABEL[m.marketplace]}</td>
                  <td className="num bg-panel text-right text-[12.5px] text-ink">{formatMoney(m.totals.charged)}</td>
                  <td className="num bg-panel text-right text-[12.5px] text-ink">{formatMoney(m.totals.recovered)}</td>
                  <td className="num bg-panel text-right text-[12.5px] text-[color:var(--st-supported-fg)]">
                    {formatMoney(m.totals.cashable)}
                  </td>
                  <td className="num bg-panel text-right text-[12.5px] text-[color:var(--st-unproven-fg)]">
                    {formatMoney(m.totals.account_credit)}
                  </td>
                  <td className="num bg-panel text-right text-[12.5px] text-dim">{formatMoney(m.totals.cashed_out)}</td>
                  <td className="num bg-panel text-right text-[12.5px] text-dim">
                    {formatMoney(m.totals.pending_expected)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel
        title="Open tasks"
        subtitle="Money that needs a human before a window closes. Notes are a closed code list."
      >
        <div className="scroll-x">
          <table className="lp-table">
            <thead>
              <tr>
                <th>Task</th>
                <th>Marketplace</th>
                <th className="text-right">Amount</th>
                <th>Due</th>
                <th>Time left</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              {l.tasks.map((t) => (
                <tr key={t.task_id}>
                  <td className="bg-panel">
                    <span className="code text-ink">{t.task_type}</span>
                    <p className="mt-1 max-w-[52ch] text-[12px] leading-snug text-dim">
                      {TASK_TYPE_TEXT[t.task_type] ?? ''}
                    </p>
                  </td>
                  <td className="bg-panel text-[12.5px] text-dim">{MARKETPLACE_LABEL[t.marketplace]}</td>
                  <td className="num bg-panel text-right text-[12.5px] text-ink">{formatMoney(t.amount)}</td>
                  <td className="num bg-panel text-[12px] text-dim">{formatInstant(t.due_at)}</td>
                  <td className="num bg-panel text-[12px] text-dim">{formatDelta(l.clock_at, t.due_at)}</td>
                  <td className="bg-panel">
                    <div className="text-[12.5px] text-ink">{NOTE_CODE_LABEL[t.note_code]}</div>
                    <span className="code text-mute">{t.note_code}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel
        title="Recovery-side transactions"
        subtitle="Credits, cash-outs and reversals. Charges themselves live in the triage queue."
      >
        <div className="scroll-x">
          <table className="lp-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Kind</th>
                <th>Marketplace</th>
                <th>Against charge</th>
                <th className="text-right">Amount</th>
                <th className="text-right">Cashable</th>
                <th className="text-right">Not cashable</th>
                <th>Why / expiry</th>
              </tr>
            </thead>
            <tbody>
              {l.lines.map((line) => (
                <tr key={line.transaction.financial_transaction_id}>
                  <td className="num bg-panel text-[12px] text-dim">{formatInstant(line.transaction.occurred_at)}</td>
                  <td className="bg-panel">
                    <div className="text-[12.5px] text-ink">{TRANSACTION_LABEL[line.transaction.transaction_kind]}</div>
                    <div className="flex flex-wrap gap-1">
                      <span className="code text-mute">{line.transaction.direction}</span>
                      {line.reversed ? <Pill tone="failed" label="REVERSED" /> : null}
                      {line.transaction.reverses_transaction_id ? (
                        <span className="code text-mute">reverses {line.transaction.reverses_transaction_id}</span>
                      ) : null}
                    </div>
                  </td>
                  <td className="bg-panel text-[12.5px] text-dim">{MARKETPLACE_LABEL[line.marketplace]}</td>
                  <td className="bg-panel">
                    {line.lead_fee_external_id ? (
                      <span className="num text-[12px] text-dim">{line.lead_fee_external_id}</span>
                    ) : (
                      <span className="text-[12px] text-mute">—</span>
                    )}
                  </td>
                  <td className="num bg-panel text-right text-[12.5px] text-ink">{formatMoney(line.transaction.amount)}</td>
                  <td className="num bg-panel text-right text-[12.5px] text-[color:var(--st-supported-fg)]">
                    {formatMoney(line.cashable)}
                  </td>
                  <td className="num bg-panel text-right text-[12.5px] text-[color:var(--st-unproven-fg)]">
                    {formatMoney(line.non_cashable)}
                  </td>
                  <td className="bg-panel max-w-[42ch]">
                    {line.non_cashable_reason_code ? (
                      <>
                        <span className="code text-mute">{line.non_cashable_reason_code}</span>
                        <p className="mt-1 text-[12px] leading-snug text-dim">
                          {NON_CASHABLE_REASON_TEXT[line.non_cashable_reason_code] ?? ''}
                        </p>
                      </>
                    ) : line.transaction.expires_at ? (
                      <span className="num text-[12px] text-dim">
                        expires {formatInstant(line.transaction.expires_at)}
                      </span>
                    ) : (
                      <span className="text-[12px] text-mute">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <PanelBody>
          <Note tone="failed">
            The reversal on <Code>txn-t-r3</Code> landed after part of that credit had already been
            cashed out. Leadproof accepted the reversal and raised a{' '}
            <Code>RECOVERY_OVER_ALLOCATED</Code> task rather than rejecting it — refusing a real
            reversal to protect an internal invariant would be the wrong model, and quietly absorbing
            it would corrupt every total on this page.
          </Note>
        </PanelBody>
      </Panel>
    </div>
  );
}
