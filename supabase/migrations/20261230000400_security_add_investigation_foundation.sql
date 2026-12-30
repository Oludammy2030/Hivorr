-- HSI-004 Phase 4: ỌGBỌ́N (`ogbon`) investigation capability foundation.
--
-- Founder-directed internal deterministic foundation (30 December 2026):
-- registered investigation runs linked to existing events/active evidence/
-- optional cases, immutable evidence-linked structured report versions with
-- deterministic validation and SHA-256 digests, read-only tool policy and a
-- fail-closed AI provider seam. No external AI provider/model call, credential,
-- prompt execution, agent orchestration, OYE review, notification/UI/GitHub
-- write, blocking action or retention deletion is added here.
--
-- destructive-approved: adds guard triggers that reject TRUNCATE on append-only
-- investigation report tables; this migration truncates no data.

set local lock_timeout = '5s';

create table security.investigation_runs (
  id uuid primary key default platform.uuidv7(),
  agent_identity text not null default 'ogbon'
    check (agent_identity = 'ogbon'),
  status text not null default 'registered'
    check (status in ('registered', 'report_submitted')),
  provider_state text not null default 'not_configured'
    check (provider_state = 'not_configured'),
  event_ids jsonb not null
    check (
      case
        when jsonb_typeof(event_ids) = 'array' then
          jsonb_array_length(event_ids) between 1 and 20
          and octet_length(event_ids::text) <= 2048
        else false
      end
    ),
  evidence_ids jsonb not null
    check (
      case
        when jsonb_typeof(evidence_ids) = 'array' then
          jsonb_array_length(evidence_ids) between 1 and 100
          and octet_length(evidence_ids::text) <= 8192
        else false
      end
    ),
  source_case_id uuid references admin.cases (id) on delete restrict,
  reason text not null
    check (length(btrim(reason)) between 5 and 2000),
  registered_by uuid not null,
  registered_at timestamptz not null default now(),
  status_updated_at timestamptz not null default now()
);

comment on table security.investigation_runs is
  'Registered deterministic ỌGBỌ́N (ogbon) investigation runs linked to existing security events, active clean security evidence and optional admin cases. Provider state is truthful: Phase 4 foundation has no approved AI provider configured.';

create index security_investigation_runs_recent_idx
  on security.investigation_runs (registered_at desc, id desc);
create index security_investigation_runs_status_idx
  on security.investigation_runs (status, registered_at desc, id desc);
create index security_investigation_runs_case_idx
  on security.investigation_runs (source_case_id)
  where source_case_id is not null;

create table security.investigation_reports (
  id uuid primary key default platform.uuidv7(),
  run_id uuid not null references security.investigation_runs (id) on delete restrict,
  version integer not null
    check (version between 1 and 100),
  report jsonb not null
    check (
      case
        when jsonb_typeof(report) = 'object' then
          octet_length(report::text) <= 32768
          and lower(report::text) !~ '"[^"]*(password|passwd|secret|token|api_?key|apikey|authorization|cookie|private_?key|credential|card_?number|cvv)[^"]*"[[:space:]]*:'
        else false
      end
    ),
  evidence_refs jsonb not null
    check (
      case
        when jsonb_typeof(evidence_refs) = 'array' then
          jsonb_array_length(evidence_refs) between 1 and 100
          and octet_length(evidence_refs::text) <= 8192
        else false
      end
    ),
  report_digest text not null
    check (report_digest ~ '^[0-9a-f]{64}$'),
  validation_status text not null default 'validated'
    check (validation_status = 'validated'),
  supersedes_id uuid references security.investigation_reports (id) on delete restrict,
  submitted_by uuid not null,
  submitted_at timestamptz not null default now(),
  constraint investigation_reports_version_unique unique (run_id, version),
  constraint investigation_reports_not_self_supersede
    check (supersedes_id is null or supersedes_id <> id)
);

comment on table security.investigation_reports is
  'Append-only immutable validated ỌGBỌ́N investigation report versions linked to active security evidence references with SHA-256 report digest. Corrections create a new version; earlier versions are preserved. No AI output is stored as reliable until deterministic validation succeeds.';

create index security_investigation_reports_supersedes_idx
  on security.investigation_reports (supersedes_id)
  where supersedes_id is not null;
create index security_investigation_reports_recent_idx
  on security.investigation_reports (submitted_at desc, id desc);

alter table security.investigation_runs enable row level security;
alter table security.investigation_runs force row level security;
alter table security.investigation_reports enable row level security;
alter table security.investigation_reports force row level security;

create policy investigation_runs_select_api on security.investigation_runs
  for select to hivorr_api
  using (admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.security.read'));

create policy investigation_reports_select_api on security.investigation_reports
  for select to hivorr_api
  using (admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.security.read'));

create policy investigation_runs_definer_all on security.investigation_runs
  for all to hivorr_migrator, postgres using (true) with check (true);

create policy investigation_reports_definer_all on security.investigation_reports
  for all to hivorr_migrator, postgres using (true) with check (true);

create function security.guard_investigation_run_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'security.investigation_runs cannot be deleted' using errcode = '42501';
  end if;

  if current_user not in ('postgres', 'hivorr_migrator') then
    raise exception 'security.investigation_runs is immutable except status transitions'
      using errcode = '42501';
  end if;

  if new.id is distinct from old.id
     or new.agent_identity is distinct from old.agent_identity
     or new.provider_state is distinct from old.provider_state
     or new.event_ids is distinct from old.event_ids
     or new.evidence_ids is distinct from old.evidence_ids
     or new.source_case_id is distinct from old.source_case_id
     or new.reason is distinct from old.reason
     or new.registered_by is distinct from old.registered_by
     or new.registered_at is distinct from old.registered_at then
    raise exception 'security.investigation_runs registration fields are immutable'
      using errcode = '42501';
  end if;

  if new.status is distinct from old.status then
    if old.status <> 'registered' or new.status <> 'report_submitted' then
      raise exception 'security_investigation_run_status_invalid' using errcode = '23514';
    end if;
    if not exists (
      select 1 from security.investigation_reports r where r.run_id = new.id
    ) then
      raise exception 'security_investigation_run_report_required' using errcode = '23514';
    end if;
  elsif new.status_updated_at is distinct from old.status_updated_at then
    raise exception 'security_investigation_run_timestamp_immutable' using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function security.guard_investigation_run_update() from public;

create trigger security_investigation_runs_guard
  before update or delete on security.investigation_runs
  for each row execute function security.guard_investigation_run_update();

create function security.reject_investigation_runs_truncate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'security.investigation_runs cannot be truncated' using errcode = 'P0001';
end;
$$;

revoke all on function security.reject_investigation_runs_truncate() from public;

create trigger security_investigation_runs_no_truncate
  before truncate on security.investigation_runs
  for each statement execute function security.reject_investigation_runs_truncate();

create function security.guard_investigation_reports_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'security.investigation_reports is append-only' using errcode = '42501';
end;
$$;

revoke all on function security.guard_investigation_reports_immutable() from public;

create trigger security_investigation_reports_immutable
  before update or delete on security.investigation_reports
  for each row execute function security.guard_investigation_reports_immutable();

create function security.reject_investigation_reports_truncate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'security.investigation_reports is append-only and cannot be truncated'
    using errcode = 'P0001';
end;
$$;

revoke all on function security.reject_investigation_reports_truncate() from public;

create trigger security_investigation_reports_no_truncate
  before truncate on security.investigation_reports
  for each statement execute function security.reject_investigation_reports_truncate();

create function security.canonical_jsonb(p_value jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select case jsonb_typeof(p_value)
    when 'object' then
      '{' || coalesce((
        select string_agg(
                 to_json(k)::text || ':' || security.canonical_jsonb(v),
                 ',' order by k collate "C"
               )
          from jsonb_each(p_value) as x(k, v)
      ), '') || '}'
    when 'array' then
      '[' || coalesce((
        select string_agg(
                 security.canonical_jsonb(e),
                 ',' order by ordinality
               )
          from jsonb_array_elements(p_value) with ordinality as x(e, ordinality)
      ), '') || ']'
    else p_value::text
  end;
$$;

revoke all on function security.canonical_jsonb(jsonb) from public;

create function security.investigation_report_digest(p_report jsonb)
returns text
language sql
immutable
security definer
set search_path = ''
as $$
  select encode(
    sha256(convert_to(security.canonical_jsonb(p_report), 'UTF8')),
    'hex'
  );
$$;

comment on function security.investigation_report_digest(jsonb) is
  'Canonical SHA-256 hex digest of a structured investigation report; key order is sorted lexicographically to match the service canonical JSON contract.';

revoke all on function security.investigation_report_digest(jsonb) from public;
grant execute on function security.investigation_report_digest(jsonb) to hivorr_api;

create function security.register_investigation_run(
  p_actor_user_id uuid,
  p_event_ids jsonb,
  p_evidence_ids jsonb,
  p_case_id uuid,
  p_reason text,
  p_provider_state text
)
returns setof security.investigation_runs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if p_actor_user_id is null
     or platform.current_user_id() is distinct from p_actor_user_id
     or not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.security.investigate') then
    raise exception 'security_investigation_forbidden' using errcode = '42501';
  end if;

  if p_reason is null or length(btrim(p_reason)) not between 5 and 2000 then
    raise exception 'security_investigation_reason_invalid' using errcode = '22023';
  end if;
  if p_reason ~* '([0-9]{1,3}\.){3}[0-9]{1,3}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|bearer[[:space:]]+[^[:space:]]+|basic[[:space:]]+[^[:space:]]+|sk_(live|test)_[a-z0-9]+|ghp_[a-z0-9]+|github_pat_[a-z0-9_]+|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+|-----BEGIN [A-Z ]*PRIVATE KEY-----|(token|password|passwd|secret|api[_-]?key)[[:space:]]*[=:][[:space:]]*[^[:space:]]+' then
    raise exception 'security_investigation_reason_sensitive' using errcode = '22023';
  end if;
  if p_provider_state is null or p_provider_state <> 'not_configured' then
    raise exception 'security_investigation_provider_not_available' using errcode = '22023';
  end if;
  if p_event_ids is null or jsonb_typeof(p_event_ids) <> 'array'
     or jsonb_array_length(p_event_ids) not between 1 and 20
     or octet_length(p_event_ids::text) > 2048 then
    raise exception 'security_investigation_event_ids_invalid' using errcode = '22023';
  end if;
  if p_evidence_ids is null or jsonb_typeof(p_evidence_ids) <> 'array'
     or jsonb_array_length(p_evidence_ids) not between 1 and 100
     or octet_length(p_evidence_ids::text) > 8192 then
    raise exception 'security_investigation_evidence_ids_invalid' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements_text(p_event_ids) j(id)
     where j.id !~ v_uuid_pattern
  ) or (
    select count(distinct j.id)
      from jsonb_array_elements_text(p_event_ids) j(id)
  ) <> jsonb_array_length(p_event_ids) then
    raise exception 'security_investigation_event_ids_invalid' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements_text(p_evidence_ids) j(id)
     where j.id !~ v_uuid_pattern
  ) or (
    select count(distinct j.id)
      from jsonb_array_elements_text(p_evidence_ids) j(id)
  ) <> jsonb_array_length(p_evidence_ids) then
    raise exception 'security_investigation_evidence_ids_invalid' using errcode = '22023';
  end if;
  if (
    select count(distinct e.id)
      from security.events e
     where e.id in (
       select u.id::uuid from jsonb_array_elements_text(p_event_ids) as u(id)
     )
  ) <> jsonb_array_length(p_event_ids) then
    raise exception 'security_investigation_event_not_found' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements_text(p_evidence_ids) j(id)
     where not exists (
       select 1 from security.evidence e
        where e.id = j.id::uuid
          and e.status = 'active'
          and e.scan_state = 'CLEAN'
     )
  ) then
    raise exception 'security_investigation_evidence_not_active' using errcode = '22023';
  end if;
  if p_case_id is not null and not exists (
    select 1 from admin.cases c where c.id = p_case_id
  ) then
    raise exception 'security_investigation_case_not_found' using errcode = 'P0002';
  end if;

  insert into security.investigation_runs
    (agent_identity, status, provider_state, event_ids, evidence_ids,
     source_case_id, reason, registered_by)
  values
    ('ogbon', 'registered', p_provider_state, p_event_ids, p_evidence_ids,
     p_case_id, btrim(p_reason), p_actor_user_id)
  returning id into v_id;

  return query select * from security.investigation_runs r where r.id = v_id;
end;
$$;

comment on function security.register_investigation_run(uuid, jsonb, jsonb, uuid, text, text) is
  'Registers a bounded deterministic ỌGBỌ́N investigation run linked to existing events, active clean evidence and optional case. Requires actor-bound admin.security.investigate; no AI execution or external call occurs.';

revoke all on function security.register_investigation_run(uuid, jsonb, jsonb, uuid, text, text) from public;
grant execute on function security.register_investigation_run(uuid, jsonb, jsonb, uuid, text, text) to hivorr_api;

create function security.submit_investigation_report(
  p_actor_user_id uuid,
  p_run_id uuid,
  p_report jsonb,
  p_evidence_refs jsonb,
  p_digest text
)
returns setof security.investigation_reports
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_run_evidence_ids jsonb;
  v_previous_id uuid;
  v_previous_digest text;
  v_next_version integer;
  v_uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if p_actor_user_id is null
     or platform.current_user_id() is distinct from p_actor_user_id
     or not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.security.investigate') then
    raise exception 'security_investigation_forbidden' using errcode = '42501';
  end if;

  if p_run_id is null then
    raise exception 'security_investigation_run_required' using errcode = '22023';
  end if;
  if p_report is null or jsonb_typeof(p_report) <> 'object'
     or octet_length(p_report::text) > 32768 then
    raise exception 'security_investigation_report_invalid' using errcode = '22023';
  end if;
  if p_report->'evidenceRefs' is null
     or jsonb_typeof(p_report->'evidenceRefs') <> 'array'
     or jsonb_array_length(p_report->'evidenceRefs') not between 1 and 100 then
    raise exception 'security_investigation_report_evidence_required' using errcode = '22023';
  end if;
  if p_evidence_refs is null or jsonb_typeof(p_evidence_refs) <> 'array'
     or jsonb_array_length(p_evidence_refs) not between 1 and 100
     or octet_length(p_evidence_refs::text) > 8192 then
    raise exception 'security_investigation_report_evidence_required' using errcode = '22023';
  end if;
  if p_digest is null or p_digest !~ '^[0-9a-f]{64}$' then
    raise exception 'security_investigation_report_digest_invalid' using errcode = '22023';
  end if;
  if p_report->>'executiveSummary' is null
     or length(btrim(p_report->>'executiveSummary')) not between 5 and 2000
     or p_report->>'defensiveAssessment' is null
     or length(btrim(p_report->>'defensiveAssessment')) not between 5 and 2000
     or p_report->>'impactAssessment' is null
     or length(btrim(p_report->>'impactAssessment')) not between 5 and 2000
     or p_report->>'conclusion' is null
     or length(btrim(p_report->>'conclusion')) not between 5 and 2000
     or p_report->'facts' is null or jsonb_typeof(p_report->'facts') <> 'array'
     or jsonb_array_length(p_report->'facts') not between 1 and 50
     or p_report->'hypotheses' is null or jsonb_typeof(p_report->'hypotheses') <> 'array'
     or jsonb_array_length(p_report->'hypotheses') > 50
     or p_report->'unknowns' is null or jsonb_typeof(p_report->'unknowns') <> 'array'
     or jsonb_array_length(p_report->'unknowns') > 50
     or p_report->'attackerAssessment' is null
     or jsonb_typeof(p_report->'attackerAssessment') <> 'object'
     or p_report->'rootCause' is null
     or jsonb_typeof(p_report->'rootCause') <> 'object'
     or p_report->'remediationRecommendations' is null
     or jsonb_typeof(p_report->'remediationRecommendations') <> 'array'
     or jsonb_array_length(p_report->'remediationRecommendations') > 50
     or p_report->'outstandingQuestions' is null
     or jsonb_typeof(p_report->'outstandingQuestions') <> 'array'
     or jsonb_array_length(p_report->'outstandingQuestions') > 30 then
    raise exception 'security_investigation_report_invalid' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_report->'facts') f
     where jsonb_typeof(f) <> 'object'
        or f->>'statement' is null
        or length(btrim(f->>'statement')) not between 5 and 1000
        or f->'evidenceRefs' is null
        or jsonb_typeof(f->'evidenceRefs') <> 'array'
        or jsonb_array_length(f->'evidenceRefs') not between 1 and 20
  ) then
    raise exception 'security_investigation_report_invalid' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_report->'hypotheses') h
     where jsonb_typeof(h) <> 'object'
        or h->>'statement' is null
        or length(btrim(h->>'statement')) not between 5 and 1000
        or h->>'confidence' is null
        or h->>'confidence' not in ('low', 'medium', 'high', 'unknown')
        or h->'evidenceRefs' is null
        or jsonb_typeof(h->'evidenceRefs') <> 'array'
        or jsonb_array_length(h->'evidenceRefs') not between 1 and 20
  ) then
    raise exception 'security_investigation_report_invalid' using errcode = '22023';
  end if;
  if p_report->'attackerAssessment'->>'assessedObjective' is null
     or length(btrim(p_report->'attackerAssessment'->>'assessedObjective')) < 5
     or p_report->'attackerAssessment'->>'assessedTarget' is null
     or p_report->'attackerAssessment'->>'likelyTechnique' is null
     or p_report->'attackerAssessment'->>'accessOrDataRetrievalSupported' is null
     or p_report->'attackerAssessment'->>'accessOrDataRetrievalSupported' not in
        ('confirmed', 'suspected', 'not_supported', 'unknown')
     or p_report->'attackerAssessment'->>'confidence' is null
     or p_report->'attackerAssessment'->>'confidence' not in ('low', 'medium', 'high', 'unknown')
     or p_report->'attackerAssessment'->'unknowns' is null
     or jsonb_typeof(p_report->'attackerAssessment'->'unknowns') <> 'array'
     or p_report->'rootCause'->>'status' is null
     or p_report->'rootCause'->>'status' not in ('confirmed', 'suspected', 'unknown')
     or p_report->'rootCause'->>'description' is null then
    raise exception 'security_investigation_report_invalid' using errcode = '22023';
  end if;
  if p_digest <> security.investigation_report_digest(p_report) then
    raise exception 'security_investigation_report_digest_mismatch' using errcode = '22023';
  end if;
  if lower(p_report::text) ~ '"[^"]*(password|passwd|secret|token|api_?key|apikey|authorization|cookie|private_?key|credential|card_?number|cvv)[^"]*"[[:space:]]*:'
     or p_report::text ~* '([0-9]{1,3}\.){3}[0-9]{1,3}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|bearer[[:space:]]+[^[:space:]]+|basic[[:space:]]+[^[:space:]]+|sk_(live|test)_[a-z0-9]+|ghp_[a-z0-9]+|github_pat_[a-z0-9_]+|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+|-----BEGIN [A-Z ]*PRIVATE KEY-----|(token|password|passwd|secret|api[_-]?key)[[:space:]]*[=:][[:space:]]*[^[:space:]]+' then
    raise exception 'security_investigation_report_sensitive' using errcode = '22023';
  end if;

  select r.evidence_ids into v_run_evidence_ids
    from security.investigation_runs r
   where r.id = p_run_id
   for update;
  if v_run_evidence_ids is null then
    raise exception 'security_investigation_run_not_found' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from jsonb_array_elements_text(p_evidence_refs) j(id)
     where j.id !~ v_uuid_pattern
        or not exists (
          select 1 from security.evidence e
           where e.id = j.id::uuid
             and e.status = 'active'
             and e.scan_state = 'CLEAN'
        )
        or not exists (
          select 1 from jsonb_array_elements_text(v_run_evidence_ids) r(id)
           where r.id = j.id
        )
  ) then
    raise exception 'security_investigation_report_evidence_invalid' using errcode = '22023';
  end if;

  if exists (
    select 1 from jsonb_array_elements_text(p_report->'evidenceRefs') r(id)
     where not exists (
       select 1 from jsonb_array_elements_text(p_evidence_refs) e(id)
        where e.id = r.id
     )
  ) then
    raise exception 'security_investigation_report_evidence_invalid' using errcode = '22023';
  end if;
  if exists (
    select 1
      from jsonb_array_elements(coalesce(p_report->'facts', '[]'::jsonb)) f,
           jsonb_array_elements_text(coalesce(f->'evidenceRefs', '[]'::jsonb)) r(id)
     where not exists (
       select 1 from jsonb_array_elements_text(p_evidence_refs) e(id)
        where e.id = r.id
     )
  ) then
    raise exception 'security_investigation_report_fact_evidence_invalid' using errcode = '22023';
  end if;
  if exists (
    select 1
      from jsonb_array_elements(coalesce(p_report->'hypotheses', '[]'::jsonb)) f,
           jsonb_array_elements_text(coalesce(f->'evidenceRefs', '[]'::jsonb)) r(id)
     where not exists (
       select 1 from jsonb_array_elements_text(p_evidence_refs) e(id)
        where e.id = r.id
     )
  ) then
    raise exception 'security_investigation_report_hypothesis_evidence_invalid'
      using errcode = '22023';
  end if;

  select r.id, r.version, r.report_digest
    into v_previous_id, v_next_version, v_previous_digest
    from security.investigation_reports r
   where r.run_id = p_run_id
   order by r.version desc
   limit 1;

  if v_previous_id is not null and v_previous_digest = p_digest then
    return query select * from security.investigation_reports r where r.id = v_previous_id;
    return;
  end if;

  v_next_version := coalesce(v_next_version, 0) + 1;
  if v_next_version > 100 then
    raise exception 'security_investigation_report_version_limit' using errcode = '23514';
  end if;

  insert into security.investigation_reports
    (run_id, version, report, evidence_refs, report_digest, supersedes_id, submitted_by)
  values
    (p_run_id, v_next_version, p_report, p_evidence_refs, p_digest, v_previous_id,
     p_actor_user_id)
  returning id into v_id;

  update security.investigation_runs
     set status = 'report_submitted',
         status_updated_at = now()
   where id = p_run_id
     and status = 'registered';

  return query select * from security.investigation_reports r where r.id = v_id;
end;
$$;

comment on function security.submit_investigation_report(uuid, uuid, jsonb, jsonb, text) is
  'Appends one immutable validated ỌGBỌ́N report version linked to active clean evidence already registered on the run, records version/supersede history and marks the run report_submitted. Requires actor-bound admin.security.investigate; no AI provider call occurs.';

revoke all on function security.submit_investigation_report(uuid, uuid, jsonb, jsonb, text) from public;
grant execute on function security.submit_investigation_report(uuid, uuid, jsonb, jsonb, text) to hivorr_api;

grant select on security.investigation_runs, security.investigation_reports to hivorr_api;

revoke all on all functions in schema security from public;

insert into admin.permissions (key, namespace, description, sensitivity)
values
  ('admin.security.investigate', 'admin.security',
   'Register ỌGBỌ́N investigation runs and submit validated evidence-linked reports', 'critical')
on conflict (key) do nothing;

insert into admin.role_permissions (role_id, permission_key)
select r.id, p.key
  from admin.roles r
  join admin.permissions p on p.key = 'admin.security.investigate'
 where r.key in ('founder', 'governance_admin')
on conflict do nothing;
