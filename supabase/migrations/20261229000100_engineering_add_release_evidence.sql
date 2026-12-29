-- Engineering Update Management Phase 4: read-only GitHub release evidence.
--
-- Captures bounded snapshots of staging verification runs, release-candidate
-- issues, founder release approval comments and production deployment runs.
-- Rows are append-only evidence; GitHub remains the deployment authority and
-- this schema grants no GitHub write or promotion authority.
--
-- destructive-approved: this migration does not truncate anything; it adds a
-- guard trigger that makes TRUNCATE on engineering.release_evidence fail so
-- append-only release evidence cannot be erased by a statement-level path.

set local lock_timeout = '5s';

alter table engineering.job_leases
  drop constraint job_leases_job_key_check;

alter table engineering.job_leases
  add constraint job_leases_job_key_check
  check (job_key in (
    'osv_advisories',
    'npm_registry_releases',
    'engineering_alerts',
    'engineering_release_evidence'
  ));

create table engineering.release_evidence (
  id uuid primary key default platform.uuidv7(),
  repository text not null
    check (
      repository ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,39}/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$'
      and repository !~ '\.\.'
      and repository !~ '\.($|/)'
      and length(repository) <= 200
    ),
  release_sha text not null
    check (release_sha ~ '^[0-9a-f]{40}$'),
  environment text not null
    check (environment in ('staging', 'production', 'release')),
  evidence_type text not null
    check (evidence_type in (
      'staging_verification',
      'release_candidate',
      'founder_approval',
      'production_deployment'
    )),
  source_id text not null
    check (length(btrim(source_id)) between 1 and 200),
  fingerprint text not null
    check (fingerprint ~ '^[0-9a-f]{64}$'),
  status text not null
    check (length(btrim(status)) between 1 and 80),
  title text not null
    check (length(btrim(title)) between 1 and 200),
  summary text not null default ''
    check (length(summary) <= 1000),
  url text
    check (url is null or (url ~ '^https://github\.com/' and length(url) <= 500)),
  occurred_at timestamptz not null,
  payload jsonb not null default '{}'::jsonb
    check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 16384),
  captured_at timestamptz not null default now(),
  constraint release_evidence_environment_consistency check (
    (evidence_type = 'staging_verification' and environment = 'staging')
    or (evidence_type = 'production_deployment' and environment = 'production')
    or (evidence_type in ('release_candidate', 'founder_approval') and environment = 'release')
  ),
  constraint release_evidence_founder_status_check check (
    evidence_type <> 'founder_approval' or status = 'approved'
  ),
  constraint release_evidence_dedupe_key
    unique (repository, release_sha, evidence_type, source_id, fingerprint)
);

comment on table engineering.release_evidence is
  'Append-only bounded read-only GitHub release/deployment evidence snapshots; informational correlation only, never deployment, promotion or approval authority. Rows are point-in-time snapshots; production deployment rows are keyed to the observed workflow ref head SHA because GitHub REST does not expose workflow_dispatch inputs.';

create index engineering_release_evidence_release_idx
  on engineering.release_evidence (repository, release_sha, captured_at desc, id desc);

create index engineering_release_evidence_recent_idx
  on engineering.release_evidence (captured_at desc, id desc);

alter table engineering.release_evidence enable row level security;
alter table engineering.release_evidence force row level security;

create policy release_evidence_select_api on engineering.release_evidence
  for select to hivorr_api
  using (admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.engineering.read'));

create policy release_evidence_definer_all on engineering.release_evidence
  for all to hivorr_migrator, postgres using (true) with check (true);

create policy release_evidence_worker_insert on engineering.release_evidence
  for insert to hivorr_worker with check (true);

create function engineering.guard_release_evidence()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'engineering.release_evidence is append-only' using errcode = '42501';
end;
$$;

revoke all on function engineering.guard_release_evidence() from public;

create trigger engineering_release_evidence_immutable
  before update or delete on engineering.release_evidence
  for each row execute function engineering.guard_release_evidence();

create function engineering.reject_release_evidence_truncate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'engineering.release_evidence is append-only and cannot be truncated'
    using errcode = 'P0001';
end;
$$;

revoke all on function engineering.reject_release_evidence_truncate() from public;

create trigger engineering_release_evidence_no_truncate
  before truncate on engineering.release_evidence
  for each statement execute function engineering.reject_release_evidence_truncate();

create function engineering.append_release_evidence(p_records jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inserted integer;
begin
  if (p_records is null or jsonb_typeof(p_records) <> 'array') then
    raise exception 'engineering_release_evidence_batch_invalid' using errcode = '22023';
  end if;
  if jsonb_array_length(p_records) > 200 then
    raise exception 'engineering_release_evidence_batch_too_large' using errcode = '22023';
  end if;

  insert into engineering.release_evidence
    (repository, release_sha, environment, evidence_type, source_id,
     fingerprint, status, title, summary, url, occurred_at, payload)
  select x.repository, x.release_sha, x.environment, x.evidence_type,
         x.source_id, x.fingerprint, x.status, x.title, x.summary,
         x.url, x.occurred_at, x.payload
    from jsonb_to_recordset(p_records) as x(
      repository text, release_sha text, environment text,
      evidence_type text, source_id text, fingerprint text,
      status text, title text, summary text, url text,
      occurred_at timestamptz, payload jsonb
    )
  on conflict (repository, release_sha, evidence_type, source_id, fingerprint)
  do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted;
end;
$$;

revoke all on function engineering.append_release_evidence(jsonb) from public;
grant execute on function engineering.append_release_evidence(jsonb) to hivorr_worker;

grant select on engineering.release_evidence to hivorr_api;
grant insert on engineering.release_evidence to hivorr_worker;
