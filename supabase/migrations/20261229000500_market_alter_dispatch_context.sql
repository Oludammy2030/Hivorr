-- G4-004 (M-06 / DB-EP04-02): bind the Buy-order dispatch context helper to
-- order participants and providers holding an active/offered dispatch assignment.
--
-- The function remains SECURITY DEFINER with pinned search_path and API-only
-- execute because dispatch evaluation and messaging need narrow cross-account
-- reads. A caller now sees a row only when they are the order's buyer, seller
-- or assigned rider, or a provider with an OFFERED/ACCEPTED/IN_PROGRESS
-- logistics assignment for that order (needed for pre-assignment eligibility
-- and offer acceptance). Every other authenticated account receives no row.

create or replace function market.order_dispatch_context(p_order_id uuid)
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
     and (
       o.buyer_account_id = platform.current_account_id()
       or o.seller_account_id = platform.current_account_id()
       or o.rider_account_id = platform.current_account_id()
       or exists (
         select 1
           from logistics.assignments a
          where a.context_type = 'order'
            and a.context_id = o.id
            and a.provider_account_id = platform.current_account_id()
            and a.status in ('OFFERED', 'ACCEPTED', 'IN_PROGRESS')
       )
     )
$$;

comment on function market.order_dispatch_context(uuid) is
  'Safe server-only dispatch context for one Buy order, visible only to order participants or a provider with an active/offered assignment for that order; owner/seller ids, state, rider link and city/state areas; never exact delivery address or contact details.';

revoke all on function market.order_dispatch_context(uuid) from public;
grant execute on function market.order_dispatch_context(uuid) to hivorr_api;
