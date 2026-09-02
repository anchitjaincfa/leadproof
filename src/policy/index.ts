/**
 * LEADPROOF — THE POLICY COMPOSITION ROOT
 *
 * OWNER: Agent 1 (contracts / integration).
 *
 * Agents 3 and 4 each call `registerMarketplaceRuleSet()` at module load. Nothing imports them,
 * so without this file the real app silently runs on EMPTY_RULESET — every fee coming back with
 * no grounds and an UNPROVEN filing window, which looks like a working product and is not one.
 * Importing this module is what populates the registry.
 *
 * WHY THIS FILE AND NOT `src/engine/evaluate.ts`: the rule packs import
 * `registerMarketplaceRuleSet` FROM `evaluate.ts`. Putting these imports there would create a
 * cycle (evaluate -> policy -> evaluate) in which the packs execute their top-level
 * `registerMarketplaceRuleSet(...)` call while `evaluate.ts`'s own module body has not yet run —
 * so `defaultRegistry` would still be in its temporal dead zone and registration would throw a
 * ReferenceError at import time. A separate composition root has no cycle: it imports the packs,
 * the packs import the (already fully evaluated) engine, and nothing imports the root.
 *
 * Anything that needs a populated registry — the app, an API route, a golden-fixture suite —
 * imports THIS module for its side effect, then calls `evaluate` from `@/engine/evaluate`.
 */

import '@/policy/thumbtack';
import '@/policy/angi';

export { THUMBTACK_RULE_SET } from '@/policy/thumbtack';
export { ANGI_RULE_SET } from '@/policy/angi';
