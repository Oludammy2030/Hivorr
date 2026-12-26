-- Errand lifecycle orchestration over delivery progress/completion and
-- participant lifecycle reads (EP-04-023).
--
-- The errands schema remains owner-scoped under forced RLS. Narrow
-- security-definer functions let the assigned provider advance the errand
-- lifecycle in the same transaction as a delivery progress/completion, and
-- let either participant read the minimal lifecycle/status-history projection
-- without exposing owner-only details or exact addresses. No new tables,
-- money movement, notification delivery or dispatch/ranking logic is added.

set local lock_timeout = '5s';

-- Definer owner policies needed by the narrow security-definer functions to
-- read/update the errand lifecycle and append events. The existing definer
-- insert policy is aligned to include both local and deployment owner roles.
create policy errand_requests_definer_select on errands.errand_requests
  for select to hivorr_migrator, postgres using (true);
create policy errand_events_definer_select on errands.errand_events
  for select to hivorr_migrator, postgres using (true);
alter policy errand_events_definer_insert on errands.errand_events
  to hivorr_migrator, postgres;

-- Provider delivery progress: ASSIGNED -> IN_PROGRESS (idempotent in
-- IN_PROGRESS). Only the assigned provider may call it; an event is appended
-- only on the real transition.
create function errands.record_delivery_progress(
  p_errand_id uuid,
  p_provider_account_id uuid
)
returns table (
  id uuid,
  requester_account_id uuid,
  status text,
  previous_status text,
  transitioned boolean,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_errand errands.errand_requests%rowtype;
  v_previous text;
begin
  if platform.current_account_id() is null
     or p_provider_account_id is distinct from platform.current_account_id() then
    raise exception 'errand_delivery_provider_mismatch' using errcode = '42501';
  end if;

  select r.* into v_errand
    from errands.errand_requests r
   where r.id = p_errand_id
   for update;
  if not found then
    raise exception 'errand_not_found' using errcode = 'P0002';
  end if;
  if v_errand.assigned_provider_account_id is distinct from p_provider_account_id then
    raise exception 'errand_delivery_provider_mismatch' using errcode = '42501';
  end if;

  v_previous := v_errand.status;
  if v_previous = 'IN_PROGRESS' then
    return query
      select v_errand.id,
             v_errand.requester_account_id,
             v_errand.status,
             v_previous,
             false,
             v_errand.updated_at;
    return;
  end if;
  if v_previous <> 'ASSIGNED' then
    raise exception 'errand_delivery_progress_invalid: %', v_previous
      using errcode = '23514';
  end if;

  update errands.errand_requests r
     set status = 'IN_PROGRESS'
   where r.id = p_errand_id
   returning r.* into v_errand;

  insert into errands.errand_events (errand_id, status, summary, actor_account_id)
  values (p_errand_id, 'IN_PROGRESS', 'Errand in progress', p_provider_account_id);

  return query
    select v_errand.id,
           v_errand.requester_account_id,
           v_errand.status,
           v_previous,
           true,
           v_errand.updated_at;
end;
$$;

comment on function errands.record_delivery_progress(uuid, uuid) is
  'Assigned-provider-only idempotent errand ASSIGNED -> IN_PROGRESS transition with append-only event; called in the delivery progress transaction.';

revoke all on function errands.record_delivery_progress(uuid, uuid) from public;
grant execute on function errands.record_delivery_progress(uuid, uuid) to hivorr_api;

-- Provider delivery completion: IN_PROGRESS -> DELIVERED (idempotent in
-- DELIVERED). The errand trigger records delivered_at server-side; the event
-- is appended only on the real transition.
create function errands.record_delivery_completion(
  p_errand_id uuid,
  p_provider_account_id uuid
)
returns table (
  id uuid,
  requester_account_id uuid,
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
  v_errand errands.errand_requests%rowtype;
  v_previous text;
begin
  if platform.current_account_id() is null
     or p_provider_account_id is distinct from platform.current_account_id() then
    raise exception 'errand_delivery_provider_mismatch' using errcode = '42501';
  end if;

  select r.* into v_errand
    from errands.errand_requests r
   where r.id = p_errand_id
   for update;
  if not found then
    raise exception 'errand_not_found' using errcode = 'P0002';
  end if;
  if v_errand.assigned_provider_account_id is distinct from p_provider_account_id then
    raise exception 'errand_delivery_provider_mismatch' using errcode = '42501';
  end if;

  v_previous := v_errand.status;
  if v_previous = 'DELIVERED' then
    return query
      select v_errand.id,
             v_errand.requester_account_id,
             v_errand.status,
             v_previous,
             false,
             v_errand.delivered_at,
             v_errand.updated_at;
    return;
  end if;
  if v_previous <> 'IN_PROGRESS' then
    raise exception 'errand_delivery_completion_invalid: %', v_previous
      using errcode = '23514';
  end if;

  update errands.errand_requests r
     set status = 'DELIVERED'
   where r.id = p_errand_id
   returning r.* into v_errand;

  insert into errands.errand_events (errand_id, status, summary, actor_account_id)
  values (p_errand_id, 'DELIVERED', 'Errand delivered', p_provider_account_id);

  return query
    select v_errand.id,
           v_errand.requester_account_id,
           v_errand.status,
           v_previous,
           true,
           v_errand.delivered_at,
           v_errand.updated_at;
end;
$$;

comment on function errands.record_delivery_completion(uuid, uuid) is
  'Assigned-provider-only idempotent errand IN_PROGRESS -> DELIVERED transition with server delivered_at and append-only event; called in the delivery completion transaction.';

revoke all on function errands.record_delivery_completion(uuid, uuid) from public;
grant execute on function errands.record_delivery_completion(uuid, uuid) to hivorr_api;

-- Participant-safe lifecycle projection: requester or assigned provider only.
-- Never returns exact addresses, contact details, description or cancellation
-- reason (those live only in the owner-only details table).
create function errands.errand_participant_lifecycle(p_errand_id uuid)
returns table (
  id uuid,
  status text,
  title text,
  pickup_area text,
  dropoff_area text,
  weight_kg numeric,
  distance_km numeric,
  quoted_fee_amount numeric,
  quoted_rider_payout numeric,
  currency text,
  refund_route text,
  submitted_at timestamptz,
  delivered_at timestamptz,
  confirmed_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id,
         r.status,
         r.title,
         r.pickup_area,
         r.dropoff_area,
         r.weight_kg,
         r.distance_km,
         r.quoted_fee_amount,
         r.quoted_rider_payout,
         r.currency,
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
     and platform.current_account_id() is not null
     and (
       r.requester_account_id = platform.current_account_id()
       or r.assigned_provider_account_id = platform.current_account_id()
     )
$$;

comment on function errands.errand_participant_lifecycle(uuid) is
  'Participant-only minimal errand lifecycle projection (requester or assigned provider); no exact address, contact, description or cancellation reason.';

revoke all on function errands.errand_participant_lifecycle(uuid) from public;
grant execute on function errands.errand_participant_lifecycle(uuid) to hivorr_api;

-- Participant-safe append-only status history: requester or assigned provider
-- only. Actor account ids are not projected (only event id/status/summary/time).
create function errands.errand_participant_events(p_errand_id uuid)
returns table (
  id uuid,
  errand_id uuid,
  status text,
  summary text,
  occurred_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id,
         e.errand_id,
         e.status,
         e.summary,
         e.occurred_at
    from errands.errand_events e
    join errands.errand_requests r on r.id = e.errand_id
   where e.errand_id = p_errand_id
     and platform.current_account_id() is not null
     and (
       r.requester_account_id = platform.current_account_id()
       or r.assigned_provider_account_id = platform.current_account_id()
     )
   order by e.occurred_at asc, e.id asc
$$;

comment on function errands.errand_participant_events(uuid) is
  'Participant-only append-only errand status history (requester or assigned provider); minimal event fields only.';

revoke all on function errands.errand_participant_events(uuid) from public;
grant execute on function errands.errand_participant_events(uuid) to hivorr_api;
