-- Cancellation refunds, dual-control refund/reversal outcomes and 48-hour
-- auto-release queue (EP-04-033; D-04-06, D-04-10 decided 2026-12-24).
--
-- Additive only:
--   * finance.split_refunds records every pre-dispatch cancellation refund and
--     every dual-control held refund / released reversal once per settlement,
--     with its linked ledger entries and approving request. No ledger or
--     escrow table is rewritten beyond the existing state/status transitions.
--   * auto-release lease/retry/backoff columns on finance.split_settlements
--     plus worker-only claim/finish functions so a persistently failing row
--     backs off and cannot starve an eligible row before the batch limit.
--   * admin.request_split_refund / admin.decide_split_refund reuse the existing
--     approval spine (self-decision refused; second operator approves/rejects).
--   * security-definer release context lookups keep the worker role off the
--     market/errands tables while still locking the activity row during the
--     scheduled release.
--
-- destructive-approved: the truncate guards below only create triggers that
-- reject TRUNCATE on finance.split_refunds; no row, table or column is destroyed.
set local lock_timeout = '5s';

-- --- Finance: split settlement refund/reversal and auto-release state --------

alter table finance.split_settlements
  drop constraint split_settlements_status_check,
  drop constraint split_settlements_release_trigger_check,
  drop constraint split_settlements_check3,
  add column auto_release_lease_owner text,
  add column auto_release_lease_until timestamptz,
  add column auto_release_attempts integer not null default 0,
  add column auto_release_next_attempt_at timestamptz,
  add column auto_release_last_attempt_at timestamptz,
  add column auto_release_last_reason text;

alter table finance.split_settlements
  add constraint split_settlements_status_check check (
    status in ('funded', 'released', 'refunded', 'partially_refunded')
  ),
  add constraint split_settlements_release_trigger_check check (
    release_trigger is null
    or release_trigger in ('CONFIRMED', 'AUTO_RELEASE_DUE', 'DUAL_CONTROL_OUTCOME')
  ),
  add constraint split_settlements_check3 check (
    (
      status = 'released'
      and release_entry_id is not null
      and released_at is not null
      and release_trigger is not null
      and rider_account_id is not null
      and release_entry_id <> funding_entry_id
    )
    or (
      status = 'funded'
      and release_entry_id is null
      and released_at is null
      and release_trigger is null
    )
    or status in ('refunded', 'partially_refunded')
  ),
  add constraint split_settlements_auto_release_check check (
    auto_release_attempts >= 0
    and (
      (auto_release_lease_owner is null and auto_release_lease_until is null)
      or (
        auto_release_lease_owner is not null
        and auto_release_lease_until is not null
        and length(btrim(auto_release_lease_owner)) between 1 and 120
      )
    )
    and (
      auto_release_last_reason is null
      or (
        length(btrim(auto_release_last_reason)) between 1 and 64
        and auto_release_last_reason ~ '^[A-Z][A-Z0-9_]*$'
      )
    )
  );

comment on column finance.split_settlements.auto_release_lease_owner is
  'Worker holding the current auto-release claim; null when no live lease exists.';
comment on column finance.split_settlements.auto_release_lease_until is
  'Lease expiry for auto-release; an expired lease is reclaimable by another worker.';
comment on column finance.split_settlements.auto_release_attempts is
  'Auto-release claim attempts so far; drives persisted exponential backoff.';
comment on column finance.split_settlements.auto_release_next_attempt_at is
  'Earliest time a failed auto-release row may be claimed again.';
comment on column finance.split_settlements.auto_release_last_attempt_at is
  'When the last auto-release claim was taken.';
comment on column finance.split_settlements.auto_release_last_reason is
  'Last safe denial/release reason code for an auto-release attempt; never contains personal data.';

create or replace function private.validate_split_settlement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'funded' then
      raise exception 'split_settlement_initial_status_invalid' using errcode = '23514';
    end if;
    new.funded_at := now();
    return new;
  end if;

  if new.id <> old.id
     or new.activity_id <> old.activity_id
     or new.activity_ref <> old.activity_ref
     or new.currency <> old.currency
     or new.buyer_account_id <> old.buyer_account_id
     or new.seller_account_id is distinct from old.seller_account_id
     or new.item_subtotal <> old.item_subtotal
     or new.delivery_fee <> old.delivery_fee
     or new.buyer_payment <> old.buyer_payment
     or new.funding_entry_id <> old.funding_entry_id
     or new.funded_at <> old.funded_at then
    raise exception 'split_settlement_funding_immutable' using errcode = '23514';
  end if;

  if new.status is not distinct from old.status then
    if old.status = 'funded' then
      if new.release_entry_id is distinct from old.release_entry_id
         or new.release_trigger is distinct from old.release_trigger
         or new.rider_account_id is distinct from old.rider_account_id
         or new.seller_commission_bps is distinct from old.seller_commission_bps
         or new.rider_share_bps is distinct from old.rider_share_bps
         or new.seller_commission is distinct from old.seller_commission
         or new.seller_payout is distinct from old.seller_payout
         or new.rider_payout is distinct from old.rider_payout
         or new.platform_delivery_margin is distinct from old.platform_delivery_margin
         or new.platform_fee is distinct from old.platform_fee
         or new.released_at is distinct from old.released_at then
        raise exception 'split_settlement_immutable' using errcode = '42501';
      end if;
      return new;
    end if;
    if new.release_entry_id is distinct from old.release_entry_id
       or new.release_trigger is distinct from old.release_trigger
       or new.released_at is distinct from old.released_at
       or new.rider_account_id is distinct from old.rider_account_id
       or new.seller_commission_bps is distinct from old.seller_commission_bps
       or new.rider_share_bps is distinct from old.rider_share_bps
       or new.seller_commission is distinct from old.seller_commission
       or new.seller_payout is distinct from old.seller_payout
       or new.rider_payout is distinct from old.rider_payout
       or new.platform_delivery_margin is distinct from old.platform_delivery_margin
       or new.platform_fee is distinct from old.platform_fee then
      raise exception 'split_settlement_immutable' using errcode = '42501';
    end if;
    return new;
  end if;

  if old.status = 'funded' and new.status = 'released' then
    if old.rider_account_id is not null
       and new.rider_account_id is distinct from old.rider_account_id then
      raise exception 'split_settlement_rider_immutable' using errcode = '23514';
    end if;
    new.released_at := coalesce(new.released_at, now());
    return new;
  end if;

  if old.status = 'funded' and new.status in ('refunded', 'partially_refunded') then
    if old.rider_account_id is not null
       and new.rider_account_id is distinct from old.rider_account_id then
      raise exception 'split_settlement_rider_immutable' using errcode = '23514';
    end if;
    if new.status = 'refunded' then
      if new.release_entry_id is not null
         or new.release_trigger is not null
         or new.released_at is not null
         or new.seller_commission_bps is not null
         or new.rider_share_bps is not null
         or new.seller_commission is not null
         or new.seller_payout is not null
         or new.rider_payout is not null
         or new.platform_delivery_margin is not null
         or new.platform_fee is not null then
        raise exception 'split_settlement_refund_shape_invalid' using errcode = '23514';
      end if;
    elsif new.release_entry_id is not null then
      if new.release_entry_id = old.funding_entry_id then
        raise exception 'split_settlement_release_entry_invalid' using errcode = '23514';
      end if;
      if new.release_trigger is null then
        raise exception 'split_settlement_release_trigger_required' using errcode = '23514';
      end if;
      new.released_at := coalesce(new.released_at, now());
    else
      if new.release_trigger is not null or new.released_at is not null then
        raise exception 'split_settlement_release_shape_invalid' using errcode = '23514';
      end if;
    end if;
    return new;
  end if;

  if old.status = 'released' and new.status in ('refunded', 'partially_refunded') then
    if new.release_entry_id is distinct from old.release_entry_id
       or new.release_trigger is distinct from old.release_trigger
       or new.released_at is distinct from old.released_at
       or new.rider_account_id is distinct from old.rider_account_id
       or new.seller_commission_bps is distinct from old.seller_commission_bps
       or new.rider_share_bps is distinct from old.rider_share_bps
       or new.seller_commission is distinct from old.seller_commission
       or new.seller_payout is distinct from old.seller_payout
       or new.rider_payout is distinct from old.rider_payout
       or new.platform_delivery_margin is distinct from old.platform_delivery_margin
       or new.platform_fee is distinct from old.platform_fee then
      raise exception 'split_settlement_release_fields_immutable' using errcode = '23514';
    end if;
    return new;
  end if;

  raise exception 'split_settlement_transition_invalid' using errcode = '23514';
end;
$$;

comment on function private.validate_split_settlement() is
  'Split settlement funding terms are immutable; funded->released, funded->refunded/partially_refunded and released->refunded/partially_refunded are the only transitions. Auto-release queue columns remain mutable while funded; released/refunded rows are immutable.';

-- --- Finance: refund/reversal records ----------------------------------------

create table finance.split_refunds (
  id uuid primary key default platform.uuidv7(),
  settlement_id uuid not null references finance.split_settlements (id) on delete restrict,
  activity_id text not null check (activity_id in ('market.buy', 'errands.request')),
  activity_ref uuid not null,
  currency text not null default 'NGN' check (currency = 'NGN'),
  source text not null check (source in ('PRE_DISPATCH_CANCELLATION', 'DUAL_CONTROL')),
  split_state text not null check (split_state in ('held', 'released')),
  outcome text not null check (outcome in ('FULL_REFUND', 'PARTIAL_REFUND', 'FULL_REVERSAL')),
  buyer_refund numeric(20, 4) not null check (buyer_refund > 0),
  seller_payout numeric(20, 4) not null default 0 check (seller_payout >= 0),
  rider_payout numeric(20, 4) not null default 0 check (rider_payout >= 0),
  platform_fee numeric(20, 4) not null default 0 check (platform_fee >= 0),
  seller_reversal numeric(20, 4) not null default 0 check (seller_reversal >= 0),
  rider_reversal numeric(20, 4) not null default 0 check (rider_reversal >= 0),
  platform_reversal numeric(20, 4) not null default 0 check (platform_reversal >= 0),
  refund_entry_id uuid not null unique
    references finance.journal_entries (id) on delete restrict,
  release_entry_id uuid unique
    references finance.journal_entries (id) on delete restrict,
  reversal_entry_id uuid unique
    references finance.journal_entries (id) on delete restrict,
  approval_request_id uuid references admin.approval_requests (id) on delete restrict,
  reason text not null check (length(btrim(reason)) between 5 and 1000),
  created_by_user_id uuid references identity.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (settlement_id),
  constraint split_refunds_shape_check check (
    (
      source = 'PRE_DISPATCH_CANCELLATION'
      and outcome = 'FULL_REFUND'
      and split_state = 'held'
      and approval_request_id is null
      and seller_payout = 0
      and rider_payout = 0
      and platform_fee = 0
      and seller_reversal = 0
      and rider_reversal = 0
      and platform_reversal = 0
      and release_entry_id is null
      and reversal_entry_id is null
    )
    or (
      source = 'DUAL_CONTROL'
      and approval_request_id is not null
      and (
        (
          split_state = 'held'
          and outcome in ('FULL_REFUND', 'PARTIAL_REFUND')
          and seller_reversal = 0
          and rider_reversal = 0
          and platform_reversal = 0
          and reversal_entry_id is null
          and (
            (
              outcome = 'FULL_REFUND'
              and seller_payout = 0
              and rider_payout = 0
              and platform_fee = 0
              and release_entry_id is null
            )
            or (
              outcome = 'PARTIAL_REFUND'
              and release_entry_id is not null
              and (seller_payout + rider_payout + platform_fee) > 0
            )
          )
        )
        or (
          split_state = 'released'
          and outcome = 'FULL_REVERSAL'
          and seller_payout = 0
          and rider_payout = 0
          and platform_fee = 0
          and release_entry_id is null
          and reversal_entry_id is not null
          and buyer_refund = seller_reversal + rider_reversal + platform_reversal
        )
      )
    )
  )
);

comment on table finance.split_refunds is
  'One immutable refund/reversal record per split settlement: pre-dispatch cancellation full refund or dual-control held refund/released reversal with linked ledger entries and approval request. Amounts are NGN numeric(20,4); no mutable balance.';
comment on column finance.split_refunds.refund_entry_id is
  'Append-only escrow_refund journal entry crediting escrow and debiting the buyer wallet.';
comment on column finance.split_refunds.release_entry_id is
  'Payout escrow_release entry for a dual-control partial held outcome; null for refunds and reversals.';
comment on column finance.split_refunds.reversal_entry_id is
  'Append-only reversal journal entry exactly inverting a released split release entry; null for held outcomes.';

create index split_refunds_activity_idx
  on finance.split_refunds (activity_id, activity_ref, created_at desc);
create index split_refunds_approval_idx
  on finance.split_refunds (approval_request_id)
  where approval_request_id is not null;

create trigger split_refunds_no_update
before update on finance.split_refunds
for each row execute function private.reject_ledger_mutation();
create trigger split_refunds_no_delete
before delete on finance.split_refunds
for each row execute function private.reject_ledger_mutation();
create trigger split_refunds_no_truncate
before truncate on finance.split_refunds
for each statement execute function private.reject_ledger_truncate();

alter table finance.split_refunds enable row level security;
alter table finance.split_refunds force row level security;

revoke all on finance.split_refunds from public;

create policy split_refunds_select on finance.split_refunds
  for select to hivorr_api
  using (
    platform.current_account_id() is not null
    and exists (
      select 1
        from finance.split_settlements ss
       where ss.id = finance.split_refunds.settlement_id
         and (
           ss.buyer_account_id = platform.current_account_id()
           or ss.seller_account_id = platform.current_account_id()
           or ss.rider_account_id = platform.current_account_id()
         )
    )
  );
create policy split_refunds_insert on finance.split_refunds
  for insert to hivorr_api
  with check (
    platform.current_account_id() is not null
    and exists (
      select 1
        from finance.split_settlements ss
       where ss.id = finance.split_refunds.settlement_id
         and ss.activity_id = finance.split_refunds.activity_id
         and ss.activity_ref = finance.split_refunds.activity_ref
         and ss.currency = finance.split_refunds.currency
         and (
           ss.buyer_account_id = platform.current_account_id()
           or ss.seller_account_id = platform.current_account_id()
           or ss.rider_account_id = platform.current_account_id()
         )
    )
  );
create policy split_refunds_definer_select on finance.split_refunds
  for select to hivorr_migrator, postgres using (true);
create policy split_refunds_definer_insert on finance.split_refunds
  for insert to hivorr_migrator, postgres with check (true);
create policy split_refunds_definer_update on finance.split_refunds
  for update to hivorr_migrator, postgres using (true) with check (true);

grant select on finance.split_refunds to hivorr_api;
grant insert (
  settlement_id,
  activity_id,
  activity_ref,
  currency,
  source,
  split_state,
  outcome,
  buyer_refund,
  seller_payout,
  rider_payout,
  platform_fee,
  seller_reversal,
  rider_reversal,
  platform_reversal,
  refund_entry_id,
  release_entry_id,
  reversal_entry_id,
  approval_request_id,
  reason,
  created_by_user_id
) on finance.split_refunds to hivorr_api;

-- --- Finance: least-privilege worker surface for auto-release ----------------

create policy split_settlements_worker_select on finance.split_settlements
  for select to hivorr_worker
  using (buyer_account_id = platform.current_account_id());
create policy split_settlements_worker_update on finance.split_settlements
  for update to hivorr_worker
  using (buyer_account_id = platform.current_account_id())
  with check (buyer_account_id = platform.current_account_id());

grant select on finance.split_settlements to hivorr_worker;
grant update (
  status,
  rider_account_id,
  release_entry_id,
  release_trigger,
  seller_commission_bps,
  rider_share_bps,
  seller_commission,
  seller_payout,
  rider_payout,
  platform_delivery_margin,
  platform_fee,
  released_at
) on finance.split_settlements to hivorr_worker;

grant select on market.delivery_fee_configurations, market.seller_commission_configurations
  to hivorr_worker;
grant execute on function identity.public_active_account_ids(uuid[]) to hivorr_worker;
grant execute on function profile.public_logistics_eligibility(uuid[]) to hivorr_worker;
grant execute on function finance.public_verified_payout_account_ids(uuid[]) to hivorr_worker;
grant execute on function finance.split_settlement_summary(text, uuid[]) to hivorr_worker;

-- --- Market/errands: narrow locked release context lookups -------------------

create function market.order_release_context(
  p_order_id uuid,
  p_buyer_account_id uuid
)
returns table (
  id uuid,
  buyer_account_id uuid,
  seller_account_id uuid,
  store_id uuid,
  rider_account_id uuid,
  status text,
  item_subtotal numeric(20, 4),
  delivery_fee numeric(20, 4),
  buyer_payment numeric(20, 4),
  currency text,
  invoice_reference text,
  placed_at timestamptz,
  paid_at timestamptz,
  accepted_at timestamptz,
  dispatched_at timestamptz,
  delivered_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if platform.current_account_id() is null
     or platform.current_account_id() is distinct from p_buyer_account_id then
    raise exception 'order_release_context_forbidden' using errcode = '42501';
  end if;
  return query
    select o.id,
           o.buyer_account_id,
           o.seller_account_id,
           o.store_id,
           o.rider_account_id,
           o.status,
           o.item_subtotal,
           o.delivery_fee,
           o.buyer_payment,
           o.currency,
           o.invoice_reference,
           o.placed_at,
           o.paid_at,
           o.accepted_at,
           o.dispatched_at,
           o.delivered_at,
           o.completed_at,
           o.cancelled_at,
           o.created_at,
           o.updated_at
      from market.orders o
     where o.id = p_order_id
       and o.buyer_account_id = p_buyer_account_id
     for update;
end;
$$;

comment on function market.order_release_context(uuid, uuid) is
  'Buyer-scoped locked order row for the scheduled auto-release path; does not expose delivery_address and cannot read or lock another buyer''s order.';

revoke all on function market.order_release_context(uuid, uuid) from public;
grant execute on function market.order_release_context(uuid, uuid)
  to hivorr_api, hivorr_worker;

create function errands.errand_release_context(
  p_errand_id uuid,
  p_requester_account_id uuid
)
returns table (
  id uuid,
  requester_account_id uuid,
  assigned_provider_account_id uuid,
  title text,
  pickup_area text,
  dropoff_area text,
  weight_kg numeric(10, 3),
  distance_km numeric(10, 3),
  quoted_fee_amount numeric(20, 4),
  quoted_rider_payout numeric(20, 4),
  currency text,
  status text,
  refund_route text,
  submitted_at timestamptz,
  delivered_at timestamptz,
  confirmed_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if platform.current_account_id() is null
     or platform.current_account_id() is distinct from p_requester_account_id then
    raise exception 'errand_release_context_forbidden' using errcode = '42501';
  end if;
  return query
    select r.id,
           r.requester_account_id,
           r.assigned_provider_account_id,
           r.title,
           r.pickup_area,
           r.dropoff_area,
           r.weight_kg,
           r.distance_km,
           r.quoted_fee_amount,
           r.quoted_rider_payout,
           r.currency,
           r.status,
           r.refund_route,
           r.submitted_at,
           r.delivered_at,
           r.confirmed_at,
           r.completed_at,
           r.cancelled_at,
           r.created_at,
           r.updated_at
      from errands.errand_requests r
     where r.id = p_errand_id
       and r.requester_account_id = p_requester_account_id
     for update;
end;
$$;

comment on function errands.errand_release_context(uuid, uuid) is
  'Requester-scoped locked errand row for the scheduled auto-release path; does not expose addresses/descriptions and cannot read or lock another requester''s errand.';

revoke all on function errands.errand_release_context(uuid, uuid) from public;
grant execute on function errands.errand_release_context(uuid, uuid)
  to hivorr_api, hivorr_worker;

-- --- Finance: reversal target lookup -----------------------------------------

create function finance.split_release_reversal_target(p_settlement_id uuid)
returns table (
  currency text,
  ledger_account_id uuid,
  direction text,
  amount numeric(20, 4),
  activity_id text
)
language sql
stable
security definer
set search_path = ''
as $$
  select je.currency,
         p.ledger_account_id,
         p.direction,
         p.amount,
         p.activity_id
    from finance.split_settlements ss
    join finance.journal_entries je on je.id = ss.release_entry_id
    join finance.postings p on p.entry_id = je.id
   where ss.id = p_settlement_id
     and platform.current_account_id() is not null
     and (
       ss.buyer_account_id = platform.current_account_id()
       or ss.seller_account_id = platform.current_account_id()
       or ss.rider_account_id = platform.current_account_id()
     )
   order by p.id
$$;

comment on function finance.split_release_reversal_target(uuid) is
  'Participant-only lookup of the recorded release journal postings needed to validate an exact reversal of one split settlement; returns no rows for a non-participant or unreleased settlement.';

revoke all on function finance.split_release_reversal_target(uuid) from public;
grant execute on function finance.split_release_reversal_target(uuid)
  to hivorr_api;

-- --- Admin: dual-control split refund requests and decisions -----------------

create unique index approval_requests_pending_split_refund_idx
  on admin.approval_requests (action_type, target_id)
  where action_type = 'finance.split_refund' and status = 'pending';

create function admin.request_split_refund(
  p_actor_user_id uuid,
  p_settlement_id uuid,
  p_outcome text,
  p_buyer_refund numeric,
  p_seller_payout numeric,
  p_rider_payout numeric,
  p_platform_fee numeric,
  p_reason text
)
returns table (
  id uuid,
  reference text,
  action_type text,
  target_type text,
  target_id text,
  status text,
  reason text,
  requester_user_id uuid,
  requester_name text,
  requester_email text,
  created_at timestamptz,
  decided_at timestamptz,
  settlement_id uuid,
  activity_id text,
  activity_ref uuid,
  currency text,
  outcome text,
  split_state text,
  buyer_refund numeric(20, 4),
  seller_payout numeric(20, 4),
  rider_payout numeric(20, 4),
  platform_fee numeric(20, 4),
  seller_reversal numeric(20, 4),
  rider_reversal numeric(20, 4),
  platform_reversal numeric(20, 4),
  settlement_status text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request_id uuid := platform.uuidv7();
  v_reference text := 'APR-' || upper(substr(replace(platform.uuidv7()::text, '-', ''), 24, 9));
  v_reason text := btrim(coalesce(p_reason, ''));
  v_settlement finance.split_settlements%rowtype;
  v_split_state text;
  v_outcome text := p_outcome;
  v_buyer_refund numeric(20, 4);
  v_seller_payout numeric(20, 4) := 0;
  v_rider_payout numeric(20, 4) := 0;
  v_platform_fee numeric(20, 4) := 0;
  v_seller_reversal numeric(20, 4) := 0;
  v_rider_reversal numeric(20, 4) := 0;
  v_platform_reversal numeric(20, 4) := 0;
  v_rider_account_id uuid;
begin
  if platform.current_user_id() is null
     or platform.current_user_id() is distinct from p_actor_user_id then
    raise exception 'split_refund_context_forbidden' using errcode = '42501';
  end if;
  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.dispute.resolve') then
    raise exception 'split_refund_forbidden' using errcode = '42501';
  end if;
  if length(v_reason) < 5 or length(v_reason) > 1000 then
    raise exception 'split_refund_reason_required' using errcode = '22023';
  end if;
  if v_outcome is null or v_outcome not in ('FULL_REFUND', 'PARTIAL_REFUND', 'FULL_REVERSAL') then
    raise exception 'split_refund_outcome_invalid' using errcode = '22023';
  end if;

  select ss.* into v_settlement
    from finance.split_settlements ss
   where ss.id = p_settlement_id
   for update;
  if v_settlement.id is null then
    raise exception 'split_settlement_not_found' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from finance.split_refunds r where r.settlement_id = p_settlement_id
  ) then
    raise exception 'split_settlement_already_refunded' using errcode = '23514';
  end if;
  if exists (
    select 1 from admin.approval_requests ar
     where ar.action_type = 'finance.split_refund'
       and ar.target_id = p_settlement_id::text
       and ar.status = 'pending'
  ) then
    raise exception 'split_refund_already_pending' using errcode = '23505';
  end if;

  if v_settlement.status = 'funded' then
    v_split_state := 'held';
  elsif v_settlement.status = 'released' then
    v_split_state := 'released';
  else
    raise exception 'split_settlement_not_refundable' using errcode = '23514';
  end if;

  v_rider_account_id := v_settlement.rider_account_id;
  if v_rider_account_id is null then
    if v_settlement.activity_id = 'market.buy' then
      select o.rider_account_id into v_rider_account_id
        from market.orders o
       where o.id = v_settlement.activity_ref;
    elsif v_settlement.activity_id = 'errands.request' then
      select er.assigned_provider_account_id into v_rider_account_id
        from errands.errand_requests er
       where er.id = v_settlement.activity_ref;
    end if;
  end if;

  if v_outcome = 'FULL_REFUND' then
    if v_split_state <> 'held' then
      raise exception 'split_refund_state_mismatch' using errcode = '22023';
    end if;
    v_buyer_refund := v_settlement.buyer_payment;
    if (p_buyer_refund is not null and p_buyer_refund <> v_buyer_refund)
       or (p_seller_payout is not null and p_seller_payout <> 0)
       or (p_rider_payout is not null and p_rider_payout <> 0)
       or (p_platform_fee is not null and p_platform_fee <> 0) then
      raise exception 'split_refund_amount_mismatch' using errcode = '22023';
    end if;
  elsif v_outcome = 'PARTIAL_REFUND' then
    if v_split_state <> 'held' then
      raise exception 'split_refund_state_mismatch' using errcode = '22023';
    end if;
    if p_buyer_refund is null or p_seller_payout is null
       or p_rider_payout is null or p_platform_fee is null then
      raise exception 'split_refund_amounts_required' using errcode = '22023';
    end if;
    if p_buyer_refund <> round(p_buyer_refund, 4)
       or p_seller_payout <> round(p_seller_payout, 4)
       or p_rider_payout <> round(p_rider_payout, 4)
       or p_platform_fee <> round(p_platform_fee, 4) then
      raise exception 'split_refund_amount_invalid' using errcode = '22023';
    end if;
    if p_buyer_refund <= 0
       or p_buyer_refund >= v_settlement.buyer_payment
       or p_seller_payout < 0
       or p_rider_payout < 0
       or p_platform_fee < 0
       or p_buyer_refund + p_seller_payout + p_rider_payout + p_platform_fee
          <> v_settlement.buyer_payment then
      raise exception 'split_refund_amount_invalid' using errcode = '22023';
    end if;
    if v_settlement.activity_id = 'errands.request' and p_seller_payout <> 0 then
      raise exception 'split_refund_seller_invalid' using errcode = '22023';
    end if;
    if p_seller_payout > 0 and v_settlement.seller_account_id is null then
      raise exception 'split_refund_seller_missing' using errcode = '22023';
    end if;
    if p_rider_payout > 0 and v_rider_account_id is null then
      raise exception 'split_refund_rider_missing' using errcode = '22023';
    end if;
    v_buyer_refund := p_buyer_refund;
    v_seller_payout := p_seller_payout;
    v_rider_payout := p_rider_payout;
    v_platform_fee := p_platform_fee;
  else
    if v_split_state <> 'released' then
      raise exception 'split_refund_state_mismatch' using errcode = '22023';
    end if;
    if v_settlement.seller_payout is null
       or v_settlement.rider_payout is null
       or v_settlement.platform_fee is null
       or v_settlement.seller_payout + v_settlement.rider_payout + v_settlement.platform_fee
          <> v_settlement.buyer_payment then
      raise exception 'split_reversal_amounts_invalid' using errcode = '23514';
    end if;
    v_buyer_refund := v_settlement.buyer_payment;
    v_seller_reversal := v_settlement.seller_payout;
    v_rider_reversal := v_settlement.rider_payout;
    v_platform_reversal := v_settlement.platform_fee;
    if (p_buyer_refund is not null and p_buyer_refund <> v_buyer_refund)
       or (p_seller_payout is not null and p_seller_payout <> 0)
       or (p_rider_payout is not null and p_rider_payout <> 0)
       or (p_platform_fee is not null and p_platform_fee <> 0) then
      raise exception 'split_reversal_amount_mismatch' using errcode = '22023';
    end if;
  end if;

  insert into admin.approval_requests
    (id, reference, action_type, target_type, target_id, amount, currency,
     risk_level, requester_user_id, reason, payload)
  values
    (v_request_id, v_reference, 'finance.split_refund', 'split_settlement',
     p_settlement_id::text, v_settlement.buyer_payment, v_settlement.currency,
     'high', p_actor_user_id, v_reason,
     jsonb_build_object(
       'outcome', v_outcome,
       'splitState', v_split_state,
       'buyerRefund', v_buyer_refund,
       'sellerPayout', v_seller_payout,
       'riderPayout', v_rider_payout,
       'platformFee', v_platform_fee,
       'sellerReversal', v_seller_reversal,
       'riderReversal', v_rider_reversal,
       'platformReversal', v_platform_reversal,
       'settlementId', p_settlement_id,
       'activityId', v_settlement.activity_id,
       'activityRef', v_settlement.activity_ref,
       'buyerAccountId', v_settlement.buyer_account_id,
       'sellerAccountId', v_settlement.seller_account_id,
       'riderAccountId', v_rider_account_id,
       'currency', v_settlement.currency
     ));

  insert into admin.approval_steps (request_id, stage, required_permission, status)
  values (v_request_id, 1, 'admin.approval.decide', 'pending');

  return query
    select ar.id, ar.reference, ar.action_type, ar.target_type, ar.target_id,
           ar.status, ar.reason, ar.requester_user_id, u.display_name, u.email,
           ar.created_at, ar.decided_at,
           p_settlement_id, v_settlement.activity_id, v_settlement.activity_ref,
           v_settlement.currency, v_outcome, v_split_state,
           v_buyer_refund, v_seller_payout, v_rider_payout, v_platform_fee,
           v_seller_reversal, v_rider_reversal, v_platform_reversal,
           v_settlement.status
      from admin.approval_requests ar
      join identity.users u on u.id = ar.requester_user_id
     where ar.id = v_request_id;
end;
$$;

comment on function admin.request_split_refund(uuid, uuid, text, numeric, numeric, numeric, numeric, text) is
  'Requests a dual-control split refund/reversal on the existing approval spine; full refund/reversal amounts are server-derived, partial amounts are conservation-checked, and a second administrator must decide.';

revoke all on function admin.request_split_refund(uuid, uuid, text, numeric, numeric, numeric, numeric, text) from public;
grant execute on function admin.request_split_refund(uuid, uuid, text, numeric, numeric, numeric, numeric, text)
  to hivorr_api;

create function admin.decide_split_refund(
  p_actor_user_id uuid,
  p_request_id uuid,
  p_decision text,
  p_reason text
)
returns table (
  request_id uuid,
  request_reference text,
  request_status text,
  decision text,
  settlement_id uuid,
  activity_id text,
  activity_ref uuid,
  currency text,
  split_state text,
  outcome text,
  buyer_refund numeric(20, 4),
  seller_payout numeric(20, 4),
  rider_payout numeric(20, 4),
  platform_fee numeric(20, 4),
  seller_reversal numeric(20, 4),
  rider_reversal numeric(20, 4),
  platform_reversal numeric(20, 4),
  buyer_account_id uuid,
  seller_account_id uuid,
  rider_account_id uuid,
  settlement_status text,
  requested_by_user_id uuid,
  request_reason text,
  decided_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request admin.approval_requests%rowtype;
  v_step_id uuid;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_settlement finance.split_settlements%rowtype;
  v_split_state text;
  v_outcome text;
  v_buyer_refund numeric(20, 4);
  v_seller_payout numeric(20, 4);
  v_rider_payout numeric(20, 4);
  v_platform_fee numeric(20, 4);
  v_seller_reversal numeric(20, 4);
  v_rider_reversal numeric(20, 4);
  v_platform_reversal numeric(20, 4);
  v_request_status text;
  v_decided_at timestamptz;
begin
  if platform.current_user_id() is null
     or platform.current_user_id() is distinct from p_actor_user_id then
    raise exception 'split_refund_context_forbidden' using errcode = '42501';
  end if;
  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.approval.decide')
     or not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.case.approve') then
    raise exception 'split_refund_decide_forbidden' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('approve', 'reject') then
    raise exception 'split_refund_decision_invalid' using errcode = '22023';
  end if;
  if length(v_reason) < 5 or length(v_reason) > 1000 then
    raise exception 'split_refund_decision_reason_required' using errcode = '22023';
  end if;

  select ar.* into v_request
    from admin.approval_requests ar
   where ar.id = p_request_id
     and ar.action_type = 'finance.split_refund'
   for update;
  if v_request.id is null then
    raise exception 'split_refund_request_not_found' using errcode = 'P0002';
  end if;
  if v_request.status <> 'pending' then
    raise exception 'split_refund_already_decided' using errcode = '23514';
  end if;
  if v_request.requester_user_id = p_actor_user_id then
    raise exception 'approval_self_decision_forbidden' using errcode = '42501';
  end if;

  select s.id into v_step_id
    from admin.approval_steps s
   where s.request_id = p_request_id
     and s.status = 'pending'
   order by s.stage
   limit 1;
  if v_step_id is null then
    raise exception 'approval_step_missing' using errcode = 'P0002';
  end if;

  insert into admin.approval_decisions
    (request_id, step_id, decision, decided_by, reason)
  values (p_request_id, v_step_id, p_decision, p_actor_user_id, v_reason);

  select ss.* into v_settlement
    from finance.split_settlements ss
   where ss.id = v_request.target_id::uuid;
  if v_settlement.id is null then
    raise exception 'split_settlement_not_found' using errcode = 'P0002';
  end if;

  v_outcome := v_request.payload->>'outcome';
  v_split_state := v_request.payload->>'splitState';
  v_buyer_refund := (v_request.payload->>'buyerRefund')::numeric(20, 4);
  v_seller_payout := (v_request.payload->>'sellerPayout')::numeric(20, 4);
  v_rider_payout := (v_request.payload->>'riderPayout')::numeric(20, 4);
  v_platform_fee := (v_request.payload->>'platformFee')::numeric(20, 4);
  v_seller_reversal := (v_request.payload->>'sellerReversal')::numeric(20, 4);
  v_rider_reversal := (v_request.payload->>'riderReversal')::numeric(20, 4);
  v_platform_reversal := (v_request.payload->>'platformReversal')::numeric(20, 4);
  if v_outcome is null or v_split_state is null
     or v_buyer_refund is null or v_seller_payout is null
     or v_rider_payout is null or v_platform_fee is null
     or v_seller_reversal is null or v_rider_reversal is null
     or v_platform_reversal is null then
    raise exception 'split_refund_request_invalid' using errcode = '22023';
  end if;

  if p_decision = 'reject' then
    update admin.approval_steps s
       set status = 'rejected', decided_by = p_actor_user_id,
           decided_at = now(), reason = v_reason
     where s.id = v_step_id;
    update admin.approval_requests ar
       set status = 'rejected', decided_at = now(), updated_at = now()
     where ar.id = p_request_id;
    v_request_status := 'rejected';
    v_decided_at := now();
  else
    if exists (
      select 1 from finance.split_refunds r where r.settlement_id = v_settlement.id
    ) then
      raise exception 'split_settlement_already_refunded' using errcode = '23514';
    end if;
    if v_split_state <> (
      case
        when v_settlement.status = 'funded' then 'held'
        when v_settlement.status = 'released' then 'released'
        else ''
      end
    ) then
      raise exception 'split_refund_state_changed' using errcode = '23514';
    end if;
    if v_outcome = 'FULL_REVERSAL'
       and (
         v_settlement.seller_payout is distinct from v_seller_reversal
         or v_settlement.rider_payout is distinct from v_rider_reversal
         or v_settlement.platform_fee is distinct from v_platform_reversal
       ) then
      raise exception 'split_reversal_amount_changed' using errcode = '23514';
    end if;
    update admin.approval_steps s
       set status = 'approved', decided_by = p_actor_user_id,
           decided_at = now(), reason = v_reason
     where s.id = v_step_id;
    update admin.approval_requests ar
       set status = 'approved', decided_at = now(), updated_at = now()
     where ar.id = p_request_id;
    v_request_status := 'approved';
    v_decided_at := now();
  end if;

  return query
    select v_request.id, v_request.reference, v_request_status, p_decision,
           v_settlement.id, v_settlement.activity_id, v_settlement.activity_ref,
           v_settlement.currency, v_split_state, v_outcome,
           v_buyer_refund, v_seller_payout, v_rider_payout, v_platform_fee,
           v_seller_reversal, v_rider_reversal, v_platform_reversal,
           v_settlement.buyer_account_id, v_settlement.seller_account_id,
           coalesce(
             v_settlement.rider_account_id,
             (v_request.payload->>'riderAccountId')::uuid
           ), v_settlement.status,
           v_request.requester_user_id, v_request.reason, v_decided_at;
end;
$$;

comment on function admin.decide_split_refund(uuid, uuid, text, text) is
  'Second-operator decision on a split refund/reversal request; approval marks the request approved and the finance service executes the atomic ledger/escrow outcome in the same transaction, while rejection moves no money.';

revoke all on function admin.decide_split_refund(uuid, uuid, text, text) from public;
grant execute on function admin.decide_split_refund(uuid, uuid, text, text)
  to hivorr_api;

-- --- Finance: auto-release lease/retry queue --------------------------------

create function finance.claim_due_auto_releases(
  p_worker_id text,
  p_limit integer,
  p_lease_ms bigint
)
returns table (
  activity_id text,
  activity_ref uuid,
  buyer_account_id uuid,
  delivered_at timestamptz,
  attempt_number integer
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_worker_id text := btrim(coalesce(p_worker_id, ''));
  v_limit integer := greatest(1, least(coalesce(p_limit, 20), 100));
  v_lease_ms bigint := coalesce(p_lease_ms, 60000);
  v_taken integer := 0;
  v_row record;
  v_activity_id text;
  v_activity_ref uuid;
  v_buyer_id uuid;
  v_attempts integer;
begin
  if length(v_worker_id) < 1 or length(v_worker_id) > 120 then
    raise exception 'auto_release_worker_required' using errcode = '22023';
  end if;
  if p_limit is not null and (p_limit < 1 or p_limit > 100) then
    raise exception 'auto_release_limit_invalid' using errcode = '22023';
  end if;
  if p_lease_ms is not null and (p_lease_ms < 1000 or p_lease_ms > 86400000) then
    raise exception 'auto_release_lease_invalid' using errcode = '22023';
  end if;

  for v_row in
    select c.id, c.activity_id, c.activity_ref, c.buyer_account_id, c.delivered_at
      from (
        select ss.id, ss.activity_id, ss.activity_ref, ss.buyer_account_id, mo.delivered_at
          from finance.split_settlements ss
          join market.orders mo
            on mo.id = ss.activity_ref
           and mo.buyer_account_id = ss.buyer_account_id
         where ss.activity_id = 'market.buy'
           and ss.status = 'funded'
           and mo.status = 'DELIVERED'
           and mo.delivered_at is not null
           and mo.delivered_at + interval '48 hours' <= now()
           and not admin.activity_has_open_dispute('market.buy', ss.activity_ref)
           and (ss.auto_release_lease_until is null or ss.auto_release_lease_until <= now())
           and (ss.auto_release_next_attempt_at is null or ss.auto_release_next_attempt_at <= now())
        union all
        select ss.id, ss.activity_id, ss.activity_ref, ss.buyer_account_id, er.delivered_at
          from finance.split_settlements ss
          join errands.errand_requests er
            on er.id = ss.activity_ref
           and er.requester_account_id = ss.buyer_account_id
         where ss.activity_id = 'errands.request'
           and ss.status = 'funded'
           and er.status = 'DELIVERED'
           and er.delivered_at is not null
           and er.delivered_at + interval '48 hours' <= now()
           and not admin.activity_has_open_dispute('errands.request', ss.activity_ref)
           and (ss.auto_release_lease_until is null or ss.auto_release_lease_until <= now())
           and (ss.auto_release_next_attempt_at is null or ss.auto_release_next_attempt_at <= now())
      ) c
     order by c.delivered_at asc, c.id asc
     limit (v_limit * 4)
  loop
    update finance.split_settlements ss
       set auto_release_lease_owner = v_worker_id,
           auto_release_lease_until = now() + make_interval(secs => (v_lease_ms::double precision / 1000.0)),
           auto_release_attempts = ss.auto_release_attempts + 1,
           auto_release_last_attempt_at = now()
     where ss.id = v_row.id
       and ss.status = 'funded'
       and (ss.auto_release_lease_until is null or ss.auto_release_lease_until <= now())
       and (ss.auto_release_next_attempt_at is null or ss.auto_release_next_attempt_at <= now())
    returning ss.activity_id, ss.activity_ref, ss.buyer_account_id, ss.auto_release_attempts
      into v_activity_id, v_activity_ref, v_buyer_id, v_attempts;

    if found then
      activity_id := v_activity_id;
      activity_ref := v_activity_ref;
      buyer_account_id := v_buyer_id;
      delivered_at := v_row.delivered_at;
      attempt_number := v_attempts;
      return next;
      v_taken := v_taken + 1;
      exit when v_taken >= v_limit;
    end if;
  end loop;
  return;
end;
$$;

comment on function finance.claim_due_auto_releases(text, integer, bigint) is
  'Worker-only lease claim for delivered, funded, dispute-free order/errand settlements at or after the 48-hour window; filters backoff/lease state before the batch limit so persistently failing rows cannot starve eligible ones.';

revoke all on function finance.claim_due_auto_releases(text, integer, bigint) from public;
grant execute on function finance.claim_due_auto_releases(text, integer, bigint) to hivorr_worker;

create function finance.finish_auto_release_attempt(
  p_activity_id text,
  p_activity_ref uuid,
  p_worker_id text,
  p_succeeded boolean,
  p_reason text,
  p_retry_base_ms integer
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_worker_id text := btrim(coalesce(p_worker_id, ''));
  v_reason text := btrim(coalesce(p_reason, ''));
  v_retry integer := coalesce(p_retry_base_ms, 30000);
  v_updated uuid;
begin
  if length(v_worker_id) < 1 or length(v_worker_id) > 120 then
    raise exception 'auto_release_worker_required' using errcode = '22023';
  end if;
  if p_succeeded is null then
    raise exception 'auto_release_outcome_required' using errcode = '22023';
  end if;
  if length(v_reason) < 1 or length(v_reason) > 64
     or v_reason !~ '^[A-Z][A-Z0-9_]*$' then
    raise exception 'auto_release_reason_invalid' using errcode = '22023';
  end if;
  if p_retry_base_ms is not null and (p_retry_base_ms < 0 or p_retry_base_ms > 3600000) then
    raise exception 'auto_release_retry_invalid' using errcode = '22023';
  end if;

  update finance.split_settlements ss
     set auto_release_lease_owner = null,
         auto_release_lease_until = null,
         auto_release_last_reason = v_reason,
         auto_release_next_attempt_at = case
           when p_succeeded then null
           else now() + make_interval(
             secs => least(
               3600.0,
               greatest(0.1, v_retry::double precision / 1000.0)
                 * power(2.0, least(greatest(ss.auto_release_attempts - 1, 0), 20)::double precision)
             )
           )
         end
   where ss.activity_id = p_activity_id
     and ss.activity_ref = p_activity_ref
     and ss.auto_release_lease_owner = v_worker_id
   returning ss.id into v_updated;

  return v_updated is not null;
end;
$$;

comment on function finance.finish_auto_release_attempt(text, uuid, text, boolean, text, integer) is
  'Releases the auto-release lease only for its holder; success clears backoff, failure persists exponential backoff capped at one hour with a safe reason code.';

revoke all on function finance.finish_auto_release_attempt(text, uuid, text, boolean, text, integer) from public;
grant execute on function finance.finish_auto_release_attempt(text, uuid, text, boolean, text, integer)
  to hivorr_worker;
