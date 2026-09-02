-- =====================================================================================
-- LEADPROOF 0006 — covering indexes for every foreign key (advisor remediation)
-- OWNER: Agent 2 (database / security).
--
-- `get_advisors(type: performance)` flagged 71 `unindexed_foreign_keys` INFO findings in
-- schema `leadproof` after 0002. They are real: an unindexed FK forces a sequential scan of
-- the child table on every parent DELETE/UPDATE and on the join the read RPCs rely on.
--
-- The composite (child_id, tenant_id) shape mirrors the composite foreign keys in 0002,
-- which are what makes cross-tenant stitching structurally impossible. `get_advisors(type:
-- security)` reported ZERO findings in either leadproof schema, before and after.
-- =====================================================================================

create index if not exists artifact_marketplace_account_fk_idx on leadproof.artifact (marketplace_account_id,tenant_id);
create index if not exists case_event_claim_case_fk_idx on leadproof.case_event (claim_case_id,tenant_id);
create index if not exists cashout_allocation_cashout_request_fk_idx on leadproof.cashout_allocation (cashout_request_id,tenant_id);
create index if not exists cashout_allocation_recovery_transaction_fk_idx on leadproof.cashout_allocation (recovery_transaction_id,tenant_id);
create index if not exists cashout_request_marketplace_account_fk_idx on leadproof.cashout_request (marketplace_account_id,tenant_id);
create index if not exists cashout_request_tenant_fk_idx on leadproof.cashout_request (tenant_id);
create index if not exists claim_case_lead_fee_fk_idx on leadproof.claim_case (lead_fee_id,tenant_id);
create index if not exists contact_event_customer_project_fk_idx on leadproof.contact_event (customer_project_id,tenant_id);
create index if not exists contact_event_fact_fk_idx on leadproof.contact_event (fact_id,tenant_id);
create index if not exists contact_event_lead_fk_idx on leadproof.contact_event (lead_id,tenant_id);
create index if not exists coverage_interval_marketplace_account_fk_idx on leadproof.coverage_interval (marketplace_account_id,tenant_id);
create index if not exists customer_project_marketplace_account_fk_idx on leadproof.customer_project (marketplace_account_id,tenant_id);
create index if not exists decision_override_claim_case_fk_idx on leadproof.decision_override (claim_case_id,tenant_id);
create index if not exists draft_version_claim_case_fk_idx on leadproof.draft_version (claim_case_id,tenant_id);
create index if not exists draft_version_evaluation_run_fk_idx on leadproof.draft_version (evaluation_run_id,tenant_id);
create index if not exists draft_version_tenant_fk_idx on leadproof.draft_version (tenant_id);
create index if not exists duplicate_edge_comparator_fee_fk_idx on leadproof.duplicate_edge (comparator_fee_id,tenant_id);
create index if not exists duplicate_edge_policy_version_fk_idx on leadproof.duplicate_edge (policy_version_id);
create index if not exists duplicate_edge_target_fee_fk_idx on leadproof.duplicate_edge (target_fee_id,tenant_id);
create index if not exists evaluation_run_claim_case_fk_idx on leadproof.evaluation_run (claim_case_id,tenant_id);
create index if not exists evaluation_run_supersedes_run_fk_idx on leadproof.evaluation_run (supersedes_run_id,tenant_id);
create index if not exists evidence_fact_artifact_fk_idx on leadproof.evidence_fact (artifact_id,tenant_id);
create index if not exists evidence_fact_supersedes_fact_fk_idx on leadproof.evidence_fact (supersedes_fact_id,tenant_id);
create index if not exists fee_funding_allocation_financial_transaction_fk_idx on leadproof.fee_funding_allocation (financial_transaction_id,tenant_id);
create index if not exists fee_funding_allocation_lead_fee_fk_idx on leadproof.fee_funding_allocation (lead_fee_id,tenant_id);
create index if not exists financial_transaction_artifact_fk_idx on leadproof.financial_transaction (artifact_id,tenant_id);
create index if not exists financial_transaction_marketplace_account_fk_idx on leadproof.financial_transaction (marketplace_account_id,tenant_id);
create index if not exists financial_transaction_reverses_transaction_fk_idx on leadproof.financial_transaction (reverses_transaction_id,tenant_id);
create index if not exists ground_evaluation_evaluation_run_fk_idx on leadproof.ground_evaluation (evaluation_run_id,tenant_id);
create index if not exists ground_evaluation_policy_version_fk_idx on leadproof.ground_evaluation (policy_version_id);
create index if not exists ground_evaluation_tenant_fk_idx on leadproof.ground_evaluation (tenant_id);
create index if not exists ingest_batch_artifact_fk_idx on leadproof.ingest_batch (artifact_id,tenant_id);
create index if not exists ingest_batch_marketplace_account_fk_idx on leadproof.ingest_batch (marketplace_account_id,tenant_id);
create index if not exists ingest_row_batch_fk_idx on leadproof.ingest_row (batch_id,tenant_id);
create index if not exists lead_customer_project_fk_idx on leadproof.lead (customer_project_id,tenant_id);
create index if not exists lead_marketplace_account_fk_idx on leadproof.lead (marketplace_account_id,tenant_id);
create index if not exists lead_fee_lead_fk_idx on leadproof.lead_fee (lead_id,tenant_id);
create index if not exists lead_fee_marketplace_account_fk_idx on leadproof.lead_fee (marketplace_account_id,tenant_id);
create index if not exists match_candidate_lead_fee_fk_idx on leadproof.match_candidate (lead_fee_id,tenant_id);
create index if not exists match_candidate_lead_fk_idx on leadproof.match_candidate (lead_id,tenant_id);
create index if not exists match_decision_match_candidate_fk_idx on leadproof.match_decision (match_candidate_id,tenant_id);
create index if not exists match_decision_tenant_fk_idx on leadproof.match_decision (tenant_id);
create index if not exists policy_source_artifact_fk_idx on leadproof.policy_source (artifact_id);
create index if not exists policy_version_source_policy_source_fk_idx on leadproof.policy_version_source (policy_source_id);
create index if not exists policy_version_source_policy_version_fk_idx on leadproof.policy_version_source (policy_version_id);
create index if not exists predicate_evaluation_ground_evaluation_fk_idx on leadproof.predicate_evaluation (ground_evaluation_id,tenant_id);
create index if not exists predicate_evaluation_tenant_fk_idx on leadproof.predicate_evaluation (tenant_id);
create index if not exists predicate_evidence_fact_fk_idx on leadproof.predicate_evidence (fact_id,tenant_id);
create index if not exists predicate_evidence_predicate_evaluation_fk_idx on leadproof.predicate_evidence (predicate_evaluation_id,tenant_id);
create index if not exists predicate_evidence_tenant_fk_idx on leadproof.predicate_evidence (tenant_id);
create index if not exists prerequisite_evaluation_evaluation_run_fk_idx on leadproof.prerequisite_evaluation (evaluation_run_id,tenant_id);
create index if not exists prerequisite_evaluation_tenant_fk_idx on leadproof.prerequisite_evaluation (tenant_id);
create index if not exists prevention_assessment_evaluation_run_fk_idx on leadproof.prevention_assessment (evaluation_run_id,tenant_id);
create index if not exists prevention_assessment_tenant_fk_idx on leadproof.prevention_assessment (tenant_id);
create index if not exists recommended_action_evaluation_run_fk_idx on leadproof.recommended_action (evaluation_run_id,tenant_id);
create index if not exists recovery_allocation_financial_transaction_fk_idx on leadproof.recovery_allocation (financial_transaction_id,tenant_id);
create index if not exists recovery_allocation_lead_fee_fk_idx on leadproof.recovery_allocation (lead_fee_id,tenant_id);
create index if not exists recovery_funding_allocation_fee_funding_allocation_fk_idx on leadproof.recovery_funding_allocation (fee_funding_allocation_id,tenant_id);
create index if not exists recovery_funding_allocation_recovery_allocation_fk_idx on leadproof.recovery_funding_allocation (recovery_allocation_id,tenant_id);
create index if not exists review_event_artifact_fk_idx on leadproof.review_event (artifact_id,tenant_id);
create index if not exists review_event_claim_case_fk_idx on leadproof.review_event (claim_case_id,tenant_id);
create index if not exists review_event_submission_attempt_fk_idx on leadproof.review_event (submission_attempt_id,tenant_id);
create index if not exists review_event_tenant_fk_idx on leadproof.review_event (tenant_id);
create index if not exists setting_observation_fact_fk_idx on leadproof.setting_observation (fact_id,tenant_id);
create index if not exists setting_observation_marketplace_account_fk_idx on leadproof.setting_observation (marketplace_account_id,tenant_id);
create index if not exists submission_attachment_artifact_fk_idx on leadproof.submission_attachment (artifact_id,tenant_id);
create index if not exists submission_attachment_submission_attempt_fk_idx on leadproof.submission_attachment (submission_attempt_id,tenant_id);
create index if not exists submission_attachment_tenant_fk_idx on leadproof.submission_attachment (tenant_id);
create index if not exists submission_attempt_claim_case_fk_idx on leadproof.submission_attempt (claim_case_id,tenant_id);
create index if not exists submission_attempt_draft_version_fk_idx on leadproof.submission_attempt (draft_version_id,tenant_id);
create index if not exists task_claim_case_fk_idx on leadproof.task (claim_case_id,tenant_id);
