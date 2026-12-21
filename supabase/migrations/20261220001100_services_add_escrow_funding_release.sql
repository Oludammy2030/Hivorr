-- Services escrow funding and release integration (EP-03-030, BD-D03 decided
-- 2026-12-20).
--
-- BD-D03 approves `held -> released`; the escrow trigger and shared
-- `ESCROW_TRANSITIONS` enable that transition here. Refund, cancellation and
-- dispute-outcome transitions remain disabled until EP-03-032 so they fail
-- closed.
--
-- Funding and client-triggered release run in the API role through the existing
-- EP-02 finance services and ledger engine. The scheduled auto-release worker
-- runs as `hivorr_worker`, so it receives only the narrow table/column grants,
-- policies and security-definer functions needed to release an eligible
-- milestone through the same ledger path (no direct outbox insert; no balance
-- rewrite; no arbitrary ledger accounts).

set local lock_timeout = '5s';

create or replace function private.validate_escrow_transition()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.state is not distinct from old.state then
    return new;
  end if;

  new.updated_at := now();

  if old.state = 'held' and new.state = 'disputed' then
    if new.resolved_at is not null then
      raise exception 'escrow_resolved_at_invalid' using errcode = '23514';
    end if;
    return new;
  end if;

  -- BD-D03 release (EP-03-030). A terminal state must carry resolved_at.
  if old.state = 'held' and new.state = 'released' then
    if new.resolved_at is null then
      raise exception 'escrow_resolved_at_invalid' using errcode = '23514';
    end if;
    return new;
  end if;

  if (old.state = 'held' and new.state in ('refunded', 'cancelled'))
     or (old.state = 'disputed' and new.state in ('released', 'refunded')) then
    raise exception 'escrow_transition_disabled' using errcode = '42501';
  end if;

  raise exception 'escrow_transition_invalid' using errcode = '23514';
end;
$$;

comment on function private.validate_escrow_transition() is
  'Escrow lifecycle gate: held->disputed and BD-D03 held->released are enabled; refund, cancellation and dispute outcomes remain disabled until EP-03-032.';

-- --- Platform helpers for the worker release path --------------------------

create or replace function platform.append_outbox_event(
  p_event_type text,
  p_aggregate_type text,
  p_aggregate_id text,
  p_payload jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_event_type is null
     or p_event_type !~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$' then
    raise exception 'outbox_event_type_invalid' using errcode = '22023';
  end if;
  if p_aggregate_type is null
     or length(btrim(p_aggregate_type)) not between 1 and 64 then
    raise exception 'outbox_aggregate_type_invalid' using errcode = '22023';
  end if;
  if p_aggregate_id is null
     or length(btrim(p_aggregate_id)) not between 1 and 200 then
    raise exception 'outbox_aggregate_id_invalid' using errcode = '22023';
  end if;

  insert into platform.outbox (event_type, aggregate_type, aggregate_id, payload)
  values (
    p_event_type,
    btrim(p_aggregate_type),
    btrim(p_aggregate_id),
    coalesce(p_payload, '{}'::jsonb)
  )
  returning id into v_id;

  return v_id;
end;
$$;

comment on function platform.append_outbox_event(text, text, text, jsonb) is
  'Narrow outbox append for system/worker producers. The worker role still holds no direct INSERT on platform.outbox.';

revoke all on function platform.append_outbox_event(text, text, text, jsonb) from public;
grant execute on function platform.append_outbox_event(text, text, text, jsonb)
  to hivorr_api, hivorr_worker;

grant execute on function platform.set_identity_context(uuid, uuid) to hivorr_worker;
grant execute on function platform.current_account_id() to hivorr_worker;
grant execute on function platform.current_user_id() to hivorr_worker;

-- --- Finance helpers --------------------------------------------------------

create or replace function identity.account_financial_hold(p_account_id uuid)
returns text
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_hold text;
begin
  if platform.current_account_id() is null
     or platform.current_account_id() is distinct from p_account_id then
    raise exception 'account_hold_forbidden' using errcode = '42501';
  end if;

  select a.financial_hold_reason
    into v_hold
    from identity.accounts a
   where a.id = p_account_id;

  return v_hold;
end;
$$;

comment on function identity.account_financial_hold(uuid) is
  'Returns the active fund-transaction hold for the caller''s own account; used by funding/release to block money movement while a hold is active.';

revoke all on function identity.account_financial_hold(uuid) from public;
grant execute on function identity.account_financial_hold(uuid)
  to hivorr_api, hivorr_worker;

create or replace function finance.ensure_wallet_account(
  p_account_id uuid,
  p_currency text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if platform.current_account_id() is null then
    raise exception 'ledger_context_missing' using errcode = '42501';
  end if;
  if p_account_id is null then
    raise exception 'ledger_wallet_account_required' using errcode = '22023';
  end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'ledger_currency_invalid' using errcode = '22023';
  end if;
  if not exists (select 1 from identity.accounts a where a.id = p_account_id) then
    raise exception 'account_not_found' using errcode = '23503';
  end if;

  insert into finance.ledger_accounts (kind, owner_type, owner_id, currency)
  values ('user_wallet', 'account', p_account_id, p_currency)
  on conflict do nothing;

  select la.id
    into v_id
    from finance.ledger_accounts la
   where la.kind = 'user_wallet'
     and la.owner_type = 'account'
     and la.owner_id = p_account_id
     and la.currency = p_currency;

  if v_id is null then
    raise exception 'ledger_account_missing' using errcode = 'P0002';
  end if;

  return v_id;
end;
$$;

comment on function finance.ensure_wallet_account(uuid, text) is
  'Provisions or resolves a user_wallet ledger account for one account and currency inside an authorised funding/release transaction.';

revoke all on function finance.ensure_wallet_account(uuid, text) from public;
grant execute on function finance.ensure_wallet_account(uuid, text)
  to hivorr_api, hivorr_worker;

create or replace function finance.escrow_held_amount(p_escrow_id uuid)
returns numeric(20, 4)
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_amount numeric(20, 4);
begin
  if platform.current_account_id() is null then
    raise exception 'ledger_context_missing' using errcode = '42501';
  end if;

  select coalesce(
           sum(case p.direction when 'debit' then p.amount else -p.amount end),
           0
         )::numeric(20, 4)
    into v_amount
    from finance.escrow_accounts ea
    join finance.postings p on p.ledger_account_id = ea.ledger_account_id
   where ea.id = p_escrow_id;

  return coalesce(v_amount, 0)::numeric(20, 4);
end;
$$;

comment on function finance.escrow_held_amount(uuid) is
  'Ledger-derived held amount for one escrow reservation (debit minus credit on its escrow account).';

revoke all on function finance.escrow_held_amount(uuid) from public;
grant execute on function finance.escrow_held_amount(uuid)
  to hivorr_api, hivorr_worker;

create or replace function finance.activity_escrow_summary(
  p_activity_id text,
  p_activity_refs uuid[]
)
returns table (
  activity_ref uuid,
  escrow_id uuid,
  state text,
  currency text,
  escrow_in numeric(20, 4),
  held numeric(20, 4),
  released numeric(20, 4),
  refunded numeric(20, 4),
  fee_amount numeric(20, 4)
)
language sql
stable
security definer
set search_path = ''
as $$
  select ea.activity_ref,
         ea.id as escrow_id,
         ea.state,
         ea.currency,
         coalesce((
           select sum(p.amount)
             from finance.postings p
             join finance.journal_entries je on je.id = p.entry_id
            where p.ledger_account_id = ea.ledger_account_id
              and je.kind = 'escrow_hold'
              and p.direction = 'debit'
         ), 0)::numeric(20, 4) as escrow_in,
         coalesce((
           select sum(case p.direction when 'debit' then p.amount else -p.amount end)
             from finance.postings p
            where p.ledger_account_id = ea.ledger_account_id
         ), 0)::numeric(20, 4) as held,
         coalesce((
           select sum(p.amount)
             from finance.postings p
             join finance.journal_entries je on je.id = p.entry_id
            where p.ledger_account_id = ea.ledger_account_id
              and je.kind = 'escrow_release'
              and p.direction = 'credit'
         ), 0)::numeric(20, 4) as released,
         coalesce((
           select sum(p.amount)
             from finance.postings p
             join finance.journal_entries je on je.id = p.entry_id
            where p.ledger_account_id = ea.ledger_account_id
              and je.kind = 'escrow_refund'
              and p.direction = 'credit'
         ), 0)::numeric(20, 4) as refunded,
         coalesce((
           select sum(p.amount)
             from finance.postings p
             join finance.journal_entries je on je.id = p.entry_id
             join finance.ledger_accounts la on la.id = p.ledger_account_id
            where la.kind = 'fee_revenue'
              and p.direction = 'debit'
              and je.reference = 'SVC-FEE-' || ea.activity_ref::text
         ), 0)::numeric(20, 4) as fee_amount
    from finance.escrow_accounts ea
   where platform.current_account_id() is not null
     and ea.activity_id = p_activity_id
     and ea.activity_ref = any(p_activity_refs)
$$;

comment on function finance.activity_escrow_summary(text, uuid[]) is
  'Ledger-derived escrow statement rows per activity reference: escrow in, held, released, refunded and the EP-03-031 fee handoff slot. Participant visibility is enforced by the calling services service; the function returns no rows without an identity context.';

revoke all on function finance.activity_escrow_summary(text, uuid[]) from public;
grant execute on function finance.activity_escrow_summary(text, uuid[])
  to hivorr_api, hivorr_readonly;

-- --- Services due-release lookup -------------------------------------------

create or replace function services.due_milestone_releases(p_limit integer)
returns table (
  milestone_id uuid,
  engagement_id uuid,
  client_account_id uuid,
  professional_account_id uuid,
  amount numeric(20, 4),
  currency text,
  milestone_status text,
  submitted_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id as milestone_id,
         m.engagement_id,
         e.client_account_id,
         e.professional_account_id,
         m.amount::numeric(20, 4) as amount,
         m.currency,
         m.status as milestone_status,
         m.submitted_at
    from services.milestones m
    join services.engagements e on e.id = m.engagement_id
    join identity.accounts a
      on a.id = e.client_account_id
     and a.financial_hold_reason is null
    join finance.escrow_accounts ea
      on ea.activity_id = 'services.hire'
     and ea.activity_ref = m.id
     and ea.currency = m.currency
     and ea.state = 'held'
   where e.status = 'ACTIVE'
     and (
       m.status = 'APPROVED'
       or (
         m.status = 'SUBMITTED'
         and m.submitted_at is not null
         and m.submitted_at + interval '7 days' <= now()
       )
     )
   order by coalesce(m.submitted_at, m.updated_at), m.id
   limit greatest(1, least(coalesce(p_limit, 20), 100))
$$;

comment on function services.due_milestone_releases(integer) is
  'Worker-only lookup of milestones eligible for BD-D03 release: client-accepted APPROVED milestones or SUBMITTED milestones whose 7-day inspection window has elapsed, with a held escrow reservation and an ACTIVE engagement.';

revoke all on function services.due_milestone_releases(integer) from public;
grant execute on function services.due_milestone_releases(integer) to hivorr_worker;

-- --- Least-privilege worker grants and policies ----------------------------

grant select on services.engagements, services.milestones to hivorr_worker;
grant update (status, completed_at, review_window_closes_at)
  on services.engagements to hivorr_worker;
grant update (status, approved_at, released_at)
  on services.milestones to hivorr_worker;
grant execute on function private.services_engagement_participant(uuid) to hivorr_worker;
grant execute on function private.services_milestone_participant(uuid) to hivorr_worker;

grant select on finance.escrow_accounts to hivorr_worker;
grant update (state, updated_at, resolved_at)
  on finance.escrow_accounts to hivorr_worker;
grant insert on finance.journal_entries to hivorr_worker;
grant insert on finance.postings to hivorr_worker;
grant select, insert, update on platform.idempotency_keys to hivorr_worker;

create policy journal_entries_worker_insert on finance.journal_entries
  for insert to hivorr_worker
  with check (platform.current_account_id() is not null);
create policy postings_worker_insert on finance.postings
  for insert to hivorr_worker
  with check (platform.current_account_id() is not null);
create policy escrow_accounts_worker_select on finance.escrow_accounts
  for select to hivorr_worker
  using (payer_account_id = platform.current_account_id());
create policy escrow_accounts_worker_update on finance.escrow_accounts
  for update to hivorr_worker
  using (payer_account_id = platform.current_account_id())
  with check (payer_account_id = platform.current_account_id());
