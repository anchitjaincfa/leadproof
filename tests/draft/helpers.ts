/**
 * Fixture builders for the draft-provenance suite. Synthetic values only.
 */

import type {
  AnchorKind,
  Custodian,
  GroundCode,
  Issuer,
  Marketplace,
  PolicyBasis,
  PolicyState,
  PredicateCode,
  PredicateResult,
  ResolutionPath,
} from '@/contracts/enums';
import type {
  EvaluationRun,
  EvidenceFact,
  GroundEvaluation,
  PredicateEvaluation,
  PredicateEvidence,
} from '@/contracts/evaluation';
import type { DraftAttachmentCandidate, DraftBuildInput, DraftSlotValue } from '@/engine/draft';

export const CLOCK = '2026-08-20T12:00:00.000Z';
export const DELIVERED_AT = '2026-08-01T14:30:00.000Z';
export const FEE_INCURRED_AT = '2026-08-01T14:35:00.000Z';
export const CALL_AT = '2026-08-01T16:00:00.000Z';

export function makeFact(
  fact_id: string,
  issuer: Issuer,
  custodian: Custodian,
  fact_type = 'GENERIC',
): EvidenceFact {
  return {
    fact_id,
    artifact_id: `art-${fact_id}`,
    fact_type,
    issuer,
    custodian,
    source_locator: `locator/${fact_id}`,
    event_at: DELIVERED_AT,
    valid_from: null,
    valid_to: null,
    captured_at: '2026-08-02T00:00:00.000Z',
    extraction_method: 'MARKETPLACE_EXPORT',
    extractor_version: 'v1',
    raw_value: null,
    normalized_value: null,
    supersedes_fact_id: null,
  };
}

export function makeEvidence(fact: EvidenceFact): PredicateEvidence {
  return {
    fact_id: fact.fact_id,
    evidence_role: 'PRIMARY',
    issuer: fact.issuer,
    custodian: fact.custodian,
    directness: 'DIRECT',
    temporal_fit: 'AT_ANCHOR',
    integrity: 'SOURCE_VERIFIED',
    completeness: 'COMPLETE_FOR_PREDICATE',
    conflict_state: 'NONE',
  };
}

export function makePredicate(
  predicate_code: PredicateCode,
  result: PredicateResult,
  facts: readonly EvidenceFact[],
  options: { readonly disjunction_group?: string | null; readonly mandatory?: boolean } = {},
): PredicateEvaluation {
  return {
    predicate_code,
    result,
    mandatory: options.mandatory ?? true,
    disjunction_group: options.disjunction_group ?? null,
    is_applicability_predicate: false,
    anchor_kind: 'LEAD_DELIVERED_AT' as AnchorKind,
    anchor_at: DELIVERED_AT,
    explanation_code: `${predicate_code}_${result}`,
    evidence: facts.map(makeEvidence),
  };
}

export function makeGround(options: {
  readonly ground_code: GroundCode;
  readonly resolution_path: ResolutionPath;
  readonly predicates: readonly PredicateEvaluation[];
  readonly result: GroundEvaluation['result'];
  readonly policy_basis?: PolicyBasis;
  readonly policy_state?: PolicyState;
}): GroundEvaluation {
  return {
    ground_code: options.ground_code,
    resolution_path: options.resolution_path,
    policy_basis: options.policy_basis ?? 'NAMED_GROUND',
    policy_version_id: 'pv-1',
    policy_version_code: 'TT-2026-07',
    policy_state: options.policy_state ?? 'CURRENT',
    result: options.result,
    predicates: options.predicates,
    missing_predicate_codes: [],
    refusal_explanation_code: null,
  };
}

export function makeRun(grounds: readonly GroundEvaluation[]): EvaluationRun {
  return {
    run_id: 'run-1',
    tenant_id: 'tenant-1',
    claim_case_id: 'case-1',
    lead_fee_id: 'fee-1',
    engine_version: 'test',
    evaluated_at: CLOCK,
    clock_at: CLOCK,
    filing_window_state: 'OPEN',
    filing_window_deadline_at: '2026-09-15T14:35:00.000Z',
    filing_window_days_late: null,
    match_state: 'CONFIRMED',
    prerequisites: [],
    grounds,
    recommended_actions: [],
    prevention: null,
    submission_ready: grounds.some((g) => g.result === 'SUPPORTED' && g.resolution_path === 'REFUND_REQUEST'),
    submission_ready_ground_code: null,
    policy_version_ids: ['pv-1'],
    policy_version_codes: ['TT-2026-07'],
    supersedes_run_id: null,
    output_hash: 'hash',
    simulated: true,
  };
}

// ---------------------------------------------------------------------------
// A complete, SUPPORTED TT_INVALID_PHONE case
// ---------------------------------------------------------------------------

export const FEE_FACT = makeFact('fact-fee', 'MARKETPLACE', 'MARKETPLACE', 'BILLING_LINE');
export const PHONE_FACT = makeFact('fact-phone', 'MARKETPLACE', 'MARKETPLACE', 'LEAD_CONTACT');
export const CALL_FACT = makeFact('fact-call', 'CARRIER', 'CARRIER', 'CALL_RECORD');

export function invalidPhonePredicates(): readonly PredicateEvaluation[] {
  return [
    makePredicate('LEAD_PHONE_KNOWN', 'PASS', [PHONE_FACT]),
    makePredicate('CALL_ATTEMPTED_TO_LEAD_PHONE', 'PASS', [CALL_FACT]),
    makePredicate('CARRIER_INVALID_RESULT', 'PASS', [CALL_FACT], { disjunction_group: 'invalidity' }),
    makePredicate('WRONG_OWNER_STATEMENT', 'UNPROVEN', [], { disjunction_group: 'invalidity' }),
    makePredicate('RELAY_FAILURE_EXCLUDED', 'PASS', [CALL_FACT]),
  ];
}

export function invalidPhoneSlots(): readonly DraftSlotValue[] {
  return [
    { slot: 'LEAD_EXTERNAL_ID', value: { kind: 'REGISTRY_ID', id: 'LEAD-0001' }, predicate_code: null, fact_ids: ['fact-fee'] },
    { slot: 'LEAD_DELIVERED_AT', value: { kind: 'INSTANT', instant: DELIVERED_AT }, predicate_code: null, fact_ids: ['fact-fee'] },
    { slot: 'FEE_EXTERNAL_ID', value: { kind: 'REGISTRY_ID', id: 'FEE-0001' }, predicate_code: null, fact_ids: ['fact-fee'] },
    {
      slot: 'FEE_AMOUNT',
      value: { kind: 'MONEY', money: { amount_minor: 8000, currency: 'USD' } },
      predicate_code: null,
      fact_ids: ['fact-fee'],
    },
    {
      slot: 'LEAD_PHONE',
      value: { kind: 'REGISTRY_ID', id: '+15550100001' },
      predicate_code: 'LEAD_PHONE_KNOWN',
      fact_ids: ['fact-phone'],
    },
    {
      slot: 'CALL_ATTEMPTED_AT',
      value: { kind: 'INSTANT', instant: CALL_AT },
      predicate_code: 'CALL_ATTEMPTED_TO_LEAD_PHONE',
      fact_ids: ['fact-call'],
    },
    {
      slot: 'CARRIER_DISPOSITION',
      value: { kind: 'ENUM', member: 'DISCONNECTED' },
      predicate_code: 'CARRIER_INVALID_RESULT',
      fact_ids: ['fact-call'],
    },
  ];
}

export function attachment(
  artifact_id: string,
  issuer: Issuer,
  custodian: Custodian,
  predicate_codes: readonly PredicateCode[],
  fact_ids: readonly string[],
): DraftAttachmentCandidate {
  return {
    artifact_id,
    sha256: `sha-${artifact_id}`,
    mime_type: 'image/png',
    byte_size: 1024,
    label_code: 'CARRIER_CALL_RECORD',
    issuer,
    custodian,
    fact_ids,
    predicate_codes,
  };
}

export function invalidPhoneInput(overrides: Partial<DraftBuildInput> = {}): DraftBuildInput {
  const ground = makeGround({
    ground_code: 'TT_INVALID_PHONE',
    resolution_path: 'REFUND_REQUEST',
    predicates: invalidPhonePredicates(),
    result: 'SUPPORTED',
  });
  return {
    tenant_id: 'tenant-1',
    claim_case_id: 'case-1',
    run: makeRun([ground]),
    ground_code: 'TT_INVALID_PHONE',
    marketplace: 'THUMBTACK' as Marketplace,
    lead_external_id: 'LEAD-0001',
    external_project_id: 'PROJ-0001',
    fee_external_id: 'FEE-0001',
    fee_amount: { amount_minor: 8000, currency: 'USD' },
    facts: [FEE_FACT, PHONE_FACT, CALL_FACT],
    slots: invalidPhoneSlots(),
    attachments: [attachment('art-call', 'CARRIER', 'CARRIER', ['CARRIER_INVALID_RESULT'], ['fact-call'])],
    clock: CLOCK,
    created_by: 'operator-1',
    ...overrides,
  };
}
