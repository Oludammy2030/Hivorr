-- Delivery legs, ordered multi-stop stops, append-only tracking events and
-- private proof-of-delivery metadata (EP-04-021).
--
-- One delivery exists per accepted assignment (`logistics.assignments`), with
-- ordered stops, a sequenced leg, append-only tracking events and private
-- proof-of-delivery file metadata. Proof evidence is stored only as a
-- private-documents object reference; the scan worker claims/decides it through
-- narrow security-definer functions and the API role holds no UPDATE grant.
--
-- Structure implements:
--   * G0-04 multi-stop: one assignment/payment, ordered stops completed in
--     sequence, no per-stop payee or split;
--   * G0-03 baseline: private storage, asynchronous scan, signed audited read,
--     no media-kind acceptance policy invented; evidence cannot be used as
--     proof until scanned CLEAN;
--   * G0-05 minimisation: only safe area labels and status/timeline metadata,
--     never exact addresses, contacts, coordinates or file bytes;
--   * G0-08 retain-and-hold: no delete path; tracking events and evidence
--     metadata are retained; events are append-only;
--   * R4/RLS: forced RLS with explicit participant/provider predicates; only
--     the assigned rider progresses or completes; participants read.
--
-- No real-time stream, settlement/earnings posting, notification delivery,
-- errand lifecycle orchestration or UI is added by this migration.

set local lock_timeout = '5s';

-- --- Transition tables ------------------------------------------------------

create function private.logistics_delivery_transition_allowed(
  p_from text,
  p_to text
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_from = p_to then false
    when p_from = 'ASSIGNED' and p_to in ('PICKED_UP', 'FAILED', 'CANCELLED') then true
    when p_from = 'PICKED_UP' and p_to in ('IN_TRANSIT', 'FAILED', 'CANCELLED') then true
    when p_from = 'IN_TRANSIT' and p_to in ('ARRIVED', 'FAILED', 'CANCELLED') then true
    when p_from = 'ARRIVED' and p_to in ('IN_TRANSIT', 'DELIVERED', 'FAILED', 'CANCELLED') then true
    else false
  end
$$;

comment on function private.logistics_delivery_transition_allowed(text, text) is
  'Delivery status transition table: staged pickup/transit/arrival with ordered stop completion; terminal states never reopen.';

create function private.logistics_delivery_stop_transition_allowed(
  p_from text,
  p_to text
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_from = p_to then false
    when p_from = 'PENDING' and p_to in ('ARRIVED', 'FAILED', 'CANCELLED') then true
    when p_from = 'ARRIVED' and p_to in ('COMPLETED', 'FAILED', 'CANCELLED') then true
    else false
  end
$$;

comment on function private.logistics_delivery_stop_transition_allowed(text, text) is
  'Stop transition table: pending -> arrived -> completed; ordering is enforced separately by trigger.';

create function private.logistics_delivery_leg_transition_allowed(
  p_from text,
  p_to text
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_from = p_to then false
    when p_from = 'PENDING' and p_to = 'IN_PROGRESS' then true
    when p_from = 'IN_PROGRESS' and p_to in ('COMPLETED', 'FAILED', 'CANCELLED') then true
    else false
  end
$$;

comment on function private.logistics_delivery_leg_transition_allowed(text, text) is
  'Delivery leg transition table: pending -> in progress -> completed/failed/cancelled.';

-- --- Tables -----------------------------------------------------------------

create table logistics.deliveries (
  id uuid primary key default platform.uuidv7(),
  assignment_id uuid not null unique references logistics.assignments (id) on delete restrict,
  context_type text not null check (context_type in ('order', 'errand')),
  context_id uuid not null,
  requester_account_id uuid not null references identity.accounts (id) on delete restrict,
  provider_account_id uuid not null references identity.accounts (id) on delete restrict,
  status text not null default 'ASSIGNED' check (status in (
    'ASSIGNED',
    'PICKED_UP',
    'IN_TRANSIT',
    'ARRIVED',
    'DELIVERED',
    'FAILED',
    'CANCELLED'
  )),
  proof_note text check (proof_note is null or length(btrim(proof_note)) <= 1000),
  proof_recorded_at timestamptz,
  proof_recorded_by_account_id uuid references identity.accounts (id) on delete restrict,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (provider_account_id <> requester_account_id),
  check ((status = 'DELIVERED') = (completed_at is not null)),
  check ((status = 'DELIVERED') = (proof_recorded_at is not null)),
  check ((status = 'DELIVERED') = (proof_recorded_by_account_id is not null)),
  check (status = 'DELIVERED' or proof_note is null)
);

comment on table logistics.deliveries is
  'One delivery per accepted assignment: requester/buyer and assigned rider, staged status, proof-of-delivery completion timestamp (release-eligibility input) and retained timestamps.';
comment on column logistics.deliveries.assignment_id is
  'The single accepted assignment this delivery fulfils; unique and immutable.';
comment on column logistics.deliveries.context_type is
  'Owning request kind (order or errand); derived from the accepted assignment.';
comment on column logistics.deliveries.context_id is
  'Owning request identifier in market.orders or errands.errand_requests; derived from the accepted assignment.';
comment on column logistics.deliveries.requester_account_id is
  'Buyer/requester account snapshot from the assignment; immutable and a read participant.';
comment on column logistics.deliveries.provider_account_id is
  'Assigned rider/provider account snapshot from the assignment; immutable; only this account may progress or complete.';
comment on column logistics.deliveries.status is
  'Staged delivery status constrained by trigger: ASSIGNED -> PICKED_UP -> IN_TRANSIT -> ARRIVED -> DELIVERED; FAILED/CANCELLED terminal.';
comment on column logistics.deliveries.proof_note is
  'Optional rider note supplied at completion (max 1000 chars); never projected with exact address/contact or logged in audit payload.';
comment on column logistics.deliveries.proof_recorded_at is
  'Server timestamp when proof-of-delivery was recorded on completion; null until DELIVERED.';
comment on column logistics.deliveries.proof_recorded_by_account_id is
  'Assigned rider account recorded as proof recorder at completion.';
comment on column logistics.deliveries.completed_at is
  'Server completion timestamp feeding later release-timing eligibility (D-04-06); null until DELIVERED.';

create index deliveries_context_idx
  on logistics.deliveries (context_type, context_id, status);
create index deliveries_provider_idx
  on logistics.deliveries (provider_account_id, status, created_at desc);
create index deliveries_requester_idx
  on logistics.deliveries (requester_account_id, status, created_at desc);

create table logistics.delivery_stops (
  id uuid primary key default platform.uuidv7(),
  delivery_id uuid not null references logistics.deliveries (id) on delete restrict,
  sequence integer not null check (sequence between 1 and 20),
  label text not null check (length(btrim(label)) between 1 and 160),
  status text not null default 'PENDING' check (status in (
    'PENDING',
    'ARRIVED',
    'COMPLETED',
    'FAILED',
    'CANCELLED'
  )),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (delivery_id, sequence),
  check ((status = 'COMPLETED') = (completed_at is not null))
);

comment on table logistics.delivery_stops is
  'Ordered multi-stop stops for one delivery (G0-04). Labels are safe area/label text only, never exact addresses or contacts; stops must be completed in sequence.';
comment on column logistics.delivery_stops.sequence is
  '1-based stop order within the delivery; unique per delivery and immutable.';
comment on column logistics.delivery_stops.label is
  'Safe pickup/dropoff area or label (1-160 chars); never an exact address, contact detail or coordinate.';
comment on column logistics.delivery_stops.status is
  'PENDING -> ARRIVED -> COMPLETED (or failed/cancelled); completed stops never reopen.';
comment on column logistics.delivery_stops.completed_at is
  'Server timestamp when the stop was completed; null unless COMPLETED.';

create index delivery_stops_delivery_status_idx
  on logistics.delivery_stops (delivery_id, status, sequence);

create table logistics.delivery_legs (
  id uuid primary key default platform.uuidv7(),
  delivery_id uuid not null references logistics.deliveries (id) on delete restrict,
  sequence integer not null check (sequence between 1 and 20),
  status text not null default 'PENDING' check (status in (
    'PENDING',
    'IN_PROGRESS',
    'COMPLETED',
    'FAILED',
    'CANCELLED'
  )),
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (delivery_id, sequence),
  check ((status = 'PENDING') = (started_at is null)),
  check ((status = 'COMPLETED') = (completed_at is not null))
);

comment on table logistics.delivery_legs is
  'Delivery legs per delivery/assignment. At most one leg may be IN_PROGRESS per delivery (partial unique index); timestamps are server-stamped.';
comment on column logistics.delivery_legs.status is
  'PENDING -> IN_PROGRESS -> COMPLETED/FAILED/CANCELLED; only one active leg per assignment.';
comment on column logistics.delivery_legs.started_at is
  'Server timestamp when the leg entered IN_PROGRESS.';
comment on column logistics.delivery_legs.completed_at is
  'Server timestamp when the leg completed; null unless COMPLETED.';

create unique index delivery_legs_one_active_per_delivery_idx
  on logistics.delivery_legs (delivery_id)
  where status = 'IN_PROGRESS';
create index delivery_legs_delivery_status_idx
  on logistics.delivery_legs (delivery_id, status, sequence);

create table logistics.delivery_events (
  id uuid primary key default platform.uuidv7(),
  delivery_id uuid not null references logistics.deliveries (id) on delete restrict,
  context_type text not null check (context_type in ('order', 'errand')),
  context_id uuid not null,
  sequence integer not null check (sequence > 0),
  event_type text not null check (event_type in (
    'DELIVERY_STATUS_CHANGED',
    'DELIVERY_PROGRESS',
    'STOP_COMPLETED',
    'DELIVERY_COMPLETED',
    'DELIVERY_FAILED',
    'ASSIGNMENT_CANCELLED'
  )),
  delivery_status text not null check (delivery_status in (
    'ASSIGNED',
    'PICKED_UP',
    'IN_TRANSIT',
    'ARRIVED',
    'DELIVERED',
    'FAILED',
    'CANCELLED'
  )),
  stop_sequence integer check (stop_sequence is null or stop_sequence between 1 and 20),
  occurred_at timestamptz not null default now(),
  unique (delivery_id, sequence)
);

comment on table logistics.delivery_events is
  'Append-only delivery/tracking event log (G0-05 minimised status/stop metadata; never addresses, contacts or coordinates). Retained under G0-08.';
comment on column logistics.delivery_events.sequence is
  'Per-delivery increasing event sequence starting at 1; unique and append-only.';
comment on column logistics.delivery_events.event_type is
  'Versioned tracking event vocabulary from shared contracts.';
comment on column logistics.delivery_events.stop_sequence is
  'Safe stop sequence reference when the event concerns a delivery stop; null for delivery-level events.';
comment on column logistics.delivery_events.occurred_at is
  'Server UTC timestamp when the event was appended.';

create index delivery_events_delivery_time_idx
  on logistics.delivery_events (delivery_id, occurred_at asc, id asc);

create table logistics.delivery_evidence (
  id uuid primary key default platform.uuidv7(),
  delivery_id uuid not null references logistics.deliveries (id) on delete restrict,
  uploader_account_id uuid not null references identity.accounts (id) on delete restrict,
  bucket text not null default 'private-documents' check (bucket = 'private-documents'),
  object_key text not null check (
    length(btrim(object_key)) between 1 and 512
    and object_key like 'logistics/' || delivery_id::text || '/%'
  ),
  content_type text not null check (content_type in (
    'application/pdf',
    'image/jpeg',
    'image/png'
  )),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 26214400),
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  scan_state text not null default 'PENDING' check (scan_state in (
    'PENDING',
    'CLEAN',
    'INFECTED',
    'FAILED'
  )),
  uploaded_at timestamptz not null default now(),
  scan_claimed_at timestamptz,
  scan_claimed_by text check (
    scan_claimed_by is null or length(btrim(scan_claimed_by)) between 1 and 120
  ),
  scan_attempts integer not null default 0 check (scan_attempts >= 0),
  scan_next_attempt_at timestamptz,
  scanned_at timestamptz,
  scan_detail text check (scan_detail is null or length(scan_detail) <= 200),
  created_at timestamptz not null default now(),
  unique (bucket, object_key),
  check ((scan_state = 'PENDING') = (scanned_at is null))
);

comment on table logistics.delivery_evidence is
  'Private proof-of-delivery file metadata for a delivery. Stores only a private-documents object reference and scan state; never file bytes, object URL or public address. Uploader is the assigned rider.';
comment on column logistics.delivery_evidence.object_key is
  'Private-documents object key scoped to the delivery (logistics/<delivery>/<...>); never exposed in projections or logs.';
comment on column logistics.delivery_evidence.content_type is
  'Existing private-evidence allowlist (PDF/JPEG/PNG). G0-03 final POD media-acceptance rules are not invented here.';
comment on column logistics.delivery_evidence.scan_state is
  'PENDING -> CLEAN/INFECTED/FAILED. Only CLEAN evidence can complete a delivery or issue a signed read; decided rows never change.';
comment on column logistics.delivery_evidence.scan_claimed_at is
  'Lease start for the worker scan claim; null when unclaimed.';
comment on column logistics.delivery_evidence.scan_claimed_by is
  'Worker id holding the scan claim; cleared on decision or release.';
comment on column logistics.delivery_evidence.scan_attempts is
  'Claims so far; used for bounded exponential retry backoff.';
comment on column logistics.delivery_evidence.scan_next_attempt_at is
  'Earliest retry instant after a transient scan failure.';
comment on column logistics.delivery_evidence.scanned_at is
  'Server timestamp of the terminal scan decision; null while PENDING.';
comment on column logistics.delivery_evidence.scan_detail is
  'Short scan outcome detail only; never file content.';

create index delivery_evidence_delivery_idx
  on logistics.delivery_evidence (delivery_id, uploaded_at, id);
create index delivery_evidence_scan_queue_idx
  on logistics.delivery_evidence (uploaded_at)
  where scan_state = 'PENDING';

-- --- Participant/provider helper functions ---------------------------------

create function private.logistics_delivery_participant(p_delivery_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from logistics.deliveries d
     where d.id = p_delivery_id
       and platform.current_account_id() is not null
       and (
         d.requester_account_id = platform.current_account_id()
         or d.provider_account_id = platform.current_account_id()
       )
  )
$$;

comment on function private.logistics_delivery_participant(uuid) is
  'True when the current account is the delivery requester/buyer or assigned rider; used by forced-RLS policies without recursive reads.';

revoke all on function private.logistics_delivery_participant(uuid) from public;
grant execute on function private.logistics_delivery_participant(uuid) to hivorr_api;

create function private.logistics_delivery_provider(p_delivery_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from logistics.deliveries d
     where d.id = p_delivery_id
       and platform.current_account_id() is not null
       and d.provider_account_id = platform.current_account_id()
  )
$$;

comment on function private.logistics_delivery_provider(uuid) is
  'True when the current account is the assigned rider for the delivery; used by forced-RLS write policies.';

revoke all on function private.logistics_delivery_provider(uuid) from public;
grant execute on function private.logistics_delivery_provider(uuid) to hivorr_api;

-- --- Validation and transition triggers ------------------------------------

create function private.validate_logistics_delivery()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assignment logistics.assignments%rowtype;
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
      if not exists (
        select 1
          from logistics.delivery_evidence e
         where e.delivery_id = new.id
           and e.scan_state = 'CLEAN'
      ) then
        raise exception 'proof_of_delivery_required' using errcode = '23514';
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
  'Derives delivery identity only from an accepted assignment, enforces rider-only staged transitions, requires all stops completed and clean proof-of-delivery evidence to complete, and stamps completion timestamps server-side.';

create function private.validate_logistics_delivery_stop()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_delivery_status text;
  v_provider uuid;
  v_earlier integer;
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
    if v_delivery_status not in ('ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'ARRIVED') then
      raise exception 'delivery_closed' using errcode = '23514';
    end if;
    if new.status <> 'PENDING' or new.completed_at is not null then
      raise exception 'delivery_stop_initial_state_invalid' using errcode = '23514';
    end if;
    new.label := btrim(new.label);
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;

  if new.id <> old.id
     or new.delivery_id <> old.delivery_id
     or new.sequence <> old.sequence
     or new.label <> old.label
     or new.created_at <> old.created_at then
    raise exception 'delivery_stop_identity_immutable' using errcode = '23514';
  end if;
  select d.status, d.provider_account_id
    into v_delivery_status, v_provider
    from logistics.deliveries d
   where d.id = old.delivery_id;
  if not found then
    raise exception 'delivery_not_found' using errcode = '23503';
  end if;
  if platform.current_account_id() is distinct from v_provider then
    raise exception 'delivery_rider_required' using errcode = '42501';
  end if;
  if v_delivery_status in ('DELIVERED', 'FAILED', 'CANCELLED') then
    raise exception 'delivery_closed' using errcode = '23514';
  end if;

  if new.status is distinct from old.status then
    if not private.logistics_delivery_stop_transition_allowed(old.status, new.status) then
      raise exception 'delivery_stop_transition_invalid: % -> %', old.status, new.status
        using errcode = '23514';
    end if;
    if new.status in ('ARRIVED', 'COMPLETED') then
      select count(*)::integer into v_earlier
        from logistics.delivery_stops s
       where s.delivery_id = old.delivery_id
         and s.sequence < old.sequence
         and s.status <> 'COMPLETED';
      if v_earlier > 0 then
        raise exception 'delivery_stop_out_of_order' using errcode = '23514';
      end if;
    end if;
    if new.status = 'COMPLETED' then
      new.completed_at := now();
    else
      new.completed_at := null;
    end if;
    new.updated_at := now();
    return new;
  end if;

  if new.completed_at is distinct from old.completed_at then
    raise exception 'delivery_stop_timestamps_server_owned' using errcode = '23514';
  end if;
  return new;
end;
$$;

comment on function private.validate_logistics_delivery_stop() is
  'Enforces rider-only stop state changes, PENDING -> ARRIVED -> COMPLETED ordering (all earlier stops must be completed), server completion timestamp and immutable stop identity/label.';

create function private.validate_logistics_delivery_leg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_delivery_status text;
  v_provider uuid;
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
    if v_delivery_status not in ('ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'ARRIVED') then
      raise exception 'delivery_closed' using errcode = '23514';
    end if;
    if new.status <> 'PENDING' or new.started_at is not null or new.completed_at is not null then
      raise exception 'delivery_leg_initial_state_invalid' using errcode = '23514';
    end if;
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;

  if new.id <> old.id
     or new.delivery_id <> old.delivery_id
     or new.sequence <> old.sequence
     or new.created_at <> old.created_at then
    raise exception 'delivery_leg_identity_immutable' using errcode = '23514';
  end if;
  select d.status, d.provider_account_id
    into v_delivery_status, v_provider
    from logistics.deliveries d
   where d.id = old.delivery_id;
  if not found then
    raise exception 'delivery_not_found' using errcode = '23503';
  end if;
  if platform.current_account_id() is distinct from v_provider then
    raise exception 'delivery_rider_required' using errcode = '42501';
  end if;
  if v_delivery_status in ('DELIVERED', 'FAILED', 'CANCELLED') then
    raise exception 'delivery_closed' using errcode = '23514';
  end if;

  if new.status is distinct from old.status then
    if not private.logistics_delivery_leg_transition_allowed(old.status, new.status) then
      raise exception 'delivery_leg_transition_invalid: % -> %', old.status, new.status
        using errcode = '23514';
    end if;
    if new.status = 'IN_PROGRESS' then
      new.started_at := now();
      new.completed_at := null;
    elsif new.status = 'COMPLETED' then
      new.started_at := old.started_at;
      new.completed_at := now();
    else
      new.started_at := old.started_at;
      new.completed_at := null;
    end if;
    new.updated_at := now();
    return new;
  end if;

  if new.started_at is distinct from old.started_at
     or new.completed_at is distinct from old.completed_at then
    raise exception 'delivery_leg_timestamps_server_owned' using errcode = '23514';
  end if;
  return new;
end;
$$;

comment on function private.validate_logistics_delivery_leg() is
  'Rider-only legal leg transitions, one active leg per delivery via unique index, server lifecycle timestamps and immutable assignment/sequence identity.';

create function private.validate_logistics_delivery_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_delivery logistics.deliveries%rowtype;
  v_next integer;
begin
  select d.* into v_delivery
    from logistics.deliveries d
   where d.id = new.delivery_id;
  if not found then
    raise exception 'delivery_not_found' using errcode = '23503';
  end if;
  if platform.current_account_id() is distinct from v_delivery.provider_account_id then
    raise exception 'delivery_rider_required' using errcode = '42501';
  end if;
  if new.context_type <> v_delivery.context_type
     or new.context_id <> v_delivery.context_id then
    raise exception 'delivery_event_context_mismatch' using errcode = '23514';
  end if;
  if new.delivery_status <> v_delivery.status then
    raise exception 'delivery_event_status_mismatch' using errcode = '23514';
  end if;
  if new.stop_sequence is not null
     and not exists (
       select 1
         from logistics.delivery_stops s
        where s.delivery_id = new.delivery_id
          and s.sequence = new.stop_sequence
     ) then
    raise exception 'delivery_event_stop_not_found' using errcode = '23514';
  end if;
  select coalesce(max(e.sequence), 0) + 1
    into v_next
    from logistics.delivery_events e
   where e.delivery_id = new.delivery_id;
  if new.sequence <> v_next then
    raise exception 'delivery_event_sequence_invalid' using errcode = '23514';
  end if;
  new.occurred_at := now();
  return new;
end;
$$;

comment on function private.validate_logistics_delivery_event() is
  'Rider-only append-only tracking event validation: context/status match the delivery, stop sequence exists, sequence is contiguous and occurred_at is server-stamped.';

create function private.validate_logistics_delivery_evidence()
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
    select count(*)::integer into v_count
      from logistics.delivery_evidence e
     where e.delivery_id = new.delivery_id;
    if v_count >= 10 then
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
  'Rider-owned private evidence metadata: server-owned PENDING scan state, 10-file cap, immutable key/type/size/hash and terminal scan decision rules.';

-- --- Triggers ---------------------------------------------------------------

create trigger deliveries_touch_updated_at
before update on logistics.deliveries
for each row execute function platform.touch_updated_at();
create trigger deliveries_validate
before insert or update on logistics.deliveries
for each row execute function private.validate_logistics_delivery();
create trigger deliveries_retain
before delete on logistics.deliveries
for each row execute function private.reject_logistics_retained();

create trigger delivery_stops_touch_updated_at
before update on logistics.delivery_stops
for each row execute function platform.touch_updated_at();
create trigger delivery_stops_validate
before insert or update on logistics.delivery_stops
for each row execute function private.validate_logistics_delivery_stop();
create trigger delivery_stops_retain
before delete on logistics.delivery_stops
for each row execute function private.reject_logistics_retained();

create trigger delivery_legs_touch_updated_at
before update on logistics.delivery_legs
for each row execute function platform.touch_updated_at();
create trigger delivery_legs_validate
before insert or update on logistics.delivery_legs
for each row execute function private.validate_logistics_delivery_leg();
create trigger delivery_legs_retain
before delete on logistics.delivery_legs
for each row execute function private.reject_logistics_retained();

create trigger delivery_events_validate
before insert on logistics.delivery_events
for each row execute function private.validate_logistics_delivery_event();
create trigger delivery_events_append_only
before update or delete on logistics.delivery_events
for each row execute function private.reject_logistics_append_only();

create trigger delivery_evidence_validate
before insert or update on logistics.delivery_evidence
for each row execute function private.validate_logistics_delivery_evidence();
create trigger delivery_evidence_retain
before delete on logistics.delivery_evidence
for each row execute function private.reject_logistics_retained();

-- --- Security-definer evidence scan queue functions -------------------------

create function logistics.claim_evidence_for_scan(
  p_worker text,
  p_limit integer,
  p_lease_ms bigint
)
returns table (
  id uuid,
  delivery_id uuid,
  uploader_account_id uuid,
  object_key text,
  content_type text,
  size_bytes bigint,
  sha256 text,
  attempts integer,
  uploaded_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_worker is null or length(btrim(p_worker)) = 0 then
    raise exception 'evidence_scan_worker_required' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'evidence_scan_limit_invalid: %', coalesce(p_limit::text, 'null')
      using errcode = '22023';
  end if;
  if p_lease_ms is null or p_lease_ms < 1000 then
    raise exception 'evidence_scan_lease_invalid: %', coalesce(p_lease_ms::text, 'null')
      using errcode = '22023';
  end if;

  return query
  with claimable as (
    select e.id
      from logistics.delivery_evidence e
     where e.scan_state = 'PENDING'
       and (e.scan_next_attempt_at is null or e.scan_next_attempt_at <= now())
       and (
         e.scan_claimed_at is null
         or e.scan_claimed_at < now() - make_interval(secs => (p_lease_ms / 1000.0)::double precision)
       )
     order by e.uploaded_at
     limit p_limit
     for update skip locked
  )
  update logistics.delivery_evidence e
     set scan_claimed_at = now(),
         scan_claimed_by = p_worker,
         scan_attempts = e.scan_attempts + 1
    from claimable c
   where e.id = c.id
  returning e.id,
            e.delivery_id,
            e.uploader_account_id,
            e.object_key,
            e.content_type,
            e.size_bytes,
            e.sha256,
            e.scan_attempts,
            e.uploaded_at;
end;
$$;

comment on function logistics.claim_evidence_for_scan(text, integer, bigint) is
  'Claims up to p_limit pending proof-of-delivery evidence references for one worker with a lease; oldest first, honours retry backoff and skips live claims.';

revoke all on function logistics.claim_evidence_for_scan(text, integer, bigint) from public;
grant execute on function logistics.claim_evidence_for_scan(text, integer, bigint)
  to hivorr_api, hivorr_worker;

create function logistics.record_evidence_scan(
  p_id uuid,
  p_worker text,
  p_state text,
  p_detail text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state text;
  v_claimed_by text;
begin
  if p_state is null or p_state not in ('CLEAN', 'INFECTED', 'FAILED') then
    raise exception 'evidence_scan_state_invalid: %', coalesce(p_state, 'null')
      using errcode = '22023';
  end if;

  select e.scan_state, e.scan_claimed_by
    into v_state, v_claimed_by
    from logistics.delivery_evidence e
   where e.id = p_id
   for update;
  if not found then
    raise exception 'evidence_scan_not_found: %', p_id using errcode = 'P0002';
  end if;
  if v_state <> 'PENDING' then
    raise exception 'evidence_scan_already_decided: % is %', p_id, v_state
      using errcode = '23514';
  end if;
  if v_claimed_by is distinct from p_worker then
    raise exception 'evidence_scan_claim_mismatch: % is held by %', p_id,
      coalesce(v_claimed_by, 'nobody')
      using errcode = '42501';
  end if;

  update logistics.delivery_evidence
     set scan_state = p_state,
         scanned_at = now(),
         scan_detail = left(p_detail, 200),
         scan_claimed_at = null,
         scan_claimed_by = null,
         scan_next_attempt_at = null
   where id = p_id;

  return p_state;
end;
$$;

comment on function logistics.record_evidence_scan(uuid, text, text, text) is
  'Records the one terminal scan result for a proof-of-delivery reference the caller holds; refuses decided references or another worker''s claim.';

revoke all on function logistics.record_evidence_scan(uuid, text, text, text) from public;
grant execute on function logistics.record_evidence_scan(uuid, text, text, text)
  to hivorr_api, hivorr_worker;

create function logistics.release_evidence_scan(
  p_id uuid,
  p_worker text,
  p_detail text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update logistics.delivery_evidence e
     set scan_claimed_at = null,
         scan_claimed_by = null,
         scan_detail = left(p_detail, 200),
         scan_next_attempt_at = now() + make_interval(
           secs => least(
             30.0 * power(2::double precision, least(greatest(e.scan_attempts - 1, 0), 20)::double precision),
             1800.0
           )
         )
   where e.id = p_id
     and e.scan_state = 'PENDING'
     and e.scan_claimed_by = p_worker;
  return found;
end;
$$;

comment on function logistics.release_evidence_scan(uuid, text, text) is
  'Drops a scan claim without deciding a proof-of-delivery reference, retrying after exponential backoff (30s doubling to a 30-minute ceiling).';

revoke all on function logistics.release_evidence_scan(uuid, text, text) from public;
grant execute on function logistics.release_evidence_scan(uuid, text, text)
  to hivorr_api, hivorr_worker;

-- --- Row-level security -----------------------------------------------------

alter table logistics.deliveries enable row level security;
alter table logistics.deliveries force row level security;
alter table logistics.delivery_stops enable row level security;
alter table logistics.delivery_stops force row level security;
alter table logistics.delivery_legs enable row level security;
alter table logistics.delivery_legs force row level security;
alter table logistics.delivery_events enable row level security;
alter table logistics.delivery_events force row level security;
alter table logistics.delivery_evidence enable row level security;
alter table logistics.delivery_evidence force row level security;

revoke all on logistics.deliveries from public;
revoke all on logistics.delivery_stops from public;
revoke all on logistics.delivery_legs from public;
revoke all on logistics.delivery_events from public;
revoke all on logistics.delivery_evidence from public;

create policy deliveries_select on logistics.deliveries
  for select using (
    requester_account_id = platform.current_account_id()
    or provider_account_id = platform.current_account_id()
  );
create policy deliveries_insert on logistics.deliveries
  for insert with check (provider_account_id = platform.current_account_id());
create policy deliveries_update on logistics.deliveries
  for update
  using (provider_account_id = platform.current_account_id())
  with check (provider_account_id = platform.current_account_id());

create policy delivery_stops_select on logistics.delivery_stops
  for select using (private.logistics_delivery_participant(delivery_id));
create policy delivery_stops_insert on logistics.delivery_stops
  for insert with check (private.logistics_delivery_provider(delivery_id));
create policy delivery_stops_update on logistics.delivery_stops
  for update
  using (private.logistics_delivery_provider(delivery_id))
  with check (private.logistics_delivery_provider(delivery_id));

create policy delivery_legs_select on logistics.delivery_legs
  for select using (private.logistics_delivery_participant(delivery_id));
create policy delivery_legs_insert on logistics.delivery_legs
  for insert with check (private.logistics_delivery_provider(delivery_id));
create policy delivery_legs_update on logistics.delivery_legs
  for update
  using (private.logistics_delivery_provider(delivery_id))
  with check (private.logistics_delivery_provider(delivery_id));

create policy delivery_events_select on logistics.delivery_events
  for select using (private.logistics_delivery_participant(delivery_id));
create policy delivery_events_insert on logistics.delivery_events
  for insert with check (private.logistics_delivery_provider(delivery_id));

create policy delivery_evidence_select on logistics.delivery_evidence
  for select using (private.logistics_delivery_participant(delivery_id));
create policy delivery_evidence_insert on logistics.delivery_evidence
  for insert with check (private.logistics_delivery_provider(delivery_id));

-- Definer owner policies for narrow security-definer helpers/scan queue.
create policy deliveries_definer_select on logistics.deliveries
  for select to hivorr_migrator, postgres using (true);
create policy delivery_stops_definer_select on logistics.delivery_stops
  for select to hivorr_migrator, postgres using (true);
create policy delivery_legs_definer_select on logistics.delivery_legs
  for select to hivorr_migrator, postgres using (true);
create policy delivery_events_definer_select on logistics.delivery_events
  for select to hivorr_migrator, postgres using (true);
create policy delivery_evidence_definer_select on logistics.delivery_evidence
  for select to hivorr_migrator, postgres using (true);
create policy delivery_evidence_definer_update on logistics.delivery_evidence
  for update to hivorr_migrator, postgres using (true) with check (true);

-- --- Grants -----------------------------------------------------------------

grant select on logistics.deliveries to hivorr_api;
grant insert (
  assignment_id,
  context_type,
  context_id,
  requester_account_id,
  provider_account_id
) on logistics.deliveries to hivorr_api;
grant update (status, proof_note) on logistics.deliveries to hivorr_api;

grant select on logistics.delivery_stops to hivorr_api;
grant insert (delivery_id, sequence, label) on logistics.delivery_stops to hivorr_api;
grant update (status) on logistics.delivery_stops to hivorr_api;

grant select on logistics.delivery_legs to hivorr_api;
grant insert (delivery_id, sequence) on logistics.delivery_legs to hivorr_api;
grant update (status) on logistics.delivery_legs to hivorr_api;

grant select on logistics.delivery_events to hivorr_api;
grant insert (
  delivery_id,
  context_type,
  context_id,
  sequence,
  event_type,
  delivery_status,
  stop_sequence
) on logistics.delivery_events to hivorr_api;

grant select on logistics.delivery_evidence to hivorr_api;
grant insert (
  delivery_id,
  uploader_account_id,
  bucket,
  object_key,
  content_type,
  size_bytes,
  sha256
) on logistics.delivery_evidence to hivorr_api;
