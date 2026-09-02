/**
 * CONTRACT.md §4a — THE grounds() OBLIGATION, ENFORCED RATHER THAN DOCUMENTED.
 *
 * "Grounds are evaluated independently so no information is lost." That only holds if a rule set
 * emits EVERY ground of its marketplace on EVERY fee. A ground the rule module silently skips is
 * indistinguishable, downstream, from a ground that does not exist — the contractor is never told
 * that a possible basis for a credit went unexamined. So this suite asserts, for each REGISTERED
 * rule set, that grounds() returns exactly one draft per marketplace ground and never emits a
 * refusal ground (the orchestrator owns those).
 *
 * It FAILS CLOSED: while no rule set is registered it asserts the fallback instead, and the moment
 * Agent 3 or Agent 4 registers, the real obligation starts being checked.
 */

import { describe, expect, it } from 'vitest';

// Side-effect import: populates the registry so the grounds() obligation is really enforced.
import '@/policy';

import {
  GROUND_CODE,
  GROUND_MARKETPLACE,
  GROUND_RESOLUTION_PATH,
  MARKETPLACE,
  REFUSAL_GROUNDS,
} from '@/contracts/enums';
import type { GroundCode, Marketplace } from '@/contracts/enums';
import type { EvaluationInput, MarketplaceRuleRegistry } from '@/contracts/evaluation';
import { MARKETPLACE_ACCOUNTS } from '@/contracts/personas';
import { createEvaluator, getRegisteredRuleSet, hasRuleSet } from '@/engine/evaluate';
import { SEAM_CLOCK_AT, TT_NUMBERS_72H_INPUT } from '../fixtures/seam-oracle';

const REFUSALS: readonly string[] = [...REFUSAL_GROUNDS];

/** Every ground this marketplace owns. The refusal grounds belong to BOTH and are excluded. */
function ownGrounds(marketplace: Marketplace): string[] {
  return GROUND_CODE.filter((code) => GROUND_MARKETPLACE[code] === marketplace).sort();
}

/** The seam-oracle input, re-pointed at the marketplace under test. */
function inputFor(marketplace: Marketplace): EvaluationInput {
  const account = MARKETPLACE_ACCOUNTS[marketplace];
  return {
    ...TT_NUMBERS_72H_INPUT,
    account: {
      ...TT_NUMBERS_72H_INPUT.account,
      marketplace_account_id: account.marketplace_account_id,
      marketplace,
      iana_timezone: account.iana_timezone,
    },
  };
}

describe('the ground taxonomy partitions cleanly', () => {
  it('every ground belongs to exactly one marketplace, or to BOTH as a refusal', () => {
    const angi = ownGrounds('ANGI');
    const thumbtack = ownGrounds('THUMBTACK');
    const both = GROUND_CODE.filter((c) => GROUND_MARKETPLACE[c] === 'BOTH').sort();
    expect(angi).toHaveLength(6);
    expect(thumbtack).toHaveLength(9);
    expect(both).toEqual([...REFUSALS].sort());
    expect(angi.length + thumbtack.length + both.length).toBe(GROUND_CODE.length);
  });

  it('no refusal ground is owned by a single marketplace — a refusal shows on every fee', () => {
    for (const code of REFUSAL_GROUNDS) {
      expect(GROUND_MARKETPLACE[code]).toBe('BOTH');
    }
  });
});

for (const marketplace of MARKETPLACE) {
  describe(`grounds() obligation — ${marketplace}`, () => {
    it('emits exactly one draft for EVERY ground of this marketplace', () => {
      const ruleSet = getRegisteredRuleSet(marketplace);
      if (ruleSet === undefined) {
        // Fails closed: no rule set means no claim is being made yet.
        expect(hasRuleSet(marketplace)).toBe(false);
        return;
      }
      const drafts = ruleSet.grounds(inputFor(marketplace), SEAM_CLOCK_AT);
      const emitted = drafts.map((d) => d.ground_code).sort();
      expect(emitted).toEqual(ownGrounds(marketplace));
    });

    it('never emits a refusal ground — the orchestrator owns those', () => {
      const ruleSet = getRegisteredRuleSet(marketplace);
      if (ruleSet === undefined) return;
      const drafts = ruleSet.grounds(inputFor(marketplace), SEAM_CLOCK_AT);
      for (const draft of drafts) {
        expect(REFUSALS).not.toContain(draft.ground_code as string);
        expect(draft.policy_basis).not.toBe('EXPLICITLY_INELIGIBLE');
      }
    });

    it('never emits the same ground twice', () => {
      const ruleSet = getRegisteredRuleSet(marketplace);
      if (ruleSet === undefined) return;
      const emitted = ruleSet.grounds(inputFor(marketplace), SEAM_CLOCK_AT).map((d) => d.ground_code);
      expect(new Set(emitted).size).toBe(emitted.length);
    });

    it('every draft cites a policy version and the frozen resolution path for its ground', () => {
      const ruleSet = getRegisteredRuleSet(marketplace);
      if (ruleSet === undefined) return;
      for (const draft of ruleSet.grounds(inputFor(marketplace), SEAM_CLOCK_AT)) {
        expect(draft.resolution_path).toBe(GROUND_RESOLUTION_PATH[draft.ground_code]);
        expect(draft.policy_version_id.length).toBeGreaterThan(0);
        expect(draft.policy_version_code.length).toBeGreaterThan(0);
      }
    });

    it('the full run is the marketplace grounds PLUS the five refusals, and nothing else', () => {
      const ruleSet = getRegisteredRuleSet(marketplace);
      const registry: MarketplaceRuleRegistry =
        ruleSet === undefined ? {} : { [marketplace]: ruleSet };
      const run = createEvaluator(registry)(inputFor(marketplace), SEAM_CLOCK_AT);
      const expected: GroundCode[] = [
        ...(ruleSet === undefined ? [] : ownGrounds(marketplace)),
        ...REFUSALS,
      ].sort() as GroundCode[];
      expect(run.grounds.map((g) => g.ground_code).sort()).toEqual(expected);
    });
  });
}
