-- G4-005 (M-07 / DB-EP04-06): bind logistics dispatch helpers to caller
-- eligibility and worker/caller-bound expiry/cancel paths.
--
-- * public_dispatch_provider_profiles / public_active_assignment_provider_ids
--   now require the dispatch context and return rows only to the request owner
--   (buyer/requester) or a provider holding an OFFERED/ACCEPTED/IN_PROGRESS
--   assignment for that context.
-- * public_context_active_assignment returns true only for the same eligible
--   caller/context; every other caller receives false.
-- * cancel_competing_dispatch_offers is bound to the winning provider and the
--   ACCEPTED assignment being cancelled around; other callers are refused 42501.
-- * expire_due_dispatch_offers remains available to the worker role and to an
--   API caller who holds an active/offered assignment for the context (the
--   expired-offer acceptance path); all other API callers are refused 42501.
--
-- All functions stay SECURITY DEFINER with pinned search_path and explicit
-- least-privilege execute grants.

drop function if exists logistics.public_dispatch_provider_profiles();
drop function if exists logistics.public_active_assignment_provider_ids(uuid[]);

create function logistics.public_dispatch_provider_profiles(
  p_context_type text,
  p_context_id uuid
)
returns table (
  account_id uuid,
  service_area_text text,
  transport_type text,
  availability text,
  active boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.account_id,
         p.service_area_text,
         p.transport_type,
         p.availability,
         p.active
    from logistics.provider_profiles p
   where platform.current_account_id() is not null
     and (
       (
         p_context_type = 'order'
         and exists (
           select 1
             from market.orders o
            where o.id = p_context_id
              and o.buyer_account_id = platform.current_account_id()
         )
       )
       or (
         p_context_type = 'errand'
         and exists (
           select 1
             from errands.errand_requests r
            where r.id = p_context_id
              and r.requester_account_id = platform.current_account_id()
         )
       )
       or exists (
         select 1
           from logistics.assignments a
          where a.context_type = p_context_type
            and a.context_id = p_context_id
            and a.provider_account_id = platform.current_account_id()
            and a.status in ('OFFERED', 'ACCEPTED', 'IN_PROGRESS')
       )
     )
   order by p.account_id asc
$$;

comment on function logistics.public_dispatch_provider_profiles(text, uuid) is
  'Owner-managed supply profiles for server-side deterministic dispatch candidate evaluation only, returned only to the request owner or a provider with an active/offered assignment for that context (account id, service area, transport, availability, active); no display name or contact data.';

revoke all on function logistics.public_dispatch_provider_profiles(text, uuid) from public;
grant execute on function logistics.public_dispatch_provider_profiles(text, uuid) to hivorr_api;

create function logistics.public_active_assignment_provider_ids(
  p_context_type text,
  p_context_id uuid,
  p_account_ids uuid[]
)
returns table (
  account_id uuid
)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct a.provider_account_id as account_id
    from logistics.assignments a
   where a.provider_account_id = any(p_account_ids)
     and a.status in ('ACCEPTED', 'IN_PROGRESS')
     and platform.current_account_id() is not null
     and (
       (
         p_context_type = 'order'
         and exists (
           select 1
             from market.orders o
            where o.id = p_context_id
              and o.buyer_account_id = platform.current_account_id()
         )
       )
       or (
         p_context_type = 'errand'
         and exists (
           select 1
             from errands.errand_requests r
            where r.id = p_context_id
              and r.requester_account_id = platform.current_account_id()
         )
       )
       or exists (
         select 1
           from logistics.assignments c
          where c.context_type = p_context_type
            and c.context_id = p_context_id
            and c.provider_account_id = platform.current_account_id()
            and c.status in ('OFFERED', 'ACCEPTED', 'IN_PROGRESS')
       )
     )
   order by a.provider_account_id
$$;

comment on function logistics.public_active_assignment_provider_ids(text, uuid, uuid[]) is
  'Returns only supplied provider account ids that currently hold an active (ACCEPTED/IN_PROGRESS) assignment, only for the request owner or a provider with an active/offered assignment for the supplied dispatch context; dispatch eligibility input only.';

revoke all on function logistics.public_active_assignment_provider_ids(text, uuid, uuid[]) from public;
grant execute on function logistics.public_active_assignment_provider_ids(text, uuid, uuid[]) to hivorr_api;

create or replace function logistics.public_context_active_assignment(
  p_context_type text,
  p_context_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (
    platform.current_account_id() is not null
    and (
      (
        p_context_type = 'order'
        and exists (
          select 1
            from market.orders o
           where o.id = p_context_id
             and o.buyer_account_id = platform.current_account_id()
        )
      )
      or (
        p_context_type = 'errand'
        and exists (
          select 1
            from errands.errand_requests r
           where r.id = p_context_id
             and r.requester_account_id = platform.current_account_id()
        )
      )
      or exists (
        select 1
          from logistics.assignments c
         where c.context_type = p_context_type
           and c.context_id = p_context_id
           and c.provider_account_id = platform.current_account_id()
      )
    )
    and exists (
      select 1
        from logistics.assignments a
       where a.context_type = p_context_type
         and a.context_id = p_context_id
         and a.status in ('ACCEPTED', 'IN_PROGRESS')
    )
  )
$$;

comment on function logistics.public_context_active_assignment(text, uuid) is
  'Boolean-only check that a request context already has an accepted/in-progress assignment, returned true only to the request owner or a provider with an active/offered assignment for that context; false for other callers.';

revoke all on function logistics.public_context_active_assignment(text, uuid) from public;
grant execute on function logistics.public_context_active_assignment(text, uuid) to hivorr_api;

create or replace function logistics.cancel_competing_dispatch_offers(
  p_winning_assignment_id uuid
)
returns table (
  id uuid,
  context_type text,
  context_id uuid,
  provider_account_id uuid,
  cancelled_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_context_type text;
  v_context_id uuid;
begin
  if platform.current_account_id() is null
     or not exists (
       select 1
         from logistics.assignments a
        where a.id = p_winning_assignment_id
          and a.status = 'ACCEPTED'
          and a.provider_account_id = platform.current_account_id()
     ) then
    raise exception 'dispatch_cancel_forbidden' using errcode = '42501';
  end if;

  select a.context_type, a.context_id
    into v_context_type, v_context_id
    from logistics.assignments a
   where a.id = p_winning_assignment_id
     and a.status = 'ACCEPTED';
  if not found then
    return;
  end if;

  return query
    update logistics.assignments a
       set status = 'CANCELLED'
     where a.context_type = v_context_type
       and a.context_id = v_context_id
       and a.id <> p_winning_assignment_id
       and a.status = 'OFFERED'
     returning a.id, a.context_type, a.context_id, a.provider_account_id, a.cancelled_at;
end;
$$;

comment on function logistics.cancel_competing_dispatch_offers(uuid) is
  'After the winning provider accepts an offer, cancels remaining OFFERED offers for the same request atomically and returns their ids/provider ids for audit and outbox; callers must be the ACCEPTED assignment provider (42501 otherwise).';

revoke all on function logistics.cancel_competing_dispatch_offers(uuid) from public;
grant execute on function logistics.cancel_competing_dispatch_offers(uuid) to hivorr_api;

create or replace function logistics.expire_due_dispatch_offers(
  p_context_type text,
  p_context_id uuid,
  p_due_at timestamptz,
  p_limit integer
)
returns table (
  id uuid,
  context_type text,
  context_id uuid,
  provider_account_id uuid,
  requester_account_id uuid,
  seller_account_id uuid,
  expires_at timestamptz,
  reassignment_hint_needed boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 100), 500));
  v_is_worker boolean := pg_has_role(session_user, 'hivorr_worker', 'USAGE');
  v_due_at timestamptz := case
    when pg_has_role(session_user, 'hivorr_worker', 'USAGE') then coalesce(p_due_at, now())
    else now()
  end;
  r record;
  v_hint boolean;
begin
  if not (
    v_is_worker
    or (
      platform.current_account_id() is not null
      and exists (
        select 1
          from logistics.assignments a
         where a.context_type = p_context_type
           and a.context_id = p_context_id
           and a.provider_account_id = platform.current_account_id()
           and a.status in ('OFFERED', 'ACCEPTED', 'IN_PROGRESS')
      )
    )
  ) then
    raise exception 'dispatch_expiry_forbidden' using errcode = '42501';
  end if;

  for r in
    select a.id,
           a.context_type,
           a.context_id,
           a.provider_account_id,
           a.requester_account_id,
           a.seller_account_id,
           a.expires_at
      from logistics.assignments a
     where a.context_type = p_context_type
       and a.context_id = p_context_id
       and a.status = 'OFFERED'
       and a.expires_at is not null
       and a.expires_at <= v_due_at
     order by a.expires_at asc, a.id asc
     limit v_limit
     for update skip locked
  loop
    update logistics.assignments a
       set status = 'EXPIRED'
     where a.id = r.id;

    select not exists (
      select 1
        from logistics.assignments active
       where active.context_type = r.context_type
         and active.context_id = r.context_id
         and active.status in ('ACCEPTED', 'IN_PROGRESS')
    )
      into v_hint;

    return query
      select r.id,
             r.context_type,
             r.context_id,
             r.provider_account_id,
             r.requester_account_id,
             r.seller_account_id,
             r.expires_at,
             v_hint;
  end loop;
end;
$$;

comment on function logistics.expire_due_dispatch_offers(text, uuid, timestamptz, integer) is
  'Idempotent scheduled expiry of OFFERED dispatch offers for one request due at/before p_due_at (worker role) or now() (API caller holding an OFFERED/ACCEPTED/IN_PROGRESS assignment for that context; API caller cannot pass a future due time); 42501 otherwise; returns each newly expired row and whether a reassignment hint should be emitted.';

revoke all on function logistics.expire_due_dispatch_offers(text, uuid, timestamptz, integer)
  from public;
grant execute on function logistics.expire_due_dispatch_offers(text, uuid, timestamptz, integer)
  to hivorr_api, hivorr_worker;
