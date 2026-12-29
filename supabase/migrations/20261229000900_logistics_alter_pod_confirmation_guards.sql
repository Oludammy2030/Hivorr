-- G4-008 (L-05 / DB-EP04-08): harden proof-of-delivery confirmation-state
-- transitions.
--
-- * Revoke all API update grants on logistics.delivery_confirmation_codes so
--   riders cannot reset attempts/lock or mark a code used/invalidated through
--   direct table SQL.
-- * Move attempt and consume transitions into two caller-bound SECURITY DEFINER
--   functions in the logistics schema (`record_delivery_confirmation_failure`
--   and `consume_delivery_confirmation`), following the recorded G4-007
--   module-schema definer deviation conditions: pinned search_path, PUBLIC
--   execute revoked, API-only execute grant and caller binding to the assigned
--   delivery provider.
-- * Strengthen the invoker validation trigger with monotonic attempt and
--   terminal-state guards, bounded lock windows and server-owned terminal
--   timestamps; direct updates that bypass the functions are refused even for
--   a role that might later regain update privileges.
-- * No money movement or response-contract change.

-- --- Guarded state machine trigger ------------------------------------------

create or replace function private.validate_logistics_delivery_confirmation_code()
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

  -- Terminal rows are immutable in every state column.
  if old.used_at is not null or old.invalidated_at is not null then
    if new.failed_attempts <> old.failed_attempts
       or new.locked_until is distinct from old.locked_until then
      raise exception 'delivery_confirmation_terminal_state_immutable' using errcode = '23514';
    end if;
    new.updated_at := now();
    return new;
  end if;

  -- Consume: only when no lock is active, resetting attempts/lock with a
  -- server-owned timestamp.
  if new.used_at is not null then
    if new.failed_attempts <> 0 or new.locked_until is not null then
      raise exception 'delivery_confirmation_consume_state_invalid' using errcode = '23514';
    end if;
    if old.locked_until is not null and old.locked_until > now() then
      raise exception 'delivery_confirmation_locked' using errcode = '23514';
    end if;
    new.used_at := now();
    new.updated_at := now();
    return new;
  end if;

  -- Invalidation (trigger-owned on delivery FAILED/CANCELLED): clears
  -- attempts/lock and stamps the terminal timestamp.
  if new.invalidated_at is not null then
    if new.failed_attempts <> 0 or new.locked_until is not null then
      raise exception 'delivery_confirmation_invalidation_state_invalid' using errcode = '23514';
    end if;
    new.invalidated_at := now();
    new.updated_at := now();
    return new;
  end if;

  -- Active-row attempt transitions: strictly monotonic attempts; the fifth
  -- failure locks for at most fifteen minutes; after lock expiry the next
  -- failed attempt restarts at one; resets to zero require consume or
  -- invalidation above.
  if new.failed_attempts = old.failed_attempts
     and new.locked_until is not distinct from old.locked_until then
    new.updated_at := now();
    return new;
  end if;

  if old.failed_attempts < 5 then
    if new.failed_attempts <> old.failed_attempts + 1 then
      raise exception 'delivery_confirmation_attempt_transition_invalid' using errcode = '23514';
    end if;
    if new.failed_attempts = 5 then
      if new.locked_until is null
         or new.locked_until <= now()
         or new.locked_until > now() + interval '15 minutes' then
        raise exception 'delivery_confirmation_lock_window_invalid' using errcode = '23514';
      end if;
    elsif new.locked_until is not null then
      raise exception 'delivery_confirmation_lock_window_invalid' using errcode = '23514';
    end if;
  else
    if old.locked_until is null or old.locked_until > now() then
      raise exception 'delivery_confirmation_locked' using errcode = '23514';
    end if;
    if new.failed_attempts <> 1 or new.locked_until is not null then
      raise exception 'delivery_confirmation_attempt_transition_invalid' using errcode = '23514';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

comment on function private.validate_logistics_delivery_confirmation_code() is
  'Server-owned confirmation state machine: immutable delivery/hash/key identity, monotonic attempts (0-5, 5 locks <= 15 minutes, post-expiry restart at 1), consume/invalidation-only reset to 0, one terminal outcome, immutable terminal rows and server timestamps.';

-- --- Caller-bound transition functions -------------------------------------

create function logistics.record_delivery_confirmation_failure(
  p_delivery_id uuid
)
returns table (
  failed_attempts integer,
  locked_until timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_provider uuid;
  v_row logistics.delivery_confirmation_codes%rowtype;
  v_next integer;
  v_lock timestamptz;
begin
  if p_delivery_id is null then
    raise exception 'delivery_confirmation_delivery_required' using errcode = '22023';
  end if;

  select d.provider_account_id
    into v_provider
    from logistics.deliveries d
   where d.id = p_delivery_id;
  if not found then
    raise exception 'delivery_not_found' using errcode = 'P0002';
  end if;
  if platform.current_account_id() is distinct from v_provider then
    raise exception 'delivery_rider_required' using errcode = '42501';
  end if;

  select c.*
    into v_row
    from logistics.delivery_confirmation_codes c
   where c.delivery_id = p_delivery_id
   for update;
  if not found then
    raise exception 'delivery_confirmation_not_found' using errcode = 'P0002';
  end if;
  if v_row.used_at is not null or v_row.invalidated_at is not null then
    -- Terminal rows are never mutated; return their current state so a
    -- concurrent terminal transition never turns a refusal into a 500.
    return query select v_row.failed_attempts, v_row.locked_until;
    return;
  end if;

  -- A currently locked row records no new failure attempt (the service also
  -- refuses verification while locked); return the current state unchanged.
  if v_row.locked_until is not null and v_row.locked_until > now() then
    return query select v_row.failed_attempts, v_row.locked_until;
    return;
  end if;

  v_next := case when v_row.failed_attempts >= 5 then 1 else v_row.failed_attempts + 1 end;
  v_lock := case when v_next >= 5 then now() + interval '15 minutes' else null end;

  update logistics.delivery_confirmation_codes c
     set failed_attempts = v_next,
         locked_until = v_lock
   where c.delivery_id = p_delivery_id;

  return query select v_next, v_lock;
end;
$$;

comment on function logistics.record_delivery_confirmation_failure(uuid) is
  'Assigned rider-only confirmation failure attempt: increments failed_attempts monotonically, sets a bounded 15-minute lock on the fifth failure and restarts at one after lock expiry; never resets attempts or touches terminal rows.';

revoke all on function logistics.record_delivery_confirmation_failure(uuid) from public;
grant execute on function logistics.record_delivery_confirmation_failure(uuid) to hivorr_api;

create function logistics.consume_delivery_confirmation(
  p_delivery_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_provider uuid;
  v_status text;
  v_row logistics.delivery_confirmation_codes%rowtype;
begin
  if p_delivery_id is null then
    raise exception 'delivery_confirmation_delivery_required' using errcode = '22023';
  end if;

  select d.provider_account_id, d.status
    into v_provider, v_status
    from logistics.deliveries d
   where d.id = p_delivery_id;
  if not found then
    raise exception 'delivery_not_found' using errcode = 'P0002';
  end if;
  if platform.current_account_id() is distinct from v_provider then
    raise exception 'delivery_rider_required' using errcode = '42501';
  end if;
  if v_status <> 'ARRIVED' then
    return false;
  end if;

  select c.*
    into v_row
    from logistics.delivery_confirmation_codes c
   where c.delivery_id = p_delivery_id
   for update;
  if not found then
    return false;
  end if;
  if v_row.used_at is not null
     or v_row.invalidated_at is not null
     or (v_row.locked_until is not null and v_row.locked_until > now()) then
    return false;
  end if;

  update logistics.delivery_confirmation_codes c
     set used_at = now(),
         failed_attempts = 0,
         locked_until = null
   where c.delivery_id = p_delivery_id
     and c.used_at is null
     and c.invalidated_at is null;

  return found;
end;
$$;

comment on function logistics.consume_delivery_confirmation(uuid) is
  'Assigned rider-only single-use confirmation consumption: succeeds once for an ARRIVED delivery with an unlocked unused/uninvalidated code, stamps used_at server-side and clears attempts/lock; false when not ARRIVED, locked or already terminal.';

revoke all on function logistics.consume_delivery_confirmation(uuid) from public;
grant execute on function logistics.consume_delivery_confirmation(uuid) to hivorr_api;

-- --- Remove direct API update path -----------------------------------------

revoke update (failed_attempts, locked_until, used_at, invalidated_at)
  on logistics.delivery_confirmation_codes
  from hivorr_api;
revoke update on logistics.delivery_confirmation_codes from hivorr_api;
