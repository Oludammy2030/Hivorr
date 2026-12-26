-- Cart-scoped authorisation for the checkout pickup-address read (EP-04-060).
--
-- The original EP-04-060 helper returned any store's pickup origin to any
-- authenticated API-role transaction. Checkout already holds the buyer's
-- active cart for the requested store, so the helper now returns the pickup
-- origin only when the caller's own ACTIVE cart is bound to that store.
-- This preserves the security-definer read needed inside the checkout
-- transaction while making the function enforce the store/buyer relationship.

set local lock_timeout = '5s';

-- The security-definer read executes with the migration owner's rights and
-- FORCE RLS applies to that owner. A narrow definer select policy (same
-- convention as other market definer functions) lets the function's body read
-- the pickup table, while the cart-scoped predicate below remains required.
create policy store_pickup_locations_definer_select on market.store_pickup_locations
  for select to hivorr_migrator, postgres using (true);

drop function market.store_pickup_address(uuid);

create function market.store_pickup_address(p_store_id uuid)
returns table (
  address_line1 text,
  city text,
  state text,
  country text
)
language sql
stable
security definer
set search_path = ''
as $$
  select l.address_line1,
         l.city,
         l.state,
         l.country
    from market.store_pickup_locations l
   where l.store_id = p_store_id
     and exists (
       select 1
         from market.carts c
        where c.store_id = p_store_id
          and c.buyer_account_id = platform.current_account_id()
          and c.status = 'ACTIVE'
     )
$$;

comment on function market.store_pickup_address(uuid) is
  'Cart-scoped server-only checkout read of the minimal store pickup origin (street/city/state/country): returns rows only when the authenticated caller owns an ACTIVE cart bound to that store; API role execute only.';

revoke all on function market.store_pickup_address(uuid) from public;
grant execute on function market.store_pickup_address(uuid) to hivorr_api;
