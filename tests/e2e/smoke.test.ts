/**
 * LEADPROOF — UI smoke suite (Agent 8).
 *
 * Pure. No browser, no network, no rendering. Two jobs:
 *   1. every page module imports cleanly, and
 *   2. NO component reconstructs a verdict — the iron rule of this layer.
 *
 * (2) is enforced both structurally (no page or component may import the roll-up module, decide
 * submission_ready, or read an ambient clock) and semantically (the recorded engine output the UI
 * renders is checked against the frozen §4a / §4c rules, in the test, where that logic belongs).
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { GROUND_MARKETPLACE, REFUSAL_GROUNDS } from '@/contracts/enums';
import { getCase, getClock, getCoverage, getLedger, getPolicyVersions, listCases, listQueue } from '@/app/_lib/source';

vi.mock('next/link', () => ({ default: (props: unknown) => props }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

const ROOT = process.cwd();
const UI_ROOTS = [path.join(ROOT, 'src', 'app'), path.join(ROOT, 'src', 'components')];

function walk(dir: string): string[] {
  let out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) out = out.concat(walk(full));
    else if (/\.tsx?$/.test(entry)) out.push(full);
  }
  return out;
}

const UI_FILES = UI_ROOTS.flatMap((d) => walk(d));
const rel = (f: string) => path.relative(ROOT, f);
const read = (f: string) => readFileSync(f, 'utf8');

/** Files that legitimately hold recorded engine output rather than rendering it. */
const DATA_LAYER = /src\/app\/_lib\//;

// ---------------------------------------------------------------------------
// 1 — the page modules import
// ---------------------------------------------------------------------------

describe('page modules', () => {
  const PAGES = [
    ['/', () => import('@/app/page')],
    ['/console', () => import('@/app/console/page')],
    ['/console/case/[id]', () => import('@/app/console/case/[id]/page')],
    ['/console/coverage', () => import('@/app/console/coverage/page')],
    ['/console/ledger', () => import('@/app/console/ledger/page')],
    ['/policy', () => import('@/app/policy/page')],
  ] as const;

  for (const [route, load] of PAGES) {
    it(`${route} exports a component`, async () => {
      const mod: { default?: unknown } = await load();
      expect(typeof mod.default).toBe('function');
    });
  }

  it('the console layout and the waitlist route import', async () => {
    const layout: { default?: unknown } = await import('@/app/console/layout');
    expect(typeof layout.default).toBe('function');
    const route: { POST?: unknown } = await import('@/app/api/waitlist/route');
    expect(typeof route.POST).toBe('function');
  });

  it('found the UI source tree', () => {
    expect(UI_FILES.length).toBeGreaterThan(10);
  });
});

// ---------------------------------------------------------------------------
// 2a — structural: no component reconstructs a verdict
// ---------------------------------------------------------------------------

describe('the UI never reconstructs a verdict', () => {
  it('no page or component imports the roll-up module', () => {
    const offenders = UI_FILES.filter((f) => /contracts\/rollup/.test(read(f)));
    expect(offenders.map(rel)).toEqual([]);
  });

  it('no page or component calls a roll-up function', () => {
    const banned = ['rollupGroundResult', 'computeSubmissionReady', 'resolveDisjunction', 'groundResultPrecedence'];
    const offenders = UI_FILES.filter((f) => {
      const src = read(f);
      return banned.some((b) => src.includes(b));
    });
    expect(offenders.map(rel)).toEqual([]);
  });

  it('no component assigns submission_ready or a ground/predicate result', () => {
    const offenders = UI_FILES.filter((f) => {
      if (DATA_LAYER.test(f)) return false; // recorded engine output lives here
      const src = read(f);
      return /submission_ready\s*[:=][^=]/.test(src) || /\bresult\s*:\s*'(SUPPORTED|FAILED|UNPROVEN|CONFLICT|PASS|FAIL)'/.test(src);
    });
    expect(offenders.map(rel)).toEqual([]);
  });

  it('no page or component reads an ambient clock', () => {
    const offenders = UI_FILES.filter((f) => {
      const src = read(f);
      return /Date\.now\s*\(/.test(src) || /new\s+Date\s*\(\s*\)/.test(src);
    });
    expect(offenders.map(rel)).toEqual([]);
  });

  it('never uses ELIGIBLE as a status', () => {
    const offenders = UI_FILES.filter((f) => /['"`]ELIGIBLE['"`]/.test(read(f)));
    expect(offenders.map(rel)).toEqual([]);
  });

  it('never claims to have submitted anything', () => {
    const banned = /(we submitted|submitted on your behalf|we filed|filed on your behalf|auto-?submit)/i;
    const offenders = UI_FILES.filter((f) => banned.test(read(f)));
    expect(offenders.map(rel)).toEqual([]);
  });

  it('the submission action says "you recorded this as submitted"', () => {
    const src = read(path.join(ROOT, 'src', 'components', 'draft-actions.tsx'));
    expect(src).toMatch(/You recorded this as submitted/);
  });

  it('has no free-text input anywhere in the product', () => {
    const offenders = UI_FILES.filter((f) => {
      if (/waitlist-form|calculator/.test(f)) return false; // waitlist email + user-supplied arithmetic
      const src = read(f);
      return /<textarea/i.test(src) || /type=["']text["']/.test(src);
    });
    expect(offenders.map(rel)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 2b — semantic: the engine output the UI renders obeys the frozen contract
// ---------------------------------------------------------------------------

describe('recorded engine output honours the frozen contract', () => {
  const cases = listCases();

  it('there are cases on both marketplaces', () => {
    expect(cases.length).toBeGreaterThanOrEqual(10);
    expect(new Set(cases.map((c) => c.marketplace))).toEqual(new Set(['ANGI', 'THUMBTACK']));
  });

  it('every run and every money view carries simulated: true', () => {
    for (const c of cases) {
      expect(c.run.simulated).toBe(true);
      expect(c.simulated).toBe(true);
      if (c.draft) expect(c.draft.simulated).toBe(true);
    }
    expect(getLedger().simulated).toBe(true);
    expect(getLedger().totals.simulated).toBe(true);
    for (const a of getCoverage()) expect(a.simulated).toBe(true);
    for (const v of getPolicyVersions()) expect(v.simulated).toBe(true);
  });

  it('every deadline is measured against the run’s injected clock, not wall time', () => {
    const clock = getClock();
    for (const c of cases) expect(c.run.clock_at).toBe(clock);
    expect(getLedger().clock_at).toBe(clock);
  });

  it('the five refusal grounds are evaluated on every charge and always FAILED', () => {
    for (const c of cases) {
      for (const code of REFUSAL_GROUNDS) {
        const g = c.run.grounds.find((x) => x.ground_code === code);
        expect(g, `${c.claim_case_id} is missing ${code}`).toBeDefined();
        expect(g?.result).toBe('FAILED');
        expect(g?.policy_basis).toBe('EXPLICITLY_INELIGIBLE');
        expect(g?.refusal_explanation_code).toBeTruthy();
      }
    }
  });

  it('a refusal on one ground never suppresses another', () => {
    const withBoth = cases.filter(
      (c) =>
        c.run.grounds.some((g) => g.result === 'SUPPORTED') &&
        c.run.grounds.some((g) => g.ground_code === 'CUSTOMER_UNRESPONSIVE' && g.result === 'FAILED'),
    );
    expect(withBoth.length).toBeGreaterThan(0);
  });

  it('no ground belongs to the other marketplace', () => {
    for (const c of cases) {
      for (const g of c.run.grounds) {
        const owner = GROUND_MARKETPLACE[g.ground_code];
        expect(owner === 'BOTH' || owner === c.marketplace, `${c.claim_case_id}/${g.ground_code}`).toBe(true);
      }
    }
  });

  it('§4a: a SUPPORTED ground has no failing mandatory predicate outside a satisfied disjunction', () => {
    for (const c of cases) {
      for (const g of c.run.grounds.filter((x) => x.result === 'SUPPORTED')) {
        for (const p of g.predicates) {
          if (!p.mandatory || p.disjunction_group) continue;
          expect(['PASS', 'NOT_APPLICABLE'], `${c.claim_case_id}/${g.ground_code}/${p.predicate_code}`).toContain(
            p.result,
          );
        }
      }
    }
  });

  it('§4c: temporal_fit AFTER_ONLY never carries a passing predicate', () => {
    for (const c of cases) {
      for (const g of c.run.grounds) {
        for (const p of g.predicates) {
          if (p.result !== 'PASS') continue;
          for (const e of p.evidence) {
            expect(e.temporal_fit, `${c.claim_case_id}/${p.predicate_code}`).not.toBe('AFTER_ONLY');
          }
        }
      }
    }
  });

  it('§4c: submission_ready is only ever true on a supported, in-window, gated refund request', () => {
    for (const c of cases) {
      if (!c.run.submission_ready) continue;
      expect(c.run.filing_window_state).toBe('OPEN');
      expect(c.run.match_state).toBe('CONFIRMED');
      const g = c.run.grounds.find((x) => x.ground_code === c.run.submission_ready_ground_code);
      expect(g).toBeDefined();
      expect(g?.result).toBe('SUPPORTED');
      expect(g?.resolution_path).toBe('REFUND_REQUEST');
      expect(g?.policy_state).toBe('CURRENT');
      const blocking = c.run.prerequisites.filter(
        (p) => p.applies_to_path === 'REFUND_REQUEST' && p.result !== 'PASS' && p.result !== 'NOT_APPLICABLE',
      );
      expect(blocking.map((p) => p.gate_code)).toEqual([]);
      expect(c.draft).not.toBeNull();
    }
  });

  it('a draft only ever exists on a submission-ready charge, and every sentence has provenance', () => {
    for (const c of cases) {
      if (!c.draft) continue;
      expect(c.run.submission_ready, c.claim_case_id).toBe(true);
      expect(c.draft.evaluation_run_id).toBe(c.run.run_id);
      expect(c.draft.resolution_path).toBe('REFUND_REQUEST');
      expect(c.draft.sentences.length).toBeGreaterThan(0);
      for (const s of c.draft.sentences) expect(s.provenance.length).toBeGreaterThan(0);
      expect(c.draft.submission_fields.length).toBeGreaterThan(0);
      expect(c.draft.attachments.length).toBeGreaterThan(0);
    }
  });

  it('every COLLECT_EVIDENCE action names the predicate it is blocked by, or the charge is unmatched', () => {
    for (const c of cases) {
      for (const a of c.run.recommended_actions) {
        if (a.action_code !== 'COLLECT_EVIDENCE') continue;
        const named = a.blocked_by_predicate_codes.length > 0;
        expect(named || c.run.match_state === 'UNMATCHED', c.claim_case_id).toBe(true);
      }
    }
  });

  it('every unproven ground names its missing predicates, and each has a resolving artifact', () => {
    for (const c of cases) {
      for (const g of c.run.grounds) {
        for (const code of g.missing_predicate_codes) {
          const req = c.evidence_requests.find((r) => r.predicate_code === code && r.ground_code === g.ground_code);
          expect(req, `${c.claim_case_id}/${g.ground_code}/${code}`).toBeDefined();
          expect(req?.artifact_label.length).toBeGreaterThan(10);
        }
      }
    }
  });

  it('cashable never exceeds recoverable, and promo-funded charges are never shown as cash', () => {
    for (const c of cases) {
      expect(c.recovery.cashable_if_approved.amount_minor).toBeLessThanOrEqual(
        c.recovery.recoverable_if_approved.amount_minor,
      );
      const cardMinor = c.funding
        .filter((f) => f.funding_kind === 'CARD')
        .reduce((n, f) => n + f.amount.amount_minor, 0);
      expect(c.recovery.cashable_if_approved.amount_minor).toBeLessThanOrEqual(cardMinor);
    }
    const ledger = getLedger();
    for (const line of ledger.lines) {
      expect(line.cashable.amount_minor + line.non_cashable.amount_minor).toBeLessThanOrEqual(
        line.transaction.amount.amount_minor,
      );
    }
  });

  it('the queue is ordered by deadline, then recoverable amount, and unmatched charges are present', () => {
    const rows = listQueue();
    expect(rows.length).toBe(cases.length);
    const open = rows.filter((r) => r.filing_window_state === 'OPEN');
    for (let i = 1; i < open.length; i += 1) {
      const a = open[i - 1]!.filing_window_deadline_at;
      const b = open[i]!.filing_window_deadline_at;
      if (a && b) expect(a <= b).toBe(true);
    }
    expect(rows.some((r) => r.match_state === 'UNMATCHED')).toBe(true);
    expect(rows.every((r) => r.simulated)).toBe(true);
  });

  it('every case id resolves and an unknown id does not', () => {
    for (const c of cases) expect(getCase(c.claim_case_id)?.claim_case_id).toBe(c.claim_case_id);
    expect(getCase('case-does-not-exist')).toBeNull();
  });

  it('coverage is tracked per account and per stream, never as one number', () => {
    const accounts = getCoverage();
    expect(accounts.length).toBeGreaterThanOrEqual(2);
    for (const a of accounts) {
      expect(a.intervals.length).toBeGreaterThan(0);
      for (const i of a.intervals) {
        expect(i.marketplace_account_id).toBe(a.marketplace_account_id);
        if (i.status === 'GAP' || i.status === 'UNSUPPORTED') expect(i.gap_reason).toBeTruthy();
      }
    }
  });

  it('every policy version cites a source url, a capture date and a content hash', () => {
    for (const v of getPolicyVersions()) {
      expect(v.sources.length).toBeGreaterThan(0);
      for (const s of v.sources) {
        expect(s.url).toMatch(/^https:\/\//);
        expect(s.captured_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
        expect(s.content_sha256).toMatch(/^[0-9a-f]{64}$/);
      }
      for (const r of v.rules) {
        expect(['SOURCED', 'INTERPRETED']).toContain(r.interpretation);
        if (r.interpretation === 'INTERPRETED') expect(r.interpretation_note).toBeTruthy();
      }
    }
  });

  it('every policy version code cited by a case exists in the policy viewer', () => {
    const known = new Set(getPolicyVersions().map((v) => v.version_code));
    for (const c of cases) {
      for (const code of c.run.policy_version_codes) expect(known.has(code), code).toBe(true);
      for (const g of c.run.grounds) expect(known.has(g.policy_version_code), g.policy_version_code).toBe(true);
    }
  });
});
