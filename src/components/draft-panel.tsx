import type { DraftRecord } from '@/app/_lib/view-model';
import { PREDICATE_LABEL, RESOLUTION_PATH_LABEL } from '@/app/_lib/view-model';
import { Code, Note, Panel, PanelBody, Pill, SimulatedBadge } from './ui';
import { CopyButton } from './copy-button';
import { DraftActions } from './draft-actions';

export function DraftPanel({ draft }: { draft: DraftRecord }) {
  const bodyText = draft.sentences.map((s) => s.text).join(' ');
  const fieldsText = draft.submission_fields.map((f) => `${f.field_label}: ${f.field_value}`).join('\n');
  const fullText = `${fieldsText}\n\n${bodyText}`;

  return (
    <Panel
      title="Submission-ready draft"
      subtitle={
        <>
          {RESOLUTION_PATH_LABEL[draft.resolution_path]} · ground <Code>{draft.ground_code}</Code> · draft{' '}
          <Code>{draft.draft_version_id}</Code> · payload hash <Code>{draft.payload_hash}</Code>
        </>
      }
      right={
        <>
          <SimulatedBadge />
          <CopyButton text={fullText} label="Copy fields + draft" />
        </>
      }
    >
      <PanelBody className="space-y-4">
        <div>
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-mute">
            Where this goes — you open it, not us
          </h3>
          <p className="mt-1 text-[13px] text-ink">{draft.submission_channel_label}</p>
        </div>

        <div>
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-mute">Exact submission fields</h3>
            <CopyButton text={fieldsText} label="Copy fields" />
          </div>
          <div className="scroll-x mt-2 overflow-hidden rounded-md border border-line">
            <table className="lp-table">
              <thead>
                <tr>
                  <th style={{ width: '34%' }}>Field</th>
                  <th>Value</th>
                  <th style={{ width: '24%' }}>Source</th>
                </tr>
              </thead>
              <tbody>
                {draft.submission_fields.map((f) => (
                  <tr key={f.field_label}>
                    <td className="bg-panel text-[12.5px] text-dim">{f.field_label}</td>
                    <td className="num bg-panel text-[12.5px] text-ink">{f.field_value}</td>
                    <td className="bg-panel">
                      <span className="code text-mute">{f.source_code}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-mute">
              Draft, sentence by sentence — with what backs each one
            </h3>
            <CopyButton text={bodyText} label="Copy draft" />
          </div>
          <ol className="mt-2 space-y-2">
            {draft.sentences.map((s, i) => (
              <li key={s.sentence_id} className="rounded-md border border-line bg-panel px-3 py-2.5">
                <div className="flex gap-3">
                  <span className="num shrink-0 text-[11px] text-mute">{String(i + 1).padStart(2, '0')}</span>
                  <div className="min-w-0">
                    <p className="text-[13.5px] leading-relaxed text-ink">{s.text}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {s.provenance.map((p, j) => (
                        <span
                          key={`${s.sentence_id}-${j}`}
                          className="inline-flex items-center gap-1.5 rounded-[3px] border border-line bg-panel-2 px-1.5 py-0.5"
                        >
                          <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-mute">
                            {p.kind}
                          </span>
                          {p.predicate_code ? (
                            <span className="code text-dim" title={PREDICATE_LABEL[p.predicate_code]}>
                              {p.predicate_code}
                            </span>
                          ) : null}
                          {p.fact_id ? <span className="code text-dim">{p.fact_id}</span> : null}
                          {p.policy_version_code ? <span className="code text-dim">{p.policy_version_code}</span> : null}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ol>
          <Note>
            Every sentence carries the predicate, fact or policy version it came from. A sentence with
            nothing behind it does not get written — that is why the draft is short.
          </Note>
        </div>

        <div>
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-mute">Attachment checklist</h3>
          <ul className="mt-2 space-y-1.5">
            {draft.attachments.map((a) => (
              <li
                key={a.artifact_id}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[4px] border border-line bg-panel px-3 py-2"
              >
                <Pill tone={a.held ? 'supported' : 'failed'} label={a.held ? 'HELD' : 'MISSING'} />
                <Pill tone={a.required ? 'info' : 'neutral'} label={a.required ? 'REQUIRED' : 'OPTIONAL'} />
                <span className="text-[13px] text-ink">{a.label}</span>
                <span className="code ml-auto text-mute">{a.artifact_id}</span>
              </li>
            ))}
          </ul>
        </div>

        <DraftActions draftVersionId={draft.draft_version_id} />
      </PanelBody>
    </Panel>
  );
}
