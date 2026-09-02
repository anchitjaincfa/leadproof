/**
 * CI SUITE: persistence-roundtrip (CONTRACT.md §8)
 *
 * Enum drift between `src/contracts/enums.ts` and the Postgres types in schema `leadproof`
 * is the #1 seam bug on this build: it does not fail at compile time, it fails at 3am as
 * `invalid input value for enum` on one branch of one ground.
 *
 * This suite is PURE — no live database, no network, no credentials. It compares the TS
 * arrays against `PG_ENUM_MEMBERS`, the hand-authored mirror of pg_enum that ships beside
 * the migrations. If someone edits a migration without editing the mirror, the mirror is
 * wrong and this test still passes — so the migration file and the mirror are maintained
 * together, and the mirror is regenerated from:
 *
 *   select t.typname, jsonb_agg(e.enumlabel order by e.enumsortorder)
 *     from pg_type t join pg_namespace n on n.oid = t.typnamespace
 *     join pg_enum e on e.enumtypid = t.oid
 *    where n.nspname = 'leadproof' group by t.typname;
 */

import { describe, expect, it } from 'vitest';

import * as contractEnums from '@/contracts/enums';
import {
  CONTRACT_COMPONENT_ARRAYS,
  CONTRACT_ENUM_TO_PG_TYPE,
  PG_ENUM_MEMBERS,
  PG_SUPPORTING_ENUM_MEMBERS,
} from '@/server/db/types';

type EnumModule = Record<string, unknown>;

function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

const contractEntries = Object.entries(CONTRACT_ENUM_TO_PG_TYPE) as [
  keyof typeof CONTRACT_ENUM_TO_PG_TYPE,
  keyof typeof PG_ENUM_MEMBERS,
][];

describe('persistence-roundtrip: frozen enum members match Postgres exactly', () => {
  it.each(contractEntries)('%s === leadproof.%s', (tsName, pgName) => {
    const tsMembers = (contractEnums as EnumModule)[tsName];
    expect(isStringArray(tsMembers), `${tsName} is not an exported string array`).toBe(true);

    // Element-for-element, ORDER INCLUDED. Order is not cosmetic: leadproof.funding_kind's
    // declaration order IS the frozen depletion order (CONTRACT.md §5 invariant 3c), and the
    // allocation RPC sorts by enum ordinality.
    expect(Array.from(tsMembers as readonly string[])).toEqual(
      Array.from(PG_ENUM_MEMBERS[pgName]),
    );
  });

  it('maps every CONTRACT.md §1 enum exactly once', () => {
    const mapped = Object.values(CONTRACT_ENUM_TO_PG_TYPE);
    expect(new Set(mapped).size).toBe(mapped.length);
    expect(mapped.slice().sort()).toEqual(Object.keys(PG_ENUM_MEMBERS).slice().sort());
  });

  /**
   * The drift trap that actually matters: Agent 1 adds a new frozen enum to the contract
   * and nobody adds the Postgres type. This fails the build the moment that happens.
   */
  it('leaves no exported contract enum without a Postgres counterpart', () => {
    const component = new Set<string>(CONTRACT_COMPONENT_ARRAYS);
    const mappedTsNames = new Set<string>(Object.keys(CONTRACT_ENUM_TO_PG_TYPE));

    const unaccounted = Object.entries(contractEnums as EnumModule)
      .filter(([name, value]) => isStringArray(value) && !component.has(name) && !mappedTsNames.has(name))
      .map(([name]) => name);

    expect(
      unaccounted,
      `contract enum(s) with no Postgres type: ${unaccounted.join(', ')}`,
    ).toEqual([]);
  });

  it('keeps every component array a genuine subset of its parent enum', () => {
    const groundCodes = new Set<string>(PG_ENUM_MEMBERS.ground_code);
    for (const name of [
      'ANGI_GROUNDS',
      'TT_AUTOMATIC_GROUNDS',
      'TT_REQUEST_GROUNDS',
      'TT_REPORT_GROUNDS',
      'REFUSAL_GROUNDS',
    ] as const) {
      const members = (contractEnums as EnumModule)[name];
      expect(isStringArray(members), `${name} missing`).toBe(true);
      for (const member of members as readonly string[]) {
        expect(groundCodes.has(member), `${member} is not a leadproof.ground_code`).toBe(true);
      }
    }

    const fundingKinds = new Set<string>(PG_ENUM_MEMBERS.funding_kind);
    for (const member of contractEnums.CASHABLE_FUNDING_KINDS) {
      expect(fundingKinds.has(member)).toBe(true);
    }
  });
});

describe('persistence-roundtrip: invariants the schema depends on', () => {
  it('freezes the depletion order CARD -> BALANCE -> PREPAID_PACKAGE -> PROMOTIONAL -> COURTESY', () => {
    expect(Array.from(PG_ENUM_MEMBERS.funding_kind)).toEqual([
      'CARD',
      'BALANCE',
      'PREPAID_PACKAGE',
      'PROMOTIONAL',
      'COURTESY',
    ]);
  });

  it('keeps CARD the only cashable funding kind', () => {
    expect(Array.from(contractEnums.CASHABLE_FUNDING_KINDS)).toEqual(['CARD']);
  });

  it('carries RECOVERY_OVER_ALLOCATED in both task_type and note_code', () => {
    // record_reversal() writes both on the same row when a reversal drives cashable below
    // what was already cashed out (CONTRACT.md §5, invariant 5).
    expect(PG_ENUM_MEMBERS.task_type).toContain('RECOVERY_OVER_ALLOCATED');
    expect(PG_ENUM_MEMBERS.note_code).toContain('RECOVERY_OVER_ALLOCATED');
  });

  it('never offers an ELIGIBLE ground result (CONTRACT.md §0.6)', () => {
    expect(PG_ENUM_MEMBERS.ground_result).not.toContain('ELIGIBLE');
    expect(PG_ENUM_MEMBERS.ground_result).toContain('SUPPORTED');
  });

  it('gives ingest a NON_SYNTHETIC_INPUT rejection code (CONTRACT.md §0.3)', () => {
    expect(PG_SUPPORTING_ENUM_MEMBERS.ingest_error_code).toContain('NON_SYNTHETIC_INPUT');
  });

  it('keeps every supporting enum non-empty and free of duplicates', () => {
    for (const [name, members] of Object.entries(PG_SUPPORTING_ENUM_MEMBERS)) {
      expect(members.length, `${name} is empty`).toBeGreaterThan(0);
      expect(new Set(members).size, `${name} has duplicate members`).toBe(members.length);
    }
    for (const [name, members] of Object.entries(PG_ENUM_MEMBERS)) {
      expect(new Set(members).size, `${name} has duplicate members`).toBe(members.length);
    }
  });
});
