-- Errands requester workflow schema, constraints and row-level security
-- (EP-04-014).
--
-- Tables:
--   * errands.errand_requests          safe state/quote/pool fields (no exact
--                                      address, contact or description; the
--                                      only fields a provider pool read may see);
--   * errands.errand_request_details   owner-only description, pickup/drop-off
--                                      addresses and cancellation reason;
--   * errands.errand_events            append-only status history.
--
-- Structure implements:
--   * D-04-02 shared request pool substrate with separate errand/requester
--     capability namespace; provider eligibility is enforced by EP-04-015/020;
--   * D-04-06 cancellation before provider assignment routes to full refund
--     (refund execution remains EP-04-033; no ledger posting here);
--   * D-04-07 distinct parties: assigned_provider_account_id can never equal
--     requester_account_id;
--   * D-04-08 NGN only; money columns numeric(20,4), never floating point;
--   * G0-05 baseline: exact addresses/contact live only in the owner-only
--     details table and are never exposed by the pool projection;
--   * G0-08 interim retain-and-hold: no delete path for requests/details/events;
--     events are append-only.
--
-- No service module code, endpoint, dispatch, payment or UI is added by this
-- migration. Every table forces RLS with one policy per permitted operation;
-- no read-only analytics role receives access to personal errand tables.

set local lock_timeout = '5s';

-- --- Tables -----------------------------------------------------------------

create table errands.errand_requests (
  id uuid primary key default platform.uuidv7(),
  requester_account_id uuid not null references identity.accounts (id) on delete restrict,
  assigned_provider_account_id uuid references identity.accounts (id) on delete restrict,
  title text not null check (length(btrim(title)) between 3 and 160),
  pickup_area text not null check (length(btrim(pickup_area)) between 1 and 160),
  dropoff_area text not null check (length(btrim(dropoff_area)) between 1 and 160),
  weight_kg numeric(10, 3) not null check (weight_kg >= 0 and weight_kg <= 99999.999),
  distance_km numeric(10, 3) check (
    distance_km is null or (distance_km >= 0 and distance_km < 100000)
  ),
  quoted_fee_amount numeric(20, 4) check (
    quoted_fee_amount is null or quoted_fee_amount >= 0
  ),
  quoted_rider_payout numeric(20, 4) check (
    quoted_rider_payout is null or quoted_rider_payout >= 0
  ),
  currency text not null default 'NGN' check (currency = 'NGN'),
  status text not null default 'DRAFT' check (status in (
    'DRAFT',
    'SUBMITTED',
    'ASSIGNED',
    'IN_PROGRESS',
    'DELIVERED',
    'COMPLETED',
    'CANCELLED',
    'DISPUTED',
    'REFUNDED'
  )),
  refund_route text check (
    refund_route is null
    or refund_route in ('NOT_REQUIRED', 'FULL_REFUND', 'DISPUTE_ONLY')
  ),
  submitted_at timestamptz,
  delivered_at timestamptz,
  confirmed_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (assigned_provider_account_id is null or assigned_provider_account_id <> requester_account_id),
  check (status not in ('DRAFT', 'SUBMITTED') or assigned_provider_account_id is null),
  check (
    status not in ('ASSIGNED', 'IN_PROGRESS', 'DELIVERED', 'COMPLETED')
    or assigned_provider_account_id is not null
  ),
  check (refund_route is null or status in ('CANCELLED', 'REFUNDED')),
  check (status not in ('CANCELLED') or refund_route is not null)
);

comment on table errands.errand_requests is
  'Errand request state, server-derived areas/distance/quote and shared-pool-safe fields. Exact addresses, recipient contact, description and cancellation reason live only in owner-only errand_request_details.';
comment on column errands.errand_requests.requester_account_id is
  'Owning requester account; immutable and never exposed in provider pool projections.';
comment on column errands.errand_requests.assigned_provider_account_id is
  'Nullable third-party logistics provider account; structurally distinct from the requester (D-04-07). Assignment logic belongs to EP-04-020.';
comment on column errands.errand_requests.pickup_area is
  'Safe pickup area derived server-side from the pickup address city/state; never the exact address or contact details.';
comment on column errands.errand_requests.dropoff_area is
  'Safe drop-off area derived server-side from the drop-off address city/state; never the exact address or contact details.';
comment on column errands.errand_requests.distance_km is
  'Server-computed geodesic distance in thousandths of a kilometre from the platform GeoProvider; null until submitted.';
comment on column errands.errand_requests.quoted_fee_amount is
  'Server-quoted NGN delivery/errand fee numeric(20,4) computed from effective-dated delivery fee configuration by the EP-04-003 pure engine; never client-supplied.';
comment on column errands.errand_requests.quoted_rider_payout is
  'Server-quoted NGN rider payout numeric(20,4) computed from the effective-dated rider share by the EP-04-003 pure engine; never client-supplied.';
comment on column errands.errand_requests.status is
  'Requester/subsequent lifecycle state; transitions are constrained by trigger. Initial state is DRAFT.';
comment on column errands.errand_requests.refund_route is
  'D-04-06 cancellation route: NOT_REQUIRED for an unsubmitted draft, FULL_REFUND for cancellation before provider assignment; refund execution belongs to EP-04-033.';

create index errand_requests_requester_created_idx
  on errands.errand_requests (requester_account_id, created_at desc, id desc);
create index errand_requests_requester_status_idx
  on errands.errand_requests (requester_account_id, status, created_at desc);
create index errand_requests_pool_idx
  on errands.errand_requests (submitted_at asc, id asc)
  where status = 'SUBMITTED' and assigned_provider_account_id is null;
create index errand_requests_provider_assigned_idx
  on errands.errand_requests (assigned_provider_account_id)
  where assigned_provider_account_id is not null;

create table errands.errand_request_details (
  errand_id uuid primary key references errands.errand_requests (id) on delete restrict,
  requester_account_id uuid not null references identity.accounts (id) on delete restrict,
  description text not null check (length(btrim(description)) between 1 and 2000),
  pickup_address jsonb not null check (jsonb_typeof(pickup_address) = 'object'),
  dropoff_address jsonb not null check (jsonb_typeof(dropoff_address) = 'object'),
  cancellation_reason text check (
    cancellation_reason is null or length(btrim(cancellation_reason)) between 3 and 1000
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table errands.errand_request_details is
  'Owner-only private errand details: description, exact pickup/drop-off addresses and cancellation reason. Never exposed in shared request pool projections, public lists, logs or notifications.';
comment on column errands.errand_request_details.pickup_address is
  'Participant/owner-scoped pickup address jsonb; never projected to the shared request pool.';
comment on column errands.errand_request_details.dropoff_address is
  'Participant/owner-scoped drop-off address jsonb; never projected to the shared request pool.';
comment on column errands.errand_request_details.cancellation_reason is
  'Owner cancellation reason retained with the record; never included in pool projections, logs or notification payloads.';

create index errand_request_details_requester_idx
  on errands.errand_request_details (requester_account_id);

create table errands.errand_events (
  id uuid primary key default platform.uuidv7(),
  errand_id uuid not null references errands.errand_requests (id) on delete restrict,
  status text not null check (status in (
    'DRAFT',
    'SUBMITTED',
    'ASSIGNED',
    'IN_PROGRESS',
    'DELIVERED',
    'COMPLETED',
    'CANCELLED',
    'DISPUTED',
    'REFUNDED'
  )),
  summary text not null check (length(btrim(summary)) between 1 and 500),
  actor_account_id uuid references identity.accounts (id) on delete restrict,
  occurred_at timestamptz not null default now()
);

comment on table errands.errand_events is
  'Append-only errand status history. No update or delete path exists under G0-08 retain-and-hold; summaries carry no exact address/contact details.';

create index errand_events_errand_idx
  on errands.errand_events (errand_id, occurred_at asc, id asc);

-- --- Validation and state-machine functions ---------------------------------

create function private.errand_transition_allowed(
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
    when p_from = 'DRAFT' and p_to in ('SUBMITTED', 'CANCELLED') then true
    when p_from = 'SUBMITTED' and p_to in ('ASSIGNED', 'CANCELLED') then true
    when p_from = 'ASSIGNED' and p_to in ('IN_PROGRESS', 'DISPUTED') then true
    when p_from = 'IN_PROGRESS' and p_to in ('DELIVERED', 'DISPUTED') then true
    when p_from = 'DELIVERED' and p_to in ('COMPLETED', 'DISPUTED') then true
    when p_from = 'COMPLETED' and p_to = 'DISPUTED' then true
    when p_from = 'CANCELLED' and p_to = 'REFUNDED' then true
    when p_from = 'DISPUTED' and p_to in ('COMPLETED', 'CANCELLED', 'REFUNDED') then true
    else false
  end
$$;

comment on function private.errand_transition_allowed(text, text) is
  'Errand status transition table mirroring the shared ERRAND_STATUSES vocabulary and D-04-06 errand assignment boundary.';

create function private.validate_errand_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.requester_account_id is null then
      raise exception 'errand_requester_required' using errcode = '23514';
    end if;
    new.status := 'DRAFT';
    new.assigned_provider_account_id := null;
    new.pickup_area := btrim(new.pickup_area);
    new.dropoff_area := btrim(new.dropoff_area);
    new.title := btrim(new.title);
    new.currency := 'NGN';
    new.distance_km := null;
    new.quoted_fee_amount := null;
    new.quoted_rider_payout := null;
    new.refund_route := null;
    new.submitted_at := null;
    new.delivered_at := null;
    new.confirmed_at := null;
    new.completed_at := null;
    new.cancelled_at := null;
    return new;
  end if;

  if new.id <> old.id
     or new.requester_account_id <> old.requester_account_id
     or new.created_at <> old.created_at then
    raise exception 'errand_identity_immutable' using errcode = '23514';
  end if;

  if new.currency <> old.currency then
    raise exception 'errand_currency_immutable' using errcode = '23514';
  end if;

  if old.status <> 'DRAFT'
     and (
       new.title is distinct from old.title
       or new.pickup_area is distinct from old.pickup_area
       or new.dropoff_area is distinct from old.dropoff_area
       or new.weight_kg is distinct from old.weight_kg
     ) then
    raise exception 'errand_terms_immutable' using errcode = '23514';
  end if;

  if old.status <> 'DRAFT'
     and (
       new.distance_km is distinct from old.distance_km
       or new.quoted_fee_amount is distinct from old.quoted_fee_amount
       or new.quoted_rider_payout is distinct from old.quoted_rider_payout
     ) then
    raise exception 'errand_quote_immutable' using errcode = '23514';
  end if;

  if old.assigned_provider_account_id is not null
     and new.assigned_provider_account_id is distinct from old.assigned_provider_account_id then
    raise exception 'errand_provider_immutable' using errcode = '23514';
  end if;

  if new.status is distinct from old.status then
    if not private.errand_transition_allowed(old.status, new.status) then
      raise exception 'errand_transition_invalid: % -> %', old.status, new.status
        using errcode = '23514';
    end if;

    if new.status = 'SUBMITTED' then
      if new.distance_km is null
         or new.quoted_fee_amount is null
         or new.quoted_rider_payout is null then
        raise exception 'errand_quote_required' using errcode = '23514';
      end if;
      new.submitted_at := coalesce(new.submitted_at, now());
    elsif new.status = 'ASSIGNED' then
      if new.assigned_provider_account_id is null then
        raise exception 'errand_provider_required' using errcode = '23514';
      end if;
    elsif new.status = 'DELIVERED' then
      new.delivered_at := coalesce(new.delivered_at, now());
    elsif new.status = 'COMPLETED' then
      new.completed_at := coalesce(new.completed_at, now());
      if old.status = 'DELIVERED' and new.confirmed_at is null then
        new.confirmed_at := now();
      end if;
    elsif new.status = 'CANCELLED' then
      if new.refund_route is null then
        raise exception 'errand_refund_route_required' using errcode = '23514';
      end if;
      if old.status in ('ASSIGNED', 'IN_PROGRESS', 'DELIVERED', 'COMPLETED') then
        raise exception 'errand_cancel_after_assignment' using errcode = '23514';
      end if;
      if old.status in ('DRAFT', 'SUBMITTED')
         and new.assigned_provider_account_id is not null then
        raise exception 'errand_cancel_before_assignment_only' using errcode = '23514';
      end if;
      new.cancelled_at := coalesce(new.cancelled_at, now());
    elsif new.status = 'REFUNDED' then
      if new.refund_route is null then
        raise exception 'errand_refund_route_required' using errcode = '23514';
      end if;
    end if;
  end if;

  return new;
end;
$$;

comment on function private.validate_errand_request() is
  'Starts requests in DRAFT, enforces immutable terms/quote after draft, legal transitions, assignment/self-deal separation, cancellation boundary and server timestamps.';

create function private.validate_errand_details()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_requester uuid;
  v_status text;
begin
  select r.requester_account_id, r.status
    into v_requester, v_status
    from errands.errand_requests r
   where r.id = new.errand_id;
  if not found then
    raise exception 'errand_not_found' using errcode = '23503';
  end if;

  if tg_op = 'INSERT' then
    new.requester_account_id := v_requester;
    if v_status <> 'DRAFT' then
      raise exception 'errand_details_insert_not_draft' using errcode = '23514';
    end if;
    return new;
  end if;

  if new.errand_id <> old.errand_id
     or new.requester_account_id <> old.requester_account_id
     or new.created_at <> old.created_at then
    raise exception 'errand_details_identity_immutable' using errcode = '23514';
  end if;

  if v_status <> 'DRAFT'
     and (
       new.description is distinct from old.description
       or new.pickup_address is distinct from old.pickup_address
       or new.dropoff_address is distinct from old.dropoff_address
     ) then
    raise exception 'errand_details_immutable' using errcode = '23514';
  end if;

  if old.cancellation_reason is not null
     and new.cancellation_reason is distinct from old.cancellation_reason then
    raise exception 'errand_cancel_reason_immutable' using errcode = '23514';
  end if;

  if new.cancellation_reason is not null and v_status not in ('DRAFT', 'CANCELLED') then
    raise exception 'errand_cancel_reason_invalid_state' using errcode = '23514';
  end if;

  return new;
end;
$$;

comment on function private.validate_errand_details() is
  'Derives detail ownership from the parent errand, allows description/address edits only in DRAFT and cancellation reason only for the owner cancellation path.';

create function private.validate_errand_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  select r.status into v_status
    from errands.errand_requests r
   where r.id = new.errand_id;
  if not found then
    raise exception 'errand_not_found' using errcode = '23503';
  end if;
  if new.status <> v_status then
    raise exception 'errand_event_status_mismatch' using errcode = '23514';
  end if;
  return new;
end;
$$;

comment on function private.validate_errand_event() is
  'Requires each append-only errand event to match the current request status at insert.';

create function private.reject_errand_append_only()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'errand_record_append_only' using errcode = '42501';
end;
$$;

comment on function private.reject_errand_append_only() is
  'Rejects update/delete of append-only errand events under retain-and-hold.';

create function private.reject_errand_retained()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'errand_record_retained' using errcode = '42501';
end;
$$;

comment on function private.reject_errand_retained() is
  'Rejects hard deletion of retained errand requests/details under G0-08 retain-and-hold.';

-- --- Triggers ---------------------------------------------------------------

create trigger errand_requests_touch_updated_at
before update on errands.errand_requests
for each row execute function platform.touch_updated_at();
create trigger errand_request_details_touch_updated_at
before update on errands.errand_request_details
for each row execute function platform.touch_updated_at();

create trigger errand_requests_validate
before insert or update on errands.errand_requests
for each row execute function private.validate_errand_request();
create trigger errand_request_details_validate
before insert or update on errands.errand_request_details
for each row execute function private.validate_errand_details();
create trigger errand_events_validate
before insert on errands.errand_events
for each row execute function private.validate_errand_event();

create trigger errand_events_append_only
before update or delete on errands.errand_events
for each row execute function private.reject_errand_append_only();
create trigger errand_requests_retain
before delete on errands.errand_requests
for each row execute function private.reject_errand_retained();
create trigger errand_request_details_retain
before delete on errands.errand_request_details
for each row execute function private.reject_errand_retained();

-- --- Row-level security -----------------------------------------------------

alter table errands.errand_requests enable row level security;
alter table errands.errand_requests force row level security;
alter table errands.errand_request_details enable row level security;
alter table errands.errand_request_details force row level security;
alter table errands.errand_events enable row level security;
alter table errands.errand_events force row level security;

revoke all on errands.errand_requests from public;
revoke all on errands.errand_request_details from public;
revoke all on errands.errand_events from public;

-- Safe errand_requests rows are visible to the owner and, once submitted and
-- unassigned, to authenticated providers reading the shared pool substrate.
-- Exact address, contact, description and cancellation reason are never in
-- this table; they live in the owner-only details table.
create policy errand_requests_select on errands.errand_requests
  for select using (
    requester_account_id = platform.current_account_id()
    or (
      platform.current_account_id() is not null
      and status = 'SUBMITTED'
      and assigned_provider_account_id is null
    )
  );
create policy errand_requests_insert on errands.errand_requests
  for insert with check (requester_account_id = platform.current_account_id());
create policy errand_requests_update on errands.errand_requests
  for update
  using (requester_account_id = platform.current_account_id())
  with check (requester_account_id = platform.current_account_id());

create policy errand_request_details_select on errands.errand_request_details
  for select using (requester_account_id = platform.current_account_id());
create policy errand_request_details_insert on errands.errand_request_details
  for insert with check (
    requester_account_id = platform.current_account_id()
    and exists (
      select 1 from errands.errand_requests r
       where r.id = errand_id
         and r.requester_account_id = platform.current_account_id()
    )
  );
create policy errand_request_details_update on errands.errand_request_details
  for update
  using (requester_account_id = platform.current_account_id())
  with check (requester_account_id = platform.current_account_id());

create policy errand_events_select on errands.errand_events
  for select using (
    exists (
      select 1 from errands.errand_requests r
       where r.id = errand_id
         and r.requester_account_id = platform.current_account_id()
    )
  );
create policy errand_events_insert on errands.errand_events
  for insert with check (
    exists (
      select 1 from errands.errand_requests r
       where r.id = errand_id
         and r.requester_account_id = platform.current_account_id()
    )
  );

-- --- Grants -----------------------------------------------------------------

grant usage on schema errands to hivorr_api;

grant select on errands.errand_requests to hivorr_api;
grant insert (requester_account_id, title, pickup_area, dropoff_area, weight_kg, currency)
  on errands.errand_requests to hivorr_api;
grant update (
  title,
  pickup_area,
  dropoff_area,
  weight_kg,
  status,
  distance_km,
  quoted_fee_amount,
  quoted_rider_payout,
  refund_route,
  assigned_provider_account_id,
  updated_at
) on errands.errand_requests to hivorr_api;

grant select on errands.errand_request_details to hivorr_api;
grant insert (errand_id, requester_account_id, description, pickup_address, dropoff_address)
  on errands.errand_request_details to hivorr_api;
grant update (description, pickup_address, dropoff_address, cancellation_reason)
  on errands.errand_request_details to hivorr_api;

grant select on errands.errand_events to hivorr_api;
grant insert (errand_id, status, summary, actor_account_id) on errands.errand_events to hivorr_api;
