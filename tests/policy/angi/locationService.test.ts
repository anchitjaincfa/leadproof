/**
 * CONTRACT.md §3b — ANGI_WRONG_LOCATION and ANGI_SERVICE_MISMATCH.
 *
 * Eligibility is SET MEMBERSHIP, decided by the marketplace's own configured lists. No geocoding,
 * no radius, no opinion that a repair is "adjacent to" a replacement.
 */

import { describe, expect, it } from 'vitest';
import { rollupGroundResult } from '@/contracts/rollup';
import type { EvaluationInput } from '@/contracts/evaluation';
import type { AngiGroundDraft } from '@/policy/angi';
import { angiServiceMismatchGround, angiWrongLocationGround } from '@/policy/angi';
import { ENABLED_ZIPS, SERVICE_TASKS, TAXONOMY_VERSION } from '@/contracts/personas';
import { DELIVERED_AT, MS_HOUR, coverage, fact, input, predicateOf, setting, shift } from './support';

const OUT_OF_AREA_ZIP = '45901';
const IN_AREA_ZIP = ENABLED_ZIPS[0];

function withResult(draft: AngiGroundDraft) {
  return {
    ...draft,
    result: rollupGroundResult({
      policy_basis: draft.policy_basis,
      policy_state: draft.policy_state,
      predicates: draft.predicates,
    }),
  };
}

function zipFact(zip: string) {
  return fact({ fact_id: 'fact-zip-0001', fact_type: 'PROJECT_ZIP', normalized_value: zip });
}

function zipSetting(overrides: Parameters<typeof setting>[0] = {}) {
  return setting({
    setting_type: 'ENABLED_ZIPS',
    normalized_value: { zips: [...ENABLED_ZIPS] },
    valid_from: '2026-07-01T00:00:00.000Z',
    valid_to: null,
    ...overrides,
  });
}

function location(overrides: Partial<EvaluationInput>) {
  return withResult(angiWrongLocationGround(input(overrides)));
}

describe('ANGI_WRONG_LOCATION', () => {
  it('is SUPPORTED when the project ZIP is outside a complete, anchor-covering ZIP set', () => {
    const ground = location({ facts: [zipFact(OUT_OF_AREA_ZIP)], settings: [zipSetting()] });
    expect(ground.result).toBe('SUPPORTED');
    expect(predicateOf(ground, 'PROJECT_ZIP_NOT_IN_SET').result).toBe('PASS');
  });

  it('FAILS when the ZIP is in the set — membership, not distance, decides', () => {
    const ground = location({ facts: [zipFact(IN_AREA_ZIP)], settings: [zipSetting()] });
    expect(ground.result).toBe('FAILED');
    expect(predicateOf(ground, 'PROJECT_ZIP_NOT_IN_SET').explanation_code).toBe(
      'PROJECT_ZIP_IS_IN_ENABLED_SET',
    );
  });

  it('is UNPROVEN when the ZIP settings snapshot does NOT cover lead delivery', () => {
    const ground = location({
      facts: [zipFact(OUT_OF_AREA_ZIP)],
      settings: [
        zipSetting({ valid_from: shift(DELIVERED_AT, MS_HOUR), valid_to: null }),
      ],
    });
    expect(ground.result).toBe('UNPROVEN');
    const covers = predicateOf(ground, 'ZIP_SET_COVERS_ANCHOR');
    expect(covers.result).toBe('UNPROVEN');
    expect(covers.explanation_code).toBe('ZIP_SET_OBSERVATION_DOES_NOT_COVER_DELIVERY');
    expect(covers.evidence[0].temporal_fit).toBe('AFTER_ONLY');
    // The negative predicate must not PASS off an incomplete set.
    expect(predicateOf(ground, 'PROJECT_ZIP_NOT_IN_SET').result).toBe('UNPROVEN');
    expect(ground.missing_predicate_codes).toContain('PROJECT_ZIP_NOT_IN_SET');
  });

  it('is UNPROVEN when a settings coverage GAP overlaps delivery', () => {
    const ground = location({
      facts: [zipFact(OUT_OF_AREA_ZIP)],
      settings: [zipSetting()],
      coverage: [coverage({ stream: 'SETTINGS', status: 'GAP', gap_reason: 'CONNECTOR_BACKFILL' })],
    });
    expect(ground.result).toBe('UNPROVEN');
    expect(predicateOf(ground, 'ZIP_SET_COVERS_ANCHOR').explanation_code).toBe(
      'ZIP_SET_NOT_COMPLETE_FOR_PREDICATE',
    );
  });

  it('is UNPROVEN when the project ZIP itself is unknown', () => {
    const ground = location({ settings: [zipSetting()] });
    expect(ground.result).toBe('UNPROVEN');
    expect(predicateOf(ground, 'PROJECT_ZIP_KNOWN').result).toBe('UNPROVEN');
  });
});

function serviceFact(ids: readonly string[], taxonomy: string | null = TAXONOMY_VERSION) {
  return fact({
    fact_id: 'fact-svc-0001',
    fact_type: 'LEAD_SERVICE_IDS',
    normalized_value:
      taxonomy === null ? { service_ids: [...ids] } : { service_ids: [...ids], taxonomy_version: taxonomy },
  });
}

function servicesSetting(taxonomy: string = TAXONOMY_VERSION) {
  return setting({
    setting_observation_id: 'evt-setting-svc',
    setting_type: 'ENABLED_SERVICES',
    normalized_value: {
      service_ids: [SERVICE_TASKS.ROOF_REPLACEMENT, SERVICE_TASKS.ROOF_REPAIR],
      taxonomy_version: taxonomy,
    },
    valid_from: '2026-07-01T00:00:00.000Z',
    valid_to: null,
  });
}

function service(overrides: Partial<EvaluationInput>) {
  return withResult(angiServiceMismatchGround(input(overrides)));
}

describe('ANGI_SERVICE_MISMATCH', () => {
  it('is SUPPORTED when the lead service id is outside the enabled set', () => {
    const ground = service({
      facts: [serviceFact([SERVICE_TASKS.SOLAR_PANEL_INSTALL])],
      settings: [servicesSetting()],
    });
    expect(ground.result).toBe('SUPPORTED');
  });

  it('FAILS when the lead service id IS in the enabled set', () => {
    const ground = service({
      facts: [serviceFact([SERVICE_TASKS.ROOF_REPAIR])],
      settings: [servicesSetting()],
    });
    expect(ground.result).toBe('FAILED');
  });

  it('never treats a repair as "adjacent to" an enabled replacement', () => {
    // CHIMNEY_REPAIR is roof-adjacent in trade terms and absent from the taxonomy set.
    // Adjacency is our opinion; membership is Angi's fact. Membership wins.
    const ground = service({
      facts: [serviceFact([SERVICE_TASKS.CHIMNEY_REPAIR])],
      settings: [servicesSetting()],
    });
    expect(ground.result).toBe('SUPPORTED');
    expect(predicateOf(ground, 'LEAD_SERVICE_NOT_IN_ENABLED_SET').explanation_code).toBe(
      'LEAD_SERVICE_OUTSIDE_ENABLED_SET',
    );
  });

  it('CONFLICTS rather than FAILS when lead and settings use different taxonomy versions', () => {
    const ground = service({
      facts: [serviceFact([SERVICE_TASKS.SOLAR_PANEL_INSTALL], 'SVC_TAXONOMY_2025_01')],
      settings: [servicesSetting()],
    });
    expect(predicateOf(ground, 'TAXONOMY_VERSION_KNOWN').result).toBe('CONFLICT');
    expect(ground.result).toBe('CONFLICT');
  });

  it('is UNPROVEN when no taxonomy version is known at all', () => {
    const ground = service({
      facts: [serviceFact([SERVICE_TASKS.SOLAR_PANEL_INSTALL], null)],
      settings: [
        setting({
          setting_observation_id: 'evt-setting-svc',
          setting_type: 'ENABLED_SERVICES',
          normalized_value: { service_ids: [SERVICE_TASKS.ROOF_REPLACEMENT] },
          valid_from: '2026-07-01T00:00:00.000Z',
          valid_to: null,
        }),
      ],
    });
    expect(predicateOf(ground, 'TAXONOMY_VERSION_KNOWN').result).toBe('UNPROVEN');
    expect(ground.result).toBe('UNPROVEN');
  });
});
