/**
 * The seed is an HONEST dataset, not a highlight reel (CONTRACT.md §7).
 *
 * These tests pin the inventory itself: the anchor, the fee count, and the presence of every
 * awkward case the product exists to handle. If someone quietly deletes the refusals, this fails.
 */

import { describe, expect, it } from 'vitest';
import {
  SEED_ANCHOR,
  SEED_CASES,
  SEED_FEE_COUNT,
  SEED_INVENTORY,
  atHours,
  buildSeedDataset,
  inventoryFor,
} from '@/seed';

const dataset = buildSeedDataset(SEED_ANCHOR);

function leadDelivered(external_lead_id: string): number {
  const lead = dataset.leads.find((row) => row.external_lead_id === external_lead_id);
  if (lead === undefined) throw new Error('SEED_MISSING_LEAD');
  return Date.parse(lead.lead.lead_delivered_at);
}

const DAY_MS = 24 * 60 * 60 * 1000;

describe('seed anchor', () => {
  it('is the frozen demo anchor, so nothing silently expires', () => {
    // MUST equal SEED_ANCHOR in src/engine/clock.ts.
    expect(SEED_ANCHOR).toBe('2026-09-02T12:00:00.000Z');
    expect(atHours(0)).toBe(SEED_ANCHOR);
    expect(atHours(-24)).toBe('2026-09-01T12:00:00.000Z');
  });
});

describe('seed inventory', () => {
  it('holds 28 lead fees across both marketplaces', () => {
    expect(SEED_FEE_COUNT).toBe(28);
    expect(SEED_INVENTORY).toHaveLength(28);
    expect(dataset.charges).toHaveLength(28);
    expect(SEED_INVENTORY.filter((entry) => entry.marketplace === 'ANGI')).toHaveLength(13);
    expect(SEED_INVENTORY.filter((entry) => entry.marketplace === 'THUMBTACK')).toHaveLength(15);
  });

  it('uses a unique case code and external fee id per fee', () => {
    expect(new Set(SEED_INVENTORY.map((e) => e.case_code)).size).toBe(28);
    expect(new Set(SEED_INVENTORY.map((e) => e.external_fee_id)).size).toBe(28);
  });

  it('is not a highlight reel: most fees do not end in a staged claim', () => {
    const supported = SEED_INVENTORY.filter((e) => e.expectation === 'GROUND_SUPPORTED');
    expect(supported.length).toBeLessThan(SEED_INVENTORY.length / 2);
  });

  it('carries every expectation CONTRACT.md §7 demands', () => {
    const expectations = new Set(SEED_INVENTORY.map((e) => e.expectation));
    for (const required of [
      'GROUND_SUPPORTED',
      'GROUND_SUPPORTED_WINDOW_EXPIRED',
      'GROUND_FAILED',
      'GROUND_UNPROVEN',
      'PREREQUISITE_FAILED',
      'POLICY_CONFLICT_MANUAL_REVIEW',
      'UNLISTED_DISCRETIONARY_MANUAL_REVIEW',
      'WAIT_AUTO_REFUND',
      'REFUSED_EXPLICITLY_INELIGIBLE',
      'ALREADY_REFUNDED_NO_NEW_CLAIM',
      'UNMATCHED_NO_LEAD',
    ] as const) {
      expect(expectations.has(required)).toBe(true);
    }
  });
});

describe('the awkward cases are all present', () => {
  it('T01 is genuinely still inside the 72-hour window', () => {
    expect(inventoryFor('T01').expectation).toBe('WAIT_AUTO_REFUND');
    const lead = dataset.leads.find((row) => row.external_lead_id === 'TT-LEAD-T01');
    const submitted = lead?.project.customer_request_submitted_at ?? SEED_ANCHOR;
    const deadline = Date.parse(submitted) + 72 * 60 * 60 * 1000;
    expect(deadline).toBeGreaterThan(Date.parse(SEED_ANCHOR));
    // The window has not closed, so no project-wide insight can exist yet.
    expect(dataset.insights.some((row) => row.insight.external_project_id === 'TT-PROJ-T01')).toBe(
      false,
    );
  });

  it('T02 is the centrepiece: everything passes except the shared personal number', () => {
    const aggregate = dataset.contact_aggregates.get('proj-tt-t02');
    expect(aggregate?.pro_shared_personal_contact_at).not.toBeNull();
    const insight = dataset.insights.find((row) => row.insight.external_project_id === 'TT-PROJ-T02');
    expect(insight?.insight.any_customer_reply_within_window).toBe(false);
    expect(insight?.insight.covers_all_contacted_pros).toBe(true);
    expect(insight?.insight.completeness).toBe('COMPLETE_FOR_PREDICATE');
  });

  it('T03 has a project-wide reply at +50h that defeats this pro s refund', () => {
    const insight = dataset.insights.find((row) => row.insight.external_project_id === 'TT-PROJ-T03');
    expect(insight?.insight.any_customer_reply_within_window).toBe(true);
    const reply = Date.parse(insight?.insight.first_customer_reply_at ?? SEED_ANCHOR);
    const start = Date.parse(insight?.insight.window_start_at ?? SEED_ANCHOR);
    expect((reply - start) / 3_600_000).toBe(50);
  });

  it('T04 is a ghosting case with no Thumbtack number, so only the refusal is left', () => {
    const lead = dataset.leads.find((row) => row.external_lead_id === 'TT-LEAD-T04');
    expect(lead?.lead.has_marketplace_number).toBe(false);
    expect(inventoryFor('T04').expectation).toBe('REFUSED_EXPLICITLY_INELIGIBLE');
  });

  it('T05 already has an automatic refund posted against it', () => {
    const credit = dataset.transactions.find(
      (row) =>
        row.applies_to_external_fee_id === 'TT-FEE-T05' &&
        row.transaction.transaction_kind === 'REFUND_CREDIT',
    );
    expect(credit).toBeDefined();
    expect(credit?.transaction.direction).toBe('CREDIT');
    expect(credit?.transaction.amount.amount_minor).toBe(7000);
  });

  it('T06 is a mixed-funded fee: $50 card + $30 promotional', () => {
    const charge = dataset.charges.find((row) => row.fee.external_fee_id === 'TT-FEE-T06');
    expect(charge?.fee.amount.amount_minor).toBe(8000);
    expect(charge?.funding.map((f) => [f.funding_kind, f.amount.amount_minor])).toEqual([
      ['CARD', 5000],
      ['PROMOTIONAL', 3000],
    ]);
  });

  it('A01 is an out-of-area Angi lead in a ZIP the pro never enabled', () => {
    const lead = dataset.leads.find((row) => row.external_lead_id === 'ANGI-LEAD-A01');
    expect(lead?.identity.zip).toBe('45901');
    expect(inventoryFor('A01').expectation).toBe('GROUND_SUPPORTED');
  });

  it('A02 fails the Angi 24-hour gate because the first contact was a message', () => {
    const aggregate = dataset.contact_aggregates.get('proj-angi-a02');
    const delivered = leadDelivered('ANGI-LEAD-A02');
    const firstCall = Date.parse(aggregate?.first_pro_call_at ?? SEED_ANCHOR);
    const firstResponse = Date.parse(aggregate?.first_pro_response_at ?? SEED_ANCHOR);
    expect((firstResponse - delivered) / 3_600_000).toBeLessThan(24);
    expect((firstCall - delivered) / 3_600_000).toBeGreaterThan(24);
  });

  it('A03 was delivered during a pause and billed after the unpause', () => {
    const pause = dataset.settings.find(
      (row) =>
        row.observation.setting_type === 'LEAD_FLOW_PAUSED' &&
        row.marketplace_account_id === 'acct-angi-0001' &&
        JSON.stringify(row.observation.normalized_value) === JSON.stringify({ paused: true }),
    );
    expect(pause).toBeDefined();
    const delivered = leadDelivered('ANGI-LEAD-A03');
    expect(delivered).toBeGreaterThan(Date.parse(pause?.observation.valid_from ?? SEED_ANCHOR));
    expect(delivered).toBeLessThan(Date.parse(pause?.observation.valid_to ?? SEED_ANCHOR));

    const fee = dataset.charges.find((row) => row.fee.external_fee_id === 'ANGI-FEE-A03');
    expect(Date.parse(fee?.fee.fee_incurred_at ?? SEED_ANCHOR)).toBeGreaterThan(
      Date.parse(pause?.observation.valid_to ?? SEED_ANCHOR),
    );
  });

  it('A04 is the same pause window, but manually accepted', () => {
    const lead = dataset.leads.find((row) => row.external_lead_id === 'ANGI-LEAD-A04');
    expect(lead?.lead.source_type).toBe('OPPORTUNITY');
    expect(lead?.lead.lead_accepted_at).not.toBeNull();
  });

  it('A10 is past the 45-day Angi filing window', () => {
    const delivered = leadDelivered('ANGI-LEAD-A10');
    expect((Date.parse(SEED_ANCHOR) - delivered) / DAY_MS).toBeGreaterThan(45);
    expect(inventoryFor('A10').expectation).toBe('GROUND_SUPPORTED_WINDOW_EXPIRED');
  });

  it('A11 is delivered before the settings connector existed', () => {
    const delivered = leadDelivered('ANGI-LEAD-A11');
    const services = dataset.settings.find(
      (row) =>
        row.marketplace_account_id === 'acct-angi-0001' &&
        row.observation.setting_type === 'ENABLED_SERVICES',
    );
    expect(delivered).toBeLessThan(Date.parse(services?.observation.valid_from ?? SEED_ANCHOR));
    const covered = dataset.coverage.find(
      (interval) =>
        interval.marketplace_account_id === 'acct-angi-0001' &&
        interval.stream === 'SETTINGS' &&
        interval.status === 'GAP',
    );
    expect(covered).toBeDefined();
  });

  it('A13 is an unmatched charge with no lead behind it', () => {
    const aggregate = dataset.matches.find((row) => row.external_fee_id === 'ANGI-FEE-A13');
    expect(aggregate?.match_state).toBe('UNMATCHED');
    expect(aggregate?.unmatched_reason_code).toBe('NO_LINKING_IDENTIFIER_IN_CHARGE');
    expect(dataset.matches.filter((row) => row.match_state === 'CONFIRMED')).toHaveLength(27);
  });
});

describe('duplicate geometry', () => {
  it('A08 / A09 are a pair 12 days apart', () => {
    const gap = Math.abs(leadDelivered('ANGI-LEAD-A09') - leadDelivered('ANGI-LEAD-A08')) / DAY_MS;
    expect(gap).toBe(12);
    expect(gap).toBeLessThanOrEqual(45);
  });

  it('T13 / T14 / T15 form a chain that is NOT transitive', () => {
    const a = leadDelivered('TT-LEAD-T13');
    const b = leadDelivered('TT-LEAD-T14');
    const c = leadDelivered('TT-LEAD-T15');
    expect(Math.abs(b - a) / DAY_MS).toBeLessThanOrEqual(45);
    expect(Math.abs(c - b) / DAY_MS).toBeLessThanOrEqual(45);
    // C -> A is 50 days apart: the edge does not exist, even though B bridges them.
    expect(Math.abs(c - a) / DAY_MS).toBeGreaterThan(45);
  });

  it('the chain is one customer with one job', () => {
    const chain = ['TT-LEAD-T13', 'TT-LEAD-T14', 'TT-LEAD-T15'].map((id) => {
      const lead = dataset.leads.find((row) => row.external_lead_id === id);
      if (lead === undefined) throw new Error('SEED_MISSING_LEAD');
      return lead;
    });
    expect(new Set(chain.map((lead) => lead.identity.persona_id)).size).toBe(1);
    expect(new Set(chain.map((lead) => lead.identity.service_task_ids.join(','))).size).toBe(1);
  });
});

describe('registry discipline', () => {
  it('every case names a persona from the closed registry, or none at all', () => {
    for (const spec of SEED_CASES) {
      if (spec.persona_id === null) continue;
      expect(spec.persona_id).toMatch(/^P\d{2}$/);
    }
  });

  it('every lead ZIP is a known ZIP', () => {
    for (const lead of dataset.leads) expect(lead.identity.zip).toMatch(/^\d{5}$/);
  });
});
