import { SiteHeader } from '@/components/site-header';
import { getClock } from '@/app/_lib/source';

export default function ConsoleLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <SiteHeader clockAt={getClock()} />
      <main className="mx-auto max-w-[1400px] px-4 py-5">{children}</main>
    </div>
  );
}
