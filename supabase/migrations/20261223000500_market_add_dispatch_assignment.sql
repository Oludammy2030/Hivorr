-- Market order dispatch context and provider-assignment linkage (EP-04-020).
--
-- Dispatch needs a safe, server-only read of a dispatchable Buy order's
-- owner/seller/state and city/state areas without exposing the exact delivery
-- address. Provider acceptance must atomically mark the order DISPATCHED and
-- link the distinct rider account after readiness has been verified by the
-- logistics service; market.orders RLS is participant-only, so these two
-- narrow security-definer functions own the cross-account transition and the
-- order-event append in the market schema.
--
-- Both functions pin search_path, revoke PUBLIC execute and grant execute only
-- to the API role. The assign function requires the caller's current account
-- to equal the provider being assigned.

set local lock_timeout = '5s';

create policy orders_definer_update on market.orders
  for update to hivorr_migrator, postgres using (true) with check (true);
create policy order_events_definer_insert on market.order_events
  for insert to hivorr_migrator, postgres with check (true);

create function market.order_dispatch_context(p_order_id uuid)
returns table (
  id uuid,
  buyer_account_id uuid,
  seller_account_id uuid,
  status text,
  rider_account_id uuid,
  pickup_area text,
  dropoff_area text,
  location_area text
)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id,
         o.buyer_account_id,
         o.seller_account_id,
         o.status,
         o.rider_account_id,
         o.pickup_area,
         btrim(coalesce(o.delivery_address->>'city', '')) || ', ' ||
           btrim(coalesce(o.delivery_address->>'state', '')) as dropoff_area,
         btrim(coalesce(o.delivery_address->>'city', '')) || ', ' ||
           btrim(coalesce(o.delivery_address->>'state', '')) as location_area
    from market.orders o
   where o.id = p_order_id
     and platform.current_account_id() is not null
$$;

comment on function market.order_dispatch_context(uuid) is
  'Safe server-only dispatch context for one Buy order: owner/seller ids, state, rider link and city/state areas; never exact delivery address or contact details.';

revoke all on function market.order_dispatch_context(uuid) from public;
grant execute on function market.order_dispatch_context(uuid) to hivorr_api;

create function market.assign_order_rider(
  p_order_id uuid,
  p_provider_account_id uuid
)
returns table (
  id uuid,
  status text,
  rider_account_id uuid,
  dispatched_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order market.orders%rowtype;
  v_updated market.orders%rowtype;
begin
  if platform.current_account_id() is null
     or p_provider_account_id is distinct from platform.current_account_id() then
    raise exception 'order_assignment_provider_mismatch' using errcode = '42501';
  end if;

  select o.* into v_order
    from market.orders o
   where o.id = p_order_id
   for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0002';
  end if;

  if v_order.status <> 'READY_FOR_DISPATCH' then
    raise exception 'order_not_dispatch_eligible' using errcode = '23514';
  end if;
  if v_order.rider_account_id is not null then
    raise exception 'order_already_assigned' using errcode = '23514';
  end if;
  if p_provider_account_id = v_order.buyer_account_id
     or p_provider_account_id = v_order.seller_account_id then
    raise exception 'order_self_assignment' using errcode = '23514';
  end if;

  update market.orders o
     set rider_account_id = p_provider_account_id,
         status = 'DISPATCHED'
   where o.id = p_order_id
   returning o.* into v_updated;

  insert into market.order_events (order_id, status, summary, actor_account_id)
  values (p_order_id, 'DISPATCHED', 'Rider assigned', p_provider_account_id);

  return query
    select v_updated.id,
           v_updated.status,
           v_updated.rider_account_id,
           v_updated.dispatched_at,
           v_updated.updated_at;
end;
$$;

comment on function market.assign_order_rider(uuid, uuid) is
  'Atomically assigns the current provider account to a ready, unassigned Buy order (distinct from buyer/seller), marks DISPATCHED with the server transition timestamp and appends the rider-assigned order event.';

revoke all on function market.assign_order_rider(uuid, uuid) from public;
grant execute on function market.assign_order_rider(uuid, uuid) to hivorr_api;
