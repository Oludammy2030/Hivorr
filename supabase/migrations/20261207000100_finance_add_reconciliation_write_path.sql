-- Reconciliation write path and exception read model (EP-02-055).
--
-- `finance.reconciliation_runs` and `finance.reconciliation_items` were created
-- with the ledger schema (EP-02-030) but had no write path. This migration adds
-- it without granting either application role a table write:
--
--   1. The worker opens a window, reads the ledger-side rows, records each
--      difference and completes the run through security-definer functions.
--   2. Recording an item is idempotent. A crashed worker can resume the same
--      window without duplicating evidence, and a completed window is returned
--      unchanged rather than compared a second time.
--   3. The control read model is two security-definer functions that require
--      `admin.report.read`, so the capability is enforced in the database as
--      well as at the service edge.
--
-- A mismatch is a real row, not a log line. The run carries the period, both
-- totals, the generated difference and the named owner; every item carries the
-- provider reference, the journal entry, both amounts and a resolution field.
--
-- The worker runs as `hivorr_api` while the dedicated credential is not
-- provisioned, so it may append the reconciliation audit record. The grants
-- below keep that ability when it moves to `hivorr_worker`.

set local lock_timeout = '5s';

-- A resume must not duplicate a difference. The three nullable identity columns
-- are normalised so the index can be used by `on conflict`.
create unique index reconciliation_items_dedupe_idx
  on finance.reconciliation_items (
    run_id,
    (coalesce(provider_reference, '')),
    (coalesce(journal_entry_id, '00000000-0000-0000-0000-000000000000'::uuid)),
    item_type
  );

comment on index finance.reconciliation_items_dedupe_idx is
  'One difference per run, provider reference, journal entry and item type; a resumed run does not duplicate evidence.';

-- The active provider/mode is read by the worker, which has no table grant on
-- the setting. This is the narrow read the reconciliation loop needs.
create function platform.active_payment_provider()
returns table (
  active_provider text,
  active_mode text
)
language sql
security definer
stable
set search_path = ''
as $$
  select s.active_provider, s.active_mode
    from platform.payment_provider_setting s
   where s.id
$$;

comment on function platform.active_payment_provider() is
  'Active payment provider and mode for the worker. No secret is stored or returned.';

revoke all on function platform.active_payment_provider() from public;
grant execute on function platform.active_payment_provider() to hivorr_api;
grant execute on function platform.active_payment_provider() to hivorr_worker;

create function finance.open_reconciliation_run(
  p_provider text,
  p_period_start timestamptz,
  p_period_end timestamptz,
  p_currency text,
  p_owner_user_id uuid
)
returns table (
  id uuid,
  status text,
  provider_total numeric,
  ledger_total numeric,
  difference numeric,
  completed_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_provider is null or p_provider !~ '^[a-z][a-z0-9_-]{1,39}$' then
    raise exception 'reconciliation_provider_invalid: %', coalesce(p_provider, 'null')
      using errcode = '22023';
  end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'reconciliation_currency_invalid: %', coalesce(p_currency, 'null')
      using errcode = '22023';
  end if;
  if p_period_start is null or p_period_end is null or p_period_end <= p_period_start then
    raise exception 'reconciliation_period_invalid' using errcode = '22023';
  end if;

  insert into finance.reconciliation_runs
    (provider, period_start, period_end, currency, provider_total, ledger_total,
     status, owner_user_id)
  values
    (p_provider, p_period_start, p_period_end, p_currency, 0, 0,
     'running', p_owner_user_id)
  on conflict (provider, period_start, period_end, currency) do nothing;

  return query
    select r.id, r.status, r.provider_total, r.ledger_total, r.difference, r.completed_at
      from finance.reconciliation_runs r
     where r.provider = p_provider
       and r.period_start = p_period_start
       and r.period_end = p_period_end
       and r.currency = p_currency;
end;
$$;

comment on function finance.open_reconciliation_run(text, timestamptz, timestamptz, text, uuid) is
  'Opens one provider/period/currency window or returns the stored run. A completed window is not reopened.';

revoke all on function finance.open_reconciliation_run(text, timestamptz, timestamptz, text, uuid) from public;
grant execute on function finance.open_reconciliation_run(text, timestamptz, timestamptz, text, uuid) to hivorr_api;
grant execute on function finance.open_reconciliation_run(text, timestamptz, timestamptz, text, uuid) to hivorr_worker;

create function finance.reconciliation_ledger_rows(
  p_provider text,
  p_period_start timestamptz,
  p_period_end timestamptz,
  p_currency text
)
returns table (
  direction text,
  provider_reference text,
  journal_entry_id uuid,
  status text,
  amount numeric,
  currency text,
  recorded_at timestamptz
)
language plpgsql
security definer
stable
set search_path = ''
as $$
begin
  if p_provider is null or p_provider !~ '^[a-z][a-z0-9_-]{1,39}$' then
    raise exception 'reconciliation_provider_invalid: %', coalesce(p_provider, 'null')
      using errcode = '22023';
  end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'reconciliation_currency_invalid: %', coalesce(p_currency, 'null')
      using errcode = '22023';
  end if;
  if p_period_start is null or p_period_end is null or p_period_end <= p_period_start then
    raise exception 'reconciliation_period_invalid' using errcode = '22023';
  end if;

  return query
    select 'deposit'::text,
           pr.provider_reference,
           pr.journal_entry_id,
           case pr.status
             when 'posted' then 'posted'
             when 'failed' then 'failed'
             when 'reversed' then 'reversed'
             else 'processing'
           end,
           pr.amount,
           pr.currency,
           pr.created_at
      from finance.provider_references pr
     where pr.provider = p_provider
       and pr.direction = 'deposit'
       and pr.currency = p_currency
       and pr.created_at >= p_period_start
       and pr.created_at < p_period_end
    union all
    select 'payout'::text,
           pay.provider_reference,
           pay.journal_entry_id,
           case pay.status
             when 'PAID' then 'posted'
             when 'FAILED' then 'failed'
             when 'CANCELLED' then 'failed'
             else 'processing'
           end,
           pay.amount,
           pay.currency,
           pay.created_at
      from finance.payout_requests pay
     where pay.provider = p_provider
       and pay.provider_reference is not null
       and pay.journal_entry_id is not null
       and pay.currency = p_currency
       and pay.created_at >= p_period_start
       and pay.created_at < p_period_end;
end;
$$;

comment on function finance.reconciliation_ledger_rows(text, timestamptz, timestamptz, text) is
  'Ledger-side movements for one provider/period/currency: posted deposits and reserved payouts, with the journal entry each produced.';

revoke all on function finance.reconciliation_ledger_rows(text, timestamptz, timestamptz, text) from public;
grant execute on function finance.reconciliation_ledger_rows(text, timestamptz, timestamptz, text) to hivorr_api;
grant execute on function finance.reconciliation_ledger_rows(text, timestamptz, timestamptz, text) to hivorr_worker;

create function finance.record_reconciliation_item(
  p_run_id uuid,
  p_provider_reference text,
  p_journal_entry_id uuid,
  p_item_type text,
  p_provider_amount numeric,
  p_ledger_amount numeric,
  p_resolution text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_run_id is null then
    raise exception 'reconciliation_run_required' using errcode = '22023';
  end if;
  if p_item_type is null or p_item_type not in (
    'missing_in_ledger', 'missing_at_provider', 'amount_mismatch', 'duplicate', 'other'
  ) then
    raise exception 'reconciliation_item_type_invalid: %', coalesce(p_item_type, 'null')
      using errcode = '22023';
  end if;
  if p_provider_reference is null and p_journal_entry_id is null then
    raise exception 'reconciliation_item_reference_required' using errcode = '22023';
  end if;
  if p_provider_reference is not null
     and length(btrim(p_provider_reference)) not between 1 and 200 then
    raise exception 'reconciliation_item_reference_invalid' using errcode = '22023';
  end if;
  if p_provider_amount is not null and p_provider_amount < 0 then
    raise exception 'reconciliation_provider_amount_invalid' using errcode = '22023';
  end if;
  if p_ledger_amount is not null and p_ledger_amount < 0 then
    raise exception 'reconciliation_ledger_amount_invalid' using errcode = '22023';
  end if;

  insert into finance.reconciliation_items
    (run_id, provider_reference, journal_entry_id, item_type,
     provider_amount, ledger_amount, resolution)
  values
    (p_run_id, nullif(btrim(p_provider_reference), ''), p_journal_entry_id, p_item_type,
     p_provider_amount, p_ledger_amount, left(p_resolution, 2000))
  on conflict (
    run_id,
    (coalesce(provider_reference, '')),
    (coalesce(journal_entry_id, '00000000-0000-0000-0000-000000000000'::uuid)),
    item_type
  ) do nothing
  returning id into v_id;

  if v_id is null then
    select i.id
      into v_id
      from finance.reconciliation_items i
     where i.run_id = p_run_id
       and coalesce(i.provider_reference, '') = coalesce(nullif(btrim(p_provider_reference), ''), '')
       and coalesce(i.journal_entry_id, '00000000-0000-0000-0000-000000000000'::uuid)
           = coalesce(p_journal_entry_id, '00000000-0000-0000-0000-000000000000'::uuid)
       and i.item_type = p_item_type;
  end if;

  if v_id is null then
    raise exception 'reconciliation_item_not_recorded' using errcode = 'P0002';
  end if;

  return v_id;
end;
$$;

comment on function finance.record_reconciliation_item(uuid, text, uuid, text, numeric, numeric, text) is
  'Records one difference for a run. A repeated item keeps the first row, so a resumed run is idempotent.';

revoke all on function finance.record_reconciliation_item(uuid, text, uuid, text, numeric, numeric, text) from public;
grant execute on function finance.record_reconciliation_item(uuid, text, uuid, text, numeric, numeric, text) to hivorr_api;
grant execute on function finance.record_reconciliation_item(uuid, text, uuid, text, numeric, numeric, text) to hivorr_worker;

create function finance.complete_reconciliation_run(
  p_run_id uuid,
  p_provider_total numeric,
  p_ledger_total numeric,
  p_status text,
  p_notes text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_run_id is null then
    raise exception 'reconciliation_run_required' using errcode = '22023';
  end if;
  if p_status is null or p_status not in ('matched', 'mismatch') then
    raise exception 'reconciliation_status_invalid: %', coalesce(p_status, 'null')
      using errcode = '22023';
  end if;
  if p_provider_total is null or p_provider_total < 0
     or p_ledger_total is null or p_ledger_total < 0 then
    raise exception 'reconciliation_total_invalid' using errcode = '22023';
  end if;

  update finance.reconciliation_runs r
     set provider_total = p_provider_total,
         ledger_total = p_ledger_total,
         status = p_status,
         notes = left(p_notes, 2000),
         completed_at = now()
   where r.id = p_run_id
     and r.status = 'running';

  return found;
end;
$$;

comment on function finance.complete_reconciliation_run(uuid, numeric, numeric, text, text) is
  'Completes a running window with both totals and the matched/mismatch verdict. A second completion returns false.';

revoke all on function finance.complete_reconciliation_run(uuid, numeric, numeric, text, text) from public;
grant execute on function finance.complete_reconciliation_run(uuid, numeric, numeric, text, text) to hivorr_api;
grant execute on function finance.complete_reconciliation_run(uuid, numeric, numeric, text, text) to hivorr_worker;

create function finance.resolve_reconciliation_item(
  p_item_id uuid,
  p_resolution text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run_id uuid;
begin
  if p_item_id is null then
    raise exception 'reconciliation_item_required' using errcode = '22023';
  end if;
  if p_resolution is null or length(btrim(p_resolution)) < 3 then
    raise exception 'reconciliation_resolution_required' using errcode = '22023';
  end if;

  update finance.reconciliation_items i
     set resolution = left(btrim(p_resolution), 2000),
         resolved_at = now()
   where i.id = p_item_id
     and i.resolved_at is null
  returning i.run_id into v_run_id;

  if not found then
    return false;
  end if;

  update finance.reconciliation_runs r
     set status = 'resolved'
   where r.id = v_run_id
     and r.status = 'mismatch'
     and not exists (
       select 1
         from finance.reconciliation_items i
        where i.run_id = r.id
          and i.resolved_at is null
     );

  return true;
end;
$$;

comment on function finance.resolve_reconciliation_item(uuid, text) is
  'Resolves one difference; the run becomes resolved when no unresolved item remains. Items are never deleted.';

revoke all on function finance.resolve_reconciliation_item(uuid, text) from public;
grant execute on function finance.resolve_reconciliation_item(uuid, text) to hivorr_api;
grant execute on function finance.resolve_reconciliation_item(uuid, text) to hivorr_worker;

create function finance.list_reconciliation_runs(
  p_actor_user_id uuid,
  p_run_id uuid,
  p_limit integer,
  p_provider text,
  p_status text,
  p_currency text,
  p_before timestamptz,
  p_before_id uuid
)
returns table (
  id uuid,
  provider text,
  period_start timestamptz,
  period_end timestamptz,
  currency text,
  provider_total numeric,
  ledger_total numeric,
  difference numeric,
  status text,
  owner_user_id uuid,
  owner_display_name text,
  notes text,
  created_at timestamptz,
  completed_at timestamptz,
  item_count bigint
)
language plpgsql
security definer
stable
set search_path = ''
as $$
begin
  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.report.read') then
    raise exception 'reconciliation_read_forbidden' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'reconciliation_limit_invalid: %', coalesce(p_limit::text, 'null')
      using errcode = '22023';
  end if;
  if p_status is not null and p_status not in ('running', 'matched', 'mismatch', 'resolved') then
    raise exception 'reconciliation_status_filter_invalid: %', p_status using errcode = '22023';
  end if;
  if p_currency is not null and p_currency !~ '^[A-Z]{3}$' then
    raise exception 'reconciliation_currency_invalid: %', p_currency using errcode = '22023';
  end if;

  return query
    select r.id,
           r.provider,
           r.period_start,
           r.period_end,
           r.currency,
           r.provider_total,
           r.ledger_total,
           r.difference,
           r.status,
           r.owner_user_id,
           u.display_name,
           r.notes,
           r.created_at,
           r.completed_at,
           (select count(*) from finance.reconciliation_items i where i.run_id = r.id)
      from finance.reconciliation_runs r
      left join identity.users u on u.id = r.owner_user_id
     where (p_run_id is null or r.id = p_run_id)
       and (p_provider is null or r.provider = p_provider)
       and (p_status is null or r.status = p_status)
       and (p_currency is null or r.currency = p_currency)
       and (p_before is null or (r.created_at, r.id) < (p_before, p_before_id))
     order by r.created_at desc, r.id desc
     limit p_limit;
end;
$$;

comment on function finance.list_reconciliation_runs(uuid, uuid, integer, text, text, text, timestamptz, uuid) is
  'Bounded reconciliation report for a caller holding admin.report.read. A run id narrows it to one report.';

revoke all on function finance.list_reconciliation_runs(uuid, uuid, integer, text, text, text, timestamptz, uuid) from public;
grant execute on function finance.list_reconciliation_runs(uuid, uuid, integer, text, text, text, timestamptz, uuid) to hivorr_api;

create function finance.list_reconciliation_items(
  p_actor_user_id uuid,
  p_run_id uuid,
  p_limit integer
)
returns table (
  id uuid,
  provider_reference text,
  journal_entry_id uuid,
  item_type text,
  provider_amount numeric,
  ledger_amount numeric,
  difference numeric,
  resolution text,
  created_at timestamptz,
  resolved_at timestamptz
)
language plpgsql
security definer
stable
set search_path = ''
as $$
begin
  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.report.read') then
    raise exception 'reconciliation_read_forbidden' using errcode = '42501';
  end if;
  if p_run_id is null then
    raise exception 'reconciliation_run_required' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 200 then
    raise exception 'reconciliation_limit_invalid: %', coalesce(p_limit::text, 'null')
      using errcode = '22023';
  end if;

  return query
    select i.id,
           i.provider_reference,
           i.journal_entry_id,
           i.item_type,
           i.provider_amount,
           i.ledger_amount,
           i.difference,
           i.resolution,
           i.created_at,
           i.resolved_at
      from finance.reconciliation_items i
     where i.run_id = p_run_id
     order by i.created_at, i.id
     limit p_limit;
end;
$$;

comment on function finance.list_reconciliation_items(uuid, uuid, integer) is
  'Bounded difference list for one reconciliation run, for a caller holding admin.report.read.';

revoke all on function finance.list_reconciliation_items(uuid, uuid, integer) from public;
grant execute on function finance.list_reconciliation_items(uuid, uuid, integer) to hivorr_api;

-- Reconciliation records a control event. The API role already holds this
-- grant; the worker gains it so the job can write the mismatch audit row when it
-- moves to its own credential.
grant select, insert on platform.audit_log to hivorr_worker;

grant execute on function platform.resolve_audit_actor(text) to hivorr_worker;
