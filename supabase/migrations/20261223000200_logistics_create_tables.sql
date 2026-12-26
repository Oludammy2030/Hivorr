-- Logistics provider profile schema, availability history and row-level
-- security (EP-04-015).
--
-- Tables:
--   * logistics.provider_profiles            one owner-scoped provider profile
--                                            per account (display name, service
--                                            area, transport type, availability,
--                                            server-owned active flag);
--   * logistics.provider_availability_events append-only availability/status
--                                            history owned through the profile.
--
-- Structure implements:
--   * D-04-02 shared logistics supply model: provider supply profile is separate
--     from `errands.request`; visibility is gated in the request-pool service by
--     active `logistics.provide` + approved identity/logistics lanes + KYC
--     tier_1+; acceptance additionally requires a verified payout destination
--     (EP-04-020);
--   * D-04-07 distinct accounts: profile ownership is the authenticated account;
--   * G0-05 baseline: only a safe display name and free-text service area are
--     stored; no buyer/requester contact details or exact addresses;
--   * G0-08 interim retain-and-hold: no profile delete path; availability
--     events are append-only.
--
-- No request-pool table is persisted here: the pool is a live read model over
-- the `market` and `errands` public read interfaces. No service module code,
-- endpoint, assignment, delivery leg or UI is added by this migration.

set local lock_timeout = '5s';

-- --- Tables -----------------------------------------------------------------

create table logistics.provider_profiles (
  id uuid primary key default platform.uuidv7(),
  account_id uuid not null unique references identity.accounts (id) on delete restrict,
  display_name text not null check (length(btrim(display_name)) between 2 and 120),
  service_area_text text not null check (length(btrim(service_area_text)) between 2 and 200),
  transport_type text not null check (transport_type in (
    'MOTORCYCLE',
    'BICYCLE',
    'CAR',
    'VAN',
    'TRUCK',
    'OTHER'
  )),
  availability text not null default 'OFFLINE' check (availability in (
    'AVAILABLE',
    'BUSY',
    'OFFLINE'
  )),
  active boolean not null default true,
  availability_changed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table logistics.provider_profiles is
  'Owner-scoped logistics provider supply profile. One profile per account; the owner is always the authenticated account and profile active status is server-owned.';
comment on column logistics.provider_profiles.account_id is
  'Owning provider account; immutable after insert and never transferable.';
comment on column logistics.provider_profiles.service_area_text is
  'Owner-managed service area label (not a buyer/requester address); kept out of logs and pool projections.';
comment on column logistics.provider_profiles.availability is
  'Provider-declared availability: AVAILABLE, BUSY or OFFLINE. Availability changes append a retained status event.';
comment on column logistics.provider_profiles.active is
  'Server-owned profile active flag; true when the profile exists and is not deactivated by platform status. Clients never set this field.';
comment on column logistics.provider_profiles.availability_changed_at is
  'Server timestamp of the most recent availability/status change.';

create index provider_profiles_availability_idx
  on logistics.provider_profiles (availability, transport_type, account_id)
  where active;

create table logistics.provider_availability_events (
  id uuid primary key default platform.uuidv7(),
  provider_profile_id uuid not null references logistics.provider_profiles (id) on delete restrict,
  provider_account_id uuid not null references identity.accounts (id) on delete restrict,
  availability text not null check (availability in ('AVAILABLE', 'BUSY', 'OFFLINE')),
  previous_availability text check (
    previous_availability is null
    or previous_availability in ('AVAILABLE', 'BUSY', 'OFFLINE')
  ),
  actor_account_id uuid not null references identity.accounts (id) on delete restrict,
  occurred_at timestamptz not null default now(),
  check (previous_availability is null or previous_availability <> availability)
);

comment on table logistics.provider_availability_events is
  'Append-only provider availability/status history. No update or delete path exists under G0-08 retain-and-hold.';
comment on column logistics.provider_availability_events.previous_availability is
  'Previous availability value; null only on the initial profile status event.';
comment on column logistics.provider_availability_events.actor_account_id is
  'Account that recorded the status change; must be the owning provider account.';

create index provider_availability_events_profile_idx
  on logistics.provider_availability_events (provider_profile_id, occurred_at asc, id asc);

-- --- Validation and append/retain functions ---------------------------------

create function private.validate_provider_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.display_name := btrim(new.display_name);
    new.service_area_text := btrim(new.service_area_text);
    new.active := true;
    new.availability_changed_at := now();
    return new;
  end if;

  if new.id <> old.id
     or new.account_id <> old.account_id
     or new.created_at <> old.created_at then
    raise exception 'provider_profile_identity_immutable' using errcode = '23514';
  end if;

  new.display_name := btrim(new.display_name);
  new.service_area_text := btrim(new.service_area_text);

  if new.active is distinct from old.active then
    raise exception 'provider_profile_active_immutable' using errcode = '23514';
  end if;

  if new.availability is distinct from old.availability then
    new.availability_changed_at := now();
  else
    new.availability_changed_at := old.availability_changed_at;
  end if;

  return new;
end;
$$;

comment on function private.validate_provider_profile() is
  'Trims profile text, owns the active flag, freezes account/identity fields and stamps availability changes server-side.';

create function private.validate_provider_availability_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid;
  v_availability text;
  v_previous text;
begin
  select p.account_id, p.availability
    into v_account, v_availability
    from logistics.provider_profiles p
   where p.id = new.provider_profile_id;
  if not found then
    raise exception 'provider_profile_not_found' using errcode = '23503';
  end if;

  if new.actor_account_id <> v_account then
    raise exception 'provider_availability_owner_only' using errcode = '23514';
  end if;

  new.provider_account_id := v_account;
  new.availability := btrim(new.availability);
  if new.previous_availability is not null then
    new.previous_availability := btrim(new.previous_availability);
  end if;

  if new.availability is distinct from v_availability then
    raise exception 'provider_availability_state_mismatch' using errcode = '23514';
  end if;

  select e.availability
    into v_previous
    from logistics.provider_availability_events e
   where e.provider_profile_id = new.provider_profile_id
   order by e.occurred_at desc, e.id desc
   limit 1;
  if not found then
    if new.previous_availability is not null then
      raise exception 'provider_availability_previous_invalid' using errcode = '23514';
    end if;
  elsif new.previous_availability is distinct from v_previous then
    raise exception 'provider_availability_previous_invalid' using errcode = '23514';
  end if;

  if new.previous_availability is not distinct from new.availability then
    raise exception 'provider_availability_unchanged' using errcode = '23514';
  end if;

  return new;
end;
$$;

comment on function private.validate_provider_availability_event() is
  'Requires each append-only availability event to match the profile owner, current availability and previous event state.';

create function private.reject_logistics_append_only()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'logistics_record_append_only' using errcode = '42501';
end;
$$;

comment on function private.reject_logistics_append_only() is
  'Rejects update/delete of append-only logistics availability events under retain-and-hold.';

create function private.reject_logistics_retained()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'logistics_record_retained' using errcode = '42501';
end;
$$;

comment on function private.reject_logistics_retained() is
  'Rejects hard deletion of retained logistics provider profiles under G0-08 retain-and-hold.';

-- --- Triggers ---------------------------------------------------------------

create trigger provider_profiles_touch_updated_at
before update on logistics.provider_profiles
for each row execute function platform.touch_updated_at();
create trigger provider_profiles_validate
before insert or update on logistics.provider_profiles
for each row execute function private.validate_provider_profile();
create trigger provider_availability_events_validate
before insert on logistics.provider_availability_events
for each row execute function private.validate_provider_availability_event();
create trigger provider_availability_events_append_only
before update or delete on logistics.provider_availability_events
for each row execute function private.reject_logistics_append_only();
create trigger provider_profiles_retain
before delete on logistics.provider_profiles
for each row execute function private.reject_logistics_retained();

-- --- Row-level security -----------------------------------------------------

alter table logistics.provider_profiles enable row level security;
alter table logistics.provider_profiles force row level security;
alter table logistics.provider_availability_events enable row level security;
alter table logistics.provider_availability_events force row level security;

revoke all on logistics.provider_profiles from public;
revoke all on logistics.provider_availability_events from public;

create policy provider_profiles_select on logistics.provider_profiles
  for select using (account_id = platform.current_account_id());
create policy provider_profiles_insert on logistics.provider_profiles
  for insert with check (account_id = platform.current_account_id());
create policy provider_profiles_update on logistics.provider_profiles
  for update
  using (account_id = platform.current_account_id())
  with check (account_id = platform.current_account_id());

create policy provider_availability_events_select on logistics.provider_availability_events
  for select using (
    exists (
      select 1 from logistics.provider_profiles p
       where p.id = provider_profile_id
         and p.account_id = platform.current_account_id()
    )
  );
create policy provider_availability_events_insert on logistics.provider_availability_events
  for insert with check (
    provider_account_id = platform.current_account_id()
    and actor_account_id = platform.current_account_id()
    and exists (
      select 1 from logistics.provider_profiles p
       where p.id = provider_profile_id
         and p.account_id = platform.current_account_id()
    )
  );

-- --- Grants -----------------------------------------------------------------

grant usage on schema logistics to hivorr_api;

grant select on logistics.provider_profiles to hivorr_api;
grant insert (account_id, display_name, service_area_text, transport_type, availability)
  on logistics.provider_profiles to hivorr_api;
grant update (display_name, service_area_text, transport_type, availability)
  on logistics.provider_profiles to hivorr_api;

grant select on logistics.provider_availability_events to hivorr_api;
grant insert (
  provider_profile_id,
  provider_account_id,
  availability,
  previous_availability,
  actor_account_id
) on logistics.provider_availability_events to hivorr_api;
