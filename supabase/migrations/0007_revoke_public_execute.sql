-- =====================================================================================
-- LEADPROOF 0007 — take EXECUTE back from PUBLIC (fixes a real gap left by 0004)
-- OWNER: Agent 2 (database / security).
--
-- WHAT WENT WRONG. 0004 opened with
--   revoke execute on all functions in schema leadproof from public, anon, authenticated;
-- and then CREATED eleven functions further down the same file. `REVOKE ... ON ALL
-- FUNCTIONS` is a snapshot of the functions that exist at that moment, so every function
-- created later in 0004 kept Postgres's default `PUBLIC EXECUTE` — visible as `=X/postgres`
-- in proacl. The `ALTER DEFAULT PRIVILEGES` in 0001 did not cover it either.
--
-- Nothing leaked: every one of those functions calls leadproof.authorize_tenant() first,
-- which raises UNAUTHENTICATED for a session with no JWT and TENANT_FORBIDDEN for a tenant
-- outside the caller's membership. But "the callee happens to reject you" is not an access
-- control; the grant is. So this migration revokes and re-grants, and it runs AFTER every
-- function exists.
--
-- Verified after applying: `anon` can execute exactly one function in either schema —
-- leadproof_public.join_waitlist(text).
-- =====================================================================================

revoke execute on all functions in schema leadproof from public, anon, authenticated;
revoke execute on all functions in schema leadproof_public from public, anon, authenticated;

-- Reads
grant execute on function leadproof.list_my_tenants() to authenticated;
grant execute on function leadproof.list_claim_cases(uuid, integer, integer) to authenticated;
grant execute on function leadproof.get_latest_evaluation_run(uuid, uuid) to authenticated;
grant execute on function leadproof.get_fee_recovery_totals(uuid, uuid) to authenticated;
grant execute on function leadproof.list_tasks(uuid) to authenticated;

-- Case + evaluation writes
grant execute on function leadproof.record_evaluation_run(uuid, uuid, jsonb) to authenticated;
grant execute on function leadproof.record_case_event(uuid, uuid, leadproof.case_event_type, leadproof.note_code, timestamptz) to authenticated;
grant execute on function leadproof.record_decision_override(uuid, uuid, leadproof.predicate_code, leadproof.predicate_result, leadproof.predicate_result, leadproof.note_code) to authenticated;
grant execute on function leadproof.record_draft_version(uuid, uuid, uuid, jsonb, text) to authenticated;
grant execute on function leadproof.record_submission_attempt(uuid, uuid, uuid, timestamptz, leadproof.submission_channel, text, text) to authenticated;
grant execute on function leadproof.set_task_status(uuid, uuid, leadproof.task_status) to authenticated;

-- Money. Direct INSERT on the allocation tables stays withheld; these are the only doors.
grant execute on function leadproof.record_fee_funding_set(uuid, uuid, jsonb) to authenticated;
grant execute on function leadproof.record_recovery_allocation(uuid, uuid, uuid, bigint, char) to authenticated;
grant execute on function leadproof.record_cashout_request(uuid, uuid, timestamptz, timestamptz, bigint, char, text) to authenticated;
grant execute on function leadproof.record_reversal(uuid, uuid, text, timestamptz, bigint, char, uuid) to authenticated;

-- The only thing an anonymous visitor may call, anywhere.
grant execute on function leadproof_public.join_waitlist(text) to anon, authenticated;

-- Still NOT granted to anyone but the owner: forbid_mutation, trg_allocation_invariants,
-- assert_allocation_invariants, record_fee_funding (single-slot; breaks invariant 4 on its
-- own over PostgREST), current_user_id, authorize_tenant, is_transaction_reversed,
-- recovery_cashable_minor, transaction_cashable_minor.
