-- HSI-003 Phase 3: deterministic defensive controls foundation.
--
-- Founder-authorised internal scope (29 December 2026): approved deterministic
-- rule/action catalogue, deterministic decision evaluator integration, and
-- append-only defensive-action audit. No external Cloudflare/WAF/provider
-- calls or credentials, no production changes, no automated external
-- containment, no AI/agents, no notification/UI/GitHub-write and no retention
-- deletion are added by this migration.
--
-- destructive-approved: adds guard triggers that reject TRUNCATE on append-only
-- defensive-rule and defensive-action tables; this migration truncates no data.

set local lock_timeout = '5s';

alter table security.events
  drop constraint if exists events_defensive_action_check;

alter table security.events
  add constraint events_defensive_action_check
  check (defensive_action in (
    'none', 'observed', 'rejected', 'rate_limited', 'blocked', 'quarantined'
  ));

create table security.defensive_rules (
  id uuid primary key default platform.uuidv7(),
  rule_key text not null unique
    check (rule_key ~ '^[a-z][a-z0-9_.-]{2,99}$'),
  name text not null
    check (length(btrim(name)) between 1 and 200),
  description text not null
    check (length(btrim(description)) between 5 and 1000),
  category text not null
    check (category in (
      'authentication', 'authorization', 'api_abuse', 'malware',
      'data_access', 'configuration', 'infrastructure', 'other'
    )),
  event_type text
    check (
      event_type is null
      or (
        length(event_type) between 3 and 120
        and event_type ~ '^[a-z][a-z0-9_]{0,39}\.[a-z][a-z0-9_]{0,79}$'
      )
    ),
  min_severity text not null default 'unknown'
    check (min_severity in ('critical', 'high', 'medium', 'low', 'informational', 'unknown')),
  action text not null
    check (action in ('observed', 'rejected', 'rate_limited', 'blocked', 'quarantined')),
  requires_approval boolean not null default true,
  priority integer not null default 100
    check (priority between 1 and 1000),
  conditions jsonb not null default '{}'::jsonb
    check (jsonb_typeof(conditions) = 'object' and octet_length(conditions::text) <= 4096),
  created_at timestamptz not null default now()
);

comment on table security.defensive_rules is
  'Append-only approved deterministic defensive rule catalogue seeded by migration. Rules match category, optional event type and minimum severity, and select a bounded action directive; no AI or external side effects occur here.';

create index security_defensive_rules_priority_idx
  on security.defensive_rules (priority, rule_key);

create table security.defensive_actions (
  id uuid primary key default platform.uuidv7(),
  rule_key text not null references security.defensive_rules (rule_key) on delete restrict,
  event_id uuid not null references security.events (id) on delete restrict,
  action text not null
    check (action in ('observed', 'rejected', 'rate_limited', 'blocked', 'quarantined')),
  result text not null
    check (result in ('not_applicable', 'success', 'failure', 'unknown')),
  target_kind text not null
    check (target_kind in ('network_identifier', 'actor_user', 'resource', 'system')),
  target_hash text
    check (target_hash is null or target_hash ~ '^[0-9a-f]{64}$'),
  reason text not null
    check (length(btrim(reason)) between 5 and 500),
  correlation_id text
    check (correlation_id is null or length(btrim(correlation_id)) between 1 and 120),
  recorded_by_service text not null default 'security_service'
    check (length(btrim(recorded_by_service)) between 1 and 120),
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object' and octet_length(metadata::text) <= 4096),
  occurred_at timestamptz not null default now(),
  constraint defensive_actions_dedupe unique (event_id, rule_key, action)
);

comment on table security.defensive_actions is
  'Append-only deterministic defensive decision/action audit. No raw network identifier or secret is stored; target_hash is SHA-256 where present. External enforcement is not claimed by this table: non-observed actions remain result=unknown until an approved enforcement adapter exists.';

create index security_defensive_actions_recent_idx
  on security.defensive_actions (occurred_at desc, id desc);
create index security_defensive_actions_event_idx
  on security.defensive_actions (event_id, occurred_at desc);

alter table security.defensive_rules enable row level security;
alter table security.defensive_rules force row level security;
alter table security.defensive_actions enable row level security;
alter table security.defensive_actions force row level security;

create policy defensive_rules_select_api on security.defensive_rules
  for select to hivorr_api
  using (admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.security.read'));

create policy defensive_actions_select_api on security.defensive_actions
  for select to hivorr_api
  using (admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.security.read'));

create policy defensive_rules_definer_all on security.defensive_rules
  for all to hivorr_migrator, postgres using (true) with check (true);

create policy defensive_actions_definer_all on security.defensive_actions
  for all to hivorr_migrator, postgres using (true) with check (true);

create function security.guard_defensive_rules_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'security.defensive_rules is append-only' using errcode = '42501';
end;
$$;

revoke all on function security.guard_defensive_rules_append_only() from public;

create trigger security_defensive_rules_immutable
  before update or delete on security.defensive_rules
  for each row execute function security.guard_defensive_rules_append_only();

create function security.reject_defensive_rules_truncate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'security.defensive_rules is append-only and cannot be truncated'
    using errcode = 'P0001';
end;
$$;

revoke all on function security.reject_defensive_rules_truncate() from public;

create trigger security_defensive_rules_no_truncate
  before truncate on security.defensive_rules
  for each statement execute function security.reject_defensive_rules_truncate();

create function security.guard_defensive_actions_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'security.defensive_actions is append-only' using errcode = '42501';
end;
$$;

revoke all on function security.guard_defensive_actions_append_only() from public;

create trigger security_defensive_actions_immutable
  before update or delete on security.defensive_actions
  for each row execute function security.guard_defensive_actions_append_only();

create function security.reject_defensive_actions_truncate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'security.defensive_actions is append-only and cannot be truncated'
    using errcode = 'P0001';
end;
$$;

revoke all on function security.reject_defensive_actions_truncate() from public;

create trigger security_defensive_actions_no_truncate
  before truncate on security.defensive_actions
  for each statement execute function security.reject_defensive_actions_truncate();

create function security.get_defensive_rules()
returns table (
  rule_key text,
  name text,
  description text,
  category text,
  event_type text,
  min_severity text,
  action text,
  requires_approval boolean,
  priority integer,
  conditions jsonb
)
language sql
security definer
stable
set search_path = ''
as $$
  select r.rule_key, r.name, r.description, r.category, r.event_type,
         r.min_severity, r.action, r.requires_approval, r.priority, r.conditions
    from security.defensive_rules r
   order by r.priority, r.rule_key;
$$;

comment on function security.get_defensive_rules() is
  'Returns the approved append-only deterministic defensive rule catalogue in activation order. Security definer; read-only.';

revoke all on function security.get_defensive_rules() from public;
grant execute on function security.get_defensive_rules() to hivorr_api, hivorr_worker;

create function security.record_defensive_action(
  p_event_id uuid,
  p_rule_key text,
  p_action text,
  p_result text,
  p_target_kind text,
  p_target_hash text,
  p_reason text,
  p_correlation_id text,
  p_metadata jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_rule_action text;
begin
  if p_event_id is null then
    raise exception 'security_defensive_action_event_required' using errcode = '22023';
  end if;

  select r.action into v_rule_action
    from security.defensive_rules r
   where r.rule_key = p_rule_key;
  if v_rule_action is null then
    raise exception 'security_defensive_rule_not_found' using errcode = 'P0002';
  end if;
  if p_action is distinct from v_rule_action then
    raise exception 'security_defensive_action_rule_mismatch' using errcode = '22023';
  end if;
  if p_result is null or p_result not in ('not_applicable', 'success', 'failure', 'unknown') then
    raise exception 'security_defensive_result_invalid' using errcode = '22023';
  end if;
  if p_target_kind is null
     or p_target_kind not in ('network_identifier', 'actor_user', 'resource', 'system') then
    raise exception 'security_defensive_target_kind_invalid' using errcode = '22023';
  end if;
  if p_target_hash is not null and p_target_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'security_defensive_target_hash_invalid' using errcode = '22023';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'security_defensive_reason_required' using errcode = '22023';
  end if;
  if p_metadata is not null and jsonb_typeof(p_metadata) <> 'object' then
    raise exception 'security_defensive_metadata_invalid' using errcode = '22023';
  end if;

  insert into security.defensive_actions
    (rule_key, event_id, action, result, target_kind, target_hash, reason,
     correlation_id, metadata)
  values
    (p_rule_key, p_event_id, p_action, p_result, p_target_kind,
     nullif(p_target_hash, ''), btrim(p_reason),
     nullif(btrim(coalesce(p_correlation_id, '')), ''),
     coalesce(p_metadata, '{}'::jsonb))
  on conflict (event_id, rule_key, action) do nothing
  returning id into v_id;

  if v_id is null then
    select a.id into v_id
      from security.defensive_actions a
     where a.event_id = p_event_id
       and a.rule_key = p_rule_key
       and a.action = p_action;
  end if;

  return v_id;
end;
$$;

comment on function security.record_defensive_action(uuid, text, text, text, text, text, text, text, jsonb) is
  'Appends one deduplicated deterministic defensive action audit row for an existing event and catalogue rule. No external side effect is performed; non-observed actions remain result=unknown.';

revoke all on function security.record_defensive_action(uuid, text, text, text, text, text, text, text, jsonb) from public;
grant execute on function security.record_defensive_action(uuid, text, text, text, text, text, text, text, jsonb)
  to hivorr_api, hivorr_worker;

grant select on security.defensive_rules, security.defensive_actions to hivorr_api;

revoke all on all functions in schema security from public;

insert into security.defensive_rules
  (rule_key, name, description, category, event_type, min_severity, action,
   requires_approval, priority)
values
  (
    'malware.detected.quarantined',
    'Quarantine detected malware',
    'Deterministically directive quarantine for medium or higher malware events; evidence scanning already quarantines infected objects',
    'malware', null, 'medium', 'quarantined', false, 10
  ),
  (
    'api_abuse.high.rate_limited',
    'Rate-limit high-severity API abuse',
    'Deterministically directive rate limiting for high or critical API abuse events; external enforcement requires an approved adapter',
    'api_abuse', null, 'high', 'rate_limited', false, 20
  ),
  (
    'authorization.high.rejected',
    'Reject high-severity unauthorized access',
    'Deterministically directive rejection for high or critical authorization events; existing capability checks already reject unauthorized requests',
    'authorization', null, 'high', 'rejected', false, 30
  ),
  (
    'infrastructure.critical.observed',
    'Escalate critical infrastructure events',
    'Record critical infrastructure events for human review; blocking requires explicit approval and an approved enforcement adapter',
    'infrastructure', null, 'critical', 'observed', true, 40
  ),
  (
    'configuration.high.observed',
    'Escalate high-severity configuration events',
    'Record high or critical configuration security events for human review before any containment change',
    'configuration', null, 'high', 'observed', true, 50
  )
on conflict (rule_key) do nothing;
