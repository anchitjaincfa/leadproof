import Link from 'next/link';
import { YourNumbers } from '@/components/calculator';
import { WaitlistForm } from '@/components/waitlist-form';
import { Note, Panel, PanelBody, Pill, SectionHeading, SimulatedBadge } from '@/components/ui';
import { SiteHeader } from '@/components/site-header';
import { getClock, featuredCaseId } from '@/app/_lib/source';
import { RESOLUTION_PATH_BLURB, formatInstant } from '@/app/_lib/view-model';

const STEPS: readonly { n: string; title: string; body: string }[] = [
  {
    n: '01',
    title: 'Connect the account, and we start from today',
    body: 'Leadproof reads your billing, leads, settings, own messages and project response status from the day you connect it. It captures the state of your service area, enabled services, pause windows and calendar over time, because a screenshot taken today cannot prove what your settings were the morning a lead landed.',
  },
  {
    n: '02',
    title: 'Every charge gets matched to a lead and a project',
    body: 'A charge that will not match is not hidden. Unmatched charges are their own queue, because a charge with no anchor instant has no filing window you can trust.',
  },
  {
    n: '03',
    title: 'Every published ground is evaluated, including the ones that fail',
    body: 'The engine walks each ground predicate by predicate against the captured policy version that was in force at that ground’s anchor instant. It records the result of every predicate, the anchor it used, and the evidence behind it — issuer, custodian, how well the evidence fits the anchor in time, and whether it is complete enough to carry a negative claim.',
  },
  {
    n: '04',
    title: 'You get a submission-ready request, or a named reason you cannot file',
    body: 'Where a ground is supported, you get the draft, the exact fields, the attachment list and a copy button. Where it is not, you get the specific predicate that failed and the artifact that would resolve it. You file it. Leadproof never does.',
  },
];

const REFUSALS: readonly { ground: string; line: string }[] = [
  { ground: 'Customer stopped responding', line: 'Both marketplaces publish this as a reason they do not credit.' },
  { ground: 'Customer hired another pro', line: 'That is the marketplace’s definition of the lead working.' },
  { ground: 'Customer decided not to proceed', line: 'A change of mind is explicitly listed as not refundable.' },
  { ground: 'Customer was comparing quotes', line: 'Shopping around is the product they sell.' },
  { ground: 'You lost the bid', line: 'Losing on price is explicitly listed as not refundable.' },
];

export default function LandingPage() {
  const clock = getClock();

  return (
    <div className="min-h-dvh">
      <SiteHeader clockAt={clock} />

      <main className="mx-auto max-w-[1100px] px-4 pb-20">
        {/* ---------------------------------------------------------------- hero */}
        <section className="border-b border-line py-14">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <Pill tone="info" label="ANGI + THUMBTACK" />
            <SimulatedBadge />
          </div>
          <h1 className="max-w-[24ch] text-[34px] font-semibold leading-[1.12] tracking-[-0.03em] text-ink sm:text-[42px]">
            An evidence compiler for the leads you were charged for and never should have been.
          </h1>
          <p className="mt-5 max-w-[68ch] text-[15px] leading-relaxed text-dim">
            Leadproof takes each lead charge on your Angi and Thumbtack accounts and compiles it into
            one of two things: a defensible, submission-ready credit request with every field, every
            attachment and every sentence traced back to a record — or an honest refusal that names
            the exact predicate it cannot prove and the artifact that would fix it.
          </p>
          <p className="mt-4 max-w-[68ch] text-[15px] leading-relaxed text-dim">
            It will not tell you a charge is <em>eligible</em>. No software can. Both marketplaces
            reserve sole discretion over every request. The strongest word this product uses is{' '}
            <strong className="font-semibold text-ink">supported</strong>, and it means: every
            predicate the published policy names has been proven from a record, and here is which
            record proved which one.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link
              href="/console"
              className="rounded-[4px] border border-line-strong bg-accent px-4 py-2 text-[13px] font-medium text-accent-ink"
            >
              Open the console
            </Link>
            <Link
              href={`/console/case/${featuredCaseId()}`}
              className="rounded-[4px] border border-line-strong bg-panel px-4 py-2 text-[13px] font-medium text-ink"
            >
              See a single charge, fully worked
            </Link>
            <span className="text-[12px] text-mute">
              Every figure in the demo is simulated. The engine clock is pinned to{' '}
              <span className="num">{formatInstant(clock)}</span>.
            </span>
          </div>
        </section>

        {/* ------------------------------------------------------------ how it works */}
        <section className="border-b border-line py-12">
          <SectionHeading n="§1" title="How it works" />
          <div className="grid gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-2">
            {STEPS.map((s) => (
              <div key={s.n} className="bg-panel px-4 py-4">
                <div className="num text-[11px] font-semibold text-mute">{s.n}</div>
                <h3 className="mt-1 text-[14px] font-semibold leading-snug text-ink">{s.title}</h3>
                <p className="mt-2 text-[13px] leading-relaxed text-dim">{s.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* --------------------------------------------------------- three lanes */}
        <section className="border-b border-line py-12">
          <SectionHeading
            n="§2"
            title="Three lanes, and only one of them is a form you fill in"
            blurb="Most tools in this space describe a single “dispute” flow. The published policies do not work that way, and pretending otherwise is how you end up filing the wrong thing."
          />
          <div className="grid gap-3 lg:grid-cols-3">
            <Panel title="Automatic" subtitle="Thumbtack decides on its own">
              <PanelBody>
                <p className="text-[13px] leading-relaxed text-dim">{RESOLUTION_PATH_BLURB.AUTOMATIC}</p>
                <p className="mt-3 text-[13px] leading-relaxed text-dim">
                  Filing a request on a charge that was already going to be credited automatically
                  wastes the request. Leadproof tells you to wait — and then tells you when the
                  credit did not arrive.
                </p>
              </PanelBody>
            </Panel>
            <Panel title="Refund request" subtitle="A human files it. That human is you.">
              <PanelBody>
                <p className="text-[13px] leading-relaxed text-dim">{RESOLUTION_PATH_BLURB.REFUND_REQUEST}</p>
                <p className="mt-3 text-[13px] leading-relaxed text-dim">
                  This is the only lane that produces a draft. It also has prerequisites that have
                  nothing to do with whether your ground is true — an Angi credit needs a phone call
                  inside 24 hours of delivery, and a message does not count.
                </p>
              </PanelBody>
            </Panel>
            <Panel title="Trust &amp; Safety report" subtitle="A report, not a claim">
              <PanelBody>
                <p className="text-[13px] leading-relaxed text-dim">{RESOLUTION_PATH_BLURB.T_AND_S_REPORT}</p>
                <p className="mt-3 text-[13px] leading-relaxed text-dim">
                  A scam or a terms violation is reported. Leadproof will not describe that report as
                  a refund request, because it is not one.
                </p>
              </PanelBody>
            </Panel>
          </div>
        </section>

        {/* ------------------------------------------------------------- refusals */}
        <section className="border-b border-line py-12">
          <SectionHeading
            n="§3"
            title="The five things we will never file for you"
            blurb="These are published, by both marketplaces, as reasons they do not credit. A tool that files them anyway is spending your credibility with a reviewer who sees every request you send."
          />
          <div className="overflow-hidden rounded-md border border-line">
            <table className="lp-table">
              <thead>
                <tr>
                  <th style={{ width: '34%' }}>Reason</th>
                  <th>Why we refuse it</th>
                  <th style={{ width: '12%' }}>Verdict</th>
                </tr>
              </thead>
              <tbody>
                {REFUSALS.map((r) => (
                  <tr key={r.ground}>
                    <td className="bg-panel font-medium text-ink">{r.ground}</td>
                    <td className="bg-panel text-dim">{r.line}</td>
                    <td className="bg-panel">
                      <Pill tone="failed" label="FAILED" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Note tone="failed">
            These five are evaluated on <strong className="font-semibold text-ink">every single charge</strong>, and
            the refusal is shown next to whatever else the charge supports. That is deliberate. A
            charge can be genuinely refundable on invalid contact information and simultaneously not
            refundable because the customer went quiet, and you should be able to see both.
          </Note>
        </section>

        {/* ------------------------------------------------------------- coverage */}
        <section className="border-b border-line py-12">
          <SectionHeading
            n="§4"
            title="We protect you from the day you connect. We cannot rewrite your back catalogue."
            blurb="Proving a lead was outside your service area means proving what your service area was that morning — not what it is now. A settings snapshot captured after the fact is marked AFTER_ONLY and can never support a claim about an earlier instant."
          />
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-md border border-line bg-panel px-4 py-3">
              <Pill tone="supported" label="COMPLETE" />
              <p className="mt-2 text-[13px] leading-relaxed text-dim">
                We hold the stream across the whole window, and a negative claim over it can pass.
              </p>
            </div>
            <div className="rounded-md border border-line bg-panel px-4 py-3">
              <Pill tone="unproven" label="PARTIAL" />
              <p className="mt-2 text-[13px] leading-relaxed text-dim">
                We hold some of it. Enough for a positive fact, not enough to prove an absence.
              </p>
            </div>
            <div className="rounded-md border border-line bg-panel px-4 py-3">
              <Pill tone="failed" label="GAP" />
              <p className="mt-2 text-[13px] leading-relaxed text-dim">
                We hold none of it for that window, and we say so on the charge rather than guessing.
              </p>
            </div>
          </div>
          <div className="mt-3">
            <Link href="/console/coverage" className="text-[13px] text-accent underline underline-offset-2">
              See the coverage timeline for both accounts →
            </Link>
          </div>
        </section>

        {/* --------------------------------------------------------- is this allowed */}
        <section className="border-b border-line py-12">
          <SectionHeading n="§5" title="Is this allowed?" />
          <div className="grid gap-3 lg:grid-cols-2">
            <Panel title="What Leadproof does">
              <PanelBody>
                <ul className="space-y-2 text-[13px] leading-relaxed text-dim">
                  <li>Reads data from accounts you connect, with your credentials, at your direction.</li>
                  <li>Captures published policy pages and records the date, the URL and the content hash.</li>
                  <li>Evaluates each charge against the policy version that was in force at the relevant anchor.</li>
                  <li>Compiles a draft with per-sentence provenance and an attachment checklist.</li>
                  <li>Records what <em>you</em> did after you filed, so the case history is honest.</li>
                </ul>
              </PanelBody>
            </Panel>
            <Panel title="What Leadproof does not do">
              <PanelBody>
                <ul className="space-y-2 text-[13px] leading-relaxed text-dim">
                  <li>
                    <strong className="font-semibold text-ink">It never files on your behalf.</strong> A
                    human opens the marketplace and submits. The button in the console says
                    &ldquo;record as submitted&rdquo;, and the confirmation reads &ldquo;you recorded this
                    as submitted&rdquo;, because the product must never claim to have done something it
                    did not do.
                  </li>
                  <li>
                    <strong className="font-semibold text-ink">It never automates a marketplace login.</strong>{' '}
                    No headless browser driving your Angi or Thumbtack account, no stored session
                    replay, no scripted form submission.
                  </li>
                  <li>It never asserts entitlement. There is no “eligible”. Both marketplaces reserve sole discretion.</li>
                  <li>It never invents a fact. A predicate with no artifact behind it reads UNPROVEN, not PASS.</li>
                </ul>
              </PanelBody>
            </Panel>
          </div>
          <Note>
            The honest summary: this is a preparation tool with a documented evidentiary standard,
            not an automation that acts as you. That distinction is the reason it can be run at all,
            and it is also why the drafts hold up — a reviewer is reading something a person signed
            off on, with the source of every sentence attached.
          </Note>
        </section>

        {/* ------------------------------------------------------------ calculator */}
        <section className="border-b border-line py-12">
          <SectionHeading
            n="§6"
            title="Your numbers, not ours"
            blurb="Every field below is yours to fill in. We do not supply an eligibility rate, an approval rate, or a “typical recovery” — we would be making them up, and you would have no way to tell."
          />
          <YourNumbers />
        </section>

        {/* -------------------------------------------------------------- waitlist */}
        <section className="py-12">
          <SectionHeading n="§7" title="Waitlist" blurb="Email only. No company name, no lead volume, no phone number." />
          <div className="max-w-[560px]">
            <WaitlistForm />
          </div>
          <p className="mt-8 max-w-[70ch] text-[12px] leading-relaxed text-mute">
            Everything in this demo is simulated. The customers, projects, charges, carrier records
            and credits are invented; the phone numbers are in the reserved fictional range and the
            addresses do not exist. The system is built so that it physically cannot accept real
            personal data: manual entry is a selection from a closed registry, and there is no
            free-text field anywhere in the product.
          </p>
        </section>
      </main>
    </div>
  );
}
