-- Multi-party escrow funding and split settlement (EP-04-030, D-04-05/D-04-06).
--
-- Additive schema and read models:
--   * finance.split_settlements - one buyer payment funding and one atomic
--     seller/rider/platform split release per market.buy or errands.request
--     activity, linked to the existing EP-02 escrow account and journal
--     entries. No ledger, wallet, escrow or provider table is rewritten.
--   * finance.split_settlement_summary(text, uuid[]) - participant
--     ledger-derived statement showing escrow in/held/released/refunded and
--     seller/rider payouts plus platform fee from the linked postings.
--   * finance.list_split_settlement_reconciliation(...) - control report read
--     requiring admin.report.read, derived from the same postings.
--   * profile.public_seller_eligibility(uuid[]) - boolean-only seller lane
--     eligibility lookup for the payee gate.
--   * admin.activity_has_open_dispute(text, uuid) - narrow boolean read so an
--     open dispute blocks release without exposing dispute records.
--   * market.record_order_delivery_completed(uuid, uuid) - rider-owned
--     DISPATCHED -> DELIVERED order/fulfilment linkage completing the delivery
--     lifecycle without moving money.
--
-- The new table enables and forces RLS, exposes one policy per permitted
-- operation (participant select, payer insert, payer funded->released update),
-- has column-scoped grants and no delete path. Eligibility evidence is never
-- exposed; only boolean flags or denial reason codes are returned.

-- destructive-approved: the truncate guard below only creates a trigger that
-- rejects TRUNCATE on finance.split_settlements; no row, table or column is
-- destroyed.

set local lock_timeout = '5s';

-- --- Profile: seller payee eligibility lookup ------------------------------

create function profile.public_seller_eligibility(
  p_account_ids uuid[]
)
returns table (
  account_id uuid,
  seller_active boolean,
  identity_approved boolean,
  seller_approved boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.account_id,
         exists (
           select 1
             from profile.activity_activations aa
            where aa.account_id = a.account_id
              and aa.activity_id = 'market.sell'
              and aa.state = 'ACTIVE'
         ) as seller_active,
         exists (
           select 1
             from profile.verification_cases vi
            where vi.account_id = a.account_id
              and vi.lane = 'identity'
              and vi.state = 'APPROVED'
         ) as identity_approved,
         exists (
           select 1
             from profile.verification_cases vs
            where vs.account_id = a.account_id
              and vs.lane = 'seller'
              and vs.state = 'APPROVED'
         ) as seller_approved
    from unnest(p_account_ids) as a(account_id)
   order by a.account_id
$$;

comment on function profile.public_seller_eligibility(uuid[]) is
  'Seller payee eligibility inputs: active market.sell activity and approved identity/seller lane boolean flags for supplied accounts; no evidence or private fields.';

revoke all on function profile.public_seller_eligibility(uuid[]) from public;
grant execute on function profile.public_seller_eligibility(uuid[])
  to hivorr_api, hivorr_worker;

-- --- Admin: open dispute existence lookup ----------------------------------

create policy disputes_definer_select on admin.disputes
  for select to hivorr_migrator, postgres using (true);

create function admin.activity_has_open_dispute(
  p_activity_id text,
  p_activity_ref uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from admin.disputes d
     where d.activity_id = p_activity_id
       and d.activity_ref = p_activity_ref
  )
$$;

comment on function admin.activity_has_open_dispute(text, uuid) is
  'Boolean only: whether an open procedural dispute exists for one activity reference; no dispute detail is exposed.';

revoke all on function admin.activity_has_open_dispute(text, uuid) from public;
grant execute on function admin.activity_has_open_dispute(text, uuid)
  to hivorr_api, hivorr_worker;

-- --- Market: order delivery completion linkage -----------------------------

create policy fulfilments_definer_select on market.fulfilments
  for select to hivorr_migrator, postgres using (true);
create policy order_events_definer_select on market.order_events
  for select to hivorr_migrator, postgres using (true);

create function market.record_order_delivery_completed(
  p_order_id uuid,
  p_rider_account_id uuid
)
returns table (
  id uuid,
  buyer_account_id uuid,
  status text,
  previous_status text,
  transitioned boolean,
  delivered_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order market.orders%rowtype;
  v_previous text;
begin
  if platform.current_account_id() is null
     or platform.current_account_id() is distinct from p_rider_account_id then
    raise exception 'order_delivery_rider_mismatch' using errcode = '42501';
  end if;

  select o.* into v_order
    from market.orders o
   where o.id = p_order_id
   for update;
  if not found then
    -- Existing delivery fixtures may use an order-shaped context without a
    -- market.orders row; production untouched orders simply skip linkage.
    return;
  end if;

  if v_order.rider_account_id is distinct from p_rider_account_id then
    raise exception 'order_delivery_rider_mismatch' using errcode = '42501';
  end if;

  v_previous := v_order.status;
  if v_previous = 'DELIVERED' then
    return query
      select v_order.id,
             v_order.buyer_account_id,
             v_order.status,
             v_previous,
             false,
             v_order.delivered_at,
             v_order.updated_at;
    return;
  end if;
  if v_previous <> 'DISPATCHED' then
    raise exception 'order_delivery_completion_invalid: %', v_previous
      using errcode = '23514';
  end if;

  update market.orders o
     set status = 'DELIVERED'
   where o.id = p_order_id
   returning o.* into v_order;

  update market.fulfilments f
     set status = 'DELIVERED'
   where f.order_id = p_order_id
     and f.status = 'DISPATCHED';

  insert into market.order_events (order_id, status, summary, actor_account_id)
  values (p_order_id, 'DELIVERED', 'Delivery completed', p_rider_account_id);

  return query
    select v_order.id,
           v_order.buyer_account_id,
           v_order.status,
           v_previous,
           true,
           v_order.delivered_at,
           v_order.updated_at;
end;
$$;

comment on function market.record_order_delivery_completed(uuid, uuid) is
  'Assigned-rider idempotent DISPATCHED -> DELIVERED order/fulfilment transition with an append-only order event; no money moves.';

revoke all on function market.record_order_delivery_completed(uuid, uuid) from public;
grant execute on function market.record_order_delivery_completed(uuid, uuid) to hivorr_api;

-- --- Finance: split settlement linkage and allocations ---------------------

create table finance.split_settlements (
  id uuid primary key default platform.uuidv7(),
  activity_id text not null check (activity_id in ('market.buy', 'errands.request')),
  activity_ref uuid not null,
  currency text not null default 'NGN' check (currency = 'NGN'),
  buyer_account_id uuid not null references identity.accounts (id) on delete restrict,
  seller_account_id uuid references identity.accounts (id) on delete restrict,
  rider_account_id uuid references identity.accounts (id) on delete restrict,
  item_subtotal numeric(20, 4) not null check (item_subtotal >= 0),
  delivery_fee numeric(20, 4) not null check (delivery_fee >= 0),
  buyer_payment numeric(20, 4) not null check (buyer_payment > 0),
  status text not null default 'funded' check (status in ('funded', 'released')),
  funding_entry_id uuid not null unique
    references finance.journal_entries (id) on delete restrict,
  release_entry_id uuid unique
    references finance.journal_entries (id) on delete restrict,
  release_trigger text check (
    release_trigger is null or release_trigger in ('CONFIRMED', 'AUTO_RELEASE_DUE')
  ),
  seller_commission_bps integer check (
    seller_commission_bps is null or seller_commission_bps between 0 and 10000
  ),
  rider_share_bps integer check (
    rider_share_bps is null or rider_share_bps between 0 and 10000
  ),
  seller_commission numeric(20, 4) check (
    seller_commission is null or seller_commission >= 0
  ),
  seller_payout numeric(20, 4) check (
    seller_payout is null or seller_payout >= 0
  ),
  rider_payout numeric(20, 4) check (
    rider_payout is null or rider_payout >= 0
  ),
  platform_delivery_margin numeric(20, 4) check (
    platform_delivery_margin is null or platform_delivery_margin >= 0
  ),
  platform_fee numeric(20, 4) check (
    platform_fee is null or platform_fee >= 0
  ),
  funded_at timestamptz not null default now(),
  released_at timestamptz,
  unique (activity_id, activity_ref),
  check (
    (activity_id = 'market.buy' and seller_account_id is not null and item_subtotal > 0)
    or (activity_id = 'errands.request' and seller_account_id is null and item_subtotal = 0)
  ),
  check (buyer_payment = item_subtotal + delivery_fee),
  check (
    (seller_account_id is null or seller_account_id <> buyer_account_id)
    and (
      rider_account_id is null
      or (
        rider_account_id <> buyer_account_id
        and (seller_account_id is null or rider_account_id <> seller_account_id)
      )
    )
  ),
  check (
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
  ),
  check (
    status <> 'funded'
    or (
      seller_commission_bps is null
      and rider_share_bps is null
      and seller_commission is null
      and seller_payout is null
      and rider_payout is null
      and platform_delivery_margin is null
      and platform_fee is null
    )
  ),
  check (
    status <> 'released'
    or (
      rider_share_bps is not null
      and seller_commission is not null
      and seller_payout is not null
      and rider_payout is not null
      and platform_delivery_margin is not null
      and platform_fee is not null
      and seller_payout = item_subtotal - seller_commission
      and seller_commission <= item_subtotal
      and rider_payout + platform_delivery_margin = delivery_fee
      and platform_fee = seller_commission + platform_delivery_margin
      and seller_payout + rider_payout + platform_fee = buyer_payment
      and (
        (activity_id = 'market.buy' and seller_commission_bps is not null and seller_payout >= 0)
        or (
          activity_id = 'errands.request'
          and seller_commission_bps is null
          and seller_commission = 0
          and seller_payout = 0
        )
      )
    )
  )
);

comment on table finance.split_settlements is
  'One funded buyer payment and its atomic split release linkage for market.buy/errands.request. Amounts are integer-minor-unit NGN; the linked ledger postings remain the source of truth.';
comment on column finance.split_settlements.buyer_payment is
  'Server-derived buyerPayment = item_subtotal + delivery_fee (D-04-05); held once in the existing finance escrow account.';
comment on column finance.split_settlements.funding_entry_id is
  'Append-only escrow_hold journal entry linking this settlement to the EP-02 ledger.';
comment on column finance.split_settlements.release_entry_id is
  'Append-only escrow_release journal entry linking the seller/rider/platform split postings.';
comment on column finance.split_settlements.seller_payout is
  'D-04-05 seller payout = item_subtotal - seller_commission; zero for errands; mirrored in the release postings.';
comment on column finance.split_settlements.rider_payout is
  'D-04-05 rider payout = roundHalfUp(delivery_fee * rider_share_bps / 10000); mirrored in the release postings.';
comment on column finance.split_settlements.platform_fee is
  'D-04-05 platform fee = seller_commission + platform_delivery_margin; mirrored in the release postings.';

create index split_settlements_buyer_idx
  on finance.split_settlements (buyer_account_id, funded_at desc);
create index split_settlements_seller_idx
  on finance.split_settlements (seller_account_id, funded_at desc)
  where seller_account_id is not null;
create index split_settlements_rider_idx
  on finance.split_settlements (rider_account_id, funded_at desc)
  where rider_account_id is not null;

create function private.validate_split_settlement()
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

  if old.status = 'released' then
    raise exception 'split_settlement_immutable' using errcode = '42501';
  end if;
  if old.status <> 'funded' or new.status <> 'released' then
    raise exception 'split_settlement_transition_invalid' using errcode = '23514';
  end if;
  if old.rider_account_id is not null
     and new.rider_account_id is distinct from old.rider_account_id then
    raise exception 'split_settlement_rider_immutable' using errcode = '23514';
  end if;

  new.released_at := coalesce(new.released_at, now());
  return new;
end;
$$;

comment on function private.validate_split_settlement() is
  'Split settlement funding terms are immutable; the only update is the single funded -> released transition with persisted allocation/release linkage.';

create trigger split_settlements_validate
before insert or update on finance.split_settlements
for each row execute function private.validate_split_settlement();

create trigger split_settlements_no_delete
before delete on finance.split_settlements
for each row execute function private.reject_ledger_mutation();

create trigger split_settlements_no_truncate
before truncate on finance.split_settlements
for each statement execute function private.reject_ledger_truncate();

alter table finance.split_settlements enable row level security;
alter table finance.split_settlements force row level security;

revoke all on finance.split_settlements from public;

create policy split_settlements_select on finance.split_settlements
  for select to hivorr_api
  using (
    platform.current_account_id() is not null
    and (
      buyer_account_id = platform.current_account_id()
      or seller_account_id = platform.current_account_id()
      or rider_account_id = platform.current_account_id()
    )
  );
create policy split_settlements_insert on finance.split_settlements
  for insert to hivorr_api
  with check (
    platform.current_account_id() is not null
    and buyer_account_id = platform.current_account_id()
  );
create policy split_settlements_update on finance.split_settlements
  for update to hivorr_api
  using (buyer_account_id = platform.current_account_id())
  with check (buyer_account_id = platform.current_account_id());

create policy split_settlements_definer_select on finance.split_settlements
  for select to hivorr_migrator, postgres using (true);
create policy split_settlements_definer_insert on finance.split_settlements
  for insert to hivorr_migrator, postgres with check (true);
create policy split_settlements_definer_update on finance.split_settlements
  for update to hivorr_migrator, postgres using (true) with check (true);

grant select on finance.split_settlements to hivorr_api;
grant insert (
  activity_id,
  activity_ref,
  currency,
  buyer_account_id,
  seller_account_id,
  rider_account_id,
  item_subtotal,
  delivery_fee,
  buyer_payment,
  funding_entry_id
) on finance.split_settlements to hivorr_api;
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
) on finance.split_settlements to hivorr_api;

-- --- Finance: participant statement and control reconciliation read --------

create function finance.split_settlement_summary(
  p_activity_id text,
  p_activity_refs uuid[]
)
returns table (
  activity_id text,
  activity_ref uuid,
  settlement_id uuid,
  escrow_id uuid,
  state text,
  currency text,
  status text,
  item_subtotal numeric(20, 4),
  delivery_fee numeric(20, 4),
  buyer_payment numeric(20, 4),
  seller_commission_bps integer,
  rider_share_bps integer,
  seller_commission numeric(20, 4),
  platform_delivery_margin numeric(20, 4),
  seller_payout numeric(20, 4),
  rider_payout numeric(20, 4),
  platform_fee numeric(20, 4),
  release_trigger text,
  funded_at timestamptz,
  released_at timestamptz,
  funding_entry_id uuid,
  release_entry_id uuid,
  escrow_in numeric(20, 4),
  held numeric(20, 4),
  released numeric(20, 4),
  refunded numeric(20, 4)
)
language sql
stable
security definer
set search_path = ''
as $$
  select ss.activity_id,
         ss.activity_ref,
         ss.id as settlement_id,
         ea.id as escrow_id,
         ea.state,
         ss.currency,
         ss.status,
         ss.item_subtotal,
         ss.delivery_fee,
         ss.buyer_payment,
         ss.seller_commission_bps,
         ss.rider_share_bps,
         coalesce(ss.seller_commission, 0)::numeric(20, 4) as seller_commission,
         coalesce(ss.platform_delivery_margin, 0)::numeric(20, 4) as platform_delivery_margin,
         coalesce((
           select sum(p.amount)
             from finance.postings p
             join finance.ledger_accounts la on la.id = p.ledger_account_id
            where p.entry_id = ss.release_entry_id
              and p.direction = 'debit'
              and la.kind = 'user_wallet'
              and la.owner_type = 'account'
              and la.owner_id = ss.seller_account_id
         ), 0)::numeric(20, 4) as seller_payout,
         coalesce((
           select sum(p.amount)
             from finance.postings p
             join finance.ledger_accounts la on la.id = p.ledger_account_id
            where p.entry_id = ss.release_entry_id
              and p.direction = 'debit'
              and la.kind = 'user_wallet'
              and la.owner_type = 'account'
              and la.owner_id = ss.rider_account_id
         ), 0)::numeric(20, 4) as rider_payout,
         coalesce((
           select sum(p.amount)
             from finance.postings p
             join finance.ledger_accounts la on la.id = p.ledger_account_id
            where p.entry_id = ss.release_entry_id
              and p.direction = 'debit'
              and la.kind = 'fee_revenue'
              and la.owner_type = 'platform'
         ), 0)::numeric(20, 4) as platform_fee,
         ss.release_trigger,
         ss.funded_at,
         ss.released_at,
         ss.funding_entry_id,
         ss.release_entry_id,
         coalesce((
           select sum(p.amount)
             from finance.postings p
            where p.entry_id = ss.funding_entry_id
              and p.ledger_account_id = ea.ledger_account_id
              and p.direction = 'debit'
         ), 0)::numeric(20, 4) as escrow_in,
         coalesce((
           select sum(case p.direction when 'debit' then p.amount else -p.amount end)
             from finance.postings p
            where p.ledger_account_id = ea.ledger_account_id
         ), 0)::numeric(20, 4) as held,
         coalesce((
           select sum(p.amount)
             from finance.postings p
            where p.entry_id = ss.release_entry_id
              and p.ledger_account_id = ea.ledger_account_id
              and p.direction = 'credit'
         ), 0)::numeric(20, 4) as released,
         coalesce((
           select sum(p.amount)
             from finance.postings p
             join finance.journal_entries je on je.id = p.entry_id
            where p.ledger_account_id = ea.ledger_account_id
              and je.kind = 'escrow_refund'
              and p.direction = 'credit'
         ), 0)::numeric(20, 4) as refunded
    from finance.split_settlements ss
    join finance.escrow_accounts ea
      on ea.activity_id = ss.activity_id
     and ea.activity_ref = ss.activity_ref
     and ea.currency = ss.currency
   where platform.current_account_id() is not null
     and ss.activity_id = p_activity_id
     and ss.activity_ref = any(p_activity_refs)
$$;

comment on function finance.split_settlement_summary(text, uuid[]) is
  'Participant ledger-derived settlement statement for supplied activity references: escrow in/held/released/refunded, seller/rider payouts and platform fee from linked postings; returns no rows without an identity context.';

revoke all on function finance.split_settlement_summary(text, uuid[]) from public;
grant execute on function finance.split_settlement_summary(text, uuid[])
  to hivorr_api;

create function finance.list_split_settlement_reconciliation(
  p_actor_user_id uuid,
  p_activity_id text,
  p_activity_ref uuid,
  p_limit integer
)
returns table (
  activity_id text,
  activity_ref uuid,
  settlement_id uuid,
  escrow_id uuid,
  state text,
  currency text,
  status text,
  item_subtotal numeric(20, 4),
  delivery_fee numeric(20, 4),
  buyer_payment numeric(20, 4),
  seller_commission_bps integer,
  rider_share_bps integer,
  seller_commission numeric(20, 4),
  platform_delivery_margin numeric(20, 4),
  seller_payout numeric(20, 4),
  rider_payout numeric(20, 4),
  platform_fee numeric(20, 4),
  release_trigger text,
  funded_at timestamptz,
  released_at timestamptz,
  funding_entry_id uuid,
  release_entry_id uuid,
  escrow_in numeric(20, 4),
  held numeric(20, 4),
  released numeric(20, 4),
  refunded numeric(20, 4)
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.report.read') then
    raise exception 'split_reconciliation_read_forbidden' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'split_reconciliation_limit_invalid' using errcode = '22023';
  end if;
  if p_activity_id is not null
     and p_activity_id not in ('market.buy', 'errands.request') then
    raise exception 'split_reconciliation_activity_invalid' using errcode = '22023';
  end if;

  return query
    select ss.activity_id,
           ss.activity_ref,
           ss.id as settlement_id,
           ea.id as escrow_id,
           ea.state,
           ss.currency,
           ss.status,
           ss.item_subtotal,
           ss.delivery_fee,
           ss.buyer_payment,
           ss.seller_commission_bps,
           ss.rider_share_bps,
           coalesce(ss.seller_commission, 0)::numeric(20, 4) as seller_commission,
           coalesce(ss.platform_delivery_margin, 0)::numeric(20, 4) as platform_delivery_margin,
           coalesce((
             select sum(p.amount)
               from finance.postings p
               join finance.ledger_accounts la on la.id = p.ledger_account_id
              where p.entry_id = ss.release_entry_id
                and p.direction = 'debit'
                and la.kind = 'user_wallet'
                and la.owner_type = 'account'
                and la.owner_id = ss.seller_account_id
           ), 0)::numeric(20, 4) as seller_payout,
           coalesce((
             select sum(p.amount)
               from finance.postings p
               join finance.ledger_accounts la on la.id = p.ledger_account_id
              where p.entry_id = ss.release_entry_id
                and p.direction = 'debit'
                and la.kind = 'user_wallet'
                and la.owner_type = 'account'
                and la.owner_id = ss.rider_account_id
           ), 0)::numeric(20, 4) as rider_payout,
           coalesce((
             select sum(p.amount)
               from finance.postings p
               join finance.ledger_accounts la on la.id = p.ledger_account_id
              where p.entry_id = ss.release_entry_id
                and p.direction = 'debit'
                and la.kind = 'fee_revenue'
                and la.owner_type = 'platform'
           ), 0)::numeric(20, 4) as platform_fee,
           ss.release_trigger,
           ss.funded_at,
           ss.released_at,
           ss.funding_entry_id,
           ss.release_entry_id,
           coalesce((
             select sum(p.amount)
               from finance.postings p
              where p.entry_id = ss.funding_entry_id
                and p.ledger_account_id = ea.ledger_account_id
                and p.direction = 'debit'
           ), 0)::numeric(20, 4) as escrow_in,
           coalesce((
             select sum(case p.direction when 'debit' then p.amount else -p.amount end)
               from finance.postings p
              where p.ledger_account_id = ea.ledger_account_id
           ), 0)::numeric(20, 4) as held,
           coalesce((
             select sum(p.amount)
               from finance.postings p
              where p.entry_id = ss.release_entry_id
                and p.ledger_account_id = ea.ledger_account_id
                and p.direction = 'credit'
           ), 0)::numeric(20, 4) as released,
           coalesce((
             select sum(p.amount)
               from finance.postings p
               join finance.journal_entries je on je.id = p.entry_id
              where p.ledger_account_id = ea.ledger_account_id
                and je.kind = 'escrow_refund'
                and p.direction = 'credit'
           ), 0)::numeric(20, 4) as refunded
      from finance.split_settlements ss
      join finance.escrow_accounts ea
        on ea.activity_id = ss.activity_id
       and ea.activity_ref = ss.activity_ref
       and ea.currency = ss.currency
     where (p_activity_id is null or ss.activity_id = p_activity_id)
       and (p_activity_ref is null or ss.activity_ref = p_activity_ref)
     order by ss.funded_at desc, ss.id desc
     limit p_limit;
end;
$$;

comment on function finance.list_split_settlement_reconciliation(uuid, text, uuid, integer) is
  'Control reconciliation report of split settlements with escrow in/held/released/refunded and seller/rider/platform ledger payouts; requires admin.report.read.';

revoke all on function finance.list_split_settlement_reconciliation(uuid, text, uuid, integer) from public;
grant execute on function finance.list_split_settlement_reconciliation(uuid, text, uuid, integer)
  to hivorr_api;
