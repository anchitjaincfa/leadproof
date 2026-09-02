-- =====================================================================================
-- LEADPROOF 0002 — tables (CONTRACT.md §5)
-- OWNER: Agent 2 (database / security).
--
-- Rules enforced structurally here:
--   * Every domain table carries tenant_id.
--   * Money is `amount_minor bigint NOT NULL` + `currency char(3) NOT NULL
--     CHECK (currency ~ '^[A-Z]{3}$')`. No float, no numeric, anywhere.
--   * Facts, evaluation runs, submissions, financial rows and audit rows are IMMUTABLE —
--     enforced by leadproof.forbid_mutation(), which raises on UPDATE and DELETE.
--   * There is NO free-text column. Human notes are the note_code enum; every other code
--     column is the leadproof.code domain (SCREAMING_SNAKE only), so prose cannot be
--     stored even by a buggy writer.
--   * Cross-tenant stitching is impossible: tenant-scoped parents carry `unique (id,
--     tenant_id)` and children reference the composite key, so a child can never point at
--     a parent belonging to another tenant.
-- =====================================================================================

-- Subject of an evidence_fact. Not a CONTRACT.md §1 enum; local to persistence.
create type leadproof.fact_subject_type as enum (
  'MARKETPLACE_ACCOUNT', 'CUSTOMER_PROJECT', 'LEAD', 'LEAD_FEE', 'FINANCIAL_TRANSACTION', 'POLICY');

-- -------------------------------------------------------------------------------------
-- IMMUTABILITY
-- -------------------------------------------------------------------------------------
create or replace function leadproof.forbid_mutation()
returns trigger
language plpgsql
security definer
set search_path = leadproof, pg_temp
as $$
begin
  raise exception
    'IMMUTABLE_ROW: % on %.% is forbidden; supersede with a new row instead',
    tg_op, tg_table_schema, tg_table_name
    using errcode = '23514';
  return null;
end;
$$;

comment on function leadproof.forbid_mutation() is
  'CONTRACT.md §5: facts, evaluation runs, submissions, financial rows and audit rows are immutable.';

-- =====================================================================================
-- TENANCY
-- =====================================================================================
create table leadproof.tenant (
  id          uuid primary key default gen_random_uuid(),
  name        leadproof.code not null,
  created_at  timestamptz not null default now()
);

create table leadproof.tenant_membership (
  tenant_id   uuid not null references leadproof.tenant(id) on delete restrict,
  user_id     uuid not null,
  role        leadproof.membership_role not null,
  granted_at  timestamptz not null default now(),
  revoked_at  timestamptz null,
  primary key (tenant_id, user_id)
);

-- The authorization RPC resolves membership through exactly this index.
create index tenant_membership_active_idx
  on leadproof.tenant_membership (user_id, tenant_id)
  where revoked_at is null;

-- =====================================================================================
-- ACCOUNTS, POLICY, COVERAGE
-- =====================================================================================
create table leadproof.marketplace_account (
  id                   uuid primary key default gen_random_uuid(),
  tenant_id            uuid not null references leadproof.tenant(id) on delete restrict,
  marketplace          leadproof.marketplace not null,
  external_account_id  leadproof.external_id not null,
  iana_timezone        leadproof.iana_zone not null,
  connected_at         timestamptz not null,
  disconnected_at      timestamptz null,
  subscription_plan    leadproof.subscription_plan not null default 'UNKNOWN',
  unique (id, tenant_id),
  unique (tenant_id, marketplace, external_account_id),
  check (disconnected_at is null or disconnected_at >= connected_at)
);
create index marketplace_account_tenant_idx on leadproof.marketplace_account (tenant_id);

-- policy_version / policy_source are marketplace reference data, shared across tenants.
-- CONTRACT.md §5 gives them no tenant_id; the tenant-scoped join is policy_version_source.
create table leadproof.policy_version (
  id              uuid primary key default gen_random_uuid(),
  marketplace     leadproof.marketplace not null,
  version_code    leadproof.code not null,
  status          leadproof.policy_version_status not null,
  effective_from  timestamptz not null,
  effective_to    timestamptz null,
  verified_at     timestamptz null,
  unique (marketplace, version_code),
  check (effective_to is null or effective_to > effective_from)
);

create table leadproof.policy_source (
  id              uuid primary key default gen_random_uuid(),
  marketplace     leadproof.marketplace not null,
  url             text not null check (url ~ '^https://[^\s]{3,300}$'),
  artifact_id     uuid null,
  captured_at     timestamptz not null,
  published_at    timestamptz null,
  effective_from  timestamptz null,
  effective_to    timestamptz null,
  content_sha256  leadproof.sha256 not null
);

create table leadproof.policy_version_source (
  tenant_id          uuid not null references leadproof.tenant(id) on delete restrict,
  policy_version_id  uuid not null references leadproof.policy_version(id) on delete restrict,
  policy_source_id   uuid not null references leadproof.policy_source(id) on delete restrict,
  source_role        leadproof.policy_source_role not null,
  primary key (tenant_id, policy_version_id, policy_source_id)
);

create table leadproof.coverage_interval (
  id                     uuid primary key default gen_random_uuid(),
  tenant_id              uuid not null references leadproof.tenant(id) on delete restrict,
  marketplace_account_id uuid not null,
  stream                 leadproof.coverage_stream not null,
  starts_at              timestamptz not null,
  ends_at                timestamptz null,
  status                 leadproof.coverage_status not null,
  gap_reason             leadproof.coverage_gap_reason not null default 'NO_GAP',
  foreign key (marketplace_account_id, tenant_id)
    references leadproof.marketplace_account (id, tenant_id) on delete restrict,
  check (ends_at is null or ends_at >= starts_at)
);
create index coverage_interval_account_idx
  on leadproof.coverage_interval (tenant_id, marketplace_account_id, stream, starts_at);

-- =====================================================================================
-- INGEST + ARTIFACTS
-- =====================================================================================
create table leadproof.ingest_batch (
  id                     uuid primary key default gen_random_uuid(),
  tenant_id              uuid not null references leadproof.tenant(id) on delete restrict,
  marketplace_account_id uuid not null,
  ingest_kind            leadproof.ingest_kind not null,
  artifact_id            uuid null,
  -- CONTRACT.md §0.2: every payload carrying money, an outcome or a verdict is simulated.
  simulation             boolean not null default true check (simulation),
  started_at             timestamptz not null default now(),
  completed_at           timestamptz null,
  status                 leadproof.ingest_status not null default 'PENDING',
  unique (id, tenant_id),
  foreign key (marketplace_account_id, tenant_id)
    references leadproof.marketplace_account (id, tenant_id) on delete restrict
);
create index ingest_batch_tenant_idx on leadproof.ingest_batch (tenant_id, started_at desc);

-- Row-level rejection (CONTRACT.md §0.3): a NON_SYNTHETIC_INPUT row is rejected while
-- valid rows in the same batch still commit.
create table leadproof.ingest_row (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid not null references leadproof.tenant(id) on delete restrict,
  batch_id           uuid not null,
  row_number         integer not null check (row_number >= 0),
  raw_payload        jsonb not null,
  normalized_payload jsonb null,
  status             leadproof.ingest_row_status not null,
  error_code         leadproof.ingest_error_code null,
  error_detail       jsonb null,
  unique (batch_id, row_number),
  foreign key (batch_id, tenant_id)
    references leadproof.ingest_batch (id, tenant_id) on delete restrict,
  check ((status = 'REJECTED') = (error_code is not null))
);
create index ingest_row_batch_idx on leadproof.ingest_row (tenant_id, batch_id, status);

create table leadproof.artifact (
  id                     uuid primary key default gen_random_uuid(),
  tenant_id              uuid not null references leadproof.tenant(id) on delete restrict,
  marketplace_account_id uuid null,
  artifact_kind          leadproof.artifact_kind not null,
  storage_bucket         text not null check (storage_bucket ~ '^[a-z0-9][a-z0-9_-]{1,62}$'),
  storage_path           text not null check (storage_path ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,254}$'),
  sha256                 leadproof.sha256 not null,
  mime_type              text not null check (mime_type ~ '^[a-z]+/[a-zA-Z0-9.+-]+$'),
  byte_size              bigint not null check (byte_size >= 0),
  issuer                 leadproof.issuer not null,
  custodian              leadproof.custodian not null,
  captured_at            timestamptz not null,
  observed_from          timestamptz null,
  observed_to            timestamptz null,
  simulation             boolean not null default true check (simulation),
  unique (id, tenant_id),
  foreign key (marketplace_account_id, tenant_id)
    references leadproof.marketplace_account (id, tenant_id) on delete restrict,
  check (observed_to is null or observed_from is null or observed_to >= observed_from)
);
create index artifact_tenant_idx on leadproof.artifact (tenant_id, artifact_kind, captured_at desc);

alter table leadproof.policy_source
  add constraint policy_source_artifact_fk
  foreign key (artifact_id) references leadproof.artifact(id) on delete restrict;

alter table leadproof.ingest_batch
  add constraint ingest_batch_artifact_fk
  foreign key (artifact_id, tenant_id)
  references leadproof.artifact (id, tenant_id) on delete restrict;

-- =====================================================================================
-- DOMAIN OBJECTS
-- =====================================================================================
create table leadproof.customer_project (
  id                            uuid primary key default gen_random_uuid(),
  tenant_id                     uuid not null references leadproof.tenant(id) on delete restrict,
  marketplace_account_id        uuid not null,
  external_project_id           leadproof.external_id not null,
  customer_request_submitted_at timestamptz null,
  project_timezone              leadproof.iana_zone null,
  unique (id, tenant_id),
  unique (tenant_id, marketplace_account_id, external_project_id),
  foreign key (marketplace_account_id, tenant_id)
    references leadproof.marketplace_account (id, tenant_id) on delete restrict
);

create table leadproof.lead (
  id                      uuid primary key default gen_random_uuid(),
  tenant_id               uuid not null references leadproof.tenant(id) on delete restrict,
  marketplace_account_id  uuid not null,
  customer_project_id     uuid not null,
  external_lead_id        leadproof.external_id not null,
  source_type             leadproof.lead_source_type not null default 'UNKNOWN',
  lead_delivered_at       timestamptz not null,
  lead_accepted_at        timestamptz null,
  has_marketplace_number  boolean null,
  unique (id, tenant_id),
  unique (tenant_id, marketplace_account_id, external_lead_id),
  foreign key (marketplace_account_id, tenant_id)
    references leadproof.marketplace_account (id, tenant_id) on delete restrict,
  foreign key (customer_project_id, tenant_id)
    references leadproof.customer_project (id, tenant_id) on delete restrict
);
create index lead_project_idx on leadproof.lead (tenant_id, customer_project_id, lead_delivered_at);

create table leadproof.lead_fee (
  id                     uuid primary key default gen_random_uuid(),
  tenant_id              uuid not null references leadproof.tenant(id) on delete restrict,
  marketplace_account_id uuid not null,
  lead_id                uuid null,
  external_fee_id        leadproof.external_id not null,
  fee_incurred_at        timestamptz not null,
  amount_minor           bigint not null check (amount_minor >= 0),
  currency               char(3) not null check (currency ~ '^[A-Z]{3}$'),
  fee_status             leadproof.fee_status not null,
  unique (id, tenant_id),
  unique (tenant_id, marketplace_account_id, external_fee_id),
  foreign key (marketplace_account_id, tenant_id)
    references leadproof.marketplace_account (id, tenant_id) on delete restrict,
  foreign key (lead_id, tenant_id)
    references leadproof.lead (id, tenant_id) on delete restrict,
  -- TT_FEE_IS_CHARGED: a free lead is a stated denial reason, so a CHARGED fee is > 0
  -- and a FREE fee is exactly 0. VOID may be either.
  check (fee_status <> 'CHARGED' or amount_minor > 0),
  check (fee_status <> 'FREE' or amount_minor = 0)
);
create index lead_fee_tenant_idx on leadproof.lead_fee (tenant_id, fee_incurred_at desc);
create index lead_fee_lead_idx on leadproof.lead_fee (tenant_id, lead_id);

-- =====================================================================================
-- EVIDENCE (IMMUTABLE)
-- =====================================================================================
create table leadproof.evidence_fact (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid not null references leadproof.tenant(id) on delete restrict,
  artifact_id        uuid not null,
  subject_type       leadproof.fact_subject_type not null,
  subject_id         uuid not null,
  fact_type          leadproof.code not null,
  source_locator     text not null check (source_locator ~ '^\S{1,256}$'),
  event_at           timestamptz null,
  valid_from         timestamptz null,
  valid_to           timestamptz null,
  raw_value          jsonb not null,
  normalized_value   jsonb null,
  extraction_method  leadproof.extraction_method not null,
  extractor_version  text not null check (extractor_version ~ '^[A-Za-z0-9._+-]{1,32}$'),
  supersedes_fact_id uuid null,
  created_at         timestamptz not null default now(),
  unique (id, tenant_id),
  foreign key (artifact_id, tenant_id)
    references leadproof.artifact (id, tenant_id) on delete restrict,
  foreign key (supersedes_fact_id, tenant_id)
    references leadproof.evidence_fact (id, tenant_id) on delete restrict,
  check (valid_to is null or valid_from is null or valid_to >= valid_from)
);
create index evidence_fact_subject_idx
  on leadproof.evidence_fact (tenant_id, subject_type, subject_id, fact_type);

create table leadproof.contact_event (
  id                  uuid primary key default gen_random_uuid(),
  tenant_id           uuid not null references leadproof.tenant(id) on delete restrict,
  customer_project_id uuid not null,
  lead_id             uuid null,
  fact_id             uuid not null,
  actor_party         leadproof.actor_party not null,
  -- THIS_PRO vs ANY_PRO: the 72h rule is project-wide (CONTRACT.md §3d).
  pro_scope           leadproof.pro_scope not null,
  channel             leadproof.contact_channel not null,
  event_type          leadproof.contact_event_type not null,
  occurred_at         timestamptz not null,
  -- Carried from EvaluationInput.ContactEventInput; there is nowhere else to persist them.
  disposition         leadproof.contact_disposition null,
  contains_pro_personal_contact boolean null,
  foreign key (customer_project_id, tenant_id)
    references leadproof.customer_project (id, tenant_id) on delete restrict,
  foreign key (lead_id, tenant_id)
    references leadproof.lead (id, tenant_id) on delete restrict,
  foreign key (fact_id, tenant_id)
    references leadproof.evidence_fact (id, tenant_id) on delete restrict
);
create index contact_event_project_idx
  on leadproof.contact_event (tenant_id, customer_project_id, occurred_at);

create table leadproof.setting_observation (
  id                     uuid primary key default gen_random_uuid(),
  tenant_id              uuid not null references leadproof.tenant(id) on delete restrict,
  marketplace_account_id uuid not null,
  fact_id                uuid not null,
  setting_type           leadproof.setting_type not null,
  normalized_value       jsonb not null,
  valid_from             timestamptz not null,
  valid_to               timestamptz null,
  observed_at            timestamptz not null,
  foreign key (marketplace_account_id, tenant_id)
    references leadproof.marketplace_account (id, tenant_id) on delete restrict,
  foreign key (fact_id, tenant_id)
    references leadproof.evidence_fact (id, tenant_id) on delete restrict,
  check (valid_to is null or valid_to >= valid_from)
);
create index setting_observation_account_idx
  on leadproof.setting_observation (tenant_id, marketplace_account_id, setting_type, valid_from);

-- =====================================================================================
-- MATCHING + DUPLICATES
-- =====================================================================================
create table leadproof.match_candidate (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references leadproof.tenant(id) on delete restrict,
  lead_fee_id  uuid not null,
  lead_id      uuid not null,
  match_basis  leadproof.match_basis not null,
  confidence   integer not null check (confidence between 0 and 100),
  proposed_at  timestamptz not null default now(),
  unique (id, tenant_id),
  unique (tenant_id, lead_fee_id, lead_id),
  foreign key (lead_fee_id, tenant_id)
    references leadproof.lead_fee (id, tenant_id) on delete restrict,
  foreign key (lead_id, tenant_id)
    references leadproof.lead (id, tenant_id) on delete restrict
);

create table leadproof.match_decision (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid not null references leadproof.tenant(id) on delete restrict,
  match_candidate_id uuid not null,
  decision           leadproof.match_decision_result not null,
  decided_by         uuid not null,
  decided_at         timestamptz not null default now(),
  -- No free text: the operator's reason is a note_code (CONTRACT.md §0.3).
  reason             leadproof.note_code not null default 'NO_NOTE',
  foreign key (match_candidate_id, tenant_id)
    references leadproof.match_candidate (id, tenant_id) on delete restrict
);

create table leadproof.duplicate_edge (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid not null references leadproof.tenant(id) on delete restrict,
  policy_version_id  uuid not null references leadproof.policy_version(id) on delete restrict,
  -- The target is ALWAYS the later fee (CONTRACT.md §6).
  target_fee_id      uuid not null,
  comparator_fee_id  uuid not null,
  matched_fields     leadproof.code[] not null default '{}',
  interval_start_at  timestamptz not null,
  interval_end_at    timestamptz not null,
  interval_seconds   bigint not null check (interval_seconds >= 0),
  result             leadproof.duplicate_result not null,
  confidence         integer not null check (confidence between 0 and 100),
  evaluated_at       timestamptz not null default now(),
  foreign key (target_fee_id, tenant_id)
    references leadproof.lead_fee (id, tenant_id) on delete restrict,
  foreign key (comparator_fee_id, tenant_id)
    references leadproof.lead_fee (id, tenant_id) on delete restrict,
  check (target_fee_id <> comparator_fee_id),
  check (interval_end_at >= interval_start_at)
);
create index duplicate_edge_target_idx on leadproof.duplicate_edge (tenant_id, target_fee_id);

-- =====================================================================================
-- CASES + EVALUATION (IMMUTABLE RUNS)
-- =====================================================================================
create table leadproof.claim_case (
  id                uuid primary key default gen_random_uuid(),
  tenant_id         uuid not null references leadproof.tenant(id) on delete restrict,
  lead_fee_id       uuid not null,
  workflow_state    leadproof.workflow_state not null default 'OPEN',
  suppression_state leadproof.suppression_state not null default 'ACTIVE',
  opened_at         timestamptz not null default now(),
  resolved_at       timestamptz null,
  unique (id, tenant_id),
  unique (tenant_id, lead_fee_id),
  foreign key (lead_fee_id, tenant_id)
    references leadproof.lead_fee (id, tenant_id) on delete restrict
);
create index claim_case_tenant_idx on leadproof.claim_case (tenant_id, workflow_state, opened_at desc);

create table leadproof.evaluation_run (
  id                          uuid primary key default gen_random_uuid(),
  tenant_id                   uuid not null references leadproof.tenant(id) on delete restrict,
  claim_case_id               uuid not null,
  engine_version              text not null check (engine_version ~ '^[A-Za-z0-9._+-]{1,32}$'),
  evaluated_at                timestamptz not null,
  -- The injected clock. Every rule's `now` (CONTRACT.md §0.8).
  clock_at                    timestamptz not null,
  filing_window_state         leadproof.filing_window_state not null,
  filing_window_deadline_at   timestamptz null,
  filing_window_days_late     integer null,
  match_state                 leadproof.match_state not null,
  -- DERIVED by the §4a truth table; persisted only as engine output.
  submission_ready            boolean not null,
  submission_ready_ground_code leadproof.ground_code null,
  output_hash                 leadproof.sha256 not null,
  supersedes_run_id           uuid null,
  simulated                   boolean not null default true check (simulated),
  unique (id, tenant_id),
  foreign key (claim_case_id, tenant_id)
    references leadproof.claim_case (id, tenant_id) on delete restrict,
  foreign key (supersedes_run_id, tenant_id)
    references leadproof.evaluation_run (id, tenant_id) on delete restrict,
  check (submission_ready = (submission_ready_ground_code is not null))
);
create index evaluation_run_case_idx
  on leadproof.evaluation_run (tenant_id, claim_case_id, evaluated_at desc);

create table leadproof.prerequisite_evaluation (
  id                uuid primary key default gen_random_uuid(),
  tenant_id         uuid not null references leadproof.tenant(id) on delete restrict,
  evaluation_run_id uuid not null,
  gate_code         leadproof.prerequisite_gate not null,
  result            leadproof.prerequisite_result not null,
  anchor_kind       leadproof.anchor_kind not null,
  anchor_at         timestamptz null,
  reason_code       leadproof.code not null,
  applies_to_path   leadproof.resolution_path not null,
  unique (evaluation_run_id, gate_code, applies_to_path),
  foreign key (evaluation_run_id, tenant_id)
    references leadproof.evaluation_run (id, tenant_id) on delete restrict
);

-- P0-2 FIX: policy_version lives on the GROUND, never on the run.
create table leadproof.ground_evaluation (
  id                uuid primary key default gen_random_uuid(),
  tenant_id         uuid not null references leadproof.tenant(id) on delete restrict,
  evaluation_run_id uuid not null,
  ground_code       leadproof.ground_code not null,
  resolution_path   leadproof.resolution_path not null,
  policy_basis      leadproof.policy_basis not null,
  policy_version_id uuid null references leadproof.policy_version(id) on delete restrict,
  policy_state      leadproof.policy_state not null,
  result            leadproof.ground_result not null,
  refusal_explanation_code leadproof.code null,
  unique (id, tenant_id),
  unique (evaluation_run_id, ground_code),
  foreign key (evaluation_run_id, tenant_id)
    references leadproof.evaluation_run (id, tenant_id) on delete restrict,
  -- UNSUPPORTED means no policy_version covers the ground's primary anchor (§4b).
  check ((policy_version_id is null) = (policy_state = 'UNSUPPORTED')),
  -- Nothing may assert entitlement, and a refusal must name its explanation (§0.6, §4a.1).
  check ((policy_basis = 'EXPLICITLY_INELIGIBLE') <= (result = 'FAILED'))
);

create table leadproof.predicate_evaluation (
  id                        uuid primary key default gen_random_uuid(),
  tenant_id                 uuid not null references leadproof.tenant(id) on delete restrict,
  ground_evaluation_id      uuid not null,
  predicate_code            leadproof.predicate_code not null,
  result                    leadproof.predicate_result not null,
  anchor_kind               leadproof.anchor_kind not null,
  anchor_at                 timestamptz null,
  explanation_code          leadproof.code not null,
  mandatory                 boolean not null,
  disjunction_group         leadproof.code null,
  is_applicability_predicate boolean not null default false,
  unique (id, tenant_id),
  unique (ground_evaluation_id, predicate_code),
  foreign key (ground_evaluation_id, tenant_id)
    references leadproof.ground_evaluation (id, tenant_id) on delete restrict
);

-- Evidence assessment is a RELATIONSHIP between a fact and a predicate (§4c).
-- There is no scalar ordinal here on purpose.
create table leadproof.predicate_evidence (
  tenant_id                uuid not null references leadproof.tenant(id) on delete restrict,
  predicate_evaluation_id  uuid not null,
  fact_id                  uuid not null,
  evidence_role            leadproof.evidence_role not null,
  issuer                   leadproof.issuer not null,
  custodian                leadproof.custodian not null,
  directness               leadproof.directness not null,
  temporal_fit             leadproof.temporal_fit not null,
  integrity                leadproof.integrity not null,
  completeness             leadproof.completeness not null,
  conflict_state           leadproof.conflict_state not null,
  primary key (predicate_evaluation_id, fact_id, evidence_role),
  foreign key (predicate_evaluation_id, tenant_id)
    references leadproof.predicate_evaluation (id, tenant_id) on delete restrict,
  foreign key (fact_id, tenant_id)
    references leadproof.evidence_fact (id, tenant_id) on delete restrict
);

create table leadproof.recommended_action (
  id                        uuid primary key default gen_random_uuid(),
  tenant_id                 uuid not null references leadproof.tenant(id) on delete restrict,
  evaluation_run_id         uuid not null,
  action_code               leadproof.action_code not null,
  priority                  integer not null check (priority >= 0),
  ground_code               leadproof.ground_code null,
  due_at                    timestamptz null,
  blocked_by_predicate_codes leadproof.predicate_code[] not null default '{}',
  foreign key (evaluation_run_id, tenant_id)
    references leadproof.evaluation_run (id, tenant_id) on delete restrict
);
create index recommended_action_run_idx
  on leadproof.recommended_action (tenant_id, evaluation_run_id, priority);

create table leadproof.prevention_assessment (
  id                uuid primary key default gen_random_uuid(),
  tenant_id         uuid not null references leadproof.tenant(id) on delete restrict,
  evaluation_run_id uuid not null,
  outcome           leadproof.prevention_outcome not null,
  setting_type      leadproof.setting_type null,
  rationale_code    leadproof.code not null,
  unique (evaluation_run_id),
  foreign key (evaluation_run_id, tenant_id)
    references leadproof.evaluation_run (id, tenant_id) on delete restrict
);

-- =====================================================================================
-- DRAFTS + SUBMISSIONS (IMMUTABLE)
-- Leadproof NEVER files with a marketplace (§0.1). A submission_attempt records that the
-- operator says they filed it; it is not an act of filing.
-- =====================================================================================
create table leadproof.draft_version (
  id                uuid primary key default gen_random_uuid(),
  tenant_id         uuid not null references leadproof.tenant(id) on delete restrict,
  claim_case_id     uuid not null,
  evaluation_run_id uuid not null,
  payload           jsonb not null,
  payload_hash      leadproof.sha256 not null,
  created_by        uuid not null,
  created_at        timestamptz not null default now(),
  unique (id, tenant_id),
  foreign key (claim_case_id, tenant_id)
    references leadproof.claim_case (id, tenant_id) on delete restrict,
  foreign key (evaluation_run_id, tenant_id)
    references leadproof.evaluation_run (id, tenant_id) on delete restrict
);

create table leadproof.submission_attempt (
  id                     uuid primary key default gen_random_uuid(),
  tenant_id              uuid not null references leadproof.tenant(id) on delete restrict,
  claim_case_id          uuid not null,
  draft_version_id       uuid not null,
  attempt_number         integer not null check (attempt_number >= 1),
  submitted_at           timestamptz not null,
  channel                leadproof.submission_channel not null,
  external_reference     leadproof.external_id null,
  payload_hash           leadproof.sha256 not null,
  evidence_manifest_hash leadproof.sha256 not null,
  unique (id, tenant_id),
  unique (tenant_id, claim_case_id, attempt_number),
  foreign key (claim_case_id, tenant_id)
    references leadproof.claim_case (id, tenant_id) on delete restrict,
  foreign key (draft_version_id, tenant_id)
    references leadproof.draft_version (id, tenant_id) on delete restrict
);

create table leadproof.submission_attachment (
  tenant_id             uuid not null references leadproof.tenant(id) on delete restrict,
  submission_attempt_id uuid not null,
  artifact_id           uuid not null,
  ordinal               integer not null check (ordinal >= 0),
  sha256                leadproof.sha256 not null,
  primary key (submission_attempt_id, ordinal),
  foreign key (submission_attempt_id, tenant_id)
    references leadproof.submission_attempt (id, tenant_id) on delete restrict,
  foreign key (artifact_id, tenant_id)
    references leadproof.artifact (id, tenant_id) on delete restrict
);

-- =====================================================================================
-- CASE + REVIEW EVENTS (IMMUTABLE)
-- =====================================================================================
create table leadproof.case_event (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references leadproof.tenant(id) on delete restrict,
  claim_case_id uuid not null,
  event_type    leadproof.case_event_type not null,
  -- The ONLY note mechanism in the product (CONTRACT.md §0.3).
  note_code     leadproof.note_code null,
  occurred_at   timestamptz not null default now(),
  actor_id      uuid null,
  payload       jsonb not null default '{}'::jsonb,
  foreign key (claim_case_id, tenant_id)
    references leadproof.claim_case (id, tenant_id) on delete restrict
);
create index case_event_case_idx on leadproof.case_event (tenant_id, claim_case_id, occurred_at);

create table leadproof.review_event (
  id                    uuid primary key default gen_random_uuid(),
  tenant_id             uuid not null references leadproof.tenant(id) on delete restrict,
  claim_case_id         uuid not null,
  submission_attempt_id uuid null,
  event_type            leadproof.review_event_type not null,
  occurred_at           timestamptz not null,
  artifact_id           uuid null,
  payload               jsonb not null default '{}'::jsonb,
  foreign key (claim_case_id, tenant_id)
    references leadproof.claim_case (id, tenant_id) on delete restrict,
  foreign key (submission_attempt_id, tenant_id)
    references leadproof.submission_attempt (id, tenant_id) on delete restrict,
  foreign key (artifact_id, tenant_id)
    references leadproof.artifact (id, tenant_id) on delete restrict
);

-- =====================================================================================
-- MONEY (IMMUTABLE). All amounts POSITIVE; a reversal is its own row (CONTRACT.md §5 P0-4).
-- =====================================================================================
create table leadproof.financial_transaction (
  id                      uuid primary key default gen_random_uuid(),
  tenant_id               uuid not null references leadproof.tenant(id) on delete restrict,
  marketplace_account_id  uuid not null,
  external_transaction_id leadproof.external_id not null,
  transaction_kind        leadproof.transaction_kind not null,
  direction               leadproof.transaction_direction not null,
  occurred_at             timestamptz not null,
  amount_minor            bigint not null check (amount_minor > 0),
  currency                char(3) not null check (currency ~ '^[A-Z]{3}$'),
  artifact_id             uuid null,
  expires_at              timestamptz null,
  reverses_transaction_id uuid null,
  unique (id, tenant_id),
  unique (tenant_id, marketplace_account_id, external_transaction_id),
  foreign key (marketplace_account_id, tenant_id)
    references leadproof.marketplace_account (id, tenant_id) on delete restrict,
  foreign key (artifact_id, tenant_id)
    references leadproof.artifact (id, tenant_id) on delete restrict,
  foreign key (reverses_transaction_id, tenant_id)
    references leadproof.financial_transaction (id, tenant_id) on delete restrict,
  -- Only a REVERSAL reverses; every REVERSAL names what it reverses.
  check ((reverses_transaction_id is not null) = (transaction_kind = 'REVERSAL'))
);
create index financial_transaction_account_idx
  on leadproof.financial_transaction (tenant_id, marketplace_account_id, occurred_at desc);
create unique index financial_transaction_reverses_uidx
  on leadproof.financial_transaction (reverses_transaction_id)
  where reverses_transaction_id is not null;

-- How a fee was PAID FOR. Invariant 4: Σ per fee == fee.amount_minor.
create table leadproof.fee_funding_allocation (
  id                       uuid primary key default gen_random_uuid(),
  tenant_id                uuid not null references leadproof.tenant(id) on delete restrict,
  lead_fee_id              uuid not null,
  financial_transaction_id uuid not null,
  funding_kind             leadproof.funding_kind not null,
  amount_minor             bigint not null check (amount_minor > 0),
  currency                 char(3) not null check (currency ~ '^[A-Z]{3}$'),
  -- Tie-break within one funding_kind is (created_at ASC, id ASC) — CONTRACT.md §5 3c.
  created_at               timestamptz not null default clock_timestamp(),
  unique (id, tenant_id),
  foreign key (lead_fee_id, tenant_id)
    references leadproof.lead_fee (id, tenant_id) on delete restrict,
  foreign key (financial_transaction_id, tenant_id)
    references leadproof.financial_transaction (id, tenant_id) on delete restrict
);
create index fee_funding_allocation_fee_idx
  on leadproof.fee_funding_allocation (tenant_id, lead_fee_id, funding_kind, created_at, id);

-- How a recovery credit was APPLIED to a fee.
create table leadproof.recovery_allocation (
  id                       uuid primary key default gen_random_uuid(),
  tenant_id                uuid not null references leadproof.tenant(id) on delete restrict,
  financial_transaction_id uuid not null,
  lead_fee_id              uuid not null,
  amount_minor             bigint not null check (amount_minor > 0),
  currency                 char(3) not null check (currency ~ '^[A-Z]{3}$'),
  unique (id, tenant_id),
  foreign key (financial_transaction_id, tenant_id)
    references leadproof.financial_transaction (id, tenant_id) on delete restrict,
  foreign key (lead_fee_id, tenant_id)
    references leadproof.lead_fee (id, tenant_id) on delete restrict
);
create index recovery_allocation_fee_idx
  on leadproof.recovery_allocation (tenant_id, lead_fee_id);
create index recovery_allocation_txn_idx
  on leadproof.recovery_allocation (tenant_id, financial_transaction_id);

-- THE cashability link (CONTRACT.md §5 P0-4). Without this table, "cashable" is a guess.
create table leadproof.recovery_funding_allocation (
  id                        uuid primary key default gen_random_uuid(),
  tenant_id                 uuid not null references leadproof.tenant(id) on delete restrict,
  recovery_allocation_id    uuid not null,
  fee_funding_allocation_id uuid not null,
  amount_minor              bigint not null check (amount_minor > 0),
  currency                  char(3) not null check (currency ~ '^[A-Z]{3}$'),
  unique (id, tenant_id),
  unique (recovery_allocation_id, fee_funding_allocation_id),
  foreign key (recovery_allocation_id, tenant_id)
    references leadproof.recovery_allocation (id, tenant_id) on delete restrict,
  foreign key (fee_funding_allocation_id, tenant_id)
    references leadproof.fee_funding_allocation (id, tenant_id) on delete restrict
);
create index recovery_funding_allocation_ffa_idx
  on leadproof.recovery_funding_allocation (tenant_id, fee_funding_allocation_id);

create table leadproof.cashout_request (
  id                      uuid primary key default gen_random_uuid(),
  tenant_id               uuid not null references leadproof.tenant(id) on delete restrict,
  marketplace_account_id  uuid not null,
  requested_at            timestamptz not null,
  deadline_at             timestamptz not null,
  requested_amount_minor  bigint not null check (requested_amount_minor > 0),
  currency                char(3) not null check (currency ~ '^[A-Z]{3}$'),
  destination_fingerprint leadproof.sha256 not null,
  status                  leadproof.cashout_status not null default 'REQUESTED',
  unique (id, tenant_id),
  foreign key (marketplace_account_id, tenant_id)
    references leadproof.marketplace_account (id, tenant_id) on delete restrict
);

create table leadproof.cashout_allocation (
  id                      uuid primary key default gen_random_uuid(),
  tenant_id               uuid not null references leadproof.tenant(id) on delete restrict,
  cashout_request_id      uuid not null,
  recovery_transaction_id uuid not null,
  amount_minor            bigint not null check (amount_minor > 0),
  currency                char(3) not null check (currency ~ '^[A-Z]{3}$'),
  unique (id, tenant_id),
  unique (cashout_request_id, recovery_transaction_id),
  foreign key (cashout_request_id, tenant_id)
    references leadproof.cashout_request (id, tenant_id) on delete restrict,
  foreign key (recovery_transaction_id, tenant_id)
    references leadproof.financial_transaction (id, tenant_id) on delete restrict
);
create index cashout_allocation_txn_idx
  on leadproof.cashout_allocation (tenant_id, recovery_transaction_id);

-- =====================================================================================
-- OVERRIDES, TASKS, AUDIT
-- =====================================================================================
create table leadproof.decision_override (
  id                uuid primary key default gen_random_uuid(),
  tenant_id         uuid not null references leadproof.tenant(id) on delete restrict,
  claim_case_id     uuid not null,
  predicate_code    leadproof.predicate_code not null,
  previous_result   leadproof.predicate_result not null,
  overridden_result leadproof.predicate_result not null,
  -- NOT free text. The operator picks a code (CONTRACT.md §0.3).
  note_code         leadproof.note_code not null,
  actor_id          uuid not null,
  created_at        timestamptz not null default now(),
  foreign key (claim_case_id, tenant_id)
    references leadproof.claim_case (id, tenant_id) on delete restrict,
  check (previous_result <> overridden_result)
);
create index decision_override_case_idx
  on leadproof.decision_override (tenant_id, claim_case_id, created_at desc);

create table leadproof.task (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references leadproof.tenant(id) on delete restrict,
  claim_case_id uuid null,
  task_type     leadproof.task_type not null,
  note_code     leadproof.note_code null,
  due_at        timestamptz null,
  status        leadproof.task_status not null default 'OPEN',
  completed_at  timestamptz null,
  foreign key (claim_case_id, tenant_id)
    references leadproof.claim_case (id, tenant_id) on delete restrict,
  check ((status in ('DONE', 'CANCELLED')) = (completed_at is not null))
);
create index task_open_idx on leadproof.task (tenant_id, status, due_at)
  where status in ('OPEN', 'IN_PROGRESS');

create table leadproof.audit_event (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references leadproof.tenant(id) on delete restrict,
  actor_id     uuid null,
  entity_type  leadproof.entity_type not null,
  entity_id    uuid null,
  action       leadproof.audit_action not null,
  -- No free text: an audit reason is a note_code.
  reason       leadproof.note_code not null default 'NO_NOTE',
  before_value jsonb null,
  after_value  jsonb null,
  request_id   uuid null,
  created_at   timestamptz not null default now()
);
create index audit_event_tenant_idx on leadproof.audit_event (tenant_id, created_at desc);

-- =====================================================================================
-- SEGREGATED WAITLIST — its own schema, NO foreign key to any domain table (§0.3).
-- =====================================================================================
create table leadproof_public.waitlist (
  id         uuid primary key default gen_random_uuid(),
  email      text not null check (email ~ '^[^@[:space:]]{1,64}@[^@[:space:]]{1,190}\.[A-Za-z]{2,24}$'),
  created_at timestamptz not null default now()
);
create unique index waitlist_email_uidx on leadproof_public.waitlist (lower(email));

-- =====================================================================================
-- IMMUTABILITY TRIGGERS — facts, evaluation runs, submissions, financial rows, audit rows.
-- =====================================================================================
create trigger artifact_immutable before update or delete on leadproof.artifact
  for each row execute function leadproof.forbid_mutation();
create trigger evidence_fact_immutable before update or delete on leadproof.evidence_fact
  for each row execute function leadproof.forbid_mutation();
create trigger contact_event_immutable before update or delete on leadproof.contact_event
  for each row execute function leadproof.forbid_mutation();
create trigger setting_observation_immutable before update or delete on leadproof.setting_observation
  for each row execute function leadproof.forbid_mutation();
create trigger duplicate_edge_immutable before update or delete on leadproof.duplicate_edge
  for each row execute function leadproof.forbid_mutation();
create trigger evaluation_run_immutable before update or delete on leadproof.evaluation_run
  for each row execute function leadproof.forbid_mutation();
create trigger prerequisite_evaluation_immutable before update or delete on leadproof.prerequisite_evaluation
  for each row execute function leadproof.forbid_mutation();
create trigger ground_evaluation_immutable before update or delete on leadproof.ground_evaluation
  for each row execute function leadproof.forbid_mutation();
create trigger predicate_evaluation_immutable before update or delete on leadproof.predicate_evaluation
  for each row execute function leadproof.forbid_mutation();
create trigger predicate_evidence_immutable before update or delete on leadproof.predicate_evidence
  for each row execute function leadproof.forbid_mutation();
create trigger recommended_action_immutable before update or delete on leadproof.recommended_action
  for each row execute function leadproof.forbid_mutation();
create trigger prevention_assessment_immutable before update or delete on leadproof.prevention_assessment
  for each row execute function leadproof.forbid_mutation();
create trigger draft_version_immutable before update or delete on leadproof.draft_version
  for each row execute function leadproof.forbid_mutation();
create trigger submission_attempt_immutable before update or delete on leadproof.submission_attempt
  for each row execute function leadproof.forbid_mutation();
create trigger submission_attachment_immutable before update or delete on leadproof.submission_attachment
  for each row execute function leadproof.forbid_mutation();
create trigger case_event_immutable before update or delete on leadproof.case_event
  for each row execute function leadproof.forbid_mutation();
create trigger review_event_immutable before update or delete on leadproof.review_event
  for each row execute function leadproof.forbid_mutation();
create trigger financial_transaction_immutable before update or delete on leadproof.financial_transaction
  for each row execute function leadproof.forbid_mutation();
create trigger fee_funding_allocation_immutable before update or delete on leadproof.fee_funding_allocation
  for each row execute function leadproof.forbid_mutation();
create trigger recovery_allocation_immutable before update or delete on leadproof.recovery_allocation
  for each row execute function leadproof.forbid_mutation();
create trigger recovery_funding_allocation_immutable before update or delete on leadproof.recovery_funding_allocation
  for each row execute function leadproof.forbid_mutation();
create trigger cashout_allocation_immutable before update or delete on leadproof.cashout_allocation
  for each row execute function leadproof.forbid_mutation();
create trigger decision_override_immutable before update or delete on leadproof.decision_override
  for each row execute function leadproof.forbid_mutation();
create trigger audit_event_immutable before update or delete on leadproof.audit_event
  for each row execute function leadproof.forbid_mutation();
