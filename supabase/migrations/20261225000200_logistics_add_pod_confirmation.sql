-- Proof-of-delivery confirmation code, mandatory photo rules and idempotent
-- completion support (EP-04-053, D-04-11 / G0-03).
--
-- Additive only:
--   * a forced-RLS confirmation-state table with column-scoped API grants and
--     assigned-rider/participant RLS policies (no security-definer helper outside
--     the private schema, no delete path); the service layer keeps explicit
--     participant checks and the database is the second line of defence;
--   * photo-only proof evidence (JPEG/PNG, 1-5 active/clean photos) enforced on
--     new inserts and at completion without breaking legacy evidence rows;
--   * completion requires a consumed confirmation code and at least one CLEAN
--     JPEG/PNG proof photo; FAILED/CANCELLED atomically invalidate the code;
--   * retain-and-hold remains in force (no delete path).
--
-- The cryptographic keyed hash derivation and constant-time comparison live in
-- Node (server/src/modules/logistics/pod-confirmation.ts); the database stores
-- only the keyed hash and server-owned attempt/lock/use/invalidation metadata.

set local lock_timeout = '5s';

-- --- Confirmation-state table ----------------------------------------------

create table logistics.delivery_confirmation_codes (
  delivery_id uuid primary key references logistics.deliveries (id) on delete restrict,
  code_hash text not null check (code_hash ~ '^[a-f0-9]{64}$'),
  key_id text not null check (key_id ~ '^[a-zA-Z0-9._-]{1,40}$'),
  failed_attempts integer not null default 0 check (failed_attempts between 0 and 5),
  locked_until timestamptz,
  used_at timestamptz,
  invalidated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((failed_attempts = 5) = (locked_until is not null)),
  check (used_at is null or invalidated_at is null),
  check (
    (used_at is null and invalidated_at is null)
    or (failed_attempts = 0 and locked_until is null)
  )
);

comment on table logistics.delivery_confirmation_codes is
  'Single-use D-04-11 proof-of-delivery confirmation state per delivery: keyed hash, key version, failed attempts, 15-minute lock, consumption and terminal invalidation. No plaintext code, no delete grant; column-scoped API grants under forced RLS and retain-and-hold.';
comment on column logistics.delivery_confirmation_codes.code_hash is
  'Keyed HMAC-SHA256 hash bound to delivery id and code; never a plaintext code and never exposed in projections or logs.';
comment on column logistics.delivery_confirmation_codes.key_id is
  'Confirmation key version used for derivation/verification; rotation requires matching configured key id and a controlled plan for active deliveries.';
comment on column logistics.delivery_confirmation_codes.failed_attempts is
  'Consecutive failed rider verification attempts (0-5); the fifth sets locked_until for 15 minutes.';
comment on column logistics.delivery_confirmation_codes.locked_until is
  'Database-clock lock expiry after five failed attempts; while in the future even the correct code is refused generically.';
comment on column logistics.delivery_confirmation_codes.used_at is
  'Server timestamp when the rider consumed the code for completion; null while unused.';
comment on column logistics.delivery_confirmation_codes.invalidated_at is
  'Server timestamp when the delivery was FAILED/CANCELLED and the code was invalidated; null otherwise.';

create index delivery_confirmation_codes_locked_idx
  on logistics.delivery_confirmation_codes (locked_until)
  where locked_until is not null;

create function private.validate_logistics_delivery_confirmation_code()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.failed_attempts <> 0
       or new.locked_until is not null
       or new.used_at is not null
       or new.invalidated_at is not null then
      raise exception 'delivery_confirmation_initial_state_invalid' using errcode = '23514';
    end if;
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;

  if new.delivery_id <> old.delivery_id
     or new.code_hash <> old.code_hash
     or new.key_id <> old.key_id
     or new.created_at <> old.created_at then
    raise exception 'delivery_confirmation_identity_immutable' using errcode = '23514';
  end if;
  if old.used_at is not null and new.used_at is distinct from old.used_at then
    raise exception 'delivery_confirmation_used_immutable' using errcode = '23514';
  end if;
  if old.invalidated_at is not null
     and new.invalidated_at is distinct from old.invalidated_at then
    raise exception 'delivery_confirmation_invalidated_immutable' using errcode = '23514';
  end if;
  if new.used_at is not null and old.used_at is null and new.invalidated_at is not null then
    raise exception 'delivery_confirmation_terminal_conflict' using errcode = '23514';
  end if;
  if new.invalidated_at is not null and new.used_at is not null then
    raise exception 'delivery_confirmation_terminal_conflict' using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

comment on function private.validate_logistics_delivery_confirmation_code() is
  'Server-owned confirmation state: immutable delivery/hash/key identity, one terminal outcome (used or invalidated), server timestamps.';

create trigger delivery_confirmation_codes_validate
before insert or update on logistics.delivery_confirmation_codes
for each row execute function private.validate_logistics_delivery_confirmation_code();
create trigger delivery_confirmation_codes_retain
before delete on logistics.delivery_confirmation_codes
for each row execute function private.reject_logistics_retained();

-- --- Delivery completion/invalidation rules ---------------------------------

create or replace function private.validate_logistics_delivery()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assignment logistics.assignments%rowtype;
  v_photo_count integer;
begin
  if tg_op = 'INSERT' then
    select a.* into v_assignment
      from logistics.assignments a
     where a.id = new.assignment_id;
    if not found then
      raise exception 'delivery_assignment_not_found' using errcode = '23503';
    end if;
    if v_assignment.status not in ('ACCEPTED', 'IN_PROGRESS') then
      raise exception 'delivery_assignment_not_accepted' using errcode = '23514';
    end if;
    if platform.current_account_id() is distinct from v_assignment.provider_account_id then
      raise exception 'delivery_rider_required' using errcode = '42501';
    end if;
    if new.context_type <> v_assignment.context_type
       or new.context_id <> v_assignment.context_id
       or new.requester_account_id <> v_assignment.requester_account_id
       or new.provider_account_id <> v_assignment.provider_account_id then
      raise exception 'delivery_context_mismatch' using errcode = '23514';
    end if;
    if new.status <> 'ASSIGNED'
       or new.proof_note is not null
       or new.proof_recorded_at is not null
       or new.proof_recorded_by_account_id is not null
       or new.completed_at is not null then
      raise exception 'delivery_initial_state_invalid' using errcode = '23514';
    end if;
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;

  if new.id <> old.id
     or new.assignment_id <> old.assignment_id
     or new.context_type <> old.context_type
     or new.context_id <> old.context_id
     or new.requester_account_id <> old.requester_account_id
     or new.provider_account_id <> old.provider_account_id
     or new.created_at <> old.created_at then
    raise exception 'delivery_identity_immutable' using errcode = '23514';
  end if;
  if platform.current_account_id() is distinct from old.provider_account_id then
    raise exception 'delivery_rider_required' using errcode = '42501';
  end if;
  if old.status in ('DELIVERED', 'FAILED', 'CANCELLED') then
    raise exception 'delivery_terminal_immutable' using errcode = '23514';
  end if;

  if new.status is distinct from old.status then
    if not private.logistics_delivery_transition_allowed(old.status, new.status) then
      raise exception 'delivery_transition_invalid: % -> %', old.status, new.status
        using errcode = '23514';
    end if;
    if new.status = 'DELIVERED' then
      if exists (
        select 1
          from logistics.delivery_stops s
         where s.delivery_id = new.id
           and s.status <> 'COMPLETED'
      ) then
        raise exception 'delivery_stops_incomplete' using errcode = '23514';
      end if;
      select count(*)::integer into v_photo_count
        from logistics.delivery_evidence e
       where e.delivery_id = new.id
         and e.scan_state = 'CLEAN'
         and e.content_type in ('image/jpeg', 'image/png');
      if v_photo_count < 1 then
        raise exception 'proof_of_delivery_photo_required' using errcode = '23514';
      end if;
      if not exists (
        select 1
          from logistics.delivery_confirmation_codes c
         where c.delivery_id = new.id
           and c.used_at is not null
           and c.invalidated_at is null
      ) then
        raise exception 'delivery_confirmation_not_consumed' using errcode = '23514';
      end if;
      if new.proof_note is not null then
        new.proof_note := btrim(new.proof_note);
        if length(new.proof_note) = 0 then
          new.proof_note := null;
        end if;
      end if;
      new.completed_at := now();
      new.proof_recorded_at := now();
      new.proof_recorded_by_account_id := old.provider_account_id;
    else
      if new.completed_at is not null
         or new.proof_recorded_at is not null
         or new.proof_recorded_by_account_id is not null
         or new.proof_note is distinct from old.proof_note then
        raise exception 'delivery_completion_fields_invalid' using errcode = '23514';
      end if;
      if new.status in ('FAILED', 'CANCELLED') then
        update logistics.delivery_confirmation_codes c
           set failed_attempts = 0,
               locked_until = null,
               invalidated_at = coalesce(c.invalidated_at, now())
         where c.delivery_id = new.id
           and c.used_at is null
           and c.invalidated_at is null;
      end if;
    end if;
    new.updated_at := now();
    return new;
  end if;

  if new.proof_note is not distinct from old.proof_note
     and new.completed_at is not distinct from old.completed_at
     and new.proof_recorded_at is not distinct from old.proof_recorded_at
     and new.proof_recorded_by_account_id is not distinct from old.proof_recorded_by_account_id then
    return new;
  end if;
  raise exception 'delivery_update_invalid' using errcode = '23514';
end;
$$;

comment on function private.validate_logistics_delivery() is
  'Derives delivery identity only from an accepted assignment, enforces rider-only staged transitions, requires all stops completed, at least one CLEAN JPEG/PNG proof photo and a consumed D-04-11 confirmation code to complete, invalidates the code on FAILED/CANCELLED and stamps completion timestamps server-side.';

create or replace function private.validate_logistics_delivery_evidence()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_delivery_status text;
  v_provider uuid;
  v_count integer;
begin
  if tg_op = 'INSERT' then
    select d.status, d.provider_account_id
      into v_delivery_status, v_provider
      from logistics.deliveries d
     where d.id = new.delivery_id;
    if not found then
      raise exception 'delivery_not_found' using errcode = '23503';
    end if;
    if platform.current_account_id() is distinct from v_provider then
      raise exception 'delivery_rider_required' using errcode = '42501';
    end if;
    if v_delivery_status in ('DELIVERED', 'FAILED', 'CANCELLED') then
      raise exception 'delivery_closed' using errcode = '23514';
    end if;
    if new.uploader_account_id <> v_provider then
      raise exception 'delivery_evidence_uploader_invalid' using errcode = '23514';
    end if;
    new.bucket := 'private-documents';
    new.content_type := lower(btrim(new.content_type));
    if new.content_type not in ('image/jpeg', 'image/png') then
      raise exception 'delivery_evidence_photo_only' using errcode = '23514';
    end if;
    new.object_key := btrim(new.object_key);
    new.sha256 := lower(btrim(new.sha256));
    if new.scan_state <> 'PENDING'
       or new.scan_claimed_at is not null
       or new.scan_claimed_by is not null
       or new.scan_attempts <> 0
       or new.scan_next_attempt_at is not null
       or new.scanned_at is not null
       or new.scan_detail is not null then
      raise exception 'delivery_evidence_scan_state_server_owned' using errcode = '23514';
    end if;
    -- Hard lifetime upload-attempt cap (15 JPEG/PNG rows per delivery): bounded
    -- retries after failed/infected uploads without unbounded retained storage.
    select count(*)::integer into v_count
      from logistics.delivery_evidence e
     where e.delivery_id = new.delivery_id
       and e.content_type in ('image/jpeg', 'image/png');
    if v_count >= 15 then
      raise exception 'delivery_evidence_upload_limit_exceeded' using errcode = '23514';
    end if;
    select count(*)::integer into v_count
      from logistics.delivery_evidence e
     where e.delivery_id = new.delivery_id
       and e.content_type in ('image/jpeg', 'image/png')
       and e.scan_state in ('PENDING', 'CLEAN');
    if v_count >= 5 then
      raise exception 'delivery_evidence_limit_exceeded' using errcode = '23514';
    end if;
    new.uploaded_at := now();
    new.created_at := now();
    return new;
  end if;

  if new.id <> old.id
     or new.delivery_id <> old.delivery_id
     or new.uploader_account_id <> old.uploader_account_id
     or new.bucket <> old.bucket
     or new.object_key <> old.object_key
     or new.content_type <> old.content_type
     or new.size_bytes <> old.size_bytes
     or new.sha256 <> old.sha256
     or new.uploaded_at <> old.uploaded_at
     or new.created_at <> old.created_at then
    raise exception 'delivery_evidence_metadata_immutable' using errcode = '23514';
  end if;
  if old.scan_state <> 'PENDING'
     and (
       new.scan_state is distinct from old.scan_state
       or new.scan_claimed_at is distinct from old.scan_claimed_at
       or new.scan_claimed_by is distinct from old.scan_claimed_by
       or new.scan_next_attempt_at is distinct from old.scan_next_attempt_at
       or new.scanned_at is distinct from old.scanned_at
       or new.scan_detail is distinct from old.scan_detail
     ) then
    raise exception 'delivery_evidence_already_decided' using errcode = '23514';
  end if;
  if new.scan_state is distinct from old.scan_state then
    if old.scan_state <> 'PENDING'
       or new.scan_state not in ('CLEAN', 'INFECTED', 'FAILED') then
      raise exception 'delivery_evidence_scan_transition_invalid' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

comment on function private.validate_logistics_delivery_evidence() is
  'Rider-owned private evidence metadata: JPEG/PNG photo-only inserts (D-04-11), server-owned PENDING scan state, 5 active/clean-photo cap, 15 lifetime upload-attempt cap, immutable key/type/size/hash and terminal scan decision rules; failed/infected/legacy rows are retained without consuming a photo slot.';

-- --- Row-level security and grants -----------------------------------------

alter table logistics.delivery_confirmation_codes enable row level security;
alter table logistics.delivery_confirmation_codes force row level security;
revoke all on logistics.delivery_confirmation_codes from public;
revoke all on logistics.delivery_confirmation_codes from hivorr_api, hivorr_worker, hivorr_readonly;

-- Column-scoped API grants only: no delete, no plaintext column and no
-- security-definer helper outside the private schema. The service layer keeps
-- explicit participant checks; forced RLS is the second line of defence.
grant select (delivery_id, code_hash, key_id, failed_attempts, locked_until, used_at, invalidated_at)
  on logistics.delivery_confirmation_codes to hivorr_api;
grant insert (delivery_id, code_hash, key_id)
  on logistics.delivery_confirmation_codes to hivorr_api;
grant update (failed_attempts, locked_until, used_at, invalidated_at)
  on logistics.delivery_confirmation_codes to hivorr_api;

create policy delivery_confirmation_codes_definer_select
  on logistics.delivery_confirmation_codes
  for select to hivorr_migrator, postgres using (true);
create policy delivery_confirmation_codes_definer_insert
  on logistics.delivery_confirmation_codes
  for insert to hivorr_migrator, postgres with check (true);
create policy delivery_confirmation_codes_definer_update
  on logistics.delivery_confirmation_codes
  for update to hivorr_migrator, postgres using (true) with check (true);
create policy delivery_confirmation_codes_participant_select
  on logistics.delivery_confirmation_codes
  for select to hivorr_api
  using (private.logistics_delivery_participant(delivery_id));
create policy delivery_confirmation_codes_rider_insert
  on logistics.delivery_confirmation_codes
  for insert to hivorr_api
  with check (private.logistics_delivery_provider(delivery_id));
create policy delivery_confirmation_codes_rider_update
  on logistics.delivery_confirmation_codes
  for update to hivorr_api
  using (private.logistics_delivery_provider(delivery_id))
  with check (private.logistics_delivery_provider(delivery_id));
