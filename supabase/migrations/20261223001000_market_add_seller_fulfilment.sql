-- Seller fulfilment, stock movement ledger and invoice immutability
-- (EP-04-024).
--
-- Additive schema for seller order operations:
--   * market.inventory_movements - append-only stock ledger for order
--     reservations, dispatch commitments and cancellation releases; no update
--     or delete path;
--   * market.release_order_inventory(uuid) - narrow security-definer function
--     used by buyer/seller pre-dispatch cancellation to release reserved or
--     committed order stock idempotently under forced RLS;
--   * market.assign_order_rider - updated to also move an existing active
--     fulfilment READY_FOR_DISPATCH -> DISPATCHED in the same transaction as
--     the order dispatch (the function signature and order transition are
--     unchanged);
--   * orders.invoice_reference immutability trigger after the first issue.
--
-- No existing table is dropped or rewritten, no money moves, and no delivery
-- address/contact data is added to any new table or event.

set local lock_timeout = '5s';

-- --- Stock movement ledger ---------------------------------------------------

create table market.inventory_movements (
  id uuid primary key default platform.uuidv7(),
  product_id uuid not null references market.products (id) on delete restrict,
  store_id uuid not null references market.stores (id) on delete restrict,
  order_id uuid references market.orders (id) on delete restrict,
  movement_type text not null check (movement_type in ('RESERVATION', 'COMMIT', 'RELEASE')),
  quantity integer not null check (quantity > 0),
  available_delta integer not null,
  reserved_delta integer not null,
  actor_account_id uuid references identity.accounts (id) on delete restrict,
  created_at timestamptz not null default now(),
  check (
    (movement_type = 'RESERVATION' and available_delta = -quantity and reserved_delta = quantity)
    or (movement_type = 'COMMIT' and available_delta = 0 and reserved_delta = -quantity)
    or (
      movement_type = 'RELEASE'
      and available_delta = quantity
      and reserved_delta in (0, -quantity)
    )
  )
);

comment on table market.inventory_movements is
  'Append-only per-product stock ledger for seller order operations: RESERVATION moves available -> reserved, COMMIT decrements reserved on mark-ready, RELEASE restores available on pre-dispatch cancellation. No update/delete path.';
comment on column market.inventory_movements.store_id is
  'Denormalised owning store derived from the product by trigger; clients never supply it.';
comment on column market.inventory_movements.available_delta is
  'Signed change applied to market.inventory.available_quantity; constrained to match movement_type.';
comment on column market.inventory_movements.reserved_delta is
  'Signed change applied to market.inventory.reserved_quantity; constrained to match movement_type.';

create index inventory_movements_product_idx on market.inventory_movements (product_id, created_at);
create index inventory_movements_order_idx on market.inventory_movements (order_id);
create index inventory_movements_store_idx on market.inventory_movements (store_id);

create function private.validate_market_inventory_movement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store_id uuid;
begin
  select p.store_id into v_store_id
    from market.products p
   where p.id = new.product_id;
  if not found then
    raise exception 'product_not_found' using errcode = '23503';
  end if;
  new.store_id := v_store_id;
  if new.order_id is not null then
    perform 1
      from market.orders o
     where o.id = new.order_id
       and o.store_id = v_store_id;
    if not found then
      raise exception 'order_store_mismatch' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

comment on function private.validate_market_inventory_movement() is
  'Derives the movement store from the owning product and requires any referenced order to belong to that store.';

create trigger inventory_movements_validate
before insert on market.inventory_movements
for each row execute function private.validate_market_inventory_movement();

create trigger inventory_movements_append_only
before update or delete on market.inventory_movements
for each row execute function private.reject_market_append_only();

alter table market.inventory_movements enable row level security;
alter table market.inventory_movements force row level security;

revoke all on market.inventory_movements from public;

create policy inventory_movements_select on market.inventory_movements
  for select using (
    platform.current_account_id() is not null
    and exists (
      select 1 from market.products p
       where p.id = product_id
         and p.seller_account_id = platform.current_account_id()
    )
  );
create policy inventory_movements_insert on market.inventory_movements
  for insert with check (
    exists (
      select 1 from market.products p
       where p.id = product_id
         and p.seller_account_id = platform.current_account_id()
    )
  );

grant select on market.inventory_movements to hivorr_api;
grant insert (
  product_id,
  order_id,
  movement_type,
  quantity,
  available_delta,
  reserved_delta,
  actor_account_id
) on market.inventory_movements to hivorr_api;

-- --- Definer owner policies for seller fulfilment linkage --------------------

create policy fulfilments_definer_update on market.fulfilments
  for update to hivorr_migrator, postgres using (true) with check (true);
create policy inventory_definer_update on market.inventory
  for update to hivorr_migrator, postgres using (true) with check (true);
create policy inventory_movements_definer_select on market.inventory_movements
  for select to hivorr_migrator, postgres using (true);
create policy inventory_movements_definer_insert on market.inventory_movements
  for insert to hivorr_migrator, postgres with check (true);

-- --- Invoice reference immutability -----------------------------------------

create function private.enforce_market_invoice_reference_immutable()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.invoice_reference is not null
     and new.invoice_reference is distinct from old.invoice_reference then
    raise exception 'order_invoice_reference_immutable' using errcode = '23514';
  end if;
  return new;
end;
$$;

comment on function private.enforce_market_invoice_reference_immutable() is
  'Rejects changing or clearing orders.invoice_reference once an invoice reference has been issued.';

create trigger orders_invoice_reference_immutable
before update of invoice_reference on market.orders
for each row execute function private.enforce_market_invoice_reference_immutable();

-- --- Order dispatch fulfilment linkage --------------------------------------

create or replace function market.assign_order_rider(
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

  update market.fulfilments f
     set status = 'DISPATCHED'
   where f.order_id = p_order_id
     and f.status = 'READY_FOR_DISPATCH';

  return query
    select v_updated.id,
           v_updated.status,
           v_updated.rider_account_id,
           v_updated.dispatched_at,
           v_updated.updated_at;
end;
$$;

comment on function market.assign_order_rider(uuid, uuid) is
  'Atomically assigns the current provider account to a ready, unassigned Buy order (distinct from buyer/seller), marks DISPATCHED with the server transition timestamp, appends the rider-assigned order event and moves an active fulfilment to DISPATCHED.';

revoke all on function market.assign_order_rider(uuid, uuid) from public;
grant execute on function market.assign_order_rider(uuid, uuid) to hivorr_api;

-- --- Idempotent cancellation stock release ---------------------------------

create function market.release_order_inventory(p_order_id uuid)
returns table (
  order_id uuid,
  released_units integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid := platform.current_account_id();
  v_order market.orders%rowtype;
  v_item record;
  v_available_sum integer;
  v_reserved_sum integer;
  v_out integer;
  v_held_reserved integer;
  v_updated_product uuid;
  v_total integer := 0;
begin
  if v_account is null then
    raise exception 'order_not_found' using errcode = 'P0002';
  end if;

  select o.* into v_order
    from market.orders o
   where o.id = p_order_id
   for update;
  if not found
     or (v_order.buyer_account_id <> v_account and v_order.seller_account_id <> v_account) then
    raise exception 'order_not_found' using errcode = 'P0002';
  end if;

  if v_order.status <> 'CANCELLED' then
    raise exception 'order_release_invalid_state: %', v_order.status using errcode = '23514';
  end if;

  for v_item in
    select oi.product_id, oi.store_id
      from market.order_items oi
     where oi.order_id = p_order_id
     order by oi.product_id asc
  loop
    select coalesce(sum(m.available_delta), 0)::integer,
           coalesce(sum(m.reserved_delta), 0)::integer
      into v_available_sum, v_reserved_sum
      from market.inventory_movements m
     where m.order_id = p_order_id
       and m.product_id = v_item.product_id;

    v_out := greatest(-v_available_sum, 0);
    if v_out > 0 then
      v_held_reserved := least(greatest(v_reserved_sum, 0), v_out);
      if v_held_reserved <> 0 and v_held_reserved <> v_out then
        raise exception 'inventory_release_invalid' using errcode = '23514';
      end if;

      update market.inventory i
         set available_quantity = i.available_quantity + v_out,
             reserved_quantity = i.reserved_quantity - v_held_reserved
       where i.product_id = v_item.product_id
         and i.store_id = v_item.store_id
         and i.reserved_quantity >= v_held_reserved
       returning i.product_id into v_updated_product;
      if not found then
        raise exception 'inventory_release_conflict' using errcode = '23514';
      end if;

      insert into market.inventory_movements
        (product_id, store_id, order_id, movement_type, quantity,
         available_delta, reserved_delta, actor_account_id)
      values
        (v_item.product_id, v_item.store_id, p_order_id, 'RELEASE', v_out,
         v_out, -v_held_reserved, v_account);

      v_total := v_total + v_out;
    end if;
  end loop;

  return query select p_order_id, v_total;
end;
$$;

comment on function market.release_order_inventory(uuid) is
  'Participant-only idempotent stock release for a CANCELLED order: restores reserved/committed stock via the append-only movement ledger with no oversell or double release.';

revoke all on function market.release_order_inventory(uuid) from public;
grant execute on function market.release_order_inventory(uuid) to hivorr_api;
