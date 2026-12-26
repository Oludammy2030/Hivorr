-- Logistics dispatch assignments, provider dispatch read model and
-- concurrency-safe acceptance helpers (EP-04-020).
--
-- A dispatch broadcast creates one OFFERED assignment per ranked eligible
-- provider, with a server-owned expiry window. Offers are not active
-- assignments; acceptance promotes exactly one offer to ACCEPTED per
-- order/errand and per provider, enforced by partial unique indexes plus the
-- request-row lock in the owning market/errands assignment function.
--
-- Recorded rules:
--   * D-04-02/TG-03: candidates require active logistics.provide, approved
--     identity/logistics lanes, KYC tier_1+, verified payout destination,
--     active/available provider profile, service-area/transport match and
--     radius membership; unapproved/ineligible providers cannot see or accept;
--   * D-04-07: provider/requester/seller accounts are distinct (structural
--     checks plus self-request exclusion in the dispatch engine);
--   * G0-05 baseline: assignments carry no exact address/contact details;
--     dispatch reads only pool-safe areas and no coordinates are persisted;
--   * G0-08 retain-and-hold: assignments are retained and never deleted;
--     only status transitions are allowed through the API grant.
--
-- No dispatch worker, delivery leg, tracking event, proof of delivery or
-- ledger posting is added here. Provider/pool/assignment RLS is forced and
-- explicit account predicates remain mandatory (C18).

set local lock_timeout = '5s';

-- --- Dispatch provider read model and definer access ------------------------

create policy provider_profiles_definer_select on logistics.provider_profiles
  for select to hivorr_migrator, postgres using (true);

-- --- Assignments table ------------------------------------------------------

create table logistics.assignments (
  id uuid primary key default platform.uuidv7(),
  context_type text not null check (context_type in ('order', 'errand')),
  context_id uuid not null,
  provider_account_id uuid not null references identity.accounts (id) on delete restrict,
  requester_account_id uuid not null references identity.accounts (id) on delete restrict,
  seller_account_id uuid references identity.accounts (id) on delete restrict,
  status text not null default 'OFFERED' check (status in (
    'OFFERED',
    'ACCEPTED',
    'IN_PROGRESS',
    'COMPLETED',
    'CANCELLED',
    'EXPIRED'
  )),
  offered_at timestamptz not null default now(),
  accepted_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (provider_account_id <> requester_account_id),
  check (seller_account_id is null or provider_account_id <> seller_account_id),
  check (
    (context_type = 'order' and seller_account_id is not null)
    or (context_type = 'errand' and seller_account_id is null)
  ),
  check (expires_at is null or expires_at > offered_at),
  check (
    status not in ('ACCEPTED', 'IN_PROGRESS', 'COMPLETED')
    or accepted_at is not null
  ),
  check (
    status not in ('IN_PROGRESS', 'COMPLETED')
    or started_at is not null
  ),
  check (status <> 'COMPLETED' or completed_at is not null),
  check (status <> 'CANCELLED' or cancelled_at is not null),
  check (
    status <> 'OFFERED'
    or (
      accepted_at is null
      and started_at is null
      and completed_at is null
      and cancelled_at is null
    )
  )
);

comment on table logistics.assignments is
  'Dispatch offers and rider assignments for Buy orders and Errands. OFFERED rows are ranked-provider offers; only one ACCEPTED/IN_PROGRESS assignment may exist per context and per provider (partial unique indexes).';
comment on column logistics.assignments.context_type is
  'Polymorphic request reference kind: order (market.orders) or errand (errands.errand_requests).';
comment on column logistics.assignments.context_id is
  'Request identifier in the referenced owning module; validated by the public dispatch context/assignment functions.';
comment on column logistics.assignments.provider_account_id is
  'Provider account offered/assigned; immutable, distinct from requester/buyer and seller, and RLS-scoped to that provider (plus owning parties for reads).';
comment on column logistics.assignments.requester_account_id is
  'Requester/buyer account snapshot from the owning request; immutable and distinct from the provider.';
comment on column logistics.assignments.seller_account_id is
  'Seller account snapshot for Buy orders (null for errands); immutable and distinct from the provider.';
comment on column logistics.assignments.status is
  'OFFERED -> ACCEPTED/CANCELLED/EXPIRED; ACCEPTED -> IN_PROGRESS/CANCELLED; IN_PROGRESS -> COMPLETED. Constrained by trigger.';
comment on column logistics.assignments.expires_at is
  'Server-owned offer expiry (DB clock + DISPATCH_OFFER_TTL_SECONDS); acceptance is refused after expiry and the timeout worker expires offers deterministically.';
comment on column logistics.assignments.cancelled_at is
  'Server timestamp when an offer or assignment is cancelled (for example when another provider accepts first).';

create unique index assignments_one_offered_per_provider_context_idx
  on logistics.assignments (context_type, context_id, provider_account_id)
  where status = 'OFFERED';
create unique index assignments_one_active_per_context_idx
  on logistics.assignments (context_type, context_id)
  where status in ('ACCEPTED', 'IN_PROGRESS');
create unique index assignments_one_active_per_provider_idx
  on logistics.assignments (provider_account_id)
  where status in ('ACCEPTED', 'IN_PROGRESS');
create index assignments_context_idx
  on logistics.assignments (context_type, context_id, status);
create index assignments_provider_idx
  on logistics.assignments (provider_account_id, status, offered_at desc);
create index assignments_expiry_idx
  on logistics.assignments (expires_at asc, id asc)
  where status = 'OFFERED' and expires_at is not null;

-- --- Validation, transition and retain functions ---------------------------

create function private.logistics_assignment_transition_allowed(
  p_from text,
  p_to text
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_from = p_to then true
    when p_from = 'OFFERED' and p_to in ('ACCEPTED', 'CANCELLED', 'EXPIRED') then true
    when p_from = 'ACCEPTED' and p_to in ('IN_PROGRESS', 'CANCELLED') then true
    when p_from = 'IN_PROGRESS' and p_to = 'COMPLETED' then true
    else false
  end
$$;

comment on function private.logistics_assignment_transition_allowed(text, text) is
  'Assignment status transition table mirroring ASSIGNMENT_STATUSES; offers never reactivate after cancellation/expiry and terminal states are final.';

create function private.validate_logistics_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'OFFERED' then
      raise exception 'logistics_assignment_initial_status_invalid' using errcode = '23514';
    end if;
    new.offered_at := coalesce(new.offered_at, now());
    new.accepted_at := null;
    new.started_at := null;
    new.completed_at := null;
    new.cancelled_at := null;
    return new;
  end if;

  if new.id <> old.id
     or new.context_type <> old.context_type
     or new.context_id <> old.context_id
     or new.provider_account_id <> old.provider_account_id
     or new.requester_account_id <> old.requester_account_id
     or new.seller_account_id is distinct from old.seller_account_id
     or new.offered_at <> old.offered_at
     or new.expires_at is distinct from old.expires_at
     or new.created_at <> old.created_at then
    raise exception 'logistics_assignment_identity_immutable' using errcode = '23514';
  end if;

  if new.accepted_at is distinct from old.accepted_at
     or new.started_at is distinct from old.started_at
     or new.completed_at is distinct from old.completed_at
     or new.cancelled_at is distinct from old.cancelled_at then
    raise exception 'logistics_assignment_timestamps_server_owned' using errcode = '23514';
  end if;

  if new.status is distinct from old.status then
    if not private.logistics_assignment_transition_allowed(old.status, new.status) then
      raise exception 'logistics_assignment_transition_invalid: % -> %', old.status, new.status
        using errcode = '23514';
    end if;

    if new.status = 'ACCEPTED' then
      if old.expires_at is not null and old.expires_at <= now() then
        raise exception 'assignment_offer_expired' using errcode = '23514';
      end if;
      new.accepted_at := now();
    elsif new.status = 'IN_PROGRESS' then
      new.started_at := now();
    elsif new.status = 'COMPLETED' then
      new.completed_at := now();
    elsif new.status = 'CANCELLED' then
      new.cancelled_at := now();
    end if;
  end if;

  return new;
end;
$$;

comment on function private.validate_logistics_assignment() is
  'Starts offers in OFFERED, freezes context/party identity/terms/timestamps, enforces legal transitions, rejects expired acceptances and stamps server lifecycle times.';

create trigger assignments_touch_updated_at
before update on logistics.assignments
for each row execute function platform.touch_updated_at();
create trigger assignments_validate
before insert or update on logistics.assignments
for each row execute function private.validate_logistics_assignment();
create trigger assignments_retain
before delete on logistics.assignments
for each row execute function private.reject_logistics_retained();

-- --- Narrow definer functions -----------------------------------------------

create function logistics.public_dispatch_provider_profiles()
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
   order by p.account_id asc
$$;

comment on function logistics.public_dispatch_provider_profiles() is
  'Owner-managed supply profiles for server-side deterministic dispatch candidate evaluation only (account id, service area, transport, availability, active); no display name or contact data.';

revoke all on function logistics.public_dispatch_provider_profiles() from public;
grant execute on function logistics.public_dispatch_provider_profiles() to hivorr_api;

create function logistics.public_active_assignment_provider_ids(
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
   order by a.provider_account_id
$$;

comment on function logistics.public_active_assignment_provider_ids(uuid[]) is
  'Returns only supplied provider account ids that currently hold an active (ACCEPTED/IN_PROGRESS) assignment; dispatch eligibility input only.';

revoke all on function logistics.public_active_assignment_provider_ids(uuid[]) from public;
grant execute on function logistics.public_active_assignment_provider_ids(uuid[]) to hivorr_api;

create function logistics.public_context_active_assignment(
  p_context_type text,
  p_context_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from logistics.assignments a
     where a.context_type = p_context_type
       and a.context_id = p_context_id
       and a.status in ('ACCEPTED', 'IN_PROGRESS')
  )
$$;

comment on function logistics.public_context_active_assignment(text, uuid) is
  'Boolean-only check that a request context already has an accepted/in-progress assignment; used to return a stable already-assigned conflict.';

revoke all on function logistics.public_context_active_assignment(text, uuid) from public;
grant execute on function logistics.public_context_active_assignment(text, uuid) to hivorr_api;

create function logistics.cancel_competing_dispatch_offers(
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
  'After one offer is accepted, cancels remaining OFFERED offers for the same request atomically and returns their ids/provider ids for audit and outbox.';

revoke all on function logistics.cancel_competing_dispatch_offers(uuid) from public;
grant execute on function logistics.cancel_competing_dispatch_offers(uuid) to hivorr_api;

create function logistics.expire_due_dispatch_offers(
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
  r record;
  v_hint boolean;
begin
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
       and a.expires_at <= coalesce(p_due_at, now())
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
  'Idempotent scheduled expiry of OFFERED dispatch offers for one request due at/before p_due_at; returns each newly expired row and whether a reassignment hint should be emitted.';

revoke all on function logistics.expire_due_dispatch_offers(text, uuid, timestamptz, integer)
  from public;
grant execute on function logistics.expire_due_dispatch_offers(text, uuid, timestamptz, integer)
  to hivorr_api, hivorr_worker;

-- --- Row-level security -----------------------------------------------------

alter table logistics.assignments enable row level security;
alter table logistics.assignments force row level security;

revoke all on logistics.assignments from public;

create policy assignments_select on logistics.assignments
  for select using (
    provider_account_id = platform.current_account_id()
    or requester_account_id = platform.current_account_id()
    or seller_account_id = platform.current_account_id()
  );
create policy assignments_insert on logistics.assignments
  for insert with check (
    requester_account_id = platform.current_account_id()
    and status = 'OFFERED'
  );
create policy assignments_update on logistics.assignments
  for update
  using (provider_account_id = platform.current_account_id())
  with check (provider_account_id = platform.current_account_id());

create policy assignments_definer_select on logistics.assignments
  for select to hivorr_migrator, postgres using (true);
create policy assignments_definer_update on logistics.assignments
  for update to hivorr_migrator, postgres using (true) with check (true);

-- --- Grants -----------------------------------------------------------------

grant select on logistics.assignments to hivorr_api;
grant insert (
  context_type,
  context_id,
  provider_account_id,
  requester_account_id,
  seller_account_id,
  status,
  offered_at,
  expires_at
) on logistics.assignments to hivorr_api;
grant update (status) on logistics.assignments to hivorr_api;
