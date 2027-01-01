-- Shared AI foundation minimum slice (FND-003; EES v2.2 §8.1).
--
-- Provider-neutral, fail-closed accounting/approval seams. No provider
-- credential, API key, prompt or response content is stored here, and no live
-- provider is configured. Usage events are append-only; approval requests are
-- account-scoped and carry bounded metadata only.

set local lock_timeout = '5s';

create table platform.ai_usage_events (
  id uuid primary key default platform.uuidv7(),
  account_id uuid not null references identity.accounts (id) on delete restrict,
  module text not null check (module in ('lab', 'grow', 'imo', 'system')),
  modality text not null check (modality in ('text.generate', 'image.generate', 'image.edit')),
  provider text not null default 'unconfigured' check (provider = 'unconfigured'),
  agent_identity text not null check (agent_identity in ('imo', 'lab', 'grow', 'ogbon', 'oye')),
  outcome text not null check (outcome in ('blocked_unconfigured', 'succeeded', 'failed')),
  usage_units integer not null default 0 check (usage_units >= 0),
  unit_cost_micros bigint not null default 0 check (unit_cost_micros between 0 and 9007199254740991),
  total_cost_micros bigint not null default 0 check (total_cost_micros between 0 and 9007199254740991),
  created_at timestamptz not null default now(),
  constraint ai_usage_events_total_cost check (total_cost_micros = usage_units::bigint * unit_cost_micros)
);

comment on table platform.ai_usage_events is
  'Append-only AI usage/cost meter metadata. No prompt, response content, credentials or PII.';

create index ai_usage_events_account_created_idx
  on platform.ai_usage_events (account_id, created_at desc);

create table platform.ai_approval_requests (
  id uuid primary key default platform.uuidv7(),
  account_id uuid not null references identity.accounts (id) on delete restrict,
  requested_by_user_id uuid not null references identity.users (id) on delete restrict,
  action text not null check (
    action in (
      'ai.external.publish',
      'ai.external.send',
      'ai.finance_spend',
      'ai.business_data_change',
      'ai.account_data_change'
    )
  ),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  summary text not null check (char_length(summary) between 1 and 500),
  decided_by_user_id uuid references identity.users (id) on delete restrict,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  constraint ai_approval_requests_decision check (
    (status = 'pending' and decided_by_user_id is null and decided_at is null)
    or (status in ('approved', 'rejected') and decided_by_user_id is not null and decided_at is not null)
  )
);

comment on table platform.ai_approval_requests is
  'Account-scoped human-approval seam for AI-initiated sensitive actions. Bounded summary only; no secrets or provider payloads.';

create index ai_approval_requests_account_status_idx
  on platform.ai_approval_requests (account_id, status, created_at desc);

alter table platform.ai_usage_events enable row level security;
alter table platform.ai_approval_requests enable row level security;

create policy ai_usage_events_select on platform.ai_usage_events
  for select to hivorr_api
  using (account_id = platform.current_account_id());

create policy ai_usage_events_insert on platform.ai_usage_events
  for insert to hivorr_api
  with check (account_id = platform.current_account_id());

create policy ai_approval_requests_select on platform.ai_approval_requests
  for select to hivorr_api
  using (account_id = platform.current_account_id());

create policy ai_approval_requests_insert on platform.ai_approval_requests
  for insert to hivorr_api
  with check (
    account_id = platform.current_account_id()
    and requested_by_user_id = platform.current_user_id()
    and status = 'pending'
    and decided_by_user_id is null
    and decided_at is null
  );

create policy ai_approval_requests_update on platform.ai_approval_requests
  for update to hivorr_api
  using (account_id = platform.current_account_id() and status = 'pending')
  with check (
    account_id = platform.current_account_id()
    and decided_by_user_id = platform.current_user_id()
    and requested_by_user_id <> platform.current_user_id()
    and status in ('approved', 'rejected')
    and decided_at is not null
  );

grant select, insert on platform.ai_usage_events to hivorr_api;
grant select, insert on platform.ai_approval_requests to hivorr_api;
grant update (status, decided_by_user_id, decided_at) on platform.ai_approval_requests to hivorr_api;

create function platform.ai_usage_events_no_update_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'ai_usage_events is append-only';
end;
$$;

revoke all on function platform.ai_usage_events_no_update_delete() from public;

create trigger ai_usage_events_immutable
  before update or delete on platform.ai_usage_events
  for each row execute function platform.ai_usage_events_no_update_delete();

create function platform.ai_approval_requests_guard_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status <> 'pending' then
    raise exception 'ai_approval_request_already_decided';
  end if;
  if new.account_id <> old.account_id
     or new.requested_by_user_id <> old.requested_by_user_id
     or new.action <> old.action
     or new.summary <> old.summary
     or new.created_at <> old.created_at then
    raise exception 'ai_approval_request_immutable_field';
  end if;
  if new.status not in ('approved', 'rejected')
     or new.decided_by_user_id is null
     or new.decided_at is null then
    raise exception 'ai_approval_request_invalid_decision';
  end if;
  if new.decided_by_user_id = old.requested_by_user_id then
    raise exception 'ai_approval_request_self_approval_forbidden';
  end if;
  return new;
end;
$$;

revoke all on function platform.ai_approval_requests_guard_update() from public;

create trigger ai_approval_requests_guard_update
  before update on platform.ai_approval_requests
  for each row execute function platform.ai_approval_requests_guard_update();
