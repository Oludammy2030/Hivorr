-- Engineering Update Management Phase 3: founder Telegram alert delivery state.
--
-- Durable, deduplicated alert and daily-digest records for the dedicated
-- founder-owned Telegram bot. The worker reads engineering observations and
-- pending governance decisions, inserts bounded alert rows and delivers them
-- only when bot credentials are configured. Alerts never install, approve or
-- deploy anything.

set local lock_timeout = '5s';

alter table engineering.job_leases
  drop constraint job_leases_job_key_check;

alter table engineering.job_leases
  add constraint job_leases_job_key_check
  check (job_key in ('osv_advisories', 'npm_registry_releases', 'engineering_alerts'));

create table engineering.telegram_alerts (
  id uuid primary key default platform.uuidv7(),
  alert_type text not null
    check (alert_type in ('advisory', 'update', 'decision', 'source_health', 'digest')),
  dedupe_key text not null unique
    check (length(btrim(dedupe_key)) between 5 and 300),
  severity text not null default 'normal'
    check (severity in ('critical', 'high', 'normal')),
  bypass_quiet_hours boolean not null default false,
  title text not null
    check (length(btrim(title)) between 1 and 200),
  body text not null
    check (length(btrim(body)) between 1 and 3500),
  payload jsonb not null default '{}'::jsonb
    check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 16384),
  status text not null default 'pending'
    check (status in ('pending', 'held', 'sent', 'failed', 'digested')),
  attempts integer not null default 0
    check (attempts between 0 and 100),
  available_at timestamptz not null default now(),
  last_attempt_at timestamptz,
  sent_at timestamptz,
  telegram_message_id text
    check (telegram_message_id is null
           or length(telegram_message_id) between 1 and 80),
  last_error_code text
    check (last_error_code is null or length(last_error_code) between 1 and 80),
  digested_at timestamptz,
  created_at timestamptz not null default now(),
  constraint telegram_alerts_delivery_shape_check check (
    (status in ('pending', 'held', 'failed')
      and sent_at is null and telegram_message_id is null and digested_at is null)
    or (status = 'sent'
        and sent_at is not null and telegram_message_id is not null and digested_at is null)
    or (status = 'digested'
        and sent_at is null and telegram_message_id is null and digested_at is not null)
  )
);

comment on table engineering.telegram_alerts is
  'Deduplicated Engineering Update Management Telegram alert and daily digest delivery records; informational only, never installation, approval or deployment authority.';

create index engineering_telegram_alerts_due_idx
  on engineering.telegram_alerts (available_at, created_at, id)
  where status = 'pending';

create index engineering_telegram_alerts_created_idx
  on engineering.telegram_alerts (created_at desc, id desc);

create index engineering_telegram_alerts_held_idx
  on engineering.telegram_alerts (created_at, id)
  where status = 'held';

alter table engineering.telegram_alerts enable row level security;
alter table engineering.telegram_alerts force row level security;

create policy telegram_alerts_select_api on engineering.telegram_alerts
  for select to hivorr_api
  using (admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.engineering.read'));

create policy telegram_alerts_definer_all on engineering.telegram_alerts
  for all to hivorr_migrator, postgres using (true) with check (true);

create policy telegram_alerts_worker_select on engineering.telegram_alerts
  for select to hivorr_worker using (true);

create policy telegram_alerts_worker_insert on engineering.telegram_alerts
  for insert to hivorr_worker
  with check (status in ('pending', 'held'));

create policy telegram_alerts_worker_update on engineering.telegram_alerts
  for update to hivorr_worker
  using (status in ('pending', 'held'))
  with check (status in ('pending', 'held', 'sent', 'failed', 'digested'));

-- Phase 3 alert worker needs read-only visibility of pending engineering
-- decisions (and only the columns required to build an alert). It receives no
-- write authority over decisions and cannot read evidence or requester PII.
create policy decisions_worker_select on engineering.decisions
  for select to hivorr_worker using (status = 'pending');

create function engineering.guard_telegram_alert_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'pending' then
    if new.status not in ('pending', 'sent', 'failed') then
      raise exception 'engineering_telegram_alert_transition_invalid' using errcode = '22023';
    end if;
  elsif old.status = 'held' then
    if new.status <> 'digested' then
      raise exception 'engineering_telegram_alert_transition_invalid' using errcode = '22023';
    end if;
  else
    raise exception 'engineering_telegram_alert_closed' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function engineering.guard_telegram_alert_update() from public;

create trigger engineering_telegram_alerts_guard
  before update on engineering.telegram_alerts
  for each row execute function engineering.guard_telegram_alert_update();

grant select on engineering.telegram_alerts to hivorr_api;
grant select, insert on engineering.telegram_alerts to hivorr_worker;
grant update (status, attempts, available_at, last_attempt_at, sent_at,
  telegram_message_id, last_error_code, digested_at)
  on engineering.telegram_alerts to hivorr_worker;
grant select (id, approval_reference, action_type, component_id,
  installed_version, target_version, advisory_id, requested_at, status)
  on engineering.decisions to hivorr_worker;
