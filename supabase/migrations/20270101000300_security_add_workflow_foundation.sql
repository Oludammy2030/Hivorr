-- HSI-006 Phase 6: deterministic security workflow and incident lifecycle foundation.
--
-- Founder-approved internal deterministic foundation (1 January 2027,
-- FOUNDER-HSI-006-2027-01-01): security-owned incident records, an explicit
-- allow-list state machine, append-only transition history, deterministic
-- binding to existing validated OGBON reports and OYE review decisions,
-- bounded-cycle escalation to a human and authorised closure/reopen.
-- No external AI provider/model call, credential, prompt execution, live
-- OGBON/OYE/ORACLE invocation, GitHub write, ORACLE/Telegram notification,
-- Control Room UI, blocking action, retention deletion or production change is
-- added here.
--
-- destructive-approved: adds guard triggers that reject TRUNCATE on the
-- append-only incident transition table; this migration truncates no data.

set local lock_timeout = '5s';

create table security.incidents (
  id uuid primary key default platform.uuidv7(),
  incident_ref text not null unique
    check (incident_ref ~ '^INC-[A-Z0-9-]{4,32}$'),
  state text not null default 'DETECTED'
    check (
      state in (
        'DETECTED', 'EVIDENCE_PRESERVED', 'INVESTIGATION_INITIATED',
        'PRIMARY_INVESTIGATION_COMPLETED', 'INDEPENDENT_REVIEW_INITIATED',
        'REVIEW_ACCEPTED', 'REVIEW_NEEDS_REVISION', 'REVIEW_REJECTED',
        'ESCALATED_TO_HUMAN', 'REMEDIATION_INITIATED', 'REMEDIATION_VERIFIED',
        'INCIDENT_RESOLVED', 'INCIDENT_CLOSED', 'REOPENED'
      )
    ),
  classification_candidate text not null
    check (
      classification_candidate in (
        'authentication', 'authorization', 'api_abuse', 'malware',
        'data_access', 'configuration', 'infrastructure', 'other'
      )
    ),
  severity_candidate text not null
    check (
      severity_candidate in ('critical', 'high', 'medium', 'low', 'informational', 'unknown')
    ),
  classification_validated text
    check (
      classification_validated is null or classification_validated in (
        'authentication', 'authorization', 'api_abuse', 'malware',
        'data_access', 'configuration', 'infrastructure', 'other'
      )
    ),
  severity_validated text
    check (
      severity_validated is null or severity_validated in
        ('critical', 'high', 'medium', 'low', 'informational', 'unknown')
    ),
  event_ids jsonb not null
    check (
      case
        when jsonb_typeof(event_ids) = 'array' then
          jsonb_array_length(event_ids) between 1 and 20
          and octet_length(event_ids::text) <= 2048
        else false
      end
    ),
  evidence_ids jsonb not null default '[]'::jsonb
    check (
      case
        when jsonb_typeof(evidence_ids) = 'array' then
          jsonb_array_length(evidence_ids) between 0 and 100
          and octet_length(evidence_ids::text) <= 8192
        else false
      end
    ),
  case_id uuid references admin.cases (id) on delete restrict,
  run_id uuid references security.investigation_runs (id) on delete restrict,
  reason text not null
    check (length(btrim(reason)) between 5 and 2000),
  cycle integer not null default 1
    check (cycle between 1 and 100),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_by uuid not null,
  updated_at timestamptz not null default now()
);

comment on table security.incidents is
  'Security-owned deterministic incident record linked to existing security events, active clean evidence, optional admin cases and investigation runs. Initial classification/severity are explicitly candidates; validated values require an authorised human workflow transition. No AI model, notification or external issue state may advance this lifecycle.';

create index security_incidents_state_idx
  on security.incidents (state, created_at desc, id desc);
create index security_incidents_recent_idx
  on security.incidents (created_at desc, id desc);
create index security_incidents_run_idx
  on security.incidents (run_id)
  where run_id is not null;
create index security_incidents_case_idx
  on security.incidents (case_id)
  where case_id is not null;

create table security.workflow_transitions (
  id uuid primary key default platform.uuidv7(),
  incident_id uuid not null references security.incidents (id) on delete restrict,
  run_id uuid references security.investigation_runs (id) on delete restrict,
  evidence_ids jsonb not null default '[]'::jsonb
    check (
      case
        when jsonb_typeof(evidence_ids) = 'array' then
          jsonb_array_length(evidence_ids) between 0 and 100
          and octet_length(evidence_ids::text) <= 8192
        else false
      end
    ),
  from_state text
    check (
      from_state is null or from_state in (
        'DETECTED', 'EVIDENCE_PRESERVED', 'INVESTIGATION_INITIATED',
        'PRIMARY_INVESTIGATION_COMPLETED', 'INDEPENDENT_REVIEW_INITIATED',
        'REVIEW_ACCEPTED', 'REVIEW_NEEDS_REVISION', 'REVIEW_REJECTED',
        'ESCALATED_TO_HUMAN', 'REMEDIATION_INITIATED', 'REMEDIATION_VERIFIED',
        'INCIDENT_RESOLVED', 'INCIDENT_CLOSED', 'REOPENED'
      )
    ),
  to_state text not null
    check (
      to_state in (
        'DETECTED', 'EVIDENCE_PRESERVED', 'INVESTIGATION_INITIATED',
        'PRIMARY_INVESTIGATION_COMPLETED', 'INDEPENDENT_REVIEW_INITIATED',
        'REVIEW_ACCEPTED', 'REVIEW_NEEDS_REVISION', 'REVIEW_REJECTED',
        'ESCALATED_TO_HUMAN', 'REMEDIATION_INITIATED', 'REMEDIATION_VERIFIED',
        'INCIDENT_RESOLVED', 'INCIDENT_CLOSED', 'REOPENED'
      )
    ),
  actor_type text not null
    check (actor_type in ('user', 'system')),
  actor_user_id uuid,
  reason text not null
    check (length(btrim(reason)) between 5 and 2000),
  report_id uuid references security.investigation_reports (id) on delete restrict,
  review_id uuid references security.investigation_reviews (id) on delete restrict,
  verification_reference text
    check (
      verification_reference is null
      or (
        length(btrim(verification_reference)) between 1 and 500
        and verification_reference !~ '[[:cntrl:]]'
      )
    ),
  validation_result text not null default 'accepted'
    check (validation_result = 'accepted'),
  correlation_id text
    check (
      correlation_id is null
      or (length(btrim(correlation_id)) between 1 and 128 and correlation_id !~ '[[:cntrl:]]')
    ),
  created_at timestamptz not null default now(),
  constraint workflow_transitions_actor_check check (
    (actor_type = 'user' and actor_user_id is not null)
    or (actor_type = 'system' and actor_user_id is null)
  ),
  constraint workflow_transitions_initial_check check (
    (from_state is null) = (to_state = 'DETECTED')
  )
);

comment on table security.workflow_transitions is
  'Append-only immutable deterministic security incident state transition history. Every accepted incident transition appends exactly one row; rows cannot be updated, deleted or truncated. Initial incident creation is recorded as from_state NULL -> DETECTED.';

create index security_workflow_transitions_incident_idx
  on security.workflow_transitions (incident_id, created_at asc, id asc);
create index security_workflow_transitions_run_idx
  on security.workflow_transitions (run_id)
  where run_id is not null;
create index security_workflow_transitions_recent_idx
  on security.workflow_transitions (created_at desc, id desc);
create index security_workflow_transitions_report_idx
  on security.workflow_transitions (report_id)
  where report_id is not null;
create index security_workflow_transitions_review_idx
  on security.workflow_transitions (review_id)
  where review_id is not null;

alter table security.incidents enable row level security;
alter table security.incidents force row level security;
alter table security.workflow_transitions enable row level security;
alter table security.workflow_transitions force row level security;

create policy incidents_select_api on security.incidents
  for select to hivorr_api
  using (admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.security.read'));

create policy incidents_definer_all on security.incidents
  for all to hivorr_migrator, postgres using (true) with check (true);

create policy workflow_transitions_select_api on security.workflow_transitions
  for select to hivorr_api
  using (admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.security.read'));

create policy workflow_transitions_definer_all on security.workflow_transitions
  for all to hivorr_migrator, postgres using (true) with check (true);

create function security.guard_incident_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'security.incidents cannot be deleted' using errcode = '42501';
  end if;

  if current_user not in ('postgres', 'hivorr_migrator') then
    raise exception 'security.incidents is immutable except workflow-managed state' using errcode = '42501';
  end if;

  if new.id is distinct from old.id
     or new.incident_ref is distinct from old.incident_ref
     or new.classification_candidate is distinct from old.classification_candidate
     or new.severity_candidate is distinct from old.severity_candidate
     or new.event_ids is distinct from old.event_ids
     or new.case_id is distinct from old.case_id
     or new.reason is distinct from old.reason
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at then
    raise exception 'security_incident_registration_immutable' using errcode = '42501';
  end if;

  if new.evidence_ids is distinct from old.evidence_ids
     and not (
       (old.state = 'DETECTED' and new.state = 'EVIDENCE_PRESERVED')
       or (old.state in ('EVIDENCE_PRESERVED', 'REVIEW_NEEDS_REVISION', 'ESCALATED_TO_HUMAN', 'REOPENED')
           and new.state = 'INVESTIGATION_INITIATED')
     ) then
    raise exception 'security_incident_evidence_immutable' using errcode = '42501';
  end if;

  if new.classification_validated is distinct from old.classification_validated
     and old.classification_validated is not null then
    raise exception 'security_incident_validation_immutable' using errcode = '42501';
  end if;

  if new.severity_validated is distinct from old.severity_validated
     and old.severity_validated is not null then
    raise exception 'security_incident_validation_immutable' using errcode = '42501';
  end if;

  if new.run_id is distinct from old.run_id
     and not (old.run_id is null and new.state = 'INVESTIGATION_INITIATED')
     and not (old.state in ('REOPENED', 'ESCALATED_TO_HUMAN') and new.state = 'INVESTIGATION_INITIATED') then
    raise exception 'security_incident_run_binding_immutable' using errcode = '42501';
  end if;

  if new.cycle is distinct from old.cycle
     and not (
       old.state = 'INCIDENT_CLOSED'
       and new.state = 'REOPENED'
       and new.cycle = old.cycle + 1
     ) then
    raise exception 'security_incident_cycle_invalid' using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function security.guard_incident_update() from public;

create trigger security_incidents_guard
  before update or delete on security.incidents
  for each row execute function security.guard_incident_update();

create function security.reject_incidents_truncate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'security.incidents cannot be truncated' using errcode = 'P0001';
end;
$$;

revoke all on function security.reject_incidents_truncate() from public;

create trigger security_incidents_no_truncate
  before truncate on security.incidents
  for each statement execute function security.reject_incidents_truncate();

create function security.guard_workflow_transitions_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'security.workflow_transitions is append-only' using errcode = '42501';
end;
$$;

revoke all on function security.guard_workflow_transitions_immutable() from public;

create trigger security_workflow_transitions_immutable
  before update or delete on security.workflow_transitions
  for each row execute function security.guard_workflow_transitions_immutable();

create function security.reject_workflow_transitions_truncate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'security.workflow_transitions is append-only and cannot be truncated'
    using errcode = 'P0001';
end;
$$;

revoke all on function security.reject_workflow_transitions_truncate() from public;

create trigger security_workflow_transitions_no_truncate
  before truncate on security.workflow_transitions
  for each statement execute function security.reject_workflow_transitions_truncate();

create function security.create_incident(
  p_actor_user_id uuid,
  p_incident_ref text,
  p_event_ids jsonb,
  p_evidence_ids jsonb,
  p_case_id uuid,
  p_run_id uuid,
  p_classification_candidate text,
  p_severity_candidate text,
  p_reason text,
  p_correlation_id text
)
returns setof security.incidents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_correlation text := nullif(btrim(coalesce(p_correlation_id, '')), '');
  v_evidence_ids jsonb := coalesce(p_evidence_ids, '[]'::jsonb);
  v_uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if p_actor_user_id is null
     or platform.current_user_id() is distinct from p_actor_user_id
     or not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.security.workflow')
     or not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.security.read') then
    raise exception 'security_incident_forbidden' using errcode = '42501';
  end if;

  if p_incident_ref is null or p_incident_ref !~ '^INC-[A-Z0-9-]{4,32}$' then
    raise exception 'security_incident_reference_invalid' using errcode = '22023';
  end if;
  if length(v_reason) not between 5 and 2000 then
    raise exception 'security_incident_reason_invalid' using errcode = '22023';
  end if;
  if v_reason ~* '([0-9]{1,3}\.){3}[0-9]{1,3}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|bearer[[:space:]]+[^[:space:]]+|basic[[:space:]]+[^[:space:]]+|sk_(live|test)_[a-z0-9]+|ghp_[a-z0-9]+|github_pat_[a-z0-9_]+|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+|-----BEGIN [A-Z ]*PRIVATE KEY-----|(token|password|passwd|secret|api[_-]?key)[[:space:]]*[=:][[:space:]]*[^[:space:]]+' then
    raise exception 'security_incident_reason_sensitive' using errcode = '22023';
  end if;
  if v_correlation is not null and (
       length(v_correlation) > 128
       or v_correlation ~ '[[:cntrl:]]'
       or v_correlation ~* '([0-9]{1,3}\.){3}[0-9]{1,3}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|bearer[[:space:]]+[^[:space:]]+|basic[[:space:]]+[^[:space:]]+|sk_(live|test)_[a-z0-9]+|ghp_[a-z0-9]+|github_pat_[a-z0-9_]+|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+|-----BEGIN [A-Z ]*PRIVATE KEY-----|(token|password|passwd|secret|api[_-]?key)[[:space:]]*[=:][[:space:]]*[^[:space:]]+'
     ) then
    raise exception 'security_incident_correlation_invalid' using errcode = '22023';
  end if;
  if p_classification_candidate is null or p_classification_candidate not in (
       'authentication', 'authorization', 'api_abuse', 'malware',
       'data_access', 'configuration', 'infrastructure', 'other'
     ) then
    raise exception 'security_incident_classification_invalid' using errcode = '22023';
  end if;
  if p_severity_candidate is null or p_severity_candidate not in (
       'critical', 'high', 'medium', 'low', 'informational', 'unknown'
     ) then
    raise exception 'security_incident_severity_invalid' using errcode = '22023';
  end if;
  if p_event_ids is null or jsonb_typeof(p_event_ids) <> 'array'
     or jsonb_array_length(p_event_ids) not between 1 and 20
     or octet_length(p_event_ids::text) > 2048 then
    raise exception 'security_incident_event_ids_invalid' using errcode = '22023';
  end if;
  if jsonb_typeof(v_evidence_ids) <> 'array'
     or jsonb_array_length(v_evidence_ids) > 100
     or octet_length(v_evidence_ids::text) > 8192 then
    raise exception 'security_incident_evidence_ids_invalid' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements_text(p_event_ids) j(id)
     where j.id !~ v_uuid_pattern
  ) or (
    select count(distinct j.id)
      from jsonb_array_elements_text(p_event_ids) j(id)
  ) <> jsonb_array_length(p_event_ids) then
    raise exception 'security_incident_event_ids_invalid' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements_text(v_evidence_ids) j(id)
     where j.id !~ v_uuid_pattern
  ) or (
    select count(distinct j.id)
      from jsonb_array_elements_text(v_evidence_ids) j(id)
  ) <> jsonb_array_length(v_evidence_ids) then
    raise exception 'security_incident_evidence_ids_invalid' using errcode = '22023';
  end if;
  if (
    select count(distinct e.id)
      from security.events e
     where e.id in (
       select u.id::uuid from jsonb_array_elements_text(p_event_ids) as u(id)
     )
  ) <> jsonb_array_length(p_event_ids) then
    raise exception 'security_incident_event_not_found' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements_text(v_evidence_ids) j(id)
     where not exists (
       select 1 from security.evidence e
        where e.id = j.id::uuid
          and e.status = 'active'
          and e.scan_state = 'CLEAN'
     )
  ) then
    raise exception 'security_incident_evidence_not_active' using errcode = '22023';
  end if;
  if p_case_id is not null and not exists (
    select 1 from admin.cases c
     where c.id = p_case_id
       and c.case_type in ('security_incident', 'investigation')
  ) then
    raise exception 'security_incident_case_invalid' using errcode = '22023';
  end if;
  if p_run_id is not null and not exists (
    select 1 from security.investigation_runs r where r.id = p_run_id
  ) then
    raise exception 'security_incident_run_not_found' using errcode = 'P0002';
  end if;

  insert into security.incidents
    (incident_ref, state, classification_candidate, severity_candidate,
     event_ids, evidence_ids, case_id, run_id, reason, created_by, updated_by)
  values
    (p_incident_ref, 'DETECTED', p_classification_candidate, p_severity_candidate,
     p_event_ids, v_evidence_ids, p_case_id, p_run_id, v_reason,
     p_actor_user_id, p_actor_user_id)
  returning id into v_id;

  insert into security.workflow_transitions
    (incident_id, run_id, evidence_ids, from_state, to_state, actor_type, actor_user_id,
     reason, validation_result, correlation_id)
  values
    (v_id, p_run_id, v_evidence_ids, null, 'DETECTED', 'user', p_actor_user_id,
     v_reason, 'accepted', v_correlation);

  return query select * from security.incidents i where i.id = v_id;
end;
$$;

comment on function security.create_incident(uuid, text, jsonb, jsonb, uuid, uuid, text, text, text, text) is
  'Creates a security-owned incident in DETECTED state and appends its initial NULL -> DETECTED transition. Requires actor-bound admin.security.workflow and admin.security.read; validates event/evidence/case/run references and never invokes AI or external systems.';

revoke all on function security.create_incident(uuid, text, jsonb, jsonb, uuid, uuid, text, text, text, text) from public;
grant execute on function security.create_incident(uuid, text, jsonb, jsonb, uuid, uuid, text, text, text, text) to hivorr_api;

create function security.transition_incident(
  p_actor_user_id uuid,
  p_incident_id uuid,
  p_target_state text,
  p_reason text,
  p_run_id uuid,
  p_report_id uuid,
  p_review_id uuid,
  p_verification_reference text,
  p_validated_classification text,
  p_validated_severity text,
  p_correlation_id text,
  p_evidence_ids jsonb
)
returns setof security.incidents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_incident security.incidents%rowtype;
  v_from text;
  v_required_capability text;
  v_allowed boolean := false;
  v_run_id uuid;
  v_new_run_id uuid;
  v_evidence_ids jsonb;
  v_report_id uuid;
  v_review_id uuid;
  v_verification_ref text := nullif(btrim(coalesce(p_verification_reference, '')), '');
  v_reason text := btrim(coalesce(p_reason, ''));
  v_correlation text := nullif(btrim(coalesce(p_correlation_id, '')), '');
  v_new_cycle integer;
  v_latest_report_id uuid;
  v_latest_report_version integer;
  v_max_reviewed_version integer;
  v_latest_review security.investigation_reviews%rowtype;
  v_current_review security.investigation_reviews%rowtype;
  v_review_max_round integer;
  v_terminal_review_count integer;
  v_prior_actor uuid;
  v_uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if p_actor_user_id is null or platform.current_user_id() is distinct from p_actor_user_id then
    raise exception 'security_incident_forbidden' using errcode = '42501';
  end if;
  if p_incident_id is null then
    raise exception 'security_incident_target_invalid' using errcode = '22023';
  end if;
  if length(v_reason) not between 5 and 2000 then
    raise exception 'security_incident_reason_invalid' using errcode = '22023';
  end if;
  if v_reason ~* '([0-9]{1,3}\.){3}[0-9]{1,3}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|bearer[[:space:]]+[^[:space:]]+|basic[[:space:]]+[^[:space:]]+|sk_(live|test)_[a-z0-9]+|ghp_[a-z0-9]+|github_pat_[a-z0-9_]+|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+|-----BEGIN [A-Z ]*PRIVATE KEY-----|(token|password|passwd|secret|api[_-]?key)[[:space:]]*[=:][[:space:]]*[^[:space:]]+' then
    raise exception 'security_incident_reason_sensitive' using errcode = '22023';
  end if;
  if v_correlation is not null and (
       length(v_correlation) > 128
       or v_correlation ~ '[[:cntrl:]]'
       or v_correlation ~* '([0-9]{1,3}\.){3}[0-9]{1,3}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|bearer[[:space:]]+[^[:space:]]+|basic[[:space:]]+[^[:space:]]+|sk_(live|test)_[a-z0-9]+|ghp_[a-z0-9]+|github_pat_[a-z0-9_]+|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+|-----BEGIN [A-Z ]*PRIVATE KEY-----|(token|password|passwd|secret|api[_-]?key)[[:space:]]*[=:][[:space:]]*[^[:space:]]+'
     ) then
    raise exception 'security_incident_correlation_invalid' using errcode = '22023';
  end if;
  if v_verification_ref is not null and (
       length(v_verification_ref) > 500
       or v_verification_ref ~ '[[:cntrl:]]'
       or v_verification_ref ~* '([0-9]{1,3}\.){3}[0-9]{1,3}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|bearer[[:space:]]+[^[:space:]]+|basic[[:space:]]+[^[:space:]]+|sk_(live|test)_[a-z0-9]+|ghp_[a-z0-9]+|github_pat_[a-z0-9_]+|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+|-----BEGIN [A-Z ]*PRIVATE KEY-----|(token|password|passwd|secret|api[_-]?key)[[:space:]]*[=:][[:space:]]*[^[:space:]]+'
     ) then
    raise exception 'security_incident_reference_invalid' using errcode = '22023';
  end if;
  if p_target_state is null or p_target_state not in (
       'DETECTED', 'EVIDENCE_PRESERVED', 'INVESTIGATION_INITIATED',
       'PRIMARY_INVESTIGATION_COMPLETED', 'INDEPENDENT_REVIEW_INITIATED',
       'REVIEW_ACCEPTED', 'REVIEW_NEEDS_REVISION', 'REVIEW_REJECTED',
       'ESCALATED_TO_HUMAN', 'REMEDIATION_INITIATED', 'REMEDIATION_VERIFIED',
       'INCIDENT_RESOLVED', 'INCIDENT_CLOSED', 'REOPENED'
     ) then
    raise exception 'security_incident_target_invalid' using errcode = '22023';
  end if;
  if p_run_id is not null and p_run_id::text !~ v_uuid_pattern then
    raise exception 'security_incident_run_invalid' using errcode = '22023';
  end if;
  if p_report_id is not null and p_report_id::text !~ v_uuid_pattern then
    raise exception 'security_incident_report_invalid' using errcode = '22023';
  end if;
  if p_review_id is not null and p_review_id::text !~ v_uuid_pattern then
    raise exception 'security_incident_review_invalid' using errcode = '22023';
  end if;
  if p_evidence_ids is not null and (
       jsonb_typeof(p_evidence_ids) <> 'array'
       or jsonb_array_length(p_evidence_ids) not between 1 and 100
       or octet_length(p_evidence_ids::text) > 8192
       or exists (
         select 1 from jsonb_array_elements_text(p_evidence_ids) j(id)
          where j.id !~ v_uuid_pattern
       )
       or (select count(distinct j.id) from jsonb_array_elements_text(p_evidence_ids) j(id))
          <> jsonb_array_length(p_evidence_ids)
     ) then
    raise exception 'security_incident_evidence_invalid' using errcode = '22023';
  end if;

  select * into v_incident
    from security.incidents i
   where i.id = p_incident_id
   for update;
  if not found then
    raise exception 'security_incident_not_found' using errcode = 'P0002';
  end if;
  v_from := v_incident.state;
  v_run_id := v_incident.run_id;
  v_new_run_id := v_run_id;
  v_evidence_ids := v_incident.evidence_ids;
  v_new_cycle := v_incident.cycle;

  if p_run_id is not null and p_target_state <> 'INVESTIGATION_INITIATED' then
    raise exception 'security_incident_reference_unexpected' using errcode = '22023';
  end if;
  if p_evidence_ids is not null
     and not (
       (v_from = 'DETECTED' and p_target_state = 'EVIDENCE_PRESERVED')
       or (p_target_state = 'INVESTIGATION_INITIATED'
           and v_from in ('EVIDENCE_PRESERVED', 'REVIEW_NEEDS_REVISION', 'ESCALATED_TO_HUMAN', 'REOPENED'))
     ) then
    raise exception 'security_incident_reference_unexpected' using errcode = '22023';
  end if;
  if p_report_id is not null and not (
       (v_from = 'INVESTIGATION_INITIATED' and p_target_state = 'PRIMARY_INVESTIGATION_COMPLETED')
       or (v_from = 'PRIMARY_INVESTIGATION_COMPLETED' and p_target_state = 'INDEPENDENT_REVIEW_INITIATED')
       or v_from = 'ESCALATED_TO_HUMAN'
     ) then
    raise exception 'security_incident_reference_unexpected' using errcode = '22023';
  end if;
  if p_review_id is not null and not (
       (v_from = 'INDEPENDENT_REVIEW_INITIATED' and p_target_state in
          ('REVIEW_ACCEPTED', 'REVIEW_NEEDS_REVISION', 'REVIEW_REJECTED'))
       or v_from = 'ESCALATED_TO_HUMAN'
     ) then
    raise exception 'security_incident_reference_unexpected' using errcode = '22023';
  end if;

  if v_from = 'INDEPENDENT_REVIEW_INITIATED'
     and p_target_state in ('REVIEW_ACCEPTED', 'REVIEW_NEEDS_REVISION', 'REVIEW_REJECTED') then
    v_required_capability := 'admin.security.review';
  elsif v_from = 'INVESTIGATION_INITIATED'
        and p_target_state = 'PRIMARY_INVESTIGATION_COMPLETED' then
    v_required_capability := 'admin.security.investigate';
  else
    v_required_capability := 'admin.security.workflow';
  end if;
  if not admin.actor_holds_platform_permission(p_actor_user_id, v_required_capability)
     or not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.security.read') then
    raise exception 'security_incident_forbidden' using errcode = '42501';
  end if;

  if (p_validated_classification is not null or p_validated_severity is not null)
     and not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.security.workflow') then
    raise exception 'security_incident_forbidden' using errcode = '42501';
  end if;
  if p_validated_classification is not null then
    if p_validated_classification not in (
         'authentication', 'authorization', 'api_abuse', 'malware',
         'data_access', 'configuration', 'infrastructure', 'other'
       ) then
      raise exception 'security_incident_classification_invalid' using errcode = '22023';
    end if;
    if v_incident.classification_validated is not null
       and p_validated_classification <> v_incident.classification_validated then
      raise exception 'security_incident_validation_immutable' using errcode = '23514';
    end if;
  end if;
  if p_validated_severity is not null then
    if p_validated_severity not in
         ('critical', 'high', 'medium', 'low', 'informational', 'unknown') then
      raise exception 'security_incident_severity_invalid' using errcode = '22023';
    end if;
    if v_incident.severity_validated is not null
       and p_validated_severity <> v_incident.severity_validated then
      raise exception 'security_incident_validation_immutable' using errcode = '23514';
    end if;
  end if;

  if (v_from = 'DETECTED' and p_target_state = 'EVIDENCE_PRESERVED')
     or (v_from = 'EVIDENCE_PRESERVED' and p_target_state = 'INVESTIGATION_INITIATED')
     or (v_from = 'INVESTIGATION_INITIATED' and p_target_state = 'PRIMARY_INVESTIGATION_COMPLETED')
     or (v_from = 'PRIMARY_INVESTIGATION_COMPLETED' and p_target_state = 'INDEPENDENT_REVIEW_INITIATED')
     or (v_from = 'INDEPENDENT_REVIEW_INITIATED' and p_target_state in
           ('REVIEW_ACCEPTED', 'REVIEW_NEEDS_REVISION', 'REVIEW_REJECTED'))
     or (v_from = 'REVIEW_NEEDS_REVISION' and p_target_state in
           ('INVESTIGATION_INITIATED', 'ESCALATED_TO_HUMAN'))
     or (v_from = 'REVIEW_REJECTED' and p_target_state = 'ESCALATED_TO_HUMAN')
     or (v_from = 'REVIEW_ACCEPTED' and p_target_state in
           ('REMEDIATION_INITIATED', 'INCIDENT_RESOLVED'))
     or (v_from = 'ESCALATED_TO_HUMAN' and p_target_state in
           ('INVESTIGATION_INITIATED', 'REMEDIATION_INITIATED', 'INCIDENT_RESOLVED', 'INCIDENT_CLOSED'))
     or (v_from = 'REMEDIATION_INITIATED' and p_target_state = 'REMEDIATION_VERIFIED')
     or (v_from = 'REMEDIATION_VERIFIED' and p_target_state = 'INCIDENT_RESOLVED')
     or (v_from = 'INCIDENT_RESOLVED' and p_target_state = 'INCIDENT_CLOSED')
     or (v_from = 'INCIDENT_CLOSED' and p_target_state = 'REOPENED')
     or (v_from = 'REOPENED' and p_target_state = 'INVESTIGATION_INITIATED') then
    v_allowed := true;
  end if;
  if not v_allowed then
    raise exception 'security_incident_transition_invalid' using errcode = '23514';
  end if;

  if v_from = 'DETECTED' and p_target_state = 'EVIDENCE_PRESERVED' then
    if p_evidence_ids is not null then
      v_evidence_ids := p_evidence_ids;
    end if;
    if jsonb_array_length(v_evidence_ids) < 1 then
      raise exception 'security_incident_evidence_required' using errcode = '22023';
    end if;
    if exists (
      select 1 from jsonb_array_elements_text(v_evidence_ids) j(id)
       where not exists (
         select 1 from security.evidence e
          where e.id = j.id::uuid
            and e.status = 'active'
            and e.scan_state = 'CLEAN'
       )
    ) then
      raise exception 'security_incident_evidence_invalid' using errcode = '22023';
    end if;
  end if;

  if p_target_state = 'INVESTIGATION_INITIATED' then
    if v_from in ('ESCALATED_TO_HUMAN', 'REOPENED') then
      if p_run_id is null then
        raise exception 'security_incident_run_required' using errcode = '22023';
      end if;
      if v_incident.run_id is not null and p_run_id = v_incident.run_id then
        raise exception 'security_incident_run_invalid' using errcode = '22023';
      end if;
      if exists (
        select 1 from security.workflow_transitions t
         where t.incident_id = p_incident_id
           and t.run_id = p_run_id
      ) then
        raise exception 'security_incident_run_invalid' using errcode = '22023';
      end if;
      if not exists (select 1 from security.investigation_runs r where r.id = p_run_id) then
        raise exception 'security_incident_run_not_found' using errcode = 'P0002';
      end if;
      v_new_run_id := p_run_id;
    elsif p_run_id is not null then
      if v_incident.run_id is not null and p_run_id <> v_incident.run_id then
        raise exception 'security_incident_run_invalid' using errcode = '22023';
      end if;
      if not exists (select 1 from security.investigation_runs r where r.id = p_run_id) then
        raise exception 'security_incident_run_not_found' using errcode = 'P0002';
      end if;
      v_new_run_id := p_run_id;
    end if;
    if v_new_run_id is null then
      raise exception 'security_incident_run_required' using errcode = '22023';
    end if;
    if not exists (select 1 from security.investigation_runs r where r.id = v_new_run_id) then
      raise exception 'security_incident_run_not_found' using errcode = 'P0002';
    end if;
    v_run_id := v_new_run_id;
    if p_evidence_ids is not null then
      v_evidence_ids := p_evidence_ids;
    end if;
    if jsonb_array_length(v_evidence_ids) < 1 then
      raise exception 'security_incident_evidence_required' using errcode = '22023';
    end if;
    if exists (
      select 1 from jsonb_array_elements_text(v_evidence_ids) j(id)
       where not exists (
         select 1 from security.evidence e
          where e.id = j.id::uuid
            and e.status = 'active'
            and e.scan_state = 'CLEAN'
       )
    ) then
      raise exception 'security_incident_evidence_invalid' using errcode = '22023';
    end if;
  end if;

  if v_run_id is not null then
    perform 1 from security.investigation_runs r where r.id = v_run_id for update;
  end if;

  if v_from = 'INVESTIGATION_INITIATED' and p_target_state = 'PRIMARY_INVESTIGATION_COMPLETED' then
    if v_run_id is null or p_report_id is null then
      raise exception 'security_incident_report_required' using errcode = '22023';
    end if;
    select p.id, p.version into v_latest_report_id, v_latest_report_version
      from security.investigation_reports p
     where p.id = p_report_id and p.run_id = v_run_id;
    if v_latest_report_id is null then
      raise exception 'security_incident_report_invalid' using errcode = '22023';
    end if;
    if v_latest_report_version <> (
      select max(p.version) from security.investigation_reports p where p.run_id = v_run_id
    ) then
      raise exception 'security_incident_report_stale' using errcode = '22023';
    end if;
    select max(rp.version) into v_max_reviewed_version
      from security.investigation_reviews rv
      join security.investigation_reports rp on rp.id = rv.report_id
     where rv.run_id = v_run_id;
    if v_max_reviewed_version is not null
       and v_latest_report_version <= v_max_reviewed_version then
      raise exception 'security_incident_report_stale' using errcode = '22023';
    end if;
    v_report_id := p_report_id;
  end if;

  if v_from = 'PRIMARY_INVESTIGATION_COMPLETED'
     and p_target_state = 'INDEPENDENT_REVIEW_INITIATED' then
    if v_run_id is null then
      raise exception 'security_incident_run_required' using errcode = '22023';
    end if;
    select p.id, p.version into v_latest_report_id, v_latest_report_version
      from security.investigation_reports p
     where p.run_id = v_run_id
     order by p.version desc
     limit 1;
    if v_latest_report_id is null then
      raise exception 'security_incident_report_required' using errcode = '22023';
    end if;
    if p_report_id is not null and p_report_id <> v_latest_report_id then
      raise exception 'security_incident_report_stale' using errcode = '22023';
    end if;
    select max(rp.version) into v_max_reviewed_version
      from security.investigation_reviews rv
      join security.investigation_reports rp on rp.id = rv.report_id
     where rv.run_id = v_run_id;
    if v_max_reviewed_version is not null
       and v_latest_report_version <= v_max_reviewed_version then
      raise exception 'security_incident_report_stale' using errcode = '22023';
    end if;
    v_report_id := v_latest_report_id;
  end if;

  if v_from = 'INDEPENDENT_REVIEW_INITIATED'
     and p_target_state in ('REVIEW_ACCEPTED', 'REVIEW_NEEDS_REVISION', 'REVIEW_REJECTED') then
    if v_run_id is null or p_review_id is null then
      raise exception 'security_incident_review_required' using errcode = '22023';
    end if;
    select * into v_latest_review
      from security.investigation_reviews r
     where r.id = p_review_id and r.run_id = v_run_id;
    if not found then
      raise exception 'security_incident_review_invalid' using errcode = '22023';
    end if;
    select max(r.review_round) into v_review_max_round
      from security.investigation_reviews r
     where r.run_id = v_run_id;
    if v_latest_review.review_round <> v_review_max_round then
      raise exception 'security_incident_review_stale' using errcode = '22023';
    end if;
    select p.id, p.version into v_latest_report_id, v_latest_report_version
      from security.investigation_reports p
     where p.run_id = v_run_id
     order by p.version desc
     limit 1;
    if v_latest_report_id is null or v_latest_review.report_id <> v_latest_report_id then
      raise exception 'security_incident_review_stale' using errcode = '22023';
    end if;
    if exists (
      select 1 from security.workflow_transitions t
       where t.incident_id = p_incident_id
         and t.review_id = v_latest_review.id
    ) then
      raise exception 'security_incident_review_stale' using errcode = '22023';
    end if;
    if (v_latest_review.decision = 'ACCEPTED' and p_target_state <> 'REVIEW_ACCEPTED')
       or (v_latest_review.decision = 'NEEDS REVISION' and p_target_state <> 'REVIEW_NEEDS_REVISION')
       or (v_latest_review.decision = 'REJECTED' and p_target_state <> 'REVIEW_REJECTED') then
      raise exception 'security_incident_review_binding_invalid' using errcode = '22023';
    end if;
    v_review_id := v_latest_review.id;
    v_report_id := v_latest_review.report_id;
  end if;

  if v_from in ('REVIEW_NEEDS_REVISION', 'REVIEW_REJECTED', 'REVIEW_ACCEPTED') then
    if v_run_id is null then
      raise exception 'security_incident_run_required' using errcode = '22023';
    end if;
    select r.* into v_current_review
      from security.workflow_transitions t
      join security.investigation_reviews r on r.id = t.review_id
     where t.incident_id = p_incident_id
       and t.to_state = v_from
       and t.review_id is not null
     order by t.created_at desc, t.id desc
     limit 1;
    if not found then
      raise exception 'security_incident_review_required' using errcode = '22023';
    end if;
    if (v_from = 'REVIEW_NEEDS_REVISION' and v_current_review.decision <> 'NEEDS REVISION')
       or (v_from = 'REVIEW_REJECTED' and v_current_review.decision <> 'REJECTED')
       or (v_from = 'REVIEW_ACCEPTED' and v_current_review.decision <> 'ACCEPTED') then
      raise exception 'security_incident_review_binding_invalid' using errcode = '22023';
    end if;
    if v_from = 'REVIEW_NEEDS_REVISION'
       and p_target_state = 'INVESTIGATION_INITIATED' then
      if v_current_review.review_round >= 3 then
        raise exception 'security_incident_cycle_exhausted' using errcode = '23514';
      end if;
      select max(r.review_round),
             count(*) filter (where r.decision in ('ACCEPTED', 'REJECTED'))
        into v_review_max_round, v_terminal_review_count
        from security.investigation_reviews r
       where r.run_id = v_run_id;
      if coalesce(v_terminal_review_count, 0) > 0
         or coalesce(v_review_max_round, v_current_review.review_round) >
            v_current_review.review_round then
        raise exception 'security_incident_review_stale' using errcode = '22023';
      end if;
    end if;
    v_review_id := v_current_review.id;
    v_report_id := v_current_review.report_id;
  end if;

  if v_from = 'ESCALATED_TO_HUMAN' then
    if p_report_id is not null or p_review_id is not null then
      if v_run_id is null then
        raise exception 'security_incident_run_required' using errcode = '22023';
      end if;
      if p_report_id is not null and not exists (
        select 1 from security.investigation_reports p
         where p.id = p_report_id and p.run_id = v_run_id
      ) then
        raise exception 'security_incident_report_invalid' using errcode = '22023';
      end if;
      if p_review_id is not null and not exists (
        select 1 from security.investigation_reviews r
         where r.id = p_review_id and r.run_id = v_run_id
      ) then
        raise exception 'security_incident_review_invalid' using errcode = '22023';
      end if;
      v_report_id := p_report_id;
      v_review_id := p_review_id;
    end if;
  end if;

  if p_target_state in ('REMEDIATION_VERIFIED', 'INCIDENT_RESOLVED', 'INCIDENT_CLOSED')
     and (v_verification_ref is null or length(v_verification_ref) < 1) then
    raise exception 'security_incident_verification_required' using errcode = '22023';
  end if;

  if p_target_state = 'REMEDIATION_VERIFIED' then
    select t.actor_user_id into v_prior_actor
      from security.workflow_transitions t
     where t.incident_id = p_incident_id
       and t.to_state = 'REMEDIATION_INITIATED'
     order by t.created_at desc, t.id desc
     limit 1;
    if v_prior_actor is null or v_prior_actor = p_actor_user_id then
      raise exception 'security_incident_verification_independent_required' using errcode = '42501';
    end if;
  end if;

  if v_from = 'INCIDENT_CLOSED' and p_target_state = 'REOPENED' then
    if v_incident.cycle >= 100 then
      raise exception 'security_incident_cycle_invalid' using errcode = '23514';
    end if;
    v_new_cycle := v_incident.cycle + 1;
  end if;

  update security.incidents i
     set state = p_target_state,
         run_id = v_run_id,
         evidence_ids = v_evidence_ids,
         classification_validated = coalesce(i.classification_validated, p_validated_classification),
         severity_validated = coalesce(i.severity_validated, p_validated_severity),
         cycle = v_new_cycle,
         updated_by = p_actor_user_id,
         updated_at = now()
   where i.id = p_incident_id;

  insert into security.workflow_transitions
    (incident_id, run_id, evidence_ids, from_state, to_state, actor_type, actor_user_id,
     reason, report_id, review_id, verification_reference, validation_result, correlation_id)
  values
    (p_incident_id, v_run_id, v_evidence_ids, v_from, p_target_state, 'user', p_actor_user_id,
     v_reason, v_report_id, v_review_id, v_verification_ref, 'accepted', v_correlation);

  return query select * from security.incidents i where i.id = p_incident_id;
end;
$$;

comment on function security.transition_incident(uuid, uuid, text, text, uuid, uuid, uuid, text, text, text, text, jsonb) is
  'Deterministically validates and applies one allowed security incident state transition, appends one immutable transition row, binds fresh report/review references, enforces the 3-round review bound and escalation, requires independent verification and verification references for resolution/closure and requires an authorised human workflow actor for manual transitions. No AI model or external state can advance an incident.';

revoke all on function security.transition_incident(uuid, uuid, text, text, uuid, uuid, uuid, text, text, text, text, jsonb) from public;
grant execute on function security.transition_incident(uuid, uuid, text, text, uuid, uuid, uuid, text, text, text, text, jsonb) to hivorr_api;

grant select on security.incidents to hivorr_api;
grant select on security.workflow_transitions to hivorr_api;

revoke all on all functions in schema security from public;

insert into admin.permissions (key, namespace, description, sensitivity)
values
  ('admin.security.workflow', 'admin.security',
   'Create security incidents and apply deterministic security incident workflow transitions, human escalation, closure and reopen', 'critical')
on conflict (key) do nothing;

insert into admin.role_permissions (role_id, permission_key)
select r.id, p.key
  from admin.roles r
  join admin.permissions p on p.key = 'admin.security.workflow'
 where r.key in ('founder', 'governance_admin')
on conflict do nothing;
