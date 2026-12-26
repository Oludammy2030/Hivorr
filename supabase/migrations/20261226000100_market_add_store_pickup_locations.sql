-- Store pickup origin for server-side delivery distance (EP-04-012/060).
--
-- Market stores capture no pickup address in the EP-04-010 schema. Checkout
-- distance therefore remained fail-closed. This additive table stores the
-- seller-owned pickup origin separately from the broadly readable ACTIVE
-- storefront row so it is never projected by public catalogue queries or the
-- stores RLS policy. It carries address lines/city/state/country/postal code
-- only (no recipient name or phone) and is read server-side by owner store
-- management and the narrow checkout distance read function.
--
-- RLS is owner-only through the owning store; there is no delete path and the
-- read function is security-definer, pinned search_path, API-only.

set local lock_timeout = '5s';

create table market.store_pickup_locations (
  store_id uuid primary key references market.stores (id) on delete restrict,
  address_line1 text not null check (length(btrim(address_line1)) between 3 and 200),
  address_line2 text check (
    address_line2 is null or length(btrim(address_line2)) between 1 and 200
  ),
  city text not null check (length(btrim(city)) between 1 and 120),
  state text not null check (length(btrim(state)) between 1 and 120),
  country text not null check (country ~ '^[A-Z]{2}$'),
  postal_code text check (postal_code is null or length(btrim(postal_code)) between 1 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table market.store_pickup_locations is
  'Seller-owned store pickup origin used only server-side to compute checkout delivery distance; owner-only RLS, never projected publicly, no recipient/contact fields.';
comment on column market.store_pickup_locations.store_id is
  'One pickup origin per store; deleted never, retained with the store record.';
comment on column market.store_pickup_locations.address_line2 is
  'Optional internal second address line; never sent to public projections or logs.';

alter table market.store_pickup_locations enable row level security;
alter table market.store_pickup_locations force row level security;

revoke all on market.store_pickup_locations from public;

create policy store_pickup_locations_select on market.store_pickup_locations
  for select using (
    exists (
      select 1
        from market.stores s
       where s.id = store_pickup_locations.store_id
         and s.owner_account_id = platform.current_account_id()
    )
  );

create policy store_pickup_locations_insert on market.store_pickup_locations
  for insert with check (
    exists (
      select 1
        from market.stores s
       where s.id = store_pickup_locations.store_id
         and s.owner_account_id = platform.current_account_id()
    )
  );

create policy store_pickup_locations_update on market.store_pickup_locations
  for update
  using (
    exists (
      select 1
        from market.stores s
       where s.id = store_pickup_locations.store_id
         and s.owner_account_id = platform.current_account_id()
    )
  )
  with check (
    exists (
      select 1
        from market.stores s
       where s.id = store_pickup_locations.store_id
         and s.owner_account_id = platform.current_account_id()
    )
  );

grant select, insert (store_id, address_line1, address_line2, city, state, country, postal_code)
  on market.store_pickup_locations to hivorr_api;

grant update (address_line1, address_line2, city, state, country, postal_code, updated_at)
  on market.store_pickup_locations to hivorr_api;

-- Narrow server-only read used by checkout distance resolution inside the
-- caller's transaction. It never returns an address to a client route and
-- exposes no other account/store data.
create function market.store_pickup_address(p_store_id uuid)
returns table (
  address_line1 text,
  address_line2 text,
  city text,
  state text,
  country text,
  postal_code text
)
language sql
stable
security definer
set search_path = ''
as $$
  select l.address_line1,
         l.address_line2,
         l.city,
         l.state,
         l.country,
         l.postal_code
    from market.store_pickup_locations l
   where l.store_id = p_store_id
     and platform.current_account_id() is not null
$$;

comment on function market.store_pickup_address(uuid) is
  'Owner-agnostic server-only checkout read of a store pickup origin inside an authenticated transaction; returns address fields only, API role execute only.';

revoke all on function market.store_pickup_address(uuid) from public;
grant execute on function market.store_pickup_address(uuid) to hivorr_api;
