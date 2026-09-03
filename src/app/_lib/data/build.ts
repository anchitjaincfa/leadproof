/**
 * LEADPROOF — RECORDED ENGINE OUTPUT: constructors + evidence-fact registry (Agent 8)
 *
 * These are DATA ASSEMBLY helpers, not logic. Every `result` — PredicateResult, GroundResult,
 * PrerequisiteResult, submission_ready — is passed in as a literal because it was decided by the
 * engine. Nothing in this file derives one result from another. That is the single seam the
 * IRON RULE protects, and it is the reason the contracts roll-up helper is never imported here.
 */

import type {
  AnchorKind,
  Completeness,
  ConflictState,
  Custodian,
  Directness,
  EvidenceFact,
  GroundCode,
  GroundEvaluation,
  Instant,
  Integrity,
  Issuer,
  Money,
  PolicyBasis,
  PolicyState,
  PredicateCode,
  PredicateEvaluation,
  PredicateEvidence,
  PredicateResult,
  PrerequisiteEvaluation,
  PrerequisiteGate,
  PrerequisiteResult,
  ResolutionPath,
} from '../view-model';

export const CLOCK: Instant = '2026-09-02T15:00:00.000Z';
export const ENGINE_VERSION = 'engine-1.0.0';
export const TENANT_ID = '00000000-0000-4000-8000-000000000001';

export const POLICY_ANGI = { id: 'pv-angi-2026-07', code: 'ANGI_LEAD_CREDIT_2026_08' } as const;
export const POLICY_ANGI_OLD = { id: 'pv-angi-2025-11', code: 'ANGI-2025.11' } as const;
export const POLICY_TT = { id: 'pv-tt-2026-07', code: 'TT_LEAD_REFUND_2026_09' } as const;
export const POLICY_TT_OLD = { id: 'pv-tt-2025-09', code: 'TT_LEAD_REFUND_2025_09' } as const;

export function usd(amount_minor: number): Money {
  return { amount_minor, currency: 'USD' };
}

export const ZERO: Money = usd(0);

// ---------------------------------------------------------------------------
// EVIDENCE FACT REGISTRY
// ---------------------------------------------------------------------------

interface FactSpec {
  readonly artifact_id: string;
  readonly fact_type: string;
  readonly issuer: Issuer;
  readonly custodian: Custodian;
  readonly source_locator: string;
  readonly event_at?: Instant | null;
  readonly valid_from?: Instant | null;
  readonly valid_to?: Instant | null;
  readonly captured_at: Instant;
  readonly extraction_method: EvidenceFact['extraction_method'];
  readonly raw_value: unknown;
  readonly normalized_value: unknown;
  readonly supersedes_fact_id?: string | null;
}

const FACT_SPECS: Record<string, FactSpec> = {
  // --- case-a-0001 : Angi invalid contact -----------------------------------
  'fact-a1-lead-detail': {
    artifact_id: 'art-a1-lead-export',
    fact_type: 'LEAD_CONTACT_PHONE',
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    source_locator: 'lead_export.csv#row=41.customer_phone',
    event_at: '2026-08-19T13:20:00.000Z',
    captured_at: '2026-08-19T13:21:04.000Z',
    extraction_method: 'MARKETPLACE_EXPORT',
    raw_value: '+15550100122',
    normalized_value: '+15550100122',
  },
  'fact-a1-call-cdr': {
    artifact_id: 'art-a1-cdr',
    fact_type: 'TELEPHONY_CALL_DISPOSITION',
    issuer: 'CARRIER',
    custodian: 'CARRIER',
    source_locator: 'cdr_2026-08-19.json#call=8841',
    event_at: '2026-08-19T15:05:00.000Z',
    captured_at: '2026-08-19T15:06:12.000Z',
    extraction_method: 'CARRIER_RECORD',
    raw_value: { disposition: 'DISCONNECTED', duration_seconds: 3 },
    normalized_value: 'DISCONNECTED',
  },
  'fact-a1-standing': {
    artifact_id: 'art-a1-standing',
    fact_type: 'ACCOUNT_STANDING_SNAPSHOT',
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    source_locator: 'account_status.json#standing',
    valid_from: '2026-09-01T00:00:00.000Z',
    valid_to: null,
    captured_at: '2026-09-02T06:00:00.000Z',
    extraction_method: 'MARKETPLACE_EXPORT',
    raw_value: { standing: 'GOOD', overdue_balance_minor: 0 },
    normalized_value: 'GOOD',
  },
  'fact-a1-plan': {
    artifact_id: 'art-a1-plan',
    fact_type: 'SUBSCRIPTION_PLAN_OBSERVATION',
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    source_locator: 'account_status.json#plan',
    valid_from: '2026-06-01T00:00:00.000Z',
    valid_to: null,
    captured_at: '2026-08-19T13:21:04.000Z',
    extraction_method: 'MARKETPLACE_EXPORT',
    raw_value: 'PAY_PER_LEAD',
    normalized_value: 'PAY_PER_LEAD',
  },

  // --- case-a-0002 : Angi wrong location, snapshot too late -----------------
  'fact-a2-project-zip': {
    artifact_id: 'art-a2-lead-export',
    fact_type: 'PROJECT_LOCATION_ZIP',
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    source_locator: 'lead_export.csv#row=63.project_zip',
    event_at: '2026-08-27T09:40:00.000Z',
    captured_at: '2026-08-27T09:41:10.000Z',
    extraction_method: 'MARKETPLACE_EXPORT',
    raw_value: '45901',
    normalized_value: '45901',
  },
  'fact-a2-zipset-late': {
    artifact_id: 'art-a2-zipset',
    fact_type: 'ENABLED_ZIPS_SNAPSHOT',
    issuer: 'MARKETPLACE',
    custodian: 'LEADPROOF_CAPTURE',
    source_locator: 'settings_snapshot.json#service_area',
    valid_from: '2026-08-30T04:00:00.000Z',
    valid_to: null,
    captured_at: '2026-08-30T04:00:00.000Z',
    extraction_method: 'LEADPROOF_CAPTURE',
    raw_value: { zips: ['43001', '43002', '43003', '43101', '43102', '43201', '43202', '43301', '43302'] },
    normalized_value: 'ENABLED_ZIPS',
  },

  // --- case-a-0003 : Angi service mismatch, window expired ------------------
  'fact-a3-lead-services': {
    artifact_id: 'art-a3-lead-export',
    fact_type: 'LEAD_SERVICE_IDS',
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    source_locator: 'lead_export.csv#row=12.service_ids',
    event_at: '2026-07-05T16:10:00.000Z',
    captured_at: '2026-07-05T16:11:00.000Z',
    extraction_method: 'MARKETPLACE_EXPORT',
    raw_value: ['svc.solar.install'],
    normalized_value: 'svc.solar.install',
  },
  'fact-a3-enabled-services': {
    artifact_id: 'art-a3-services',
    fact_type: 'ENABLED_SERVICES_SNAPSHOT',
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    source_locator: 'settings_export.json#enabled_services',
    valid_from: '2026-06-14T00:00:00.000Z',
    valid_to: '2026-08-02T00:00:00.000Z',
    captured_at: '2026-07-05T16:11:00.000Z',
    extraction_method: 'MARKETPLACE_EXPORT',
    raw_value: { services: ['svc.roof.replacement', 'svc.roof.repair', 'svc.roof.inspection', 'svc.gutter.install'] },
    normalized_value: 'ENABLED_SERVICES',
  },
  'fact-a3-taxonomy': {
    artifact_id: 'art-a3-services',
    fact_type: 'SERVICE_TAXONOMY_VERSION',
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    source_locator: 'settings_export.json#taxonomy_version',
    valid_from: '2026-06-14T00:00:00.000Z',
    valid_to: null,
    captured_at: '2026-07-05T16:11:00.000Z',
    extraction_method: 'MARKETPLACE_EXPORT',
    raw_value: 'svc-taxonomy-2026.07',
    normalized_value: 'svc-taxonomy-2026.07',
  },

  // --- case-a-0004 : Angi duplicate, call gate failed -----------------------
  'fact-a4-comparator': {
    artifact_id: 'art-a4-billing',
    fact_type: 'COMPARATOR_FEE_RECORD',
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    source_locator: 'billing_export.csv#row=88',
    event_at: '2026-08-02T09:15:00.000Z',
    captured_at: '2026-08-24T11:02:00.000Z',
    extraction_method: 'MARKETPLACE_EXPORT',
    raw_value: { external_fee_id: 'ANGI-FEE-7710', external_lead_id: 'ANGI-LEAD-7710' },
    normalized_value: 'ANGI-FEE-7710',
  },
  'fact-a4-identity': {
    artifact_id: 'art-a4-lead-export',
    fact_type: 'CUSTOMER_IDENTITY_MATCH',
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    source_locator: 'lead_export.csv#row=77.customer',
    event_at: '2026-08-24T11:00:00.000Z',
    captured_at: '2026-08-24T11:02:00.000Z',
    extraction_method: 'MARKETPLACE_EXPORT',
    raw_value: { display_name: 'Marcus T.', phone_e164: '+15550100102', street_address: '88 Aldergrove Lane' },
    normalized_value: 'P02',
  },
  'fact-a4-message': {
    artifact_id: 'art-a4-messages',
    fact_type: 'OUTBOUND_MESSAGE',
    issuer: 'PRO',
    custodian: 'MARKETPLACE',
    source_locator: 'messages_export.json#thread=4412.msg=1',
    event_at: '2026-08-24T13:02:00.000Z',
    captured_at: '2026-08-26T08:00:00.000Z',
    extraction_method: 'MARKETPLACE_EXPORT',
    raw_value: { channel: 'MESSENGER' },
    normalized_value: 'OUTBOUND_MESSAGE',
  },
  'fact-a4-late-call': {
    artifact_id: 'art-a4-cdr',
    fact_type: 'TELEPHONY_CALL_DISPOSITION',
    issuer: 'CARRIER',
    custodian: 'CARRIER',
    source_locator: 'cdr_2026-08-25.json#call=9120',
    event_at: '2026-08-25T12:10:00.000Z',
    captured_at: '2026-08-25T12:11:00.000Z',
    extraction_method: 'CARRIER_RECORD',
    raw_value: { disposition: 'NO_ANSWER' },
    normalized_value: 'NO_ANSWER',
  },

  // --- case-a-0005 : unlisted discretionary --------------------------------
  'fact-a5-billing-anomaly': {
    artifact_id: 'art-a5-billing',
    fact_type: 'BILLING_ANOMALY_OBSERVATION',
    issuer: 'LEADPROOF',
    custodian: 'LEADPROOF_CAPTURE',
    source_locator: 'billing_reconciliation.json#anomaly=3',
    event_at: '2026-08-29T08:15:00.000Z',
    captured_at: '2026-08-29T09:00:00.000Z',
    extraction_method: 'LEADPROOF_CAPTURE',
    raw_value: { charged_minor: 4500, rate_card_minor: 3200 },
    normalized_value: 'RATE_MISMATCH',
  },

  // --- case-t-0001 : Thumbtack Numbers, silence proven ----------------------
  't1-lead-number': {
    artifact_id: 'art-t1-lead-export',
    fact_type: 'LEAD_HAS_MARKETPLACE_NUMBER',
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    source_locator: 'lead_export.csv#row=8.uses_tt_number',
    event_at: '2026-08-30T14:02:00.000Z',
    captured_at: '2026-08-30T14:03:00.000Z',
    extraction_method: 'MARKETPLACE_EXPORT',
    raw_value: true,
    normalized_value: 'TRUE',
  },
  't1-accept': {
    artifact_id: 'art-t1-lead-export',
    fact_type: 'LEAD_ACCEPTED_EVENT',
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    source_locator: 'lead_export.csv#row=8.accepted_at',
    event_at: '2026-08-30T15:10:00.000Z',
    captured_at: '2026-08-30T15:11:00.000Z',
    extraction_method: 'MARKETPLACE_EXPORT',
    raw_value: '2026-08-30T15:10:00.000Z',
    normalized_value: '2026-08-30T15:10:00.000Z',
  },
  't1-response': {
    artifact_id: 'art-t1-messages',
    fact_type: 'OUTBOUND_MESSAGE',
    issuer: 'PRO',
    custodian: 'MARKETPLACE',
    source_locator: 'messages_export.json#thread=9001.msg=1',
    event_at: '2026-08-30T15:12:00.000Z',
    captured_at: '2026-09-02T06:10:00.000Z',
    extraction_method: 'MARKETPLACE_EXPORT',
    raw_value: { channel: 'MESSENGER', contains_pro_personal_contact: false },
    normalized_value: 'OUTBOUND_MESSAGE',
  },
  't1-insights': {
    artifact_id: 'art-t1-insights',
    fact_type: 'COMPETITION_INSIGHTS_PROJECT_RESPONSE',
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    source_locator: 'competition_insights.json#project=TT-PROJ-9001',
    valid_from: '2026-08-30T14:00:00.000Z',
    valid_to: '2026-09-02T14:00:00.000Z',
    captured_at: '2026-09-02T14:31:00.000Z',
    extraction_method: 'MARKETPLACE_EXPORT',
    raw_value: { pros_contacted: 4, pros_replied_to: 0, window_hours: 72 },
    normalized_value: 'NO_REPLY_TO_ANY_PRO',
  },

  // --- case-t-0002 : another pro was answered ------------------------------
  't2-insights-reply': {
    artifact_id: 'art-t2-insights',
    fact_type: 'COMPETITION_INSIGHTS_PROJECT_RESPONSE',
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    source_locator: 'competition_insights.json#project=TT-PROJ-9014',
    valid_from: '2026-08-25T10:00:00.000Z',
    valid_to: '2026-08-28T10:00:00.000Z',
    captured_at: '2026-08-28T11:00:00.000Z',
    extraction_method: 'MARKETPLACE_EXPORT',
    raw_value: { pros_contacted: 3, pros_replied_to: 1, first_reply_at: '2026-08-27T12:00:00.000Z' },
    normalized_value: 'REPLIED_TO_ANOTHER_PRO',
  },
  't2-voicemail': {
    artifact_id: 'art-t2-cdr',
    fact_type: 'TELEPHONY_CALL_DISPOSITION',
    issuer: 'CARRIER',
    custodian: 'CARRIER',
    source_locator: 'cdr_2026-08-25.json#call=7781',
    event_at: '2026-08-25T14:40:00.000Z',
    captured_at: '2026-08-25T14:41:00.000Z',
    extraction_method: 'CARRIER_RECORD',
    raw_value: { disposition: 'VOICEMAIL', duration_seconds: 22 },
    normalized_value: 'VOICEMAIL',
  },
  't2-lead-phone': {
    artifact_id: 'art-t2-lead-export',
    fact_type: 'LEAD_CONTACT_PHONE',
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    source_locator: 'lead_export.csv#row=22.customer_phone',
    event_at: '2026-08-25T10:05:00.000Z',
    captured_at: '2026-08-25T10:06:00.000Z',
    extraction_method: 'MARKETPLACE_EXPORT',
    raw_value: '+15550100109',
    normalized_value: '+15550100109',
  },

  // --- case-t-0003 : calendar snapshot captured after delivery -------------
  't3-requested-date': {
    artifact_id: 'art-t3-lead-export',
    fact_type: 'PROJECT_REQUESTED_DATE',
    issuer: 'CUSTOMER',
    custodian: 'MARKETPLACE',
    source_locator: 'lead_export.csv#row=31.requested_date',
    event_at: '2026-08-28T17:30:00.000Z',
    captured_at: '2026-08-28T17:31:00.000Z',
    extraction_method: 'MARKETPLACE_EXPORT',
    raw_value: { requested_date: '2026-09-12', flexible: false },
    normalized_value: '2026-09-12',
  },
  't3-calendar-late': {
    artifact_id: 'art-t3-calendar',
    fact_type: 'CALENDAR_BLOCK_SNAPSHOT',
    issuer: 'PRO',
    custodian: 'LEADPROOF_CAPTURE',
    source_locator: 'settings_snapshot.json#calendar',
    valid_from: '2026-09-01T09:00:00.000Z',
    valid_to: null,
    captured_at: '2026-09-01T09:00:00.000Z',
    extraction_method: 'LEADPROOF_CAPTURE',
    raw_value: { blocked: ['2026-09-10', '2026-09-11', '2026-09-12', '2026-09-13'] },
    normalized_value: 'CALENDAR_BLOCKED',
  },

  // --- case-t-0004 : first-party policy conflict ---------------------------
  't4-preference': {
    artifact_id: 'art-t4-settings',
    fact_type: 'TRAVEL_AREA_SNAPSHOT',
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    source_locator: 'settings_export.json#travel_area',
    valid_from: '2026-07-01T00:00:00.000Z',
    valid_to: null,
    captured_at: '2026-08-26T13:05:00.000Z',
    extraction_method: 'MARKETPLACE_EXPORT',
    raw_value: { radius_miles: 30, zips: ['43001', '43002', '43003', '43101', '43102', '43201', '43202', '43301', '43302'] },
    normalized_value: 'TRAVEL_AREA',
  },
  't4-project-zip': {
    artifact_id: 'art-t4-lead-export',
    fact_type: 'PROJECT_LOCATION_ZIP',
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    source_locator: 'lead_export.csv#row=44.project_zip',
    event_at: '2026-08-26T13:00:00.000Z',
    captured_at: '2026-08-26T13:05:00.000Z',
    extraction_method: 'MARKETPLACE_EXPORT',
    raw_value: '45902',
    normalized_value: '45902',
  },

  // --- case-t-0006 : job changed, promo funded -----------------------------
  't6-original': {
    artifact_id: 'art-t6-lead-export',
    fact_type: 'ORIGINAL_JOB_FIELDS',
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    source_locator: 'lead_export.csv#row=55.job_fields@purchase',
    event_at: '2026-08-21T12:00:00.000Z',
    captured_at: '2026-08-21T12:01:00.000Z',
    extraction_method: 'MARKETPLACE_EXPORT',
    raw_value: { zip: '43302', service_task_id: 'svc.roof.replacement' },
    normalized_value: '43302',
  },
  't6-changed': {
    artifact_id: 'art-t6-change-log',
    fact_type: 'JOB_FIELD_CHANGE_EVENT',
    issuer: 'CUSTOMER',
    custodian: 'MARKETPLACE',
    source_locator: 'project_change_log.json#project=TT-PROJ-9055.change=1',
    event_at: '2026-08-23T18:44:00.000Z',
    captured_at: '2026-08-24T06:00:00.000Z',
    extraction_method: 'MARKETPLACE_EXPORT',
    raw_value: { field: 'zip', from: '43302', to: '45901', author: 'CUSTOMER' },
    normalized_value: '45901',
  },
  't6-preferences': {
    artifact_id: 'art-t6-settings',
    fact_type: 'TRAVEL_AREA_SNAPSHOT',
    issuer: 'MARKETPLACE',
    custodian: 'MARKETPLACE',
    source_locator: 'settings_export.json#travel_area',
    valid_from: '2026-07-01T00:00:00.000Z',
    valid_to: null,
    captured_at: '2026-08-21T12:01:00.000Z',
    extraction_method: 'MARKETPLACE_EXPORT',
    raw_value: { zips: ['43001', '43002', '43003', '43101', '43102', '43201', '43202', '43301', '43302'] },
    normalized_value: 'TRAVEL_AREA',
  },

  // --- case-t-0007 : trust & safety ---------------------------------------
  't7-content': {
    artifact_id: 'art-t7-thread',
    fact_type: 'MESSAGE_CONTENT_CAPTURE',
    issuer: 'CUSTOMER',
    custodian: 'MARKETPLACE',
    source_locator: 'messages_export.json#thread=7712.msg=2',
    event_at: '2026-08-31T11:20:00.000Z',
    captured_at: '2026-08-31T11:40:00.000Z',
    extraction_method: 'MARKETPLACE_EXPORT',
    raw_value: { off_platform_payment_request: true },
    normalized_value: 'OFF_PLATFORM_PAYMENT_REQUEST',
  },
  't7-tos': {
    artifact_id: 'art-t7-tos',
    fact_type: 'TOS_CLAUSE_REFERENCE',
    issuer: 'MARKETPLACE',
    custodian: 'LEADPROOF_CAPTURE',
    source_locator: 'terms_of_use.html#section=8.3',
    event_at: null,
    captured_at: '2026-07-12T00:00:00.000Z',
    extraction_method: 'LEADPROOF_CAPTURE',
    raw_value: 'SECTION_8_3',
    normalized_value: 'SECTION_8_3',
  },
};

function sha(seed: string): string {
  // Deterministic display-only digest stand-in for the artifact hash column.
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < seed.length; i += 1) {
    h1 = Math.imul(h1 ^ seed.charCodeAt(i), 16777619) >>> 0;
    h2 = Math.imul(h2 + seed.charCodeAt(i) + 0x9e3779b9, 2246822519) >>> 0;
  }
  let out = '';
  let a = h1;
  let b = h2;
  for (let i = 0; i < 8; i += 1) {
    a = Math.imul(a ^ (a >>> 15), 2246822519) >>> 0;
    b = Math.imul(b ^ (b >>> 13), 3266489917) >>> 0;
    out += (a ^ b).toString(16).padStart(8, '0');
  }
  return out.slice(0, 64);
}

export const FACTS: Record<string, EvidenceFact> = Object.fromEntries(
  Object.entries(FACT_SPECS).map(([fact_id, s]) => [
    fact_id,
    {
      fact_id,
      artifact_id: s.artifact_id,
      fact_type: s.fact_type,
      issuer: s.issuer,
      custodian: s.custodian,
      source_locator: s.source_locator,
      event_at: s.event_at ?? null,
      valid_from: s.valid_from ?? null,
      valid_to: s.valid_to ?? null,
      captured_at: s.captured_at,
      extraction_method: s.extraction_method,
      extractor_version: 'extract-1.0.0',
      raw_value: s.raw_value,
      normalized_value: s.normalized_value,
      supersedes_fact_id: s.supersedes_fact_id ?? null,
    } satisfies EvidenceFact,
  ]),
);

export function factsFor(ids: readonly string[]): readonly EvidenceFact[] {
  return ids.map((id) => {
    const f = FACTS[id];
    if (!f) throw new Error(`unknown fact_id ${id}`);
    return f;
  });
}

export function artifactSha(artifact_id: string): string {
  return sha(artifact_id);
}

// ---------------------------------------------------------------------------
// CONSTRUCTORS — pure object assembly
// ---------------------------------------------------------------------------

interface EvArgs {
  readonly role?: PredicateEvidence['evidence_role'];
  readonly issuer?: Issuer;
  readonly custodian?: Custodian;
  readonly directness?: Directness;
  readonly temporal_fit: PredicateEvidence['temporal_fit'];
  readonly integrity?: Integrity;
  readonly completeness: Completeness;
  readonly conflict?: ConflictState;
}

/**
 * issuer/custodian default to the fact's own values but remain INDEPENDENT and overridable —
 * CONTRACT.md §4c: a marketplace-issued PDF uploaded by hand stays issuer=MARKETPLACE,
 * custodian=USER_UPLOAD.
 */
export function ev(fact_id: string, a: EvArgs): PredicateEvidence {
  const f = FACTS[fact_id];
  if (!f) throw new Error(`unknown fact_id ${fact_id}`);
  return {
    fact_id,
    evidence_role: a.role ?? 'PRIMARY',
    issuer: a.issuer ?? f.issuer,
    custodian: a.custodian ?? f.custodian,
    directness: a.directness ?? 'DIRECT',
    temporal_fit: a.temporal_fit,
    integrity: a.integrity ?? 'SOURCE_VERIFIED',
    completeness: a.completeness,
    conflict_state: a.conflict ?? 'NONE',
  };
}

interface PredArgs {
  readonly mandatory?: boolean;
  readonly disjunction_group?: string | null;
  readonly applicability?: boolean;
  readonly evidence?: readonly PredicateEvidence[];
}

export function pred(
  predicate_code: PredicateCode,
  result: PredicateResult,
  explanation_code: string,
  anchor_kind: AnchorKind,
  anchor_at: Instant | null,
  a: PredArgs = {},
): PredicateEvaluation {
  return {
    predicate_code,
    result,
    mandatory: a.mandatory ?? true,
    disjunction_group: a.disjunction_group ?? null,
    is_applicability_predicate: a.applicability ?? false,
    anchor_kind,
    anchor_at,
    explanation_code,
    evidence: a.evidence ?? [],
  };
}

interface GroundArgs {
  readonly ground_code: GroundCode;
  readonly resolution_path: ResolutionPath;
  readonly policy_basis: PolicyBasis;
  readonly policy: { readonly id: string; readonly code: string };
  readonly policy_state: PolicyState;
  /** Decided by the engine's §4a truth table. Never derived here. */
  readonly result: GroundEvaluation['result'];
  readonly predicates: readonly PredicateEvaluation[];
  readonly missing?: readonly PredicateCode[];
  readonly refusal_explanation_code?: string | null;
}

export function ground(a: GroundArgs): GroundEvaluation {
  return {
    ground_code: a.ground_code,
    resolution_path: a.resolution_path,
    policy_basis: a.policy_basis,
    policy_version_id: a.policy.id,
    policy_version_code: a.policy.code,
    policy_state: a.policy_state,
    result: a.result,
    predicates: a.predicates,
    missing_predicate_codes: a.missing ?? [],
    refusal_explanation_code: a.refusal_explanation_code ?? null,
  };
}

export function gate(
  gate_code: PrerequisiteGate,
  result: PrerequisiteResult,
  reason_code: string,
  anchor_kind: AnchorKind,
  anchor_at: Instant | null,
  applies_to_path: ResolutionPath = 'REFUND_REQUEST',
): PrerequisiteEvaluation {
  return { gate_code, result, anchor_kind, anchor_at, reason_code, applies_to_path };
}

/**
 * A ground that does not reach this charge at all. One applicability predicate, NOT_APPLICABLE.
 * The result literal comes from the engine (§4a rule 4).
 */
export function na(
  ground_code: GroundCode,
  resolution_path: ResolutionPath,
  policy: { readonly id: string; readonly code: string },
  applicability_predicate: PredicateCode,
  reason_code: string,
  anchor_at: Instant | null,
  anchor_kind: AnchorKind = 'LEAD_DELIVERED_AT',
): GroundEvaluation {
  return ground({
    ground_code,
    resolution_path,
    policy_basis: 'NAMED_GROUND',
    policy,
    policy_state: 'CURRENT',
    result: 'NOT_APPLICABLE',
    predicates: [
      pred(applicability_predicate, 'NOT_APPLICABLE', reason_code, anchor_kind, anchor_at, {
        applicability: true,
      }),
    ],
  });
}

/**
 * The five refusal grounds, evaluated on EVERY fee so the refusal is always visible
 * (CONTRACT.md §4a). policy_basis = EXPLICITLY_INELIGIBLE ⇒ rule 1 ⇒ FAILED, always.
 */
export function refusals(
  policy: { readonly id: string; readonly code: string },
  anchor_at: Instant | null,
): readonly GroundEvaluation[] {
  const codes: readonly { readonly code: GroundCode; readonly refusal: string }[] = [
    { code: 'CUSTOMER_UNRESPONSIVE', refusal: 'REFUSAL_CUSTOMER_UNRESPONSIVE' },
    { code: 'HIRED_ANOTHER_PRO', refusal: 'REFUSAL_HIRED_ANOTHER_PRO' },
    { code: 'DECIDED_NOT_TO_PROCEED', refusal: 'REFUSAL_DECIDED_NOT_TO_PROCEED' },
    { code: 'COMPARING_QUOTES', refusal: 'REFUSAL_COMPARING_QUOTES' },
    { code: 'LOST_THE_BID', refusal: 'REFUSAL_LOST_THE_BID' },
  ];
  return codes.map((c) =>
    ground({
      ground_code: c.code,
      resolution_path: 'REFUND_REQUEST',
      policy_basis: 'EXPLICITLY_INELIGIBLE',
      policy,
      policy_state: 'CURRENT',
      result: 'FAILED',
      refusal_explanation_code: c.refusal,
      predicates: [
        pred(
          'REASON_EXPLICITLY_INELIGIBLE',
          'PASS',
          'POLICY_LISTS_REASON_AS_INELIGIBLE',
          'LEAD_DELIVERED_AT',
          anchor_at,
          { mandatory: false },
        ),
      ],
    }),
  );
}

/** One-line refusal copy. The refusals are the point of the product, not an embarrassment. */
export const REFUSAL_TEXT: Record<string, string> = {
  REFUSAL_CUSTOMER_UNRESPONSIVE:
    'Both marketplaces publish "the customer stopped responding" as a reason they do not credit. Filing on it burns the credit-request allowance you need for grounds that can actually be proven.',
  REFUSAL_HIRED_ANOTHER_PRO:
    'Losing the job to another pro is the marketplace’s stated definition of the lead working. It is explicitly listed as not refundable.',
  REFUSAL_DECIDED_NOT_TO_PROCEED:
    'A customer changing their mind is explicitly listed as not refundable. The lead was delivered as sold.',
  REFUSAL_COMPARING_QUOTES:
    'Shopping around is the product both marketplaces sell. It is explicitly listed as not refundable.',
  REFUSAL_LOST_THE_BID:
    'Losing on price is explicitly listed as not refundable. Nothing about the lead was defective.',
};
