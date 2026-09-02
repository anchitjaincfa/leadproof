-- =====================================================================================
-- LEADPROOF 0004 — RLS, grants and the SECURITY DEFINER RPC surface (CONTRACT.md §5)
-- OWNER: Agent 2 (database / security).
--
-- The rule: `requested tenant -> server resolves current memberships -> authorize or
-- reject`. A tenant id in the route is fine; TRUSTING it is not.
--
-- Every function below:
--   (a) validates the session via leadproof.current_user_id() (JWT `sub`, never a parameter)
--   (b) resolves membership server-side from tenant_membership where revoked_at IS NULL
--   (c) REJECTS a requested tenant_id outside that membership
--   (d) pins `SET search_path = leadproof, pg_temp`
--   (e) uses NO dynamic SQL — every statement is a static, parameterised one
--
-- Direct INSERT on all allocation tables is withheld. anon/authenticated hold ZERO table
-- privileges in either schema; RLS is enabled on every table with a RESTRICTIVE deny-all
-- policy so a later accidental GRANT still cannot read or write a row.
-- =====================================================================================

-- -------------------------------------------------------------------------------------
-- ZERO DIRECT TABLE ACCESS
-- -------------------------------------------------------------------------------------
revoke all on all tables in schema leadproof from anon, authenticated;
revoke all on all sequences in schema leadproof from anon, authenticated;
revoke all on all tables in schema leadproof_public from anon, authenticated;
revoke all on all sequences in schema leadproof_public from anon, authenticated;

-- Functions are opt-in, one by one, at the bottom of this file.
revoke execute on all functions in schema leadproof from public, anon, authenticated;
revoke execute on all functions in schema leadproof_public from public, anon, authenticated;

alter table leadproof.tenant enable row level security;
create policy tenant_no_direct_access on leadproof.tenant as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.tenant_membership enable row level security;
create policy tenant_membership_no_direct_access on leadproof.tenant_membership as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.marketplace_account enable row level security;
create policy marketplace_account_no_direct_access on leadproof.marketplace_account as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.policy_version enable row level security;
create policy policy_version_no_direct_access on leadproof.policy_version as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.policy_source enable row level security;
create policy policy_source_no_direct_access on leadproof.policy_source as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.policy_version_source enable row level security;
create policy policy_version_source_no_direct_access on leadproof.policy_version_source as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.coverage_interval enable row level security;
create policy coverage_interval_no_direct_access on leadproof.coverage_interval as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.ingest_batch enable row level security;
create policy ingest_batch_no_direct_access on leadproof.ingest_batch as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.ingest_row enable row level security;
create policy ingest_row_no_direct_access on leadproof.ingest_row as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.artifact enable row level security;
create policy artifact_no_direct_access on leadproof.artifact as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.customer_project enable row level security;
create policy customer_project_no_direct_access on leadproof.customer_project as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.lead enable row level security;
create policy lead_no_direct_access on leadproof.lead as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.lead_fee enable row level security;
create policy lead_fee_no_direct_access on leadproof.lead_fee as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.evidence_fact enable row level security;
create policy evidence_fact_no_direct_access on leadproof.evidence_fact as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.contact_event enable row level security;
create policy contact_event_no_direct_access on leadproof.contact_event as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.setting_observation enable row level security;
create policy setting_observation_no_direct_access on leadproof.setting_observation as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.match_candidate enable row level security;
create policy match_candidate_no_direct_access on leadproof.match_candidate as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.match_decision enable row level security;
create policy match_decision_no_direct_access on leadproof.match_decision as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.duplicate_edge enable row level security;
create policy duplicate_edge_no_direct_access on leadproof.duplicate_edge as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.claim_case enable row level security;
create policy claim_case_no_direct_access on leadproof.claim_case as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.evaluation_run enable row level security;
create policy evaluation_run_no_direct_access on leadproof.evaluation_run as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.prerequisite_evaluation enable row level security;
create policy prerequisite_evaluation_no_direct_access on leadproof.prerequisite_evaluation as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.ground_evaluation enable row level security;
create policy ground_evaluation_no_direct_access on leadproof.ground_evaluation as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.predicate_evaluation enable row level security;
create policy predicate_evaluation_no_direct_access on leadproof.predicate_evaluation as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.predicate_evidence enable row level security;
create policy predicate_evidence_no_direct_access on leadproof.predicate_evidence as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.recommended_action enable row level security;
create policy recommended_action_no_direct_access on leadproof.recommended_action as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.prevention_assessment enable row level security;
create policy prevention_assessment_no_direct_access on leadproof.prevention_assessment as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.draft_version enable row level security;
create policy draft_version_no_direct_access on leadproof.draft_version as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.submission_attempt enable row level security;
create policy submission_attempt_no_direct_access on leadproof.submission_attempt as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.submission_attachment enable row level security;
create policy submission_attachment_no_direct_access on leadproof.submission_attachment as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.case_event enable row level security;
create policy case_event_no_direct_access on leadproof.case_event as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.review_event enable row level security;
create policy review_event_no_direct_access on leadproof.review_event as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.financial_transaction enable row level security;
create policy financial_transaction_no_direct_access on leadproof.financial_transaction as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.fee_funding_allocation enable row level security;
create policy fee_funding_allocation_no_direct_access on leadproof.fee_funding_allocation as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.recovery_allocation enable row level security;
create policy recovery_allocation_no_direct_access on leadproof.recovery_allocation as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.recovery_funding_allocation enable row level security;
create policy recovery_funding_allocation_no_direct_access on leadproof.recovery_funding_allocation as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.cashout_request enable row level security;
create policy cashout_request_no_direct_access on leadproof.cashout_request as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.cashout_allocation enable row level security;
create policy cashout_allocation_no_direct_access on leadproof.cashout_allocation as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.decision_override enable row level security;
create policy decision_override_no_direct_access on leadproof.decision_override as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.task enable row level security;
create policy task_no_direct_access on leadproof.task as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof.audit_event enable row level security;
create policy audit_event_no_direct_access on leadproof.audit_event as restrictive for all to anon, authenticated using (false) with check (false);
alter table leadproof_public.waitlist enable row level security;
create policy waitlist_no_direct_access on leadproof_public.waitlist as restrictive for all to anon, authenticated using (false) with check (false);

-- =====================================================================================
-- READ RPCs — the ONLY way to read a row. Each resolves membership before touching data.
-- =====================================================================================

-- The one function that takes no tenant id: it *is* the membership listing.
create or replace function leadproof.list_my_tenants()
returns jsonb
language plpgsql
stable
security definer
set search_path = leadproof, pg_temp
as $fn$
declare
  v_user uuid;
  v_out  jsonb;
begin
  v_user := leadproof.current_user_id();
  if v_user is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'tenant_id', t.id,
           'name', t.name,
           'role', m.role,
           'granted_at', m.granted_at
         ) order by t.created_at), '[]'::jsonb)
    into v_out
    from leadproof.tenant_membership m
    join leadproof.tenant t on t.id = m.tenant_id
   where m.user_id = v_user
     and m.revoked_at is null;

  return jsonb_build_object('simulated', true, 'tenants', v_out);
end;
$fn$;

create or replace function leadproof.list_claim_cases(
  p_tenant_id uuid,
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = leadproof, pg_temp
as $fn$
declare
  v_tenant uuid;
  v_out    jsonb;
begin
  v_tenant := leadproof.authorize_tenant(p_tenant_id);

  select coalesce(jsonb_agg(s.x order by s.x ->> 'opened_at' desc), '[]'::jsonb)
    into v_out
    from (
      select jsonb_build_object(
               'claim_case_id', cc.id,
               'lead_fee_id', f.id,
               'external_fee_id', f.external_fee_id,
               'marketplace', ma.marketplace,
               'workflow_state', cc.workflow_state,
               'suppression_state', cc.suppression_state,
               'opened_at', cc.opened_at,
               'resolved_at', cc.resolved_at,
               'amount_minor', f.amount_minor,
               'currency', f.currency,
               'fee_incurred_at', f.fee_incurred_at
             ) as x
        from leadproof.claim_case cc
        join leadproof.lead_fee f on f.id = cc.lead_fee_id and f.tenant_id = cc.tenant_id
        join leadproof.marketplace_account ma
          on ma.id = f.marketplace_account_id and ma.tenant_id = f.tenant_id
       where cc.tenant_id = v_tenant
       order by cc.opened_at desc
       limit least(coalesce(p_limit, 50), 200)
      offset greatest(coalesce(p_offset, 0), 0)
    ) s;

  return jsonb_build_object('simulated', true, 'tenant_id', v_tenant, 'cases', v_out);
end;
$fn$;

-- The complete output vector for one case: the latest run with every child row.
create or replace function leadproof.get_latest_evaluation_run(
  p_tenant_id uuid,
  p_claim_case_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = leadproof, pg_temp
as $fn$
declare
  v_tenant uuid;
  v_run    leadproof.evaluation_run%rowtype;
  v_out    jsonb;
begin
  v_tenant := leadproof.authorize_tenant(p_tenant_id);

  select r.* into v_run
    from leadproof.evaluation_run r
   where r.tenant_id = v_tenant
     and r.claim_case_id = p_claim_case_id
   order by r.evaluated_at desc, r.id desc
   limit 1;

  if not found then
    return jsonb_build_object('simulated', true, 'run', null);
  end if;

  v_out := jsonb_build_object(
    'run_id', v_run.id,
    'tenant_id', v_run.tenant_id,
    'claim_case_id', v_run.claim_case_id,
    'engine_version', v_run.engine_version,
    'evaluated_at', v_run.evaluated_at,
    'clock_at', v_run.clock_at,
    'filing_window_state', v_run.filing_window_state,
    'filing_window_deadline_at', v_run.filing_window_deadline_at,
    'filing_window_days_late', v_run.filing_window_days_late,
    'match_state', v_run.match_state,
    'submission_ready', v_run.submission_ready,
    'submission_ready_ground_code', v_run.submission_ready_ground_code,
    'output_hash', v_run.output_hash,
    'supersedes_run_id', v_run.supersedes_run_id,
    'simulated', true,
    'prerequisites', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'gate_code', pe.gate_code,
               'result', pe.result,
               'anchor_kind', pe.anchor_kind,
               'anchor_at', pe.anchor_at,
               'reason_code', pe.reason_code,
               'applies_to_path', pe.applies_to_path
             ) order by pe.gate_code), '[]'::jsonb)
        from leadproof.prerequisite_evaluation pe
       where pe.evaluation_run_id = v_run.id
    ),
    'grounds', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'ground_code', g.ground_code,
               'resolution_path', g.resolution_path,
               'policy_basis', g.policy_basis,
               'policy_version_id', g.policy_version_id,
               'policy_version_code', pv.version_code,
               'policy_state', g.policy_state,
               'result', g.result,
               'refusal_explanation_code', g.refusal_explanation_code,
               'predicates', (
                 select coalesce(jsonb_agg(jsonb_build_object(
                          'predicate_code', p.predicate_code,
                          'result', p.result,
                          'mandatory', p.mandatory,
                          'disjunction_group', p.disjunction_group,
                          'is_applicability_predicate', p.is_applicability_predicate,
                          'anchor_kind', p.anchor_kind,
                          'anchor_at', p.anchor_at,
                          'explanation_code', p.explanation_code,
                          'evidence', (
                            select coalesce(jsonb_agg(jsonb_build_object(
                                     'fact_id', ev.fact_id,
                                     'evidence_role', ev.evidence_role,
                                     'issuer', ev.issuer,
                                     'custodian', ev.custodian,
                                     'directness', ev.directness,
                                     'temporal_fit', ev.temporal_fit,
                                     'integrity', ev.integrity,
                                     'completeness', ev.completeness,
                                     'conflict_state', ev.conflict_state
                                   ) order by ev.evidence_role, ev.fact_id), '[]'::jsonb)
                              from leadproof.predicate_evidence ev
                             where ev.predicate_evaluation_id = p.id
                          )
                        ) order by p.predicate_code), '[]'::jsonb)
                   from leadproof.predicate_evaluation p
                  where p.ground_evaluation_id = g.id
               )
             ) order by g.ground_code), '[]'::jsonb)
        from leadproof.ground_evaluation g
        left join leadproof.policy_version pv on pv.id = g.policy_version_id
       where g.evaluation_run_id = v_run.id
    ),
    'recommended_actions', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'action_code', ra.action_code,
               'priority', ra.priority,
               'ground_code', ra.ground_code,
               'blocked_by_predicate_codes', to_jsonb(ra.blocked_by_predicate_codes),
               'due_at', ra.due_at
             ) order by ra.priority), '[]'::jsonb)
        from leadproof.recommended_action ra
       where ra.evaluation_run_id = v_run.id
    ),
    'prevention', (
      select jsonb_build_object(
               'outcome', pa.outcome,
               'setting_type', pa.setting_type,
               'rationale_code', pa.rationale_code)
        from leadproof.prevention_assessment pa
       where pa.evaluation_run_id = v_run.id
    ),
    'policy_version_ids', (
      select coalesce(jsonb_agg(distinct g.policy_version_id), '[]'::jsonb)
        from leadproof.ground_evaluation g
       where g.evaluation_run_id = v_run.id and g.policy_version_id is not null
    )
  );

  return v_out;
end;
$fn$;

-- Recovery totals for one fee, including the cashable / non-cashable split that
-- recovery_funding_allocation makes deterministic.
create or replace function leadproof.get_fee_recovery_totals(
  p_tenant_id uuid,
  p_lead_fee_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = leadproof, pg_temp
as $fn$
declare
  v_tenant     uuid;
  v_fee        leadproof.lead_fee%rowtype;
  v_recovered  bigint;
  v_cashable   bigint;
begin
  v_tenant := leadproof.authorize_tenant(p_tenant_id);

  select * into v_fee
    from leadproof.lead_fee where id = p_lead_fee_id and tenant_id = v_tenant;
  if not found then
    raise exception 'FEE_NOT_FOUND' using errcode = '42501';
  end if;

  select coalesce(sum(ra.amount_minor), 0) into v_recovered
    from leadproof.recovery_allocation ra
   where ra.lead_fee_id = v_fee.id
     and not leadproof.is_transaction_reversed(ra.financial_transaction_id);

  select coalesce(sum(rfa.amount_minor), 0) into v_cashable
    from leadproof.recovery_allocation ra
    join leadproof.recovery_funding_allocation rfa on rfa.recovery_allocation_id = ra.id
    join leadproof.fee_funding_allocation ffa on ffa.id = rfa.fee_funding_allocation_id
   where ra.lead_fee_id = v_fee.id
     and ffa.funding_kind = 'CARD'
     and not leadproof.is_transaction_reversed(ra.financial_transaction_id);

  return jsonb_build_object(
    'simulated', true,
    'lead_fee_id', v_fee.id,
    'fee_amount_minor', v_fee.amount_minor,
    'currency', v_fee.currency,
    'recovered_minor', v_recovered,
    'cashable_minor', v_cashable,
    'non_cashable_minor', v_recovered - v_cashable,
    'funding', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'fee_funding_allocation_id', ffa.id,
               'funding_kind', ffa.funding_kind,
               'amount_minor', ffa.amount_minor,
               'consumed_minor', coalesce((
                 select sum(x.amount_minor) from leadproof.recovery_funding_allocation x
                  where x.fee_funding_allocation_id = ffa.id), 0)
             ) order by array_position(enum_range(null::leadproof.funding_kind), ffa.funding_kind),
                        ffa.created_at, ffa.id), '[]'::jsonb)
        from leadproof.fee_funding_allocation ffa
       where ffa.lead_fee_id = v_fee.id
    )
  );
end;
$fn$;

create or replace function leadproof.list_tasks(p_tenant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = leadproof, pg_temp
as $fn$
declare
  v_tenant uuid;
  v_out    jsonb;
begin
  v_tenant := leadproof.authorize_tenant(p_tenant_id);

  select coalesce(jsonb_agg(jsonb_build_object(
           'task_id', t.id,
           'claim_case_id', t.claim_case_id,
           'task_type', t.task_type,
           'note_code', t.note_code,
           'due_at', t.due_at,
           'status', t.status,
           'completed_at', t.completed_at
         ) order by t.due_at nulls last), '[]'::jsonb)
    into v_out
    from leadproof.task t
   where t.tenant_id = v_tenant;

  return jsonb_build_object('simulated', true, 'tasks', v_out);
end;
$fn$;

-- =====================================================================================
-- WRITE RPCs
-- =====================================================================================

-- Persist one immutable evaluation_run and its whole child tree in a single transaction.
-- The engine is pure (CONTRACT.md §4); this function only stores what it returned. It never
-- re-derives a verdict.
create or replace function leadproof.record_evaluation_run(
  p_tenant_id uuid,
  p_claim_case_id uuid,
  p_run jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = leadproof, pg_temp
as $fn$
declare
  v_tenant   uuid;
  v_run_id   uuid;
  v_ground_id uuid;
  v_pred_id  uuid;
  v_blocked  leadproof.predicate_code[];
  g          jsonb;
  p          jsonb;
  e          jsonb;
  q          jsonb;
  a          jsonb;
begin
  v_tenant := leadproof.authorize_tenant(p_tenant_id);

  perform 1 from leadproof.claim_case
   where id = p_claim_case_id and tenant_id = v_tenant;
  if not found then
    raise exception 'CLAIM_CASE_NOT_FOUND' using errcode = '42501';
  end if;

  insert into leadproof.evaluation_run (
    tenant_id, claim_case_id, engine_version, evaluated_at, clock_at,
    filing_window_state, filing_window_deadline_at, filing_window_days_late,
    match_state, submission_ready, submission_ready_ground_code, output_hash, supersedes_run_id
  ) values (
    v_tenant,
    p_claim_case_id,
    p_run ->> 'engine_version',
    (p_run ->> 'evaluated_at')::timestamptz,
    (p_run ->> 'clock_at')::timestamptz,
    (p_run ->> 'filing_window_state')::leadproof.filing_window_state,
    nullif(p_run ->> 'filing_window_deadline_at', '')::timestamptz,
    nullif(p_run ->> 'filing_window_days_late', '')::integer,
    (p_run ->> 'match_state')::leadproof.match_state,
    (p_run ->> 'submission_ready')::boolean,
    nullif(p_run ->> 'submission_ready_ground_code', '')::leadproof.ground_code,
    p_run ->> 'output_hash',
    nullif(p_run ->> 'supersedes_run_id', '')::uuid
  )
  returning id into v_run_id;

  for q in select value from jsonb_array_elements(coalesce(p_run -> 'prerequisites', '[]'::jsonb))
  loop
    insert into leadproof.prerequisite_evaluation (
      tenant_id, evaluation_run_id, gate_code, result, anchor_kind, anchor_at,
      reason_code, applies_to_path
    ) values (
      v_tenant, v_run_id,
      (q ->> 'gate_code')::leadproof.prerequisite_gate,
      (q ->> 'result')::leadproof.prerequisite_result,
      (q ->> 'anchor_kind')::leadproof.anchor_kind,
      nullif(q ->> 'anchor_at', '')::timestamptz,
      q ->> 'reason_code',
      (q ->> 'applies_to_path')::leadproof.resolution_path
    );
  end loop;

  for g in select value from jsonb_array_elements(coalesce(p_run -> 'grounds', '[]'::jsonb))
  loop
    insert into leadproof.ground_evaluation (
      tenant_id, evaluation_run_id, ground_code, resolution_path, policy_basis,
      policy_version_id, policy_state, result, refusal_explanation_code
    ) values (
      v_tenant, v_run_id,
      (g ->> 'ground_code')::leadproof.ground_code,
      (g ->> 'resolution_path')::leadproof.resolution_path,
      (g ->> 'policy_basis')::leadproof.policy_basis,
      nullif(g ->> 'policy_version_id', '')::uuid,
      (g ->> 'policy_state')::leadproof.policy_state,
      (g ->> 'result')::leadproof.ground_result,
      nullif(g ->> 'refusal_explanation_code', '')
    )
    returning id into v_ground_id;

    for p in select value from jsonb_array_elements(coalesce(g -> 'predicates', '[]'::jsonb))
    loop
      insert into leadproof.predicate_evaluation (
        tenant_id, ground_evaluation_id, predicate_code, result, anchor_kind, anchor_at,
        explanation_code, mandatory, disjunction_group, is_applicability_predicate
      ) values (
        v_tenant, v_ground_id,
        (p ->> 'predicate_code')::leadproof.predicate_code,
        (p ->> 'result')::leadproof.predicate_result,
        (p ->> 'anchor_kind')::leadproof.anchor_kind,
        nullif(p ->> 'anchor_at', '')::timestamptz,
        p ->> 'explanation_code',
        coalesce((p ->> 'mandatory')::boolean, true),
        nullif(p ->> 'disjunction_group', ''),
        coalesce((p ->> 'is_applicability_predicate')::boolean, false)
      )
      returning id into v_pred_id;

      for e in select value from jsonb_array_elements(coalesce(p -> 'evidence', '[]'::jsonb))
      loop
        insert into leadproof.predicate_evidence (
          tenant_id, predicate_evaluation_id, fact_id, evidence_role, issuer, custodian,
          directness, temporal_fit, integrity, completeness, conflict_state
        ) values (
          v_tenant, v_pred_id,
          (e ->> 'fact_id')::uuid,
          (e ->> 'evidence_role')::leadproof.evidence_role,
          (e ->> 'issuer')::leadproof.issuer,
          (e ->> 'custodian')::leadproof.custodian,
          (e ->> 'directness')::leadproof.directness,
          (e ->> 'temporal_fit')::leadproof.temporal_fit,
          (e ->> 'integrity')::leadproof.integrity,
          (e ->> 'completeness')::leadproof.completeness,
          (e ->> 'conflict_state')::leadproof.conflict_state
        );
      end loop;
    end loop;
  end loop;

  for a in select value from jsonb_array_elements(coalesce(p_run -> 'recommended_actions', '[]'::jsonb))
  loop
    select coalesce(array_agg(t.v::leadproof.predicate_code), '{}'::leadproof.predicate_code[])
      into v_blocked
      from jsonb_array_elements_text(coalesce(a -> 'blocked_by_predicate_codes', '[]'::jsonb)) as t(v);

    insert into leadproof.recommended_action (
      tenant_id, evaluation_run_id, action_code, priority, ground_code, due_at,
      blocked_by_predicate_codes
    ) values (
      v_tenant, v_run_id,
      (a ->> 'action_code')::leadproof.action_code,
      (a ->> 'priority')::integer,
      nullif(a ->> 'ground_code', '')::leadproof.ground_code,
      nullif(a ->> 'due_at', '')::timestamptz,
      v_blocked
    );
  end loop;

  if p_run -> 'prevention' is not null and jsonb_typeof(p_run -> 'prevention') = 'object' then
    insert into leadproof.prevention_assessment (
      tenant_id, evaluation_run_id, outcome, setting_type, rationale_code
    ) values (
      v_tenant, v_run_id,
      ((p_run -> 'prevention') ->> 'outcome')::leadproof.prevention_outcome,
      nullif((p_run -> 'prevention') ->> 'setting_type', '')::leadproof.setting_type,
      (p_run -> 'prevention') ->> 'rationale_code'
    );
  end if;

  insert into leadproof.case_event (tenant_id, claim_case_id, event_type, note_code, actor_id)
  values (v_tenant, p_claim_case_id, 'EVALUATION_RECORDED', 'NO_NOTE', leadproof.current_user_id());

  insert into leadproof.audit_event (tenant_id, actor_id, entity_type, entity_id, action)
  values (v_tenant, leadproof.current_user_id(), 'EVALUATION_RUN', v_run_id, 'INSERT');

  return jsonb_build_object('simulated', true, 'run_id', v_run_id);
end;
$fn$;

create or replace function leadproof.record_case_event(
  p_tenant_id uuid,
  p_claim_case_id uuid,
  p_event_type leadproof.case_event_type,
  p_note_code leadproof.note_code default 'NO_NOTE',
  p_occurred_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = leadproof, pg_temp
as $fn$
declare
  v_tenant uuid;
  v_id     uuid;
begin
  v_tenant := leadproof.authorize_tenant(p_tenant_id);

  perform 1 from leadproof.claim_case where id = p_claim_case_id and tenant_id = v_tenant;
  if not found then
    raise exception 'CLAIM_CASE_NOT_FOUND' using errcode = '42501';
  end if;

  insert into leadproof.case_event (tenant_id, claim_case_id, event_type, note_code, occurred_at, actor_id)
  values (v_tenant, p_claim_case_id, p_event_type, p_note_code,
          coalesce(p_occurred_at, now()), leadproof.current_user_id())
  returning id into v_id;

  return v_id;
end;
$fn$;

-- The operator's disagreement is a note_code, never prose (CONTRACT.md §0.3).
create or replace function leadproof.record_decision_override(
  p_tenant_id uuid,
  p_claim_case_id uuid,
  p_predicate_code leadproof.predicate_code,
  p_previous_result leadproof.predicate_result,
  p_overridden_result leadproof.predicate_result,
  p_note_code leadproof.note_code
)
returns uuid
language plpgsql
security definer
set search_path = leadproof, pg_temp
as $fn$
declare
  v_tenant uuid;
  v_actor  uuid;
  v_id     uuid;
begin
  v_tenant := leadproof.authorize_tenant(p_tenant_id);
  v_actor := leadproof.current_user_id();

  perform 1 from leadproof.claim_case where id = p_claim_case_id and tenant_id = v_tenant;
  if not found then
    raise exception 'CLAIM_CASE_NOT_FOUND' using errcode = '42501';
  end if;

  insert into leadproof.decision_override (
    tenant_id, claim_case_id, predicate_code, previous_result, overridden_result,
    note_code, actor_id
  ) values (
    v_tenant, p_claim_case_id, p_predicate_code, p_previous_result, p_overridden_result,
    p_note_code, v_actor
  )
  returning id into v_id;

  insert into leadproof.case_event (tenant_id, claim_case_id, event_type, note_code, actor_id)
  values (v_tenant, p_claim_case_id, 'OVERRIDE_RECORDED', p_note_code, v_actor);

  insert into leadproof.audit_event (tenant_id, actor_id, entity_type, entity_id, action, reason)
  values (v_tenant, v_actor, 'DECISION_OVERRIDE', v_id, 'INSERT', p_note_code);

  return v_id;
end;
$fn$;

-- CONTRACT.md §0.1: Leadproof never files with a marketplace. This records that the
-- operator says they filed it — "you recorded this as submitted".
create or replace function leadproof.record_submission_attempt(
  p_tenant_id uuid,
  p_claim_case_id uuid,
  p_draft_version_id uuid,
  p_submitted_at timestamptz,
  p_channel leadproof.submission_channel,
  p_external_reference text,
  p_evidence_manifest_hash text
)
returns uuid
language plpgsql
security definer
set search_path = leadproof, pg_temp
as $fn$
declare
  v_tenant   uuid;
  v_actor    uuid;
  v_draft    leadproof.draft_version%rowtype;
  v_attempt  integer;
  v_id       uuid;
begin
  v_tenant := leadproof.authorize_tenant(p_tenant_id);
  v_actor := leadproof.current_user_id();

  select * into v_draft
    from leadproof.draft_version
   where id = p_draft_version_id and tenant_id = v_tenant and claim_case_id = p_claim_case_id;
  if not found then
    raise exception 'DRAFT_NOT_FOUND' using errcode = '42501';
  end if;

  select coalesce(max(attempt_number), 0) + 1 into v_attempt
    from leadproof.submission_attempt
   where tenant_id = v_tenant and claim_case_id = p_claim_case_id;

  insert into leadproof.submission_attempt (
    tenant_id, claim_case_id, draft_version_id, attempt_number, submitted_at, channel,
    external_reference, payload_hash, evidence_manifest_hash
  ) values (
    v_tenant, p_claim_case_id, v_draft.id, v_attempt, p_submitted_at, p_channel,
    nullif(p_external_reference, ''), v_draft.payload_hash, p_evidence_manifest_hash
  )
  returning id into v_id;

  update leadproof.claim_case
     set workflow_state = 'SUBMITTED'
   where id = p_claim_case_id and tenant_id = v_tenant;

  insert into leadproof.case_event (tenant_id, claim_case_id, event_type, note_code, actor_id)
  values (v_tenant, p_claim_case_id, 'RECORDED_AS_SUBMITTED', 'NO_NOTE', v_actor);

  insert into leadproof.audit_event (tenant_id, actor_id, entity_type, entity_id, action)
  values (v_tenant, v_actor, 'SUBMISSION_ATTEMPT', v_id, 'INSERT');

  return v_id;
end;
$fn$;

create or replace function leadproof.record_draft_version(
  p_tenant_id uuid,
  p_claim_case_id uuid,
  p_evaluation_run_id uuid,
  p_payload jsonb,
  p_payload_hash text
)
returns uuid
language plpgsql
security definer
set search_path = leadproof, pg_temp
as $fn$
declare
  v_tenant uuid;
  v_actor  uuid;
  v_id     uuid;
begin
  v_tenant := leadproof.authorize_tenant(p_tenant_id);
  v_actor := leadproof.current_user_id();

  perform 1 from leadproof.evaluation_run
   where id = p_evaluation_run_id and tenant_id = v_tenant and claim_case_id = p_claim_case_id;
  if not found then
    raise exception 'EVALUATION_RUN_NOT_FOUND' using errcode = '42501';
  end if;

  insert into leadproof.draft_version (
    tenant_id, claim_case_id, evaluation_run_id, payload, payload_hash, created_by
  ) values (
    v_tenant, p_claim_case_id, p_evaluation_run_id, p_payload, p_payload_hash, v_actor
  )
  returning id into v_id;

  insert into leadproof.case_event (tenant_id, claim_case_id, event_type, note_code, actor_id)
  values (v_tenant, p_claim_case_id, 'DRAFT_CREATED', 'NO_NOTE', v_actor);

  return v_id;
end;
$fn$;

create or replace function leadproof.set_task_status(
  p_tenant_id uuid,
  p_task_id uuid,
  p_status leadproof.task_status
)
returns uuid
language plpgsql
security definer
set search_path = leadproof, pg_temp
as $fn$
declare
  v_tenant uuid;
begin
  v_tenant := leadproof.authorize_tenant(p_tenant_id);

  update leadproof.task
     set status = p_status,
         completed_at = case when p_status in ('DONE', 'CANCELLED') then now() else null end
   where id = p_task_id and tenant_id = v_tenant;

  if not found then
    raise exception 'TASK_NOT_FOUND' using errcode = '42501';
  end if;

  return p_task_id;
end;
$fn$;

-- =====================================================================================
-- WAITLIST — the sole exception to synthetic-only (CONTRACT.md §0.3).
-- Its own schema, its own RLS, no foreign key to any domain table, insert-only, and it
-- returns the same answer whether or not the address was already present, so it cannot be
-- used as an existence oracle.
-- =====================================================================================
create or replace function leadproof_public.join_waitlist(p_email text)
returns jsonb
language plpgsql
security definer
set search_path = leadproof_public, pg_temp
as $fn$
declare
  v_email text;
begin
  v_email := lower(btrim(coalesce(p_email, '')));

  if v_email !~ '^[^@[:space:]]{1,64}@[^@[:space:]]{1,190}\.[A-Za-z]{2,24}$' then
    raise exception 'INVALID_EMAIL' using errcode = '22023';
  end if;

  insert into leadproof_public.waitlist (email)
  values (v_email)
  on conflict do nothing;

  return jsonb_build_object('ok', true);
end;
$fn$;

comment on function leadproof_public.join_waitlist(text) is
  'Insert-only waitlist RPC. Segregated schema, no FK to any domain table, no read path.';

-- =====================================================================================
-- GRANTS — functions only, one by one. Still zero table privileges anywhere.
-- The allocation tables have no direct INSERT grant: writes go only through the RPCs.
-- =====================================================================================
grant execute on function leadproof.list_my_tenants() to authenticated;
grant execute on function leadproof.list_claim_cases(uuid, integer, integer) to authenticated;
grant execute on function leadproof.get_latest_evaluation_run(uuid, uuid) to authenticated;
grant execute on function leadproof.get_fee_recovery_totals(uuid, uuid) to authenticated;
grant execute on function leadproof.list_tasks(uuid) to authenticated;

grant execute on function leadproof.record_evaluation_run(uuid, uuid, jsonb) to authenticated;
grant execute on function leadproof.record_case_event(uuid, uuid, leadproof.case_event_type, leadproof.note_code, timestamptz) to authenticated;
grant execute on function leadproof.record_decision_override(uuid, uuid, leadproof.predicate_code, leadproof.predicate_result, leadproof.predicate_result, leadproof.note_code) to authenticated;
grant execute on function leadproof.record_draft_version(uuid, uuid, uuid, jsonb, text) to authenticated;
grant execute on function leadproof.record_submission_attempt(uuid, uuid, uuid, timestamptz, leadproof.submission_channel, text, text) to authenticated;
grant execute on function leadproof.set_task_status(uuid, uuid, leadproof.task_status) to authenticated;

grant execute on function leadproof.record_fee_funding_set(uuid, uuid, jsonb) to authenticated;
grant execute on function leadproof.record_recovery_allocation(uuid, uuid, uuid, bigint, char) to authenticated;
grant execute on function leadproof.record_cashout_request(uuid, uuid, timestamptz, timestamptz, bigint, char, text) to authenticated;
grant execute on function leadproof.record_reversal(uuid, uuid, text, timestamptz, bigint, char, uuid) to authenticated;

-- The waitlist is the only thing an anonymous visitor may touch.
grant execute on function leadproof_public.join_waitlist(text) to anon, authenticated;

-- Deliberately NOT granted to anon/authenticated: forbid_mutation, trg_allocation_invariants,
-- assert_allocation_invariants, record_fee_funding (single-slot; breaks invariant 4 on its
-- own over PostgREST), current_user_id, authorize_tenant, is_transaction_reversed,
-- recovery_cashable_minor, transaction_cashable_minor.
