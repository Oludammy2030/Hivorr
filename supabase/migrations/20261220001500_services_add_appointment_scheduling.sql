-- Appointment scheduling and advisory professional availability (EP-03-023,
-- G0-06 decided 2026-12-20).
--
-- Appointments remain UTC `timestamptz` rows with an explicit IANA timezone.
-- The migration adds:
--   * reason columns and database checks for reschedule/cancellation;
--   * a validation trigger enforcing participant creators, terminal
--     immutability, active-status overlap serialization per participant and
--     UTC-safe interval overlap, as a backstop to the service checks;
--   * `services.availability_windows` as advisory IANA-local windows with
--     owner-only forced RLS;
--   * a `superseded_at` marker on `platform.outbox` so a rescheduled or
--     cancelled appointment's pending `appointment.reminder` event is updated
--     or retired instead of leaving a stale reminder claimable.
--
-- No map, geo-radius, routing or dispatch behaviour is added.

set local lock_timeout = '5s';

-- --- Platform outbox: superseded reminder events ----------------------------

alter table platform.outbox
  add column superseded_at timestamptz;

comment on column platform.outbox.superseded_at is
  'Set when a pending event is replaced or cancelled by its aggregate owner (for example an appointment reschedule/cancellation); the row is retained for inspection and never claimed by the worker.';

drop index if exists platform.outbox_claimable_idx;

create index outbox_claimable_idx
  on platform.outbox (available_at)
  where processed_at is null and dead_lettered_at is null and superseded_at is null;

create or replace function platform.outbox_health()
returns table (
  pending bigint,
  leased bigint,
  dead_lettered bigint,
  oldest_pending_at timestamptz
)
language sql
security definer
stable
set search_path = platform, pg_temp
as $$
  select
    count(*) filter (
      where processed_at is null
        and dead_lettered_at is null
        and superseded_at is null
    ),
    count(*) filter (
      where processed_at is null
        and dead_lettered_at is null
        and superseded_at is null
        and locked_at is not null
        and locked_at > now() - interval '5 minutes'
    ),
    count(*) filter (where dead_lettered_at is not null),
    min(occurred_at) filter (
      where processed_at is null
        and dead_lettered_at is null
        and superseded_at is null
    )
  from platform.outbox
$$;

comment on function platform.outbox_health() is
  'Queue health counters; superseded events are retained but excluded from pending, leased and oldest-pending health.';

revoke all on function platform.outbox_health() from public;
grant execute on function platform.outbox_health() to hivorr_worker, hivorr_readonly;

-- --- Appointments: reasons, timezone format and scheduling constraints ------

alter table services.appointments
  add column reschedule_reason text,
  add column cancel_reason text;

comment on column services.appointments.reschedule_reason is
  'Required reason for the latest reschedule (G0-06); null until the appointment is rescheduled.';
comment on column services.appointments.cancel_reason is
  'Required reason for cancellation (G0-06); null until the appointment is cancelled.';

alter table services.appointments
  add constraint appointments_timezone_iana_check check (
    timezone = 'UTC'
    or (
      timezone ~ '^[A-Za-z][A-Za-z0-9_+-]*(/[A-Za-z0-9_+-]+)+$'
      and timezone !~ '^Etc/GMT'
    )
  ),
  add constraint appointments_reschedule_reason_check check (
    reschedule_reason is null
    or length(btrim(reschedule_reason)) between 3 and 1000
  ),
  add constraint appointments_cancel_reason_check check (
    cancel_reason is null
    or length(btrim(cancel_reason)) between 3 and 1000
  ),
  add constraint appointments_rescheduled_reason_required check (
    status <> 'RESCHEDULED' or reschedule_reason is not null
  ),
  add constraint appointments_cancelled_reason_required check (
    status <> 'CANCELLED' or cancel_reason is not null
  );

create function private.validate_services_appointment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client_id uuid;
  v_professional_id uuid;
  v_overlap boolean;
begin
  if new.ends_at <= new.starts_at then
    raise exception 'appointment_window_invalid' using errcode = '23514';
  end if;

  select e.client_account_id, e.professional_account_id
    into v_client_id, v_professional_id
    from services.engagements e
   where e.id = new.engagement_id;
  if not found then
    raise exception 'engagement_not_found' using errcode = '23503';
  end if;

  if new.created_by_account_id not in (v_client_id, v_professional_id) then
    raise exception 'appointment_creator_not_participant' using errcode = '23514';
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'SCHEDULED' then
      raise exception 'appointment_initial_status_invalid' using errcode = '23514';
    end if;
  else
    if new.engagement_id <> old.engagement_id
       or new.created_by_account_id <> old.created_by_account_id
       or new.created_at <> old.created_at then
      raise exception 'appointment_identity_immutable' using errcode = '23514';
    end if;
    if old.status in ('CANCELLED', 'COMPLETED') then
      raise exception 'appointment_terminal_immutable' using errcode = '23514';
    end if;
  end if;

  if new.status in ('SCHEDULED', 'RESCHEDULED') then
    -- Serialize active appointment writes for both participants in a
    -- deterministic account-id order, then enforce the no-overlap rule for
    -- either participant across all engagements.
    if v_client_id::text <= v_professional_id::text then
      perform pg_advisory_xact_lock(hashtextextended(v_client_id::text, 0));
      if v_professional_id <> v_client_id then
        perform pg_advisory_xact_lock(hashtextextended(v_professional_id::text, 0));
      end if;
    else
      perform pg_advisory_xact_lock(hashtextextended(v_professional_id::text, 0));
      perform pg_advisory_xact_lock(hashtextextended(v_client_id::text, 0));
    end if;

    select exists (
      select 1
        from services.appointments a
        join services.engagements e on e.id = a.engagement_id
       where a.id is distinct from new.id
         and a.status in ('SCHEDULED', 'RESCHEDULED')
         and (
           e.client_account_id in (v_client_id, v_professional_id)
           or e.professional_account_id in (v_client_id, v_professional_id)
         )
         and tstzrange(a.starts_at, a.ends_at, '[)')
             && tstzrange(new.starts_at, new.ends_at, '[)')
    ) into v_overlap;

    if v_overlap then
      raise exception 'appointment_overlap' using errcode = '23P01';
    end if;
  end if;

  if new.status = 'RESCHEDULED' and new.reschedule_reason is null then
    raise exception 'appointment_reschedule_reason_required' using errcode = '23514';
  end if;
  if new.status = 'CANCELLED' and new.cancel_reason is null then
    raise exception 'appointment_cancel_reason_required' using errcode = '23514';
  end if;

  return new;
end;
$$;

comment on function private.validate_services_appointment() is
  'Appointment scheduling gate: participant creator, terminal immutability, required reschedule/cancel reasons and no overlapping active appointments for either participant, serialized with per-account advisory locks.';

revoke all on function private.validate_services_appointment() from public;

create trigger appointments_validate
before insert or update on services.appointments
for each row execute function private.validate_services_appointment();

-- Narrow security-definer overlap read used by the services API. Appointment
-- RLS is participant-only, so a caller cannot see the counterparty's other
-- engagements directly; this helper returns only a boolean and requires the
-- caller to be one of the two participants passed by the engagement lookup.
create function services.appointment_overlap_exists(
  p_client_account_id uuid,
  p_professional_account_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_exclude_appointment_id uuid
)
returns boolean
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_overlap boolean;
begin
  if platform.current_account_id() is null then
    raise exception 'appointment_overlap_unauthenticated' using errcode = '42501';
  end if;
  if platform.current_account_id()
     not in (p_client_account_id, p_professional_account_id) then
    raise exception 'appointment_overlap_forbidden' using errcode = '42501';
  end if;

  select exists (
    select 1
      from services.appointments a
      join services.engagements e on e.id = a.engagement_id
     where (p_exclude_appointment_id is null or a.id <> p_exclude_appointment_id)
       and a.status in ('SCHEDULED', 'RESCHEDULED')
       and (
         e.client_account_id in (p_client_account_id, p_professional_account_id)
         or e.professional_account_id in (p_client_account_id, p_professional_account_id)
       )
       and tstzrange(a.starts_at, a.ends_at, '[)')
           && tstzrange(p_starts_at, p_ends_at, '[)')
  ) into v_overlap;

  return v_overlap;
end;
$$;

comment on function services.appointment_overlap_exists(uuid, uuid, timestamptz, timestamptz, uuid) is
  'Returns whether an active appointment for either engagement participant overlaps [p_starts_at, p_ends_at); caller must be one of the two participants.';

revoke all on function services.appointment_overlap_exists(uuid, uuid, timestamptz, timestamptz, uuid) from public;
grant execute on function services.appointment_overlap_exists(uuid, uuid, timestamptz, timestamptz, uuid)
  to hivorr_api;

grant update (reschedule_reason, cancel_reason)
  on services.appointments to hivorr_api;

-- --- Advisory availability windows ------------------------------------------

create table services.availability_windows (
  id uuid primary key default platform.uuidv7(),
  professional_account_id uuid not null references identity.accounts (id) on delete restrict,
  day_of_week smallint not null check (day_of_week between 1 and 7),
  local_start_time time not null,
  local_end_time time not null,
  timezone text not null check (
    length(btrim(timezone)) between 1 and 64
    and (
      timezone = 'UTC'
      or (
        timezone ~ '^[A-Za-z][A-Za-z0-9_+-]*(/[A-Za-z0-9_+-]+)+$'
        and timezone !~ '^Etc/GMT'
      )
    )
  ),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (local_end_time > local_start_time)
);

comment on table services.availability_windows is
  'Advisory professional availability windows in IANA-local day/time form (G0-06). Owner-only; never dispatches, matches or blocks scheduling.';
comment on column services.availability_windows.day_of_week is
  'ISO 8601 weekday: 1 = Monday through 7 = Sunday.';
comment on column services.availability_windows.local_start_time is
  'Local wall-clock start time in the window timezone (HH:mm, no offset).';
comment on column services.availability_windows.local_end_time is
  'Local wall-clock end time in the window timezone (HH:mm, no offset).';
comment on column services.availability_windows.timezone is
  'Required IANA timezone identifier for the local window.';

create index availability_windows_professional_idx
  on services.availability_windows (
    professional_account_id,
    active,
    day_of_week,
    local_start_time
  );

create trigger availability_windows_touch_updated_at
before update on services.availability_windows
for each row execute function platform.touch_updated_at();

alter table services.availability_windows enable row level security;
alter table services.availability_windows force row level security;

revoke all on services.availability_windows from public;

create policy availability_windows_select on services.availability_windows
  for select using (professional_account_id = platform.current_account_id());
create policy availability_windows_insert on services.availability_windows
  for insert with check (professional_account_id = platform.current_account_id());
create policy availability_windows_update on services.availability_windows
  for update
  using (professional_account_id = platform.current_account_id())
  with check (professional_account_id = platform.current_account_id());

grant select, insert on services.availability_windows to hivorr_api;
grant update (day_of_week, local_start_time, local_end_time, timezone, active)
  on services.availability_windows to hivorr_api;
grant select on services.availability_windows to hivorr_readonly;
