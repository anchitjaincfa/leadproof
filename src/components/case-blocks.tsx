/**
 * LEADPROOF — case-page blocks (Agent 8).
 *
 * These render engine output. None of them derives a result: a GroundResult, a PredicateResult,
 * a PrerequisiteResult and `submission_ready` all arrive already decided on the EvaluationRun.
 */

import type {
  CaseRecord,
  EvidenceFact,
  GroundEvaluation,
  PredicateEvaluation,
  PredicateEvidence,
  PrerequisiteEvaluation,
  TemporalFit,
} from '@/app/_lib/view-model';
import {
  ANCHOR_LABEL,
  COMPLETENESS_LABEL,
  CUSTODIAN_LABEL,
  GATE_LABEL,
  GROUND_LABEL,
  ISSUER_LABEL,
  POLICY_BASIS_LABEL,
  POLICY_STATE_LABEL,
  PREDICATE_LABEL,
  RESOLUTION_PATH_LABEL,
  TEMPORAL_FIT_LABEL,
  explain,
  formatInstant,
  toneForGround,
  toneForPolicyState,
  toneForPredicate,
  toneForPrerequisite,
} from '@/app/_lib/view-model';
import { REFUSAL_TEXT } from '@/app/_lib/data/build';
import { Code, Note, Panel, PanelBody, Pill, railClass } from './ui';

function toneForTemporalFit(fit: TemporalFit) {
  if (fit === 'AT_ANCHOR' || fit === 'COVERS_ANCHOR') return 'supported' as const;
  if (fit === 'AFTER_ONLY') return 'failed' as const;
  if (fit === 'BEFORE_ONLY') return 'unproven' as const;
  return 'neutral' as const;
}

function toneForCompleteness(c: PredicateEvidence['completeness']) {
  if (c === 'COMPLETE_FOR_PREDICATE') return 'supported' as const;
  if (c === 'PARTIAL') return 'unproven' as const;
  return 'neutral' as const;
}

// ---------------------------------------------------------------------------
// PREREQUISITE GATES
// ---------------------------------------------------------------------------

export function PrerequisiteTable({ gates }: { gates: readonly PrerequisiteEvaluation[] }) {
  return (
    <div className="scroll-x">
      <table className="lp-table">
        <thead>
          <tr>
            <th>Gate</th>
            <th style={{ width: '13%' }}>Result</th>
            <th>What it tests</th>
            <th>Anchor it used</th>
            <th>Why</th>
            <th style={{ width: '13%' }}>Scope</th>
          </tr>
        </thead>
        <tbody>
          {gates.map((g) => (
            <tr key={g.gate_code}>
              <td className="bg-panel">
                <span className="code text-ink">{g.gate_code}</span>
              </td>
              <td className="bg-panel">
                <Pill tone={toneForPrerequisite(g.result)} label={g.result} />
              </td>
              <td className="bg-panel text-[12.5px] text-dim">{GATE_LABEL[g.gate_code]}</td>
              <td className="bg-panel">
                <div className="code text-mute">{ANCHOR_LABEL[g.anchor_kind]}</div>
                <div className="num text-[11.5px] text-dim">{formatInstant(g.anchor_at)}</div>
              </td>
              <td className="bg-panel max-w-[42ch] text-[12.5px] leading-snug text-dim">
                {explain(g.reason_code)}
              </td>
              <td className="bg-panel text-[11.5px] text-mute">{RESOLUTION_PATH_LABEL[g.applies_to_path]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// EVIDENCE
// ---------------------------------------------------------------------------

export function EvidenceRows({
  evidence,
  facts,
}: {
  evidence: readonly PredicateEvidence[];
  facts: ReadonlyMap<string, EvidenceFact>;
}) {
  if (evidence.length === 0) {
    return (
      <div className="rounded-[3px] border border-dashed border-line-strong px-3 py-2 text-[12px] text-mute">
        No artifact is held against this predicate.
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {evidence.map((e) => {
        const f = facts.get(e.fact_id);
        return (
          <div key={`${e.fact_id}-${e.evidence_role}`} className="rounded-[4px] border border-line bg-panel-2 px-3 py-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-[12.5px] font-medium text-ink">{f ? f.fact_type : e.fact_id}</span>
              <Pill tone="neutral" label={e.evidence_role} />
              <Pill tone="neutral" label={e.directness} />
              <Pill tone={toneForTemporalFit(e.temporal_fit)} label={e.temporal_fit} />
              <Pill tone={toneForCompleteness(e.completeness)} label={e.completeness} />
              <Pill tone={e.integrity === 'FAILED' ? 'failed' : 'neutral'} label={e.integrity} />
              {e.conflict_state !== 'NONE' ? (
                <Pill tone={e.conflict_state === 'UNRESOLVED' ? 'conflict' : 'neutral'} label={`CONFLICT ${e.conflict_state}`} />
              ) : null}
            </div>

            <dl className="mt-2 grid gap-x-6 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-mute">Issuer</dt>
                <dd className="text-[12.5px] text-ink">
                  {ISSUER_LABEL[e.issuer]} <span className="code text-mute">{e.issuer}</span>
                </dd>
              </div>
              <div>
                <dt className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-mute">Custodian</dt>
                <dd className="text-[12.5px] text-ink">
                  {CUSTODIAN_LABEL[e.custodian]} <span className="code text-mute">{e.custodian}</span>
                </dd>
              </div>
              <div>
                <dt className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-mute">Fits the anchor</dt>
                <dd className="text-[12.5px] text-ink">{TEMPORAL_FIT_LABEL[e.temporal_fit]}</dd>
              </div>
              <div>
                <dt className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-mute">Completeness</dt>
                <dd className="text-[12.5px] text-ink">{COMPLETENESS_LABEL[e.completeness]}</dd>
              </div>
            </dl>

            {f ? (
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 border-t border-line pt-2 text-[11.5px] text-mute">
                <span>
                  event <span className="num text-dim">{formatInstant(f.event_at)}</span>
                </span>
                {f.valid_from ? (
                  <span>
                    valid <span className="num text-dim">{formatInstant(f.valid_from)}</span> →{' '}
                    <span className="num text-dim">{f.valid_to ? formatInstant(f.valid_to) : 'open'}</span>
                  </span>
                ) : null}
                <span>
                  captured <span className="num text-dim">{formatInstant(f.captured_at)}</span>
                </span>
                <span>
                  <Code>{f.source_locator}</Code>
                </span>
              </div>
            ) : null}

            {e.temporal_fit === 'AFTER_ONLY' ? (
              <p className="mt-2 rounded-[3px] border-l-[3px] border-l-[color:var(--st-failed-bd)] bg-panel px-2.5 py-1.5 text-[12.5px] leading-snug text-dim">
                Captured after the anchor instant. This artifact <strong className="font-semibold text-ink">cannot
                prove an earlier instant</strong>, no matter how complete it is.
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// PREDICATES
// ---------------------------------------------------------------------------

function PredicateBlock({
  p,
  facts,
}: {
  p: PredicateEvaluation;
  facts: ReadonlyMap<string, EvidenceFact>;
}) {
  return (
    <div className="border-t border-line px-4 py-3 first:border-t-0">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone={toneForPredicate(p.result)} label={p.result} />
            <span className="code text-ink">{p.predicate_code}</span>
            {p.is_applicability_predicate ? <Pill tone="info" label="APPLICABILITY" /> : null}
            {p.disjunction_group ? <Pill tone="neutral" label={`ONE OF · ${p.disjunction_group}`} /> : null}
            {!p.mandatory ? <Pill tone="neutral" label="INFORMATIONAL" /> : null}
          </div>
          <p className="mt-1 max-w-[80ch] text-[13px] leading-snug text-ink">{PREDICATE_LABEL[p.predicate_code]}</p>
          <p className="mt-1 max-w-[80ch] text-[12.5px] leading-relaxed text-dim">{explain(p.explanation_code)}</p>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-mute">Anchor</div>
          <div className="code text-dim">{ANCHOR_LABEL[p.anchor_kind]}</div>
          <div className="num text-[11.5px] text-dim">{formatInstant(p.anchor_at)}</div>
        </div>
      </div>

      <div className="mt-2.5">
        <EvidenceRows evidence={p.evidence} facts={facts} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// GROUNDS
// ---------------------------------------------------------------------------

export function GroundCard({
  g,
  facts,
  defaultOpen,
}: {
  g: GroundEvaluation;
  facts: ReadonlyMap<string, EvidenceFact>;
  defaultOpen: boolean;
}) {
  const tone = toneForGround(g.result);
  return (
    <details open={defaultOpen} className={`rounded-md border border-line bg-panel ${railClass(tone)}`}>
      <summary className="cursor-pointer list-none px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={tone} label={g.result} />
              <span className="code text-ink">{g.ground_code}</span>
              <Pill tone={toneForPolicyState(g.policy_state)} label={g.policy_state} />
            </div>
            <p className="mt-1 text-[13.5px] font-medium leading-snug text-ink">{GROUND_LABEL[g.ground_code]}</p>
            <p className="mt-0.5 text-[11.5px] text-mute">
              {RESOLUTION_PATH_LABEL[g.resolution_path]} · {POLICY_BASIS_LABEL[g.policy_basis]} ·{' '}
              <span className="code">{g.policy_version_code}</span>
            </p>
          </div>
          <div className="shrink-0 text-[11.5px] text-mute">
            {g.predicates.length} predicate{g.predicates.length === 1 ? '' : 's'}
            {g.missing_predicate_codes.length > 0 ? ` · ${g.missing_predicate_codes.length} missing` : ''}
          </div>
        </div>

        {g.refusal_explanation_code ? (
          <p className="mt-2 max-w-[92ch] text-[12.5px] leading-relaxed text-dim">
            {REFUSAL_TEXT[g.refusal_explanation_code] ?? g.refusal_explanation_code}
          </p>
        ) : null}
      </summary>

      {g.missing_predicate_codes.length > 0 ? (
        <div className="border-t border-line px-4 py-2.5">
          <Note tone="unproven">
            <strong className="font-semibold text-ink">Needs evidence.</strong> This ground cannot resolve
            until these predicates are proven:{' '}
            {g.missing_predicate_codes.map((c, i) => (
              <span key={c}>
                {i > 0 ? ', ' : ''}
                <Code>{c}</Code>
              </span>
            ))}
            .
          </Note>
        </div>
      ) : null}

      <div>
        {g.predicates.map((p) => (
          <PredicateBlock key={`${g.ground_code}-${p.predicate_code}`} p={p} facts={facts} />
        ))}
      </div>

      <div className="border-t border-line px-4 py-2 text-[11.5px] text-mute">
        Policy version <span className="code">{g.policy_version_code}</span> ·{' '}
        <span className="code">{g.policy_version_id}</span> · {POLICY_STATE_LABEL[g.policy_state]}
      </div>
    </details>
  );
}

// ---------------------------------------------------------------------------
// DECISION RECORD
// ---------------------------------------------------------------------------

/**
 * A DECISION RECORD. Not an "agent trace", not "reasoning". Every row is
 * predicate → input anchor → evidence → rule version → result, in the order the engine walked
 * them, so a reviewer can follow a verdict end to end without trusting a narrative.
 */
export function DecisionRecord({ c }: { c: CaseRecord }) {
  const rows: {
    key: string;
    step: number;
    stage: string;
    code: string;
    input: string;
    inputAt: string | null;
    evidence: string;
    rule: string;
    result: string;
    tone: ReturnType<typeof toneForGround>;
  }[] = [];

  let step = 0;
  for (const g of c.run.prerequisites) {
    step += 1;
    rows.push({
      key: `gate-${g.gate_code}`,
      step,
      stage: 'PREREQUISITE',
      code: g.gate_code,
      input: ANCHOR_LABEL[g.anchor_kind],
      inputAt: g.anchor_at,
      evidence: '—',
      rule: c.run.policy_version_codes.join(', '),
      result: g.result,
      tone: toneForPrerequisite(g.result),
    });
  }

  for (const g of c.run.grounds) {
    for (const p of g.predicates) {
      step += 1;
      rows.push({
        key: `${g.ground_code}-${p.predicate_code}`,
        step,
        stage: g.ground_code,
        code: p.predicate_code,
        input: ANCHOR_LABEL[p.anchor_kind],
        inputAt: p.anchor_at,
        evidence: p.evidence.length === 0 ? '—' : p.evidence.map((e) => e.fact_id).join(', '),
        rule: g.policy_version_code,
        result: p.result,
        tone: toneForPredicate(p.result),
      });
    }
    step += 1;
    rows.push({
      key: `${g.ground_code}-ROLLUP`,
      step,
      stage: g.ground_code,
      code: 'GROUND_ROLLUP',
      input: '§4a truth table',
      inputAt: null,
      evidence: `${g.predicates.length} predicate results`,
      rule: g.policy_version_code,
      result: g.result,
      tone: toneForGround(g.result),
    });
  }

  return (
    <div className="scroll-x">
      <table className="lp-table">
        <thead>
          <tr>
            <th style={{ width: '3%' }}>#</th>
            <th>Ground / stage</th>
            <th>Predicate</th>
            <th>Input anchor</th>
            <th>Evidence</th>
            <th>Rule version</th>
            <th style={{ width: '11%' }}>Result</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td className="num bg-panel text-[11.5px] text-mute">{r.step}</td>
              <td className="bg-panel">
                <span className="code text-dim">{r.stage}</span>
              </td>
              <td className="bg-panel">
                <span className="code text-ink">{r.code}</span>
              </td>
              <td className="bg-panel">
                <div className="code text-dim">{r.input}</div>
                {r.inputAt ? <div className="num text-[11px] text-mute">{formatInstant(r.inputAt)}</div> : null}
              </td>
              <td className="bg-panel">
                <span className="code text-dim">{r.evidence}</span>
              </td>
              <td className="bg-panel">
                <span className="code text-dim">{r.rule}</span>
              </td>
              <td className="bg-panel">
                <Pill tone={r.tone} label={r.result} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function EvidenceRequests({ c }: { c: CaseRecord }) {
  if (c.evidence_requests.length === 0) return null;
  return (
    <Panel
      title="What would resolve this"
      subtitle="Each row names the exact predicate that is unproven, why the evidence already held does not close it, and the artifact that would."
    >
      <div className="scroll-x">
        <table className="lp-table">
          <thead>
            <tr>
              <th>Missing predicate</th>
              <th>Ground</th>
              <th>Why the evidence held does not close it</th>
              <th>Artifact that would resolve it</th>
              <th style={{ width: '14%' }}>Required source</th>
            </tr>
          </thead>
          <tbody>
            {c.evidence_requests.map((r) => (
              <tr key={`${r.ground_code}-${r.predicate_code}`}>
                <td className="bg-panel">
                  <span className="code text-ink">{r.predicate_code}</span>
                  <div className="mt-0.5 text-[12px] leading-snug text-dim">{PREDICATE_LABEL[r.predicate_code]}</div>
                </td>
                <td className="bg-panel">
                  <span className="code text-dim">{r.ground_code}</span>
                </td>
                <td className="bg-panel max-w-[40ch] text-[12.5px] leading-snug text-dim">
                  {explain(r.blocked_reason_code)}
                </td>
                <td className="bg-panel max-w-[40ch] text-[12.5px] leading-snug text-ink">{r.artifact_label}</td>
                <td className="bg-panel text-[12px] text-dim">
                  {ISSUER_LABEL[r.required_issuer]} · {CUSTODIAN_LABEL[r.required_custodian]}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PanelBody>
        <Note tone="unproven">
          Leadproof will not guess its way past a missing artifact. A predicate with nothing behind it
          reads UNPROVEN, and UNPROVEN never becomes SUPPORTED because a deadline is close.
        </Note>
      </PanelBody>
    </Panel>
  );
}
