-- G4-009 EP-02 L-02: controlled cancel/expiry path for REQUESTED payouts.
--
-- A payout request does not reserve funds until execution. A request refused or
-- abandoned before execution previously stayed REQUESTED indefinitely with no
-- owner cancel or system expiry. This migration adds:
--
--   * an explicit `EXPIRED` payout state and a trigger-managed `expires_at`
--     deadline (24 hours from creation) on finance.payout_requests;
--   * transition guards: REQUESTED -> CANCELLED (owner action) and
--     REQUESTED -> EXPIRED (system action, only after expires_at); both terminal
--     states require completed_at and cannot carry journal/provider evidence;
--   * worker-only security-definer functions to list due REQUESTED rows and to
--     atomically lock and expire one due row;
--   * the expiry lookup index.
--
-- Existing REQUESTED rows receive expires_at = created_at + 24 hours; existing
-- cancelled rows receive completed_at = updated_at where absent. No money moves
-- on cancel or expiry: a REQUESTED row has no reserve/journal entry.

set local lock_timeout = '5s';

alter table finance.payout_requests
  add column expires_at timestamptz;

-- The predecessor validator rejects any UPDATE of a terminal payout row.
-- Detach it for the backfill, then install the replaced validator and trigger
-- below so existing historical rows can receive expires_at/completed_at.
drop trigger payout_requests_validate_transition on finance.payout_requests;

update finance.payout_requests
   set expires_at = created_at + interval '24 hours'
 where expires_at is null;

update finance.payout_requests
   set completed_at = coalesce(completed_at, updated_at)
 where status in ('CANCELLED', 'EXPIRED')
   and completed_at is null;

do $$
begin
  if exists (
    select 1 from finance.payout_requests where expires_at is null
  ) then
    raise exception 'payout_request_expiry_backfill_missing' using errcode = '23514';
  end if;
  if exists (
    select 1
      from finance.payout_requests
     where status in ('CANCELLED', 'EXPIRED')
       and completed_at is null
  ) then
    raise exception 'payout_request_terminal_backfill_missing' using errcode = '23514';
  end if;
end;
$$;

alter table finance.payout_requests
  alter column expires_at set default (now() + interval '24 hours'),
  alter column expires_at set not null,
  drop constraint payout_requests_status_check,
  add constraint payout_requests_status_check check (status in (
    'REQUESTED',
    'APPROVED',
    'RESERVED',
    'PROCESSING',
    'PAID',
    'FAILED',
    'CANCELLED',
    'EXPIRED'
  )),
  add constraint payout_requests_expiry_window check (expires_at > created_at),
  add constraint payout_requests_terminal_completion check (
    status not in ('CANCELLED', 'EXPIRED') or completed_at is not null
  );

comment on table finance.payout_requests is
  'A payout request and its eligibility record. REQUESTED rows do not reserve funds and can move to RESERVED, CANCELLED (owner) or EXPIRED (system after expires_at); execution then moves RESERVED -> PROCESSING -> PAID/FAILED.';

comment on column finance.payout_requests.status is
  'Approved PAYOUT_STATES. REQUESTED is terminalised by RESERVED (automatic execution), CANCELLED (owner) or EXPIRED (system after expires_at).';

comment on column finance.payout_requests.expires_at is
  'Trigger-managed REQUESTED-state deadline (24 hours from creation). A due REQUESTED row moves to EXPIRED through finance.expire_payout_request; immutable after creation.';

comment on column finance.payout_requests.completed_at is
  'Terminal timestamp: set for PAID, FAILED, CANCELLED and EXPIRED.';

create index payout_requests_requested_expiry_idx
  on finance.payout_requests (expires_at, id)
  where status = 'REQUESTED';

create or replace function private.validate_payout_request_transition()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'REQUESTED' then
      raise exception 'payout_request_insert_status' using errcode = '23514';
    end if;
    if new.approved_by is not null
       or new.provider is not null
       or new.provider_reference is not null
       or new.failure_code is not null
       or new.failure_message is not null
       or new.journal_entry_id is not null
       or new.reversal_entry_id is not null
       or new.completed_at is not null then
      raise exception 'payout_request_insert_fields' using errcode = '23514';
    end if;
    -- The REQUESTED expiry deadline is server-managed. Preserve a valid
    -- historical created_at (for imports/fixtures) but never accept a future
    -- creation time.
    new.created_at := least(coalesce(new.created_at, now()), now());
    new.expires_at := new.created_at + interval '24 hours';
    return new;
  end if;

  if new.account_id is distinct from old.account_id
     or new.payout_account_id is distinct from old.payout_account_id
     or new.amount is distinct from old.amount
     or new.currency is distinct from old.currency
     or new.reference is distinct from old.reference
     or new.idempotency_key is distinct from old.idempotency_key
     or new.requested_by is distinct from old.requested_by
     or new.created_at is distinct from old.created_at
     or new.expires_at is distinct from old.expires_at then
    raise exception 'payout_request_immutable' using errcode = '42501';
  end if;

  if old.status = 'REQUESTED' and new.status = 'REQUESTED' then
    if new.approved_by is distinct from old.approved_by
       or new.provider is distinct from old.provider
       or new.provider_reference is distinct from old.provider_reference
       or new.failure_code is distinct from old.failure_code
       or new.failure_message is distinct from old.failure_message
       or new.journal_entry_id is distinct from old.journal_entry_id
       or new.reversal_entry_id is distinct from old.reversal_entry_id
       or new.completed_at is distinct from old.completed_at then
      raise exception 'payout_request_immutable' using errcode = '42501';
    end if;
  end if;

  if old.status in ('PAID', 'FAILED', 'CANCELLED', 'EXPIRED') then
    raise exception 'payout_request_terminal' using errcode = '23514';
  end if;

  if new.status = 'EXPIRED' and old.status = 'REQUESTED' then
    if clock_timestamp() < old.expires_at then
      raise exception 'payout_request_not_due' using errcode = '23514';
    end if;
    -- Advisory transaction-local marker set by finance.expire_payout_request.
    -- Custom GUCs are settable by any role, so this is a coherence guard, not a
    -- security boundary; the boundary is worker-only EXECUTE on the definer
    -- function (direct UPDATE grant narrowing remains a tracked follow-on).
    if current_setting('app.payout_expiry', true) is distinct from 'on' then
      raise exception 'payout_request_expiry_system_only' using errcode = '42501';
    end if;
  end if;

  if new.status <> old.status then
    if not (
      (old.status = 'REQUESTED' and new.status in ('RESERVED', 'CANCELLED', 'EXPIRED'))
      or (old.status = 'RESERVED' and new.status = 'PROCESSING')
      or (old.status = 'PROCESSING' and new.status in ('PAID', 'FAILED'))
    ) then
      raise exception 'payout_request_invalid_transition' using errcode = '23514';
    end if;
  end if;

  if new.status = 'RESERVED'
     and (
       new.provider is not null
       or new.provider_reference is not null
       or new.failure_code is not null
       or new.failure_message is not null
       or new.completed_at is not null
       or new.reversal_entry_id is not null
       or new.approved_by is not null
     ) then
    raise exception 'payout_request_reserved_fields_invalid' using errcode = '23514';
  end if;

  if new.status in ('RESERVED', 'PROCESSING', 'PAID')
     and new.journal_entry_id is null then
    raise exception 'payout_request_reserve_missing' using errcode = '23514';
  end if;

  if new.status = 'PAID'
     and (new.provider_reference is null or new.completed_at is null) then
    raise exception 'payout_request_paid_incomplete' using errcode = '23514';
  end if;

  if new.status = 'FAILED'
     and (new.failure_code is null or new.completed_at is null) then
    raise exception 'payout_request_failed_incomplete' using errcode = '23514';
  end if;

  if new.status = 'FAILED'
     and old.journal_entry_id is not null
     and new.reversal_entry_id is null then
    raise exception 'payout_request_reversal_missing' using errcode = '23514';
  end if;

  if new.status in ('CANCELLED', 'EXPIRED') then
    if new.completed_at is null then
      raise exception 'payout_request_completion_missing' using errcode = '23514';
    end if;
    if new.journal_entry_id is not null
       or new.reversal_entry_id is not null
       or new.provider is not null
       or new.provider_reference is not null
       or new.failure_code is not null
       or new.failure_message is not null
       or new.approved_by is not null then
      raise exception 'payout_request_terminal_fields_invalid' using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

create trigger payout_requests_validate_transition
before insert or update
on finance.payout_requests
for each row execute function private.validate_payout_request_transition();

-- Worker-only due lookup and atomic expiry. The worker holds no direct table
-- grant on finance.payout_requests; the definer functions return only what the
-- expiry audit needs and re-check status/deadline under a row lock.
create function finance.due_payout_request_expiries(p_limit integer)
returns table (request_id uuid)
language sql
security definer
set search_path = ''
as $$
  select pr.id as request_id
    from finance.payout_requests pr
   where pr.status = 'REQUESTED'
     and pr.expires_at <= clock_timestamp()
   order by pr.expires_at asc, pr.id asc
   limit greatest(1, least(coalesce(p_limit, 50), 500));
$$;

comment on function finance.due_payout_request_expiries(integer) is
  'Worker-only bounded list of REQUESTED payout requests whose expires_at has passed (EP-02 L-02).';

revoke all on function finance.due_payout_request_expiries(integer) from public;
grant execute on function finance.due_payout_request_expiries(integer) to hivorr_worker;

create function finance.expire_payout_request(p_request_id uuid)
returns table (
  request_id uuid,
  request_reference text,
  account_id uuid,
  payout_account_id uuid,
  account_number_last4 text,
  amount text,
  currency text,
  request_status text,
  provider text,
  provider_reference text,
  failure_code text,
  created_at timestamptz,
  completed_at timestamptz,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row finance.payout_requests%rowtype;
  v_last4 text;
begin
  if p_request_id is null then
    return;
  end if;

  select pr.* into v_row
    from finance.payout_requests pr
   where pr.id = p_request_id
     and pr.status = 'REQUESTED'
     and pr.expires_at <= clock_timestamp()
   for update;

  if not found then
    return;
  end if;

  perform set_config('app.payout_expiry', 'on', true);
  update finance.payout_requests pr
     set status = 'EXPIRED',
         completed_at = clock_timestamp(),
         updated_at = clock_timestamp()
   where pr.id = p_request_id
   returning pr.* into v_row;
  perform set_config('app.payout_expiry', 'off', true);

  select pa.account_number_last4 into v_last4
    from finance.payout_accounts pa
   where pa.id = v_row.payout_account_id;

  return query
    select v_row.id,
           v_row.reference,
           v_row.account_id,
           v_row.payout_account_id,
           v_last4,
           v_row.amount::text,
           v_row.currency,
           v_row.status,
           v_row.provider,
           v_row.provider_reference,
           v_row.failure_code,
           v_row.created_at,
           v_row.completed_at,
           v_row.expires_at;
end;
$$;

comment on function finance.expire_payout_request(uuid) is
  'Worker-only atomic expiry of one due REQUESTED payout request (EP-02 L-02); returns no row when missing, not REQUESTED or not yet due.';

revoke all on function finance.expire_payout_request(uuid) from public;
grant execute on function finance.expire_payout_request(uuid) to hivorr_worker;
