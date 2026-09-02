'use client';

import { useState } from 'react';

/**
 * EVERY input is supplied by the person using it. There is no assumed eligibility rate, no
 * assumed approval rate, and no "recoverable range" invented by Leadproof. The arithmetic below
 * is only ever addition, multiplication and division over numbers the user typed.
 */

function money(minor: number): string {
  const abs = Math.abs(Math.round(minor));
  const whole = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2, '0');
  return `${minor < 0 ? '-' : ''}$${String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${cents}`;
}

function Field({
  label,
  hint,
  value,
  onChange,
  suffix,
}: {
  label: string;
  hint: string;
  value: string;
  onChange: (v: string) => void;
  suffix?: string;
}) {
  return (
    <label className="block">
      <span className="block text-[12px] font-medium text-ink">{label}</span>
      <span className="mt-0.5 block text-[11.5px] leading-snug text-mute">{hint}</span>
      <span className="mt-1.5 flex items-center gap-2">
        <input
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="num w-full rounded-[4px] border border-line-strong bg-panel px-2 py-1.5 text-[13px] text-ink"
        />
        {suffix ? <span className="shrink-0 text-[12px] text-mute">{suffix}</span> : null}
      </span>
    </label>
  );
}

function num(v: string): number {
  const n = Number.parseFloat(v);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function YourNumbers() {
  const [charges, setCharges] = useState('42');
  const [avgCharge, setAvgCharge] = useState('68');
  const [flagged, setFlagged] = useState('7');
  const [filed, setFiled] = useState('2');
  const [approved, setApproved] = useState('1');
  const [avgApproved, setAvgApproved] = useState('68');

  const nCharges = num(charges);
  const cAvg = Math.round(num(avgCharge) * 100);
  const nFlagged = Math.min(num(flagged), nCharges);
  const nFiled = Math.min(num(filed), nFlagged);
  const nApproved = Math.min(num(approved), nFiled);
  const cApprovedAvg = Math.round(num(avgApproved) * 100);

  const spend = Math.round(nCharges * cAvg);
  const flaggedValue = Math.round(nFlagged * cAvg);
  const recovered = Math.round(nApproved * cApprovedAvg);
  const notFiled = Math.max(nFlagged - nFiled, 0);
  const notFiledValue = Math.round(notFiled * cAvg);
  const yourApprovalRate = nFiled > 0 ? (nApproved / nFiled) * 100 : null;

  return (
    <div className="rounded-md border border-line bg-panel">
      <div className="grid gap-4 border-b border-line px-4 py-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Lead charges last month" hint="Count them off your billing statement." value={charges} onChange={setCharges} />
        <Field label="Your average lead charge" hint="Total charged ÷ number of charges." value={avgCharge} onChange={setAvgCharge} suffix="$" />
        <Field label="How many you believe were bad" hint="Your own judgement. We do not estimate this for you." value={flagged} onChange={setFlagged} />
        <Field label="How many you actually disputed" hint="What you found time to file." value={filed} onChange={setFiled} />
        <Field label="How many were approved" hint="What the marketplace actually credited." value={approved} onChange={setApproved} />
        <Field label="Average amount credited" hint="Per approved request, from your statement." value={avgApproved} onChange={setAvgApproved} suffix="$" />
      </div>

      <div className="grid gap-px bg-line sm:grid-cols-2 lg:grid-cols-4">
        <div className="bg-panel px-4 py-3">
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-mute">You spent</div>
          <div className="num mt-1 text-[19px] font-semibold text-ink">{money(spend)}</div>
          <div className="mt-0.5 text-[11.5px] text-mute">charges × average charge</div>
        </div>
        <div className="bg-panel px-4 py-3">
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-mute">You called bad</div>
          <div className="num mt-1 text-[19px] font-semibold text-ink">{money(flaggedValue)}</div>
          <div className="mt-0.5 text-[11.5px] text-mute">your flagged count × your average charge</div>
        </div>
        <div className="bg-panel px-4 py-3">
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-mute">You got back</div>
          <div className="num mt-1 text-[19px] font-semibold text-ink">{money(recovered)}</div>
          <div className="mt-0.5 text-[11.5px] text-mute">
            {yourApprovalRate === null
              ? 'no requests filed'
              : `${yourApprovalRate.toFixed(0)}% of what you filed was approved`}
          </div>
        </div>
        <div className="bg-panel px-4 py-3">
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-mute">Never filed</div>
          <div className="num mt-1 text-[19px] font-semibold text-ink">{money(notFiledValue)}</div>
          <div className="mt-0.5 text-[11.5px] text-mute">
            {notFiled} charge{notFiled === 1 ? '' : 's'} you called bad and did not dispute
          </div>
        </div>
      </div>

      <div className="border-t border-line px-4 py-3 text-[12.5px] leading-relaxed text-dim">
        <strong className="font-semibold text-ink">What this does not tell you.</strong> Every number
        above is yours. Leadproof has not assumed an eligibility rate, an approval rate, or a
        recoverable range, and it will not: we have no idea how many of the charges you called bad
        are actually provable, and neither does anyone who quotes you a percentage. The one thing we
        can say is that a charge you never disputed was never going to come back, and that both
        marketplaces reserve sole discretion over every request that is filed.
      </div>
    </div>
  );
}
