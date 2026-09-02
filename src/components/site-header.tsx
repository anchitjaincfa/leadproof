import Link from 'next/link';
import { SimulatedBadge } from './ui';
import { formatInstant } from '@/app/_lib/view-model';

const NAV: readonly { href: string; label: string }[] = [
  { href: '/console', label: 'Queue' },
  { href: '/console/coverage', label: 'Coverage' },
  { href: '/console/ledger', label: 'Ledger' },
  { href: '/policy', label: 'Policy' },
];

export function SiteHeader({ clockAt }: { clockAt: string }) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-panel/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5">
        <Link href="/" className="flex items-baseline gap-2">
          <span className="text-[14px] font-semibold tracking-[-0.02em] text-ink">Leadproof</span>
          <span className="text-[11px] text-mute">evidence compiler</span>
        </Link>

        <nav className="flex items-center gap-1 text-[12.5px]">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className="rounded-[4px] px-2 py-1 text-dim transition-colors hover:bg-panel-2 hover:text-ink"
            >
              {n.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1">
          <div className="text-[11.5px] text-mute">
            Kestrel Ridge Roofing · <span className="num">{formatInstant(clockAt)}</span> engine clock
          </div>
          <SimulatedBadge />
        </div>
      </div>
    </header>
  );
}
