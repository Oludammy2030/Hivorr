-- Delivery-request pool snapshot fields for Buy orders (EP-04-015).
--
-- The shared request pool projects Buy delivery requests using only safe,
-- server-computed fields. Order placement already computes distance, total
-- product weight, the pickup label and the rider payout quote; this additive
-- migration snapshots them on the order so the projection never needs a
-- cross-schema join, never reads mutable product/store rows, and never exposes
-- the buyer's exact delivery address or contact details.
--
-- Existing rows remain valid with all four columns null (the all-or-none check
-- constraint); they are not exposed in the pool until snapshot fields exist.
-- No backfill is performed because earlier order rows did not persist distance
-- or rider payout and no value may be guessed.

set local lock_timeout = '5s';

alter table market.orders
  add column delivery_distance_km numeric(10, 3) check (
    delivery_distance_km is null or (
      delivery_distance_km >= 0 and delivery_distance_km < 100000
    )
  ),
  add column delivery_weight_kg numeric(10, 3) check (
    delivery_weight_kg is null or (
      delivery_weight_kg >= 0 and delivery_weight_kg <= 99999.999
    )
  ),
  add column pickup_area text check (
    pickup_area is null or length(btrim(pickup_area)) between 1 and 160
  ),
  add column quoted_rider_payout numeric(20, 4) check (
    quoted_rider_payout is null or quoted_rider_payout >= 0
  ),
  add constraint orders_delivery_pool_snapshot_complete check (
    (delivery_distance_km is null) = (delivery_weight_kg is null)
    and (delivery_distance_km is null) = (pickup_area is null)
    and (delivery_distance_km is null) = (quoted_rider_payout is null)
  );

comment on column market.orders.delivery_distance_km is
  'Server-computed geodesic distance (km, three decimals) snapshotted at order placement; null only on legacy rows that cannot enter the provider pool projection.';
comment on column market.orders.delivery_weight_kg is
  'Server-computed total order weight (kg, three decimals) snapshotted at order placement; used only for the provider pool projection.';
comment on column market.orders.pickup_area is
  'Safe provider-facing pickup label snapshotted from the public storefront name at order placement; the schema captures no store street address. Never a private contact or exact address.';
comment on column market.orders.quoted_rider_payout is
  'Server-computed rider payout quote (NGN numeric(20,4)) from the EP-04-003 split engine at order placement; never client-supplied and never a ledger posting.';

create function private.guard_market_order_pool_snapshot()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.delivery_distance_km is not null
     and (
       new.delivery_distance_km is distinct from old.delivery_distance_km
       or new.delivery_weight_kg is distinct from old.delivery_weight_kg
       or new.pickup_area is distinct from old.pickup_area
       or new.quoted_rider_payout is distinct from old.quoted_rider_payout
     ) then
    raise exception 'order_pool_snapshot_immutable' using errcode = '23514';
  end if;

  return new;
end;
$$;

comment on function private.guard_market_order_pool_snapshot() is
  'Freezes the order delivery-pool snapshot once populated; legacy null snapshots may be filled once but never mutated.';

create trigger orders_pool_snapshot_guard
before update on market.orders
for each row execute function private.guard_market_order_pool_snapshot();

create index orders_pool_dispatch_idx
  on market.orders (created_at asc, id asc)
  where status = 'READY_FOR_DISPATCH' and rider_account_id is null;

grant insert (
  delivery_distance_km,
  delivery_weight_kg,
  pickup_area,
  quoted_rider_payout
) on market.orders to hivorr_api;

-- --- Narrow provider request-pool read model --------------------------------
--
-- `market.orders` RLS is participant-only because each row carries the buyer's
-- exact delivery address. A provider is not yet a participant, so the shared
-- pool read goes through this narrow security-definer function. It returns
-- only allowlisted pool-safe fields (never the exact address, recipient,
-- phone, buyer/seller ids or any order item price), excludes the viewer's own
-- purchases/sales and non-ready/assigned rows, and requires the caller's
-- identity context to match the requested viewer id.
--
-- It lives in the owning market schema, pins an empty search_path, revokes
-- PUBLIC execute and grants execute only to the API role.

create policy orders_definer_select on market.orders
  for select to hivorr_migrator, postgres using (true);
create policy order_items_definer_select on market.order_items
  for select to hivorr_migrator, postgres using (true);

create function market.delivery_request_pool_page(
  p_viewer_account_id uuid,
  p_after_at timestamptz,
  p_after_id uuid,
  p_limit integer
)
returns table (
  id uuid,
  pickup_area text,
  dropoff_area text,
  item_summary text,
  weight_kg numeric(10, 3),
  distance_km numeric(10, 3),
  quoted_delivery_fee numeric(20, 4),
  quoted_rider_payout numeric(20, 4),
  currency text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id,
         o.pickup_area,
         btrim(coalesce(o.delivery_address->>'city', '')) || ', ' ||
           btrim(coalesce(o.delivery_address->>'state', '')) as dropoff_area,
         (
           select string_agg(
                    (oi.quantity::text || 'x ' || btrim(oi.product_title)),
                    ', ' order by oi.id asc
                  )
             from market.order_items oi
            where oi.order_id = o.id
         ) as item_summary,
         o.delivery_weight_kg as weight_kg,
         o.delivery_distance_km as distance_km,
         o.delivery_fee as quoted_delivery_fee,
         o.quoted_rider_payout,
         o.currency,
         o.created_at
    from market.orders o
   where platform.current_account_id() is not null
     and p_viewer_account_id = platform.current_account_id()
     and p_limit between 1 and 101
     and o.status = 'READY_FOR_DISPATCH'
     and o.rider_account_id is null
     and o.buyer_account_id <> p_viewer_account_id
     and o.seller_account_id <> p_viewer_account_id
     and o.delivery_distance_km is not null
     and o.delivery_weight_kg is not null
     and o.pickup_area is not null
     and o.quoted_rider_payout is not null
     and jsonb_typeof(o.delivery_address) = 'object'
     and o.delivery_address ? 'city'
     and o.delivery_address ? 'state'
     and (
       p_after_at is null
       or date_trunc('milliseconds', o.created_at) > p_after_at
       or (
         date_trunc('milliseconds', o.created_at) = p_after_at
         and o.id > p_after_id
       )
     )
   order by date_trunc('milliseconds', o.created_at) asc, o.id asc
   limit p_limit
$$;

comment on function market.delivery_request_pool_page(uuid, timestamptz, uuid, integer) is
  'Narrow provider pool read model over ready-for-dispatch Buy orders: allowlisted fields only, excludes exact addresses/contacts/account ids and own purchases/sales, keyset paginated; caller identity must match p_viewer_account_id.';

revoke all on function market.delivery_request_pool_page(uuid, timestamptz, uuid, integer) from public;
grant execute on function market.delivery_request_pool_page(uuid, timestamptz, uuid, integer)
  to hivorr_api;
