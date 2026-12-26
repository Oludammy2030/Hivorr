-- Errand dispatch context and provider-assignment linkage (EP-04-020).
--
-- Dispatch needs a safe server-only read of a dispatchable errand's owner,
-- state and pool-safe areas without touching owner-only errand_request_details.
-- Provider acceptance must atomically mark the errand ASSIGNED and link the
-- distinct provider account after readiness is verified by logistics; errands
-- RLS is owner-only, so these narrow security-definer functions own the
-- cross-account transition and append-only event inside the errands schema.
--
-- Both pin search_path, revoke PUBLIC execute and grant execute only to the
-- API role. The assign function requires the caller's current account to equal
-- the provider being assigned.

set local lock_timeout = '5s';

create policy errand_requests_definer_update on errands.errand_requests
  for update to hivorr_migrator, postgres using (true) with check (true);
create policy errand_events_definer_insert on errands.errand_events
  for insert to hivorr_migrator, postgres with check (true);

create function errands.errand_dispatch_context(p_errand_id uuid)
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
$$;

comment on function errands.errand_dispatch_context(uuid) is
  'Safe server-only dispatch context for one errand: requester id, state, assigned provider link and pool-safe pickup/dropoff areas; never private details or addresses.';

revoke all on function errands.errand_dispatch_context(uuid) from public;
grant execute on function errands.errand_dispatch_context(uuid) to hivorr_api;

create function errands.assign_errand_provider(
  p_errand_id uuid,
  p_provider_account_id uuid
)
returns table (
  id uuid,
  status text,
  assigned_provider_account_id uuid,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request errands.errand_requests%rowtype;
  v_updated errands.errand_requests%rowtype;
begin
  if platform.current_account_id() is null
     or p_provider_account_id is distinct from platform.current_account_id() then
    raise exception 'errand_assignment_provider_mismatch' using errcode = '42501';
  end if;

  select r.* into v_request
    from errands.errand_requests r
   where r.id = p_errand_id
   for update;
  if not found then
    raise exception 'errand_not_found' using errcode = 'P0002';
  end if;

  if v_request.status <> 'SUBMITTED' then
    raise exception 'errand_not_dispatch_eligible' using errcode = '23514';
  end if;
  if v_request.assigned_provider_account_id is not null then
    raise exception 'errand_already_assigned' using errcode = '23514';
  end if;
  if p_provider_account_id = v_request.requester_account_id then
    raise exception 'errand_self_assignment' using errcode = '23514';
  end if;

  update errands.errand_requests r
     set status = 'ASSIGNED',
         assigned_provider_account_id = p_provider_account_id
   where r.id = p_errand_id
   returning r.* into v_updated;

  insert into errands.errand_events (errand_id, status, summary, actor_account_id)
  values (p_errand_id, 'ASSIGNED', 'Provider assigned', p_provider_account_id);

  return query
    select v_updated.id,
           v_updated.status,
           v_updated.assigned_provider_account_id,
           v_updated.updated_at;
end;
$$;

comment on function errands.assign_errand_provider(uuid, uuid) is
  'Atomically assigns the current provider account to a submitted, unassigned errand (distinct from requester), marks ASSIGNED and appends the provider-assigned errand event.';

revoke all on function errands.assign_errand_provider(uuid, uuid) from public;
grant execute on function errands.assign_errand_provider(uuid, uuid) to hivorr_api;
