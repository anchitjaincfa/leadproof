-- =====================================================================================
-- LEADPROOF 0003 — the locking allocation RPC (CONTRACT.md §5 "P0-4 FIX")
-- OWNER: Agent 2 (database / security).
--
-- Why an RPC and not CHECK constraints: cross-table sums and cross-table currency equality
-- cannot be expressed in a row CHECK. Row CHECKs in 0002 cover only intra-row facts
-- (amount_minor > 0, currency ~ '^[A-Z]{3}$'). Everything cross-table lives here, behind
-- SELECT ... FOR UPDATE locks on the parent financial_transaction, lead_fee and
-- fee_funding_allocation rows, so concurrent writers cannot over-allocate or mix currencies.
--
-- The RPC COMPUTES the funding split itself in the frozen depletion order
--   CARD -> BALANCE -> PREPAID_PACKAGE -> PROMOTIONAL -> COURTESY
-- with tie-break (created_at ASC, id ASC). It never accepts a caller-supplied split, so two
-- implementations cannot split a mixed-funded fee differently.
--
-- Authorization primitives live here rather than in 0004 because this file's RPC is the
-- first caller; 0004 builds the rest of the RPC surface and the grants on top of them.
-- =====================================================================================

-- -------------------------------------------------------------------------------------
-- SESSION + TENANT AUTHORIZATION
-- A tenant id in the request is fine. TRUSTING it is not.
-- -------------------------------------------------------------------------------------
create or replace function leadproof.current_user_id()
returns uuid
language plpgsql
stable
security definer
set search_path = leadproof, pg_temp
as $$
declare
  v_claims text;
begin
  v_claims := current_setting('request.jwt.claims', true);
  if v_claims is null or v_claims = '' then
    return null;
  end if;
  return nullif(v_claims::jsonb ->> 'sub', '')::uuid;
exception
  when others then
    return null;
end;
$$;

comment on function leadproof.current_user_id() is
  'The authenticated subject, resolved server-side from the verified JWT. Never a parameter.';

create or replace function leadproof.authorize_tenant(p_tenant_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = leadproof, pg_temp
as $$
declare
  v_user uuid;
begin
  if p_tenant_id is null then
    raise exception 'TENANT_REQUIRED' using errcode = '22023';
  end if;

  v_user := leadproof.current_user_id();
  if v_user is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;

  -- Membership is resolved server-side. Revocation takes effect immediately: a row with a
  -- non-null revoked_at is not a membership.
  perform 1
     from leadproof.tenant_membership m
    where m.tenant_id = p_tenant_id
      and m.user_id = v_user
      and m.revoked_at is null;

  if not found then
    raise exception 'TENANT_FORBIDDEN' using errcode = '42501';
  end if;

  return p_tenant_id;
end;
$$;

comment on function leadproof.authorize_tenant(uuid) is
  'CONTRACT.md §5 Authorization: requested tenant -> server-resolved membership -> allow or reject.';

-- -------------------------------------------------------------------------------------
-- REVERSAL + CASHABILITY HELPERS
-- All allocation amounts are positive. A reversal is a separate financial_transaction with
-- transaction_kind = REVERSAL; totals subtract reversed amounts. No negative rows anywhere.
-- -------------------------------------------------------------------------------------
create or replace function leadproof.is_transaction_reversed(p_transaction_id uuid)
returns boolean
language sql
stable
security definer
set search_path = leadproof, pg_temp
as $$
  select exists (
    select 1
      from leadproof.financial_transaction r
     where r.reverses_transaction_id = p_transaction_id
  );
$$;

-- cashable_minor(recovery) = Σ recovery_funding_allocation.amount_minor
--                            where the linked fee_funding_allocation.funding_kind = CARD
-- PROMOTIONAL, COURTESY and PREPAID_PACKAGE funded amounts are NEVER cashable.
create or replace function leadproof.recovery_cashable_minor(p_recovery_allocation_id uuid)
returns bigint
language sql
stable
security definer
set search_path = leadproof, pg_temp
as $$
  select coalesce(sum(rfa.amount_minor), 0)::bigint
    from leadproof.recovery_funding_allocation rfa
    join leadproof.fee_funding_allocation ffa on ffa.id = rfa.fee_funding_allocation_id
   where rfa.recovery_allocation_id = p_recovery_allocation_id
     and ffa.funding_kind = 'CARD';
$$;

create or replace function leadproof.transaction_cashable_minor(p_transaction_id uuid)
returns bigint
language sql
stable
security definer
set search_path = leadproof, pg_temp
as $$
  select case
           when leadproof.is_transaction_reversed(p_transaction_id) then 0::bigint
           else coalesce((
             select sum(rfa.amount_minor)
               from leadproof.recovery_allocation ra
               join leadproof.recovery_funding_allocation rfa
                 on rfa.recovery_allocation_id = ra.id
               join leadproof.fee_funding_allocation ffa
                 on ffa.id = rfa.fee_funding_allocation_id
              where ra.financial_transaction_id = p_transaction_id
                and ffa.funding_kind = 'CARD'
           ), 0)::bigint
         end;
$$;

-- -------------------------------------------------------------------------------------
-- THE INVARIANT CHECKER — 1, 2, 3, 3a, 3b, 3c, 4 and 6.
-- Invariant 5 is deliberately NOT here: it is checked at cash-out request time only, and a
-- later REVERSAL may legitimately invalidate it.
-- -------------------------------------------------------------------------------------
create or replace function leadproof.assert_allocation_invariants(
  p_lead_fee_id uuid,
  p_transaction_id uuid
)
returns void
language plpgsql
security definer
set search_path = leadproof, pg_temp
as $$
declare
  v_fee   leadproof.lead_fee%rowtype;
  v_txn   leadproof.financial_transaction%rowtype;
  v_sum   bigint;
  v_prefix_broken boolean := false;
  r       record;
begin
  -- 1. Σ recovery_allocation per transaction ≤ that transaction's amount_minor
  if p_transaction_id is not null then
    select * into v_txn
      from leadproof.financial_transaction where id = p_transaction_id;
    if found then
      select coalesce(sum(amount_minor), 0) into v_sum
        from leadproof.recovery_allocation
       where financial_transaction_id = v_txn.id;
      if v_sum > v_txn.amount_minor then
        raise exception 'INVARIANT_1_TRANSACTION_OVER_ALLOCATED: % > % on transaction %',
          v_sum, v_txn.amount_minor, v_txn.id using errcode = '23514';
      end if;
    end if;
  end if;

  if p_lead_fee_id is null then
    return;
  end if;

  select * into v_fee from leadproof.lead_fee where id = p_lead_fee_id;
  if not found then
    return;
  end if;

  -- 2. Σ unreversed recovery_allocation per fee ≤ that fee's amount_minor
  select coalesce(sum(ra.amount_minor), 0) into v_sum
    from leadproof.recovery_allocation ra
   where ra.lead_fee_id = v_fee.id
     and not leadproof.is_transaction_reversed(ra.financial_transaction_id);
  if v_sum > v_fee.amount_minor then
    raise exception 'INVARIANT_2_FEE_OVER_RECOVERED: % > % on fee %',
      v_sum, v_fee.amount_minor, v_fee.id using errcode = '23514';
  end if;

  -- 3. Σ recovery_funding_allocation per fee_funding_allocation ≤ that allocation's amount
  for r in
    select ffa.id,
           ffa.amount_minor,
           coalesce(sum(rfa.amount_minor), 0) as consumed
      from leadproof.fee_funding_allocation ffa
      left join leadproof.recovery_funding_allocation rfa
        on rfa.fee_funding_allocation_id = ffa.id
     where ffa.lead_fee_id = v_fee.id
     group by ffa.id, ffa.amount_minor
  loop
    if r.consumed > r.amount_minor then
      raise exception 'INVARIANT_3_FUNDING_SLOT_OVER_CONSUMED: % > % on fee_funding_allocation %',
        r.consumed, r.amount_minor, r.id using errcode = '23514';
    end if;
  end loop;

  -- 3a. Conservation: Σ recovery_funding_allocation per recovery_allocation == its amount.
  -- 3b. Same-fee linkage: a recovery may never draw on another fee's funding.
  for r in
    select ra.id,
           ra.amount_minor,
           coalesce(sum(rfa.amount_minor), 0) as attributed,
           count(*) filter (
             where rfa.id is not null and ffa.lead_fee_id is distinct from ra.lead_fee_id
           ) as foreign_links
      from leadproof.recovery_allocation ra
      left join leadproof.recovery_funding_allocation rfa
        on rfa.recovery_allocation_id = ra.id
      left join leadproof.fee_funding_allocation ffa
        on ffa.id = rfa.fee_funding_allocation_id
     where ra.lead_fee_id = v_fee.id
     group by ra.id, ra.amount_minor, ra.lead_fee_id
  loop
    if r.attributed <> r.amount_minor then
      raise exception 'INVARIANT_3A_CONSERVATION_BROKEN: attributed % <> recovery % on recovery_allocation %',
        r.attributed, r.amount_minor, r.id using errcode = '23514';
    end if;
    if r.foreign_links > 0 then
      raise exception 'INVARIANT_3B_CROSS_FEE_FUNDING_LINK on recovery_allocation %',
        r.id using errcode = '23514';
    end if;
  end loop;

  -- 3c. Depletion order: CARD before BALANCE before PREPAID_PACKAGE before PROMOTIONAL
  --     before COURTESY, tie-break (created_at ASC, id ASC). Consumption over that ordering
  --     must be prefix-saturated: once a slot is not fully consumed, nothing after it may be
  --     consumed at all.
  v_prefix_broken := false;
  for r in
    select ffa.id,
           ffa.funding_kind,
           ffa.amount_minor,
           coalesce((
             select sum(x.amount_minor)
               from leadproof.recovery_funding_allocation x
              where x.fee_funding_allocation_id = ffa.id
           ), 0) as consumed
      from leadproof.fee_funding_allocation ffa
     where ffa.lead_fee_id = v_fee.id
     order by array_position(enum_range(null::leadproof.funding_kind), ffa.funding_kind),
              ffa.created_at asc,
              ffa.id asc
  loop
    if v_prefix_broken and r.consumed > 0 then
      raise exception 'INVARIANT_3C_DEPLETION_ORDER_VIOLATED: % consumed while a higher-priority slot on fee % still had unallocated balance',
        r.funding_kind, v_fee.id using errcode = '23514';
    end if;
    if r.consumed < r.amount_minor then
      v_prefix_broken := true;
    end if;
  end loop;

  -- 4. Σ fee_funding_allocation per fee == that fee's amount_minor.
  --    Only meaningful once funding rows exist; a fee with no funding rows is un-funded,
  --    not mis-funded, and this checker only ever runs off an allocation row.
  select coalesce(sum(amount_minor), 0) into v_sum
    from leadproof.fee_funding_allocation where lead_fee_id = v_fee.id;
  if v_sum <> v_fee.amount_minor then
    raise exception 'INVARIANT_4_FUNDING_DOES_NOT_RECONSTRUCT_FEE: % <> % on fee %',
      v_sum, v_fee.amount_minor, v_fee.id using errcode = '23514';
  end if;

  -- 6. Every allocation's currency equals its transaction's AND its fee's currency.
  if exists (
    select 1
      from leadproof.fee_funding_allocation ffa
      join leadproof.financial_transaction t on t.id = ffa.financial_transaction_id
     where ffa.lead_fee_id = v_fee.id
       and (ffa.currency <> v_fee.currency or ffa.currency <> t.currency)
  ) then
    raise exception 'INVARIANT_6_CURRENCY_MISMATCH_FUNDING on fee %', v_fee.id using errcode = '23514';
  end if;

  if exists (
    select 1
      from leadproof.recovery_allocation ra
      join leadproof.financial_transaction t on t.id = ra.financial_transaction_id
     where ra.lead_fee_id = v_fee.id
       and (ra.currency <> v_fee.currency or ra.currency <> t.currency)
  ) then
    raise exception 'INVARIANT_6_CURRENCY_MISMATCH_RECOVERY on fee %', v_fee.id using errcode = '23514';
  end if;

  if exists (
    select 1
      from leadproof.recovery_funding_allocation rfa
      join leadproof.recovery_allocation ra on ra.id = rfa.recovery_allocation_id
      join leadproof.fee_funding_allocation ffa on ffa.id = rfa.fee_funding_allocation_id
     where ra.lead_fee_id = v_fee.id
       and (rfa.currency <> ra.currency or rfa.currency <> ffa.currency)
  ) then
    raise exception 'INVARIANT_6_CURRENCY_MISMATCH_LINK on fee %', v_fee.id using errcode = '23514';
  end if;
end;
$$;

-- -------------------------------------------------------------------------------------
-- DEFERRABLE INITIALLY DEFERRED constraint trigger — re-checks 1-4, 3a-3c and 6 at commit,
-- so a multi-statement transaction may pass through intermediate states that are only
-- consistent at the end (e.g. funding rows inserted one at a time).
-- -------------------------------------------------------------------------------------
create or replace function leadproof.trg_allocation_invariants()
returns trigger
language plpgsql
security definer
set search_path = leadproof, pg_temp
as $$
declare
  v_fee uuid;
  v_txn uuid;
begin
  if tg_table_name = 'fee_funding_allocation' then
    v_fee := new.lead_fee_id;
    v_txn := null;
  elsif tg_table_name = 'recovery_allocation' then
    v_fee := new.lead_fee_id;
    v_txn := new.financial_transaction_id;
  elsif tg_table_name = 'recovery_funding_allocation' then
    select ra.lead_fee_id, ra.financial_transaction_id
      into v_fee, v_txn
      from leadproof.recovery_allocation ra
     where ra.id = new.recovery_allocation_id;
  end if;

  perform leadproof.assert_allocation_invariants(v_fee, v_txn);
  return null;
end;
$$;

create constraint trigger fee_funding_allocation_invariants
  after insert or update on leadproof.fee_funding_allocation
  deferrable initially deferred
  for each row execute function leadproof.trg_allocation_invariants();

create constraint trigger recovery_allocation_invariants
  after insert or update on leadproof.recovery_allocation
  deferrable initially deferred
  for each row execute function leadproof.trg_allocation_invariants();

create constraint trigger recovery_funding_allocation_invariants
  after insert or update on leadproof.recovery_funding_allocation
  deferrable initially deferred
  for each row execute function leadproof.trg_allocation_invariants();

-- =====================================================================================
-- WRITE PATH 1 — how a fee was paid for. Direct INSERT on this table is withheld (0004).
-- =====================================================================================
create or replace function leadproof.record_fee_funding(
  p_tenant_id uuid,
  p_lead_fee_id uuid,
  p_financial_transaction_id uuid,
  p_funding_kind leadproof.funding_kind,
  p_amount_minor bigint,
  p_currency char(3),
  p_created_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = leadproof, pg_temp
as $$
declare
  v_tenant uuid;
  v_fee    leadproof.lead_fee%rowtype;
  v_txn    leadproof.financial_transaction%rowtype;
  v_sum    bigint;
  v_id     uuid;
begin
  v_tenant := leadproof.authorize_tenant(p_tenant_id);

  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'AMOUNT_MUST_BE_POSITIVE' using errcode = '22023';
  end if;

  -- Same lock order everywhere in this file: transaction, then fee, then funding rows.
  select * into v_txn
    from leadproof.financial_transaction
   where id = p_financial_transaction_id and tenant_id = v_tenant
     for update;
  if not found then
    raise exception 'TRANSACTION_NOT_FOUND' using errcode = '42501';
  end if;

  select * into v_fee
    from leadproof.lead_fee
   where id = p_lead_fee_id and tenant_id = v_tenant
     for update;
  if not found then
    raise exception 'FEE_NOT_FOUND' using errcode = '42501';
  end if;

  perform 1 from leadproof.fee_funding_allocation
   where lead_fee_id = v_fee.id and tenant_id = v_tenant
     for update;

  -- 6. cross-table currency equality
  if p_currency <> v_fee.currency or p_currency <> v_txn.currency then
    raise exception 'INVARIANT_6_CURRENCY_MISMATCH_FUNDING: % vs fee % vs transaction %',
      p_currency, v_fee.currency, v_txn.currency using errcode = '23514';
  end if;

  -- 4. never over-fund; equality is re-checked at commit by the constraint trigger
  select coalesce(sum(amount_minor), 0) into v_sum
    from leadproof.fee_funding_allocation where lead_fee_id = v_fee.id;
  if v_sum + p_amount_minor > v_fee.amount_minor then
    raise exception 'INVARIANT_4_FUNDING_EXCEEDS_FEE: % > % on fee %',
      v_sum + p_amount_minor, v_fee.amount_minor, v_fee.id using errcode = '23514';
  end if;

  insert into leadproof.fee_funding_allocation
    (tenant_id, lead_fee_id, financial_transaction_id, funding_kind, amount_minor, currency, created_at)
  values
    (v_tenant, v_fee.id, v_txn.id, p_funding_kind, p_amount_minor, p_currency,
     coalesce(p_created_at, clock_timestamp()))
  returning id into v_id;

  return v_id;
end;
$$;

-- =====================================================================================
-- WRITE PATH 2 — THE allocation RPC (CONTRACT.md §5 P0-4 FIX).
-- Locks the parents, computes the split itself in the frozen depletion order, enforces
-- invariants 1, 2, 3, 3a, 3b, 3c, 4 and 6. Never accepts a caller-supplied split.
-- =====================================================================================
create or replace function leadproof.record_recovery_allocation(
  p_tenant_id uuid,
  p_financial_transaction_id uuid,
  p_lead_fee_id uuid,
  p_amount_minor bigint,
  p_currency char(3)
)
returns jsonb
language plpgsql
security definer
set search_path = leadproof, pg_temp
as $$
declare
  v_tenant      uuid;
  v_txn         leadproof.financial_transaction%rowtype;
  v_fee         leadproof.lead_fee%rowtype;
  v_alloc_id    uuid;
  v_outstanding bigint;
  v_remaining   bigint;
  v_take        bigint;
  v_sum         bigint;
  v_split       jsonb := '[]'::jsonb;
  r             record;
begin
  v_tenant := leadproof.authorize_tenant(p_tenant_id);

  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'AMOUNT_MUST_BE_POSITIVE' using errcode = '22023';
  end if;
  v_outstanding := p_amount_minor;

  -- ---- LOCK THE PARENTS ------------------------------------------------------------
  select * into v_txn
    from leadproof.financial_transaction
   where id = p_financial_transaction_id and tenant_id = v_tenant
     for update;
  if not found then
    raise exception 'TRANSACTION_NOT_FOUND' using errcode = '42501';
  end if;

  select * into v_fee
    from leadproof.lead_fee
   where id = p_lead_fee_id and tenant_id = v_tenant
     for update;
  if not found then
    raise exception 'FEE_NOT_FOUND' using errcode = '42501';
  end if;

  perform 1 from leadproof.fee_funding_allocation
   where lead_fee_id = v_fee.id and tenant_id = v_tenant
     for update;

  -- ---- INVARIANT 6: cross-table currency equality ----------------------------------
  if p_currency <> v_txn.currency or p_currency <> v_fee.currency then
    raise exception 'INVARIANT_6_CURRENCY_MISMATCH_RECOVERY: % vs transaction % vs fee %',
      p_currency, v_txn.currency, v_fee.currency using errcode = '23514';
  end if;

  -- ---- INVARIANT 1: Σ recovery_allocation per transaction ≤ transaction amount -------
  select coalesce(sum(amount_minor), 0) into v_sum
    from leadproof.recovery_allocation where financial_transaction_id = v_txn.id;
  if v_sum + p_amount_minor > v_txn.amount_minor then
    raise exception 'INVARIANT_1_TRANSACTION_OVER_ALLOCATED: % > % on transaction %',
      v_sum + p_amount_minor, v_txn.amount_minor, v_txn.id using errcode = '23514';
  end if;

  -- ---- INVARIANT 2: Σ unreversed recovery per fee ≤ fee amount ----------------------
  select coalesce(sum(ra.amount_minor), 0) into v_sum
    from leadproof.recovery_allocation ra
   where ra.lead_fee_id = v_fee.id
     and not leadproof.is_transaction_reversed(ra.financial_transaction_id);
  if v_sum + p_amount_minor > v_fee.amount_minor then
    raise exception 'INVARIANT_2_FEE_OVER_RECOVERED: % > % on fee %',
      v_sum + p_amount_minor, v_fee.amount_minor, v_fee.id using errcode = '23514';
  end if;

  -- ---- INVARIANT 4: funding must already reconstruct the fee ------------------------
  select coalesce(sum(amount_minor), 0) into v_sum
    from leadproof.fee_funding_allocation where lead_fee_id = v_fee.id;
  if v_sum <> v_fee.amount_minor then
    raise exception 'INVARIANT_4_FUNDING_DOES_NOT_RECONSTRUCT_FEE: % <> % on fee %; record fee funding before allocating recovery',
      v_sum, v_fee.amount_minor, v_fee.id using errcode = '23514';
  end if;

  insert into leadproof.recovery_allocation
    (tenant_id, financial_transaction_id, lead_fee_id, amount_minor, currency)
  values
    (v_tenant, v_txn.id, v_fee.id, p_amount_minor, p_currency)
  returning id into v_alloc_id;

  -- ---- THE SPLIT: computed here, never supplied by the caller (3b, 3c) --------------
  -- Ordering is the frozen depletion order by enum ordinality, then (created_at, id).
  for r in
    select ffa.id,
           ffa.funding_kind,
           ffa.amount_minor,
           ffa.currency,
           coalesce((
             select sum(x.amount_minor)
               from leadproof.recovery_funding_allocation x
              where x.fee_funding_allocation_id = ffa.id
           ), 0) as consumed
      from leadproof.fee_funding_allocation ffa
     where ffa.lead_fee_id = v_fee.id
     order by array_position(enum_range(null::leadproof.funding_kind), ffa.funding_kind),
              ffa.created_at asc,
              ffa.id asc
  loop
    exit when v_outstanding <= 0;

    if r.currency <> p_currency then
      raise exception 'INVARIANT_6_CURRENCY_MISMATCH_LINK on fee_funding_allocation %',
        r.id using errcode = '23514';
    end if;

    -- INVARIANT 3: never consume more than this slot holds.
    v_remaining := r.amount_minor - r.consumed;
    if v_remaining <= 0 then
      continue;
    end if;

    v_take := least(v_remaining, v_outstanding);

    insert into leadproof.recovery_funding_allocation
      (tenant_id, recovery_allocation_id, fee_funding_allocation_id, amount_minor, currency)
    values
      (v_tenant, v_alloc_id, r.id, v_take, p_currency);

    v_split := v_split || jsonb_build_object(
      'fee_funding_allocation_id', r.id,
      'funding_kind', r.funding_kind::text,
      'amount_minor', v_take,
      'cashable', (r.funding_kind = 'CARD')
    );

    v_outstanding := v_outstanding - v_take;
  end loop;

  -- ---- INVARIANT 3a: every recovered cent is attributed to exactly one funding source
  if v_outstanding <> 0 then
    raise exception 'INVARIANT_3A_CONSERVATION_BROKEN: % minor units of recovery could not be attributed to fee % funding',
      v_outstanding, v_fee.id using errcode = '23514';
  end if;

  -- Immediate re-check; the deferred constraint trigger repeats it at commit.
  perform leadproof.assert_allocation_invariants(v_fee.id, v_txn.id);

  return jsonb_build_object(
    'simulated', true,
    'recovery_allocation_id', v_alloc_id,
    'lead_fee_id', v_fee.id,
    'financial_transaction_id', v_txn.id,
    'amount_minor', p_amount_minor,
    'currency', p_currency,
    'cashable_minor', leadproof.recovery_cashable_minor(v_alloc_id),
    'funding_split', v_split
  );
end;
$$;

comment on function leadproof.record_recovery_allocation(uuid, uuid, uuid, bigint, char) is
  'CONTRACT.md §5 P0-4: the only way to create a recovery_allocation. Locks parents, computes the CARD->BALANCE->PREPAID_PACKAGE->PROMOTIONAL->COURTESY split itself, enforces invariants 1,2,3,3a,3b,3c,4,6.';

-- =====================================================================================
-- WRITE PATH 3 — cash-out. INVARIANT 5 IS CHECKED HERE AND ONLY HERE.
-- =====================================================================================
create or replace function leadproof.record_cashout_request(
  p_tenant_id uuid,
  p_marketplace_account_id uuid,
  p_requested_at timestamptz,
  p_deadline_at timestamptz,
  p_amount_minor bigint,
  p_currency char(3),
  p_destination_fingerprint text
)
returns jsonb
language plpgsql
security definer
set search_path = leadproof, pg_temp
as $$
declare
  v_tenant      uuid;
  v_request_id  uuid;
  v_outstanding bigint;
  v_available   bigint;
  v_take        bigint;
  v_allocs      jsonb := '[]'::jsonb;
  r             record;
begin
  v_tenant := leadproof.authorize_tenant(p_tenant_id);

  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'AMOUNT_MUST_BE_POSITIVE' using errcode = '22023';
  end if;
  v_outstanding := p_amount_minor;

  perform 1 from leadproof.marketplace_account
   where id = p_marketplace_account_id and tenant_id = v_tenant;
  if not found then
    raise exception 'ACCOUNT_NOT_FOUND' using errcode = '42501';
  end if;

  -- Lock every candidate recovery transaction so a concurrent cash-out cannot double-spend
  -- the same cashable balance.
  perform 1
     from leadproof.financial_transaction t
    where t.tenant_id = v_tenant
      and t.marketplace_account_id = p_marketplace_account_id
      and t.transaction_kind in ('REFUND_CREDIT', 'COURTESY_CREDIT')
      for update;

  insert into leadproof.cashout_request
    (tenant_id, marketplace_account_id, requested_at, deadline_at,
     requested_amount_minor, currency, destination_fingerprint)
  values
    (v_tenant, p_marketplace_account_id, p_requested_at, p_deadline_at,
     p_amount_minor, p_currency, p_destination_fingerprint)
  returning id into v_request_id;

  for r in
    select t.id,
           t.currency,
           leadproof.transaction_cashable_minor(t.id) as cashable,
           coalesce((
             select sum(ca.amount_minor)
               from leadproof.cashout_allocation ca
              where ca.recovery_transaction_id = t.id
           ), 0) as already_cashed
      from leadproof.financial_transaction t
     where t.tenant_id = v_tenant
       and t.marketplace_account_id = p_marketplace_account_id
       and t.transaction_kind in ('REFUND_CREDIT', 'COURTESY_CREDIT')
       and t.currency = p_currency
     order by t.occurred_at asc, t.id asc
  loop
    exit when v_outstanding <= 0;

    v_available := r.cashable - r.already_cashed;
    if v_available <= 0 then
      continue;
    end if;

    v_take := least(v_available, v_outstanding);

    insert into leadproof.cashout_allocation
      (tenant_id, cashout_request_id, recovery_transaction_id, amount_minor, currency)
    values
      (v_tenant, v_request_id, r.id, v_take, p_currency);

    v_allocs := v_allocs || jsonb_build_object(
      'recovery_transaction_id', r.id,
      'amount_minor', v_take
    );

    v_outstanding := v_outstanding - v_take;
  end loop;

  -- INVARIANT 5: Σ cashout_allocation per recovery transaction ≤ its unreversed
  -- cashable_minor. Checked ONLY here, at cash-out request time.
  if v_outstanding > 0 then
    raise exception 'INVARIANT_5_CASHOUT_EXCEEDS_CASHABLE: short by % minor units',
      v_outstanding using errcode = '23514';
  end if;

  return jsonb_build_object(
    'simulated', true,
    'cashout_request_id', v_request_id,
    'requested_amount_minor', p_amount_minor,
    'currency', p_currency,
    'allocations', v_allocs
  );
end;
$$;

-- =====================================================================================
-- WRITE PATH 4 — reversal. ALWAYS INSERTABLE.
-- Refusing a real-world reversal to protect an invariant would be the wrong model. If the
-- reversal drives cashable below what was already cashed out, we record a
-- task.task_type = RECOVERY_OVER_ALLOCATED and force MANUAL_REVIEW instead of raising.
-- =====================================================================================
create or replace function leadproof.record_reversal(
  p_tenant_id uuid,
  p_reverses_transaction_id uuid,
  p_external_transaction_id text,
  p_occurred_at timestamptz,
  p_amount_minor bigint,
  p_currency char(3),
  p_artifact_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = leadproof, pg_temp
as $$
declare
  v_tenant     uuid;
  v_orig       leadproof.financial_transaction%rowtype;
  v_rev_id     uuid;
  v_cashed     bigint;
  v_cashable   bigint;
  v_case_id    uuid;
  v_task_id    uuid;
  v_over       boolean := false;
begin
  v_tenant := leadproof.authorize_tenant(p_tenant_id);

  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'AMOUNT_MUST_BE_POSITIVE' using errcode = '22023';
  end if;

  select * into v_orig
    from leadproof.financial_transaction
   where id = p_reverses_transaction_id and tenant_id = v_tenant
     for update;
  if not found then
    raise exception 'TRANSACTION_NOT_FOUND' using errcode = '42501';
  end if;

  if p_currency <> v_orig.currency then
    raise exception 'INVARIANT_6_CURRENCY_MISMATCH_REVERSAL: % vs %',
      p_currency, v_orig.currency using errcode = '23514';
  end if;

  -- The reversal itself is never refused.
  insert into leadproof.financial_transaction
    (tenant_id, marketplace_account_id, external_transaction_id, transaction_kind, direction,
     occurred_at, amount_minor, currency, artifact_id, reverses_transaction_id)
  values
    (v_tenant, v_orig.marketplace_account_id, p_external_transaction_id, 'REVERSAL',
     case when v_orig.direction = 'CREDIT' then 'DEBIT'::leadproof.transaction_direction
          else 'CREDIT'::leadproof.transaction_direction end,
     p_occurred_at, p_amount_minor, p_currency, p_artifact_id, v_orig.id)
  returning id into v_rev_id;

  -- Did it drive cashable below what was already cashed out?
  select coalesce(sum(ca.amount_minor), 0) into v_cashed
    from leadproof.cashout_allocation ca
   where ca.recovery_transaction_id = v_orig.id;

  v_cashable := leadproof.transaction_cashable_minor(v_orig.id);

  if v_cashed > v_cashable then
    select cc.id into v_case_id
      from leadproof.recovery_allocation ra
      join leadproof.claim_case cc
        on cc.lead_fee_id = ra.lead_fee_id and cc.tenant_id = ra.tenant_id
     where ra.financial_transaction_id = v_orig.id
     order by cc.opened_at asc
     limit 1;

    insert into leadproof.task
      (tenant_id, claim_case_id, task_type, note_code, due_at, status)
    values
      (v_tenant, v_case_id, 'RECOVERY_OVER_ALLOCATED', 'RECOVERY_OVER_ALLOCATED',
       p_occurred_at, 'OPEN')
    returning id into v_task_id;

    v_over := true;
  end if;

  return jsonb_build_object(
    'simulated', true,
    'reversal_transaction_id', v_rev_id,
    'reverses_transaction_id', v_orig.id,
    'cashable_minor_after', v_cashable,
    'already_cashed_out_minor', v_cashed,
    'recovery_over_allocated', v_over,
    'task_id', v_task_id
  );
end;
$$;

comment on function leadproof.record_reversal(uuid, uuid, text, timestamptz, bigint, char, uuid) is
  'CONTRACT.md §5 P0-4: a reversal is ALWAYS insertable. Over-allocation becomes a RECOVERY_OVER_ALLOCATED task, never a rejected reversal.';

-- =====================================================================================
-- WRITE PATH 5 — fund a whole fee in ONE transaction.
-- Invariant 4 is an equality checked at commit, so funding must arrive as a complete set.
-- Over PostgREST each RPC call is its own transaction, which makes this the practical entry
-- point; record_fee_funding stays available for server-side multi-statement transactions.
-- =====================================================================================
create or replace function leadproof.record_fee_funding_set(
  p_tenant_id uuid,
  p_lead_fee_id uuid,
  p_entries jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = leadproof, pg_temp
as $$
declare
  v_tenant uuid;
  v_ids    jsonb := '[]'::jsonb;
  v_id     uuid;
  e        jsonb;
begin
  v_tenant := leadproof.authorize_tenant(p_tenant_id);

  if p_entries is null or jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) = 0 then
    raise exception 'FUNDING_ENTRIES_REQUIRED' using errcode = '22023';
  end if;

  for e in select value from jsonb_array_elements(p_entries)
  loop
    v_id := leadproof.record_fee_funding(
      v_tenant,
      p_lead_fee_id,
      (e ->> 'financial_transaction_id')::uuid,
      (e ->> 'funding_kind')::leadproof.funding_kind,
      (e ->> 'amount_minor')::bigint,
      (e ->> 'currency')::char(3),
      nullif(e ->> 'created_at', '')::timestamptz
    );
    v_ids := v_ids || to_jsonb(v_id);
  end loop;

  perform leadproof.assert_allocation_invariants(p_lead_fee_id, null);

  return jsonb_build_object(
    'simulated', true,
    'lead_fee_id', p_lead_fee_id,
    'fee_funding_allocation_ids', v_ids
  );
end;
$$;
