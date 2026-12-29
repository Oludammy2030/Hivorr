-- G4-004 (M-06 / DB-EP04-02): bind the errand dispatch context helper to the
-- requester, assigned provider, or a provider with an active/offered dispatch
-- assignment for that errand.
--
-- SECURITY DEFINER with pinned search_path and API-only execute; a caller sees
-- a row only when they are the errand requester/assigned provider, or hold an
-- OFFERED/ACCEPTED/IN_PROGRESS logistics assignment for the errand. Every other
-- authenticated account receives no row.

create or replace function errands.errand_dispatch_context(p_errand_id uuid)
returns table (
  id uuid,
  requester_account_id uuid,
  status text,
  assigned_provider_account_id uuid,
  pickup_area text,
  dropoff_area text,
  location_area text
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id,
         r.requester_account_id,
         r.status,
         r.assigned_provider_account_id,
         r.pickup_area,
         r.dropoff_area,
         r.pickup_area as location_area
    from errands.errand_requests r
   where r.id = p_errand_id
     and platform.current_account_id() is not null
     and (
       r.requester_account_id = platform.current_account_id()
       or r.assigned_provider_account_id = platform.current_account_id()
       or exists (
         select 1
           from logistics.assignments a
          where a.context_type = 'errand'
            and a.context_id = r.id
            and a.provider_account_id = platform.current_account_id()
            and a.status in ('OFFERED', 'ACCEPTED', 'IN_PROGRESS')
       )
     )
$$;

comment on function errands.errand_dispatch_context(uuid) is
  'Safe server-only dispatch context for one errand, visible only to the requester, assigned provider or a provider with an active/offered assignment for that errand; requester id, state, assigned provider link and pool-safe pickup/dropoff areas; never private details or addresses.';

revoke all on function errands.errand_dispatch_context(uuid) from public;
grant execute on function errands.errand_dispatch_context(uuid) to hivorr_api;
