/**
 * LEADPROOF — evidence module surface (Agent 6).
 *
 * `assessEvidence` produces the fact-to-predicate relationship; `canProveNegative` is the single
 * place the "absence needs a completely observed stream" rule lives. There is no scalar ordinal.
 */
export * from './assess';
export * from './factTypes';
export * from './negative';
