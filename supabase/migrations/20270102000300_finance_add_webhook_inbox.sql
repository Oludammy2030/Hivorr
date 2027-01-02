-- G4-009 EP-02-044: durable Paystack webhook inbox and asynchronous processing.
--
-- The webhook previously verified the Paystack signature and posted the
-- deposit synchronously inside the request. A provider outage after
-- acknowledgement left no stored raw payload to replay. This migration adds:
--
--   * `finance.webhook_inbox_events`, a forced-RLS finance-owned inbox holding
--     the exact signed raw bytes and bounded processing state; no API or worker
--     role has direct table privileges;
--   * API-only enqueue and worker-only claim/complete/reschedule/requeue and
--     health security-definer functions with pinned empty search_path;
--   * a narrow collection-account lookup function so the worker can resolve
--     the account from verified provider references without table access;
--   * least-privilege worker read/write grants and policies for the existing
--     deposit-posting path (identity account profile, finance limits, provider
--     references) and worker execute on the existing review/queue functions.
--
-- Raw payloads are retained and no purge/deletion path is built: retention
-- periods remain OPEN (`ARCHITECTURE.md` §16.4 #7, DAT-34/AUD-35). The
-- truncate guard below only creates a trigger that rejects TRUNCATE.
-- destructive-approved: adds guard triggers that reject DELETE/TRUNCATE and
-- immutable-column updates on the new append-only webhook inbox table.

set local lock_timeout = '5s';

create table finance.webhook_inbox_events (
  id uuid primary key default platform.uuidv7(),
  provider text not null check (provider ~ '^[a-z][a-z0-9_-]{1,39}$'),
  event_key text not null check (length(event_key) between 1 and 200),
  event_type text check (event_type is null or length(event_type) between 1 and 200),
  raw_body bytea not null check (octet_length(raw_body) between 1 and 1048576),
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  status text not null default 'received' check (
    status in ('received', 'processing', 'completed', 'ignored', 'dead_lettered')
  ),
  attempts integer not null default 0 check (attempts >= 0),
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  locked_until timestamptz,
  locked_by text check (locked_by is null or length(locked_by) between 1 and 200),
  processed_at timestamptz,
  last_error text check (last_error is null or length(last_error) <= 2000),
  result_code text check (result_code is null or length(result_code) <= 100),
  replay_count integer not null default 0 check (replay_count >= 0),
  replayed_at timestamptz,
  received_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, event_key),
  constraint webhook_inbox_events_lock_shape_check check (
    (
      status = 'processing'
      and locked_at is not null
      and locked_until is not null
      and locked_by is not null
    )
    or (
      status <> 'processing'
      and locked_at is null
      and locked_until is null
      and locked_by is null
    )
  ),
  constraint webhook_inbox_events_terminal_processed_check check (
    (status in ('completed', 'ignored', 'dead_lettered')) = (processed_at is not null)
  ),
  constraint webhook_inbox_events_locked_window_check check (
    locked_until is null or locked_until >= locked_at
  )
);

comment on table finance.webhook_inbox_events is
  'Durable inbound provider webhook inbox (EP-02-044). Exact signed raw bytes are stored before interpretation and processed asynchronously. Retain; no purge path exists while retention is undecided.';
comment on column finance.webhook_inbox_events.event_key is
  'Stable provider event dedupe key; Paystack uses the SHA-256 digest of the raw body so retries of the same delivery are one row.';
comment on column finance.webhook_inbox_events.raw_body is
  'Exact received request bytes after signature verification; never logged or returned through an API.';
comment on column finance.webhook_inbox_events.status is
  'received -> processing -> completed/ignored/dead_lettered; failed processing reschedules received with backoff until dead-lettered.';

create index webhook_inbox_events_claim_idx
  on finance.webhook_inbox_events (available_at, received_at, id)
  where status in ('received', 'processing');

create index webhook_inbox_events_status_idx
  on finance.webhook_inbox_events (status, received_at);

alter table finance.webhook_inbox_events enable row level security;
alter table finance.webhook_inbox_events force row level security;

create policy webhook_inbox_events_definer_all on finance.webhook_inbox_events
  for all to hivorr_migrator, postgres using (true) with check (true);

revoke all on finance.webhook_inbox_events
  from public, hivorr_api, hivorr_worker, hivorr_readonly, hivorr_breakglass;

-- Raw payload rows are retained (no purge path while retention is open) and
-- their identity/integrity columns are immutable after enqueue.
create function private.validate_webhook_inbox_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'webhook_inbox_delete_forbidden' using errcode = '42501';
  end if;
  if new.id is distinct from old.id
     or new.provider is distinct from old.provider
     or new.event_key is distinct from old.event_key
     or new.raw_body is distinct from old.raw_body
     or new.payload_sha256 is distinct from old.payload_sha256
     or new.received_at is distinct from old.received_at then
    raise exception 'webhook_inbox_immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger webhook_inbox_events_immutable
before update or delete on finance.webhook_inbox_events
for each row execute function private.validate_webhook_inbox_immutable();

create function private.reject_webhook_inbox_truncate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'webhook_inbox_truncate_forbidden' using errcode = '42501';
end;
$$;

create trigger webhook_inbox_events_no_truncate
before truncate on finance.webhook_inbox_events
for each statement execute function private.reject_webhook_inbox_truncate();

-- ---- Definer functions -----------------------------------------------------

create function finance.enqueue_webhook_event(
  p_provider text,
  p_event_key text,
  p_raw_body bytea,
  p_payload_sha256 text
)
returns table (event_id uuid, duplicate boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_id uuid;
  v_existing uuid;
begin
  if p_provider is null or p_provider !~ '^[a-z][a-z0-9_-]{1,39}$' then
    raise exception 'webhook_provider_invalid' using errcode = '22023';
  end if;
  if p_event_key is null or length(p_event_key) < 1 or length(p_event_key) > 200 then
    raise exception 'webhook_event_key_invalid' using errcode = '22023';
  end if;
  if p_raw_body is null
     or octet_length(p_raw_body) < 1
     or octet_length(p_raw_body) > 1048576 then
    raise exception 'webhook_raw_body_invalid' using errcode = '22023';
  end if;
  if p_payload_sha256 is null or p_payload_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'webhook_payload_digest_invalid' using errcode = '22023';
  end if;

  insert into finance.webhook_inbox_events
    (provider, event_key, raw_body, payload_sha256, received_at, available_at, updated_at)
  values
    (p_provider, p_event_key, p_raw_body, p_payload_sha256, v_now, v_now, v_now)
  on conflict (provider, event_key) do nothing
  returning id into v_id;

  if v_id is null then
    select e.id into v_existing
      from finance.webhook_inbox_events e
     where e.provider = p_provider
       and e.event_key = p_event_key;
    if v_existing is null then
      raise exception 'webhook_enqueue_conflict_unresolved' using errcode = '40001';
    end if;
    return query select v_existing, true;
  else
    return query select v_id, false;
  end if;
end;
$$;

comment on function finance.enqueue_webhook_event(text, text, bytea, text) is
  'Idempotently stores a signature-verified raw provider webhook for asynchronous processing (EP-02-044). API-only.';

revoke all on function finance.enqueue_webhook_event(text, text, bytea, text) from public;
grant execute on function finance.enqueue_webhook_event(text, text, bytea, text) to hivorr_api;

create function finance.resolve_collection_account(p_reference text)
returns table (account_id uuid, owner_user_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select ca.account_id, ca.owner_user_id
    from finance.collection_accounts ca
   where (
       ca.account_number = p_reference
       or ca.provider_customer_code = p_reference
     )
     and ca.provider = 'paystack'
     and ca.status = 'active'
   order by case when ca.account_number = p_reference then 0 else 1 end, ca.created_at
   limit 1
$$;

comment on function finance.resolve_collection_account(text) is
  'Worker-only narrow active collection-owner lookup by account number or provider customer code; returns no account details.';

revoke all on function finance.resolve_collection_account(text) from public;
grant execute on function finance.resolve_collection_account(text) to hivorr_worker;

create function finance.claim_webhook_events(
  p_limit integer,
  p_lease_ms integer,
  p_worker_id text
)
returns table (
  id uuid,
  provider text,
  event_key text,
  raw_body bytea,
  payload_sha256 text,
  attempts integer,
  received_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_lease interval;
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'webhook_claim_limit_invalid' using errcode = '22023';
  end if;
  if p_lease_ms is null or p_lease_ms < 1000 or p_lease_ms > 3600000 then
    raise exception 'webhook_claim_lease_invalid' using errcode = '22023';
  end if;
  if p_worker_id is null or length(p_worker_id) < 1 or length(p_worker_id) > 200 then
    raise exception 'webhook_claim_worker_invalid' using errcode = '22023';
  end if;

  v_lease := make_interval(secs => p_lease_ms::double precision / 1000.0);

  return query
  with candidates as (
    select e.id
      from finance.webhook_inbox_events e
     where (
       (e.status = 'received' and e.available_at <= v_now)
       or (
         e.status = 'processing'
         and e.locked_until is not null
         and e.locked_until <= v_now
       )
     )
     order by e.available_at asc, e.received_at asc, e.id asc
     limit p_limit
     for update skip locked
  )
  update finance.webhook_inbox_events e
     set status = 'processing',
         locked_at = v_now,
         locked_until = v_now + v_lease,
         locked_by = p_worker_id,
         attempts = e.attempts + 1,
         updated_at = v_now
    from candidates c
   where e.id = c.id
  returning e.id, e.provider, e.event_key, e.raw_body, e.payload_sha256,
            e.attempts, e.received_at;
end;
$$;

comment on function finance.claim_webhook_events(integer, integer, text) is
  'Leases a bounded batch of due webhook inbox events with SKIP LOCKED for one worker (EP-02-044). Worker-only.';

revoke all on function finance.claim_webhook_events(integer, integer, text) from public;
grant execute on function finance.claim_webhook_events(integer, integer, text) to hivorr_worker;

create function finance.complete_webhook_event(
  p_id uuid,
  p_worker_id text,
  p_status text,
  p_result_code text,
  p_event_type text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_updated integer;
begin
  if p_id is null then
    raise exception 'webhook_event_id_required' using errcode = '22023';
  end if;
  if p_worker_id is null or length(p_worker_id) < 1 or length(p_worker_id) > 200 then
    raise exception 'webhook_worker_invalid' using errcode = '22023';
  end if;
  if p_status is null or p_status not in ('completed', 'ignored') then
    raise exception 'webhook_terminal_status_invalid' using errcode = '22023';
  end if;
  if p_result_code is null or length(p_result_code) < 1 or length(p_result_code) > 100 then
    raise exception 'webhook_result_code_invalid' using errcode = '22023';
  end if;
  if p_event_type is not null and length(p_event_type) > 200 then
    raise exception 'webhook_event_type_invalid' using errcode = '22023';
  end if;

  update finance.webhook_inbox_events e
     set status = p_status,
         result_code = p_result_code,
         event_type = coalesce(nullif(p_event_type, ''), e.event_type),
         processed_at = v_now,
         locked_at = null,
         locked_until = null,
         locked_by = null,
         last_error = null,
         updated_at = v_now
   where e.id = p_id
     and e.locked_by = p_worker_id
     and e.status = 'processing';
  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$$;

comment on function finance.complete_webhook_event(uuid, text, text, text, text) is
  'Marks a leased webhook event completed/ignored when the caller still owns the lease (EP-02-044). Worker-only.';

revoke all on function finance.complete_webhook_event(uuid, text, text, text, text) from public;
grant execute on function finance.complete_webhook_event(uuid, text, text, text, text)
  to hivorr_worker;

create function finance.reschedule_webhook_event(
  p_id uuid,
  p_worker_id text,
  p_available_at timestamptz,
  p_dead_letter boolean,
  p_last_error text,
  p_result_code text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_updated integer;
begin
  if p_id is null then
    raise exception 'webhook_event_id_required' using errcode = '22023';
  end if;
  if p_worker_id is null or length(p_worker_id) < 1 or length(p_worker_id) > 200 then
    raise exception 'webhook_worker_invalid' using errcode = '22023';
  end if;
  if p_available_at is null then
    raise exception 'webhook_available_at_required' using errcode = '22023';
  end if;
  if p_dead_letter is null then
    raise exception 'webhook_dead_letter_required' using errcode = '22023';
  end if;
  if p_last_error is not null and length(p_last_error) > 2000 then
    p_last_error := substr(p_last_error, 1, 2000);
  end if;
  if p_result_code is not null and length(p_result_code) > 100 then
    p_result_code := substr(p_result_code, 1, 100);
  end if;

  if p_dead_letter then
    update finance.webhook_inbox_events e
       set status = 'dead_lettered',
           locked_at = null,
           locked_until = null,
           locked_by = null,
           processed_at = v_now,
           last_error = p_last_error,
           result_code = p_result_code,
           updated_at = v_now
     where e.id = p_id
       and e.locked_by = p_worker_id
       and e.status = 'processing';
  else
    update finance.webhook_inbox_events e
       set status = 'received',
           available_at = greatest(p_available_at, v_now),
           locked_at = null,
           locked_until = null,
           locked_by = null,
           last_error = p_last_error,
           result_code = p_result_code,
           updated_at = v_now
     where e.id = p_id
       and e.locked_by = p_worker_id
       and e.status = 'processing';
  end if;
  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$$;

comment on function finance.reschedule_webhook_event(uuid, text, timestamptz, boolean, text, text) is
  'Reschedules a leased webhook event with backoff or dead-letters it when the lease is still owned (EP-02-044). Worker-only.';

revoke all on function finance.reschedule_webhook_event(uuid, text, timestamptz, boolean, text, text) from public;
grant execute on function finance.reschedule_webhook_event(uuid, text, timestamptz, boolean, text, text)
  to hivorr_worker;

create function finance.requeue_webhook_event(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_updated integer;
begin
  if p_id is null then
    raise exception 'webhook_event_id_required' using errcode = '22023';
  end if;

  update finance.webhook_inbox_events e
     set status = 'received',
         attempts = 0,
         available_at = v_now,
         locked_at = null,
         locked_until = null,
         locked_by = null,
         processed_at = null,
         result_code = null,
         last_error = null,
         replay_count = e.replay_count + 1,
         replayed_at = v_now,
         updated_at = v_now
   where e.id = p_id
     and e.status in ('completed', 'ignored', 'dead_lettered');
  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$$;

comment on function finance.requeue_webhook_event(uuid) is
  'Worker-only replay control: requeues a terminal webhook event from its stored raw payload (EP-02-044).';

revoke all on function finance.requeue_webhook_event(uuid) from public;
grant execute on function finance.requeue_webhook_event(uuid) to hivorr_worker;

create function finance.webhook_inbox_health()
returns table (
  pending bigint,
  processing bigint,
  ignored bigint,
  dead_lettered bigint,
  oldest_pending_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    count(*) filter (where e.status = 'received') as pending,
    count(*) filter (where e.status = 'processing') as processing,
    count(*) filter (where e.status = 'ignored') as ignored,
    count(*) filter (where e.status = 'dead_lettered') as dead_lettered,
    min(e.received_at) filter (where e.status in ('received', 'processing')) as oldest_pending_at
  from finance.webhook_inbox_events e
$$;

comment on function finance.webhook_inbox_health() is
  'Worker-only webhook inbox depth and oldest pending timestamp; exposes no payload or identifiers (EP-02-044).';

revoke all on function finance.webhook_inbox_health() from public;
grant execute on function finance.webhook_inbox_health() to hivorr_worker;

-- ---- Least-privilege worker access for the existing deposit posting path ---
-- The worker processes stored events through the same DepositPostingService
-- and ledger path as the API. It receives only the narrow grants/policies the
-- posting transaction actually needs, scoped to the identity context it sets
-- from the resolved collection owner.

grant select (id, legal_name, kyc_tier, financial_hold_reason)
  on identity.accounts to hivorr_worker;

create policy accounts_worker_select on identity.accounts
  for select to hivorr_worker
  using (id = platform.current_account_id());

grant execute on function identity.set_kyc_upgrade_hold(uuid) to hivorr_worker;

-- Worker access uses the same transaction identity context as every other
-- worker policy. Replace the pre-existing hold function with an
-- identity-context guard so the worker grant cannot hold an arbitrary account
-- outside the account the transaction resolved.
create or replace function identity.set_kyc_upgrade_hold(
  p_account_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_account_id is null
     or platform.current_account_id() is null
     or platform.current_account_id() <> p_account_id then
    raise exception 'kyc_hold_context_mismatch' using errcode = '42501';
  end if;

  update identity.accounts
     set financial_hold_reason = 'kyc_upgrade_required',
         financial_hold_at = now(),
         updated_at = now()
   where id = p_account_id
     and financial_hold_reason is null;
end;
$$;

grant select on finance.limits to hivorr_worker;

create policy limits_worker_select on finance.limits
  for select to hivorr_worker
  using (
    platform.current_account_id() is not null
    and (
      account_id = platform.current_account_id()
      or (account_id is null and tier is not null)
    )
  );

grant select, insert on finance.provider_references to hivorr_worker;
grant update (
  status,
  journal_entry_id,
  updated_at,
  failure_reason,
  payer_name_raw,
  payer_name_normalized
) on finance.provider_references to hivorr_worker;

create policy provider_references_worker_select on finance.provider_references
  for select to hivorr_worker
  using (account_id = platform.current_account_id());

create policy provider_references_worker_insert on finance.provider_references
  for insert to hivorr_worker
  with check (account_id = platform.current_account_id());

create policy provider_references_worker_update on finance.provider_references
  for update to hivorr_worker
  using (account_id = platform.current_account_id())
  with check (account_id = platform.current_account_id());

grant execute on function finance.queue_deposit_review(uuid, text, text, text, text)
  to hivorr_worker;

-- Periodic deposit limits read the account's own ledger usage. The worker only
-- sees rows for the transaction's current account, mirroring the API policies.
grant select on finance.ledger_accounts, finance.journal_entries, finance.postings
  to hivorr_worker;

create policy ledger_accounts_worker_select on finance.ledger_accounts
  for select to hivorr_worker
  using (
    owner_type = 'account'
    and owner_id = platform.current_account_id()
  );

create policy journal_entries_worker_select on finance.journal_entries
  for select to hivorr_worker
  using (
    created_by = platform.current_user_id()
    or exists (
      select 1
        from finance.postings p
        join finance.ledger_accounts a on a.id = p.ledger_account_id
       where p.entry_id = finance.journal_entries.id
         and a.owner_type = 'account'
         and a.owner_id = platform.current_account_id()
    )
  );

create policy postings_worker_select on finance.postings
  for select to hivorr_worker
  using (
    exists (
      select 1
        from finance.ledger_accounts a
       where a.id = finance.postings.ledger_account_id
         and a.owner_type = 'account'
         and a.owner_id = platform.current_account_id()
    )
  );
