/**
 * COMPOSITION ROOT. `@/policy` registers the Angi and Thumbtack rule sets with the evaluator by
 * side effect at module load. Without this import the evaluator falls back to EMPTY_RULESET and
 * every fee comes back with no grounds and an UNPROVEN window — the console would render and
 * silently do nothing. It must be `@/policy`, never `@/engine/evaluate`: the packs import
 * `registerMarketplaceRuleSet` FROM evaluate.ts, so importing them there is a cycle.
 */
import '@/policy';

import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';

const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'Leadproof — evidence compiler for lead charges',
  description:
    'Leadproof compiles each Angi and Thumbtack lead charge into a defensible, submission-ready credit request, or an honest refusal naming the predicate it cannot prove. All data shown is simulated.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>{children}</body>
    </html>
  );
}
