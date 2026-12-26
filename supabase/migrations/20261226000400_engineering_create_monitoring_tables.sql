-- Engineering Update Management Phase 1 foundation.
--
-- Inventory, SBOM imports, advisory observations, official release metadata
-- and monitor job state. All tables force RLS. The API can only read and must
-- hold admin.engineering.read at platform scope; the worker owns ingestion and
-- sync bookkeeping. No automatic update, approval or deployment path exists.

create schema if not exists engineering;
grant usage on schema engineering to hivorr_api, hivorr_worker;

create table engineering.components (
  id uuid primary key default platform.uuidv7(),
  component_key text not null unique
    check (component_key ~ '^[a-z0-9][a-z0-9._:/@+-]{0,199}$'),
  name text not null check (length(btrim(name)) between 1 and 200),
  category text not null default 'library'
    check (category in (
      'runtime', 'framework', 'library', 'database', 'storage', 'infrastructure',
      'security_tool', 'observability', 'testing', 'external_service', 'unknown'
    )),
  owner_name text not null default 'Founder'
    check (length(btrim(owner_name)) between 1 and 200),
  criticality text not null default 'unknown'
    check (criticality in ('unknown', 'low', 'medium', 'high', 'critical')),
  exposure text not null default 'unknown'
    check (exposure in ('unknown', 'internal', 'internet_facing')),
  lifecycle_status text not null default 'unknown'
    check (lifecycle_status in (
      'unknown', 'supported', 'approaching_eol', 'end_of_life', 'unsupported'
    )),
  repository_url text
    check (repository_url is null or repository_url ~ '^https://'),
  homepage_url text
    check (homepage_url is null or homepage_url ~ '^https://'),
  inventory_source text not null default 'sbom'
    check (inventory_source in ('sbom', 'manual', 'discovery')),
  notes text check (notes is null or length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table engineering.components is
  'Inventory of monitored software and infrastructure components; owner, criticality and lifecycle are explicit and never inferred from a version string.';

create table engineering.sbom_imports (
  id uuid primary key default platform.uuidv7(),
  environment text not null
    check (environment in ('development', 'test', 'staging', 'production')),
  release_sha text not null check (release_sha ~ '^[0-9a-f]{40}$'),
  source_ref text not null check (length(btrim(source_ref)) between 1 and 500),
  sbom_format text not null check (sbom_format in ('cyclonedx-json')),
  spec_version text not null check (length(btrim(spec_version)) between 1 and 40),
  sbom_digest text not null check (sbom_digest ~ '^[0-9a-f]{64}$'),
  component_count integer not null check (component_count between 0 and 10000),
  imported_by text not null check (length(btrim(imported_by)) between 1 and 200),
  imported_at timestamptz not null default now(),
  unique (environment, release_sha, source_ref, sbom_digest)
);

comment on table engineering.sbom_imports is
  'Idempotent record of an accepted CycloneDX SBOM for one environment/release; provenance is kept per release.';

create table engineering.installations (
  id uuid primary key default platform.uuidv7(),
  component_id uuid not null references engineering.components (id) on delete restrict,
  sbom_import_id uuid not null references engineering.sbom_imports (id) on delete restrict,
  environment text not null
    check (environment in ('development', 'test', 'staging', 'production')),
  ecosystem text not null check (length(btrim(ecosystem)) between 1 and 80),
  version text not null check (length(btrim(version)) between 1 and 200),
  source text not null default 'sbom' check (source in ('sbom')),
  is_current boolean not null default true,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (component_id, environment, version, source)
);

comment on table engineering.installations is
  'Observed installed versions from accepted SBOMs. Multiple versions of one package may be current in the same environment when the SBOM resolves them concurrently; only versions in the latest accepted SBOM are current.';

create index engineering_installations_current_env_eco_idx
  on engineering.installations (environment, ecosystem, component_id)
  where is_current;

create table engineering.advisories (
  id uuid primary key default platform.uuidv7(),
  source text not null check (source in ('osv')),
  advisory_id text not null check (length(btrim(advisory_id)) between 1 and 200),
  summary text not null check (length(btrim(summary)) between 1 and 2000),
  severity text not null default 'unknown'
    check (severity in ('critical', 'high', 'medium', 'low', 'informational', 'unknown')),
  published_at timestamptz,
  modified_at timestamptz,
  withdrawn_at timestamptz,
  references_urls jsonb not null default '[]'::jsonb
    check (jsonb_typeof(references_urls) = 'array'),
  raw_evidence jsonb not null default '{}'::jsonb
    check (octet_length(raw_evidence::text) <= 65536),
  fetched_at timestamptz not null default now(),
  unique (source, advisory_id)
);

comment on table engineering.advisories is
  'Normalised official advisory metadata. Withdrawn status is retained so a scanner or source lag cannot turn a withdrawal into an active vulnerability.';

create table engineering.component_advisories (
  id uuid primary key default platform.uuidv7(),
  component_id uuid not null references engineering.components (id) on delete restrict,
  advisory_id uuid not null references engineering.advisories (id) on delete restrict,
  installed_version text not null check (length(btrim(installed_version)) between 1 and 200),
  match_status text not null default 'affected'
    check (match_status in ('affected', 'withdrawn', 'unknown')),
  affected_range text check (affected_range is null or length(affected_range) <= 500),
  fixed_version text check (fixed_version is null or length(fixed_version) <= 200),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (component_id, advisory_id, installed_version)
);

comment on table engineering.component_advisories is
  'Source-reported match between an installed version and an advisory. It is raw observation, not a prioritised risk finding.';

create index engineering_component_advisories_component_idx
  on engineering.component_advisories (component_id, installed_version);

create table engineering.releases (
  id uuid primary key default platform.uuidv7(),
  component_id uuid not null references engineering.components (id) on delete restrict,
  source text not null check (source in ('npm_registry')),
  version text not null check (length(btrim(version)) between 1 and 200),
  channel text not null default 'stable' check (channel in ('stable', 'prerelease')),
  is_latest boolean not null default true,
  release_url text check (release_url is null or release_url ~ '^https://'),
  notes_url text check (notes_url is null or notes_url ~ '^https://'),
  fetched_at timestamptz not null default now(),
  unique (component_id, source, version)
);

comment on table engineering.releases is
  'Latest official registry release metadata. Presence here does not imply compatibility, recommendation or approval.';

create unique index engineering_releases_one_latest_idx
  on engineering.releases (component_id, source)
  where is_latest;

create table engineering.source_states (
  source text primary key check (source in ('osv', 'npm_registry')),
  status text not null default 'never_synced'
    check (status in ('never_synced', 'healthy', 'degraded', 'failed')),
  last_attempt_at timestamptz,
  last_success_at timestamptz,
  last_error_code text,
  consecutive_failures integer not null default 0 check (consecutive_failures >= 0),
  updated_at timestamptz not null default now()
);

comment on table engineering.source_states is
  'Latest health of each official external source. A failed sync must never read as no updates.';

create table engineering.source_sync_runs (
  id uuid primary key default platform.uuidv7(),
  source text not null references engineering.source_states (source) on delete restrict,
  status text not null check (status in ('running', 'succeeded', 'failed')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  records_observed integer not null default 0 check (records_observed >= 0),
  error_code text,
  error_message text,
  check (
    (status = 'running' and finished_at is null)
    or (status in ('succeeded', 'failed') and finished_at is not null)
  )
);

comment on table engineering.source_sync_runs is
  'History of source sync attempts; only terminal fields are updatable. Error codes are sanitized and never include secrets or response bodies.';

create index engineering_source_sync_runs_source_idx
  on engineering.source_sync_runs (source, started_at desc);
create index engineering_source_sync_runs_recent_idx
  on engineering.source_sync_runs (started_at desc, id desc);

create table engineering.job_leases (
  job_key text primary key check (job_key in ('osv_advisories', 'npm_registry_releases')),
  next_run_at timestamptz not null default now(),
  lease_owner text,
  lease_until timestamptz,
  last_run_at timestamptz,
  last_status text check (last_status is null or last_status in ('succeeded', 'failed')),
  last_error_code text,
  updated_at timestamptz not null default now(),
  check ((lease_owner is null) = (lease_until is null))
);

comment on table engineering.job_leases is
  'Lease-based scheduling for engineering sync jobs; prevents duplicate jobs across worker instances.';

alter table engineering.components enable row level security;
alter table engineering.sbom_imports enable row level security;
alter table engineering.installations enable row level security;
alter table engineering.advisories enable row level security;
alter table engineering.component_advisories enable row level security;
alter table engineering.releases enable row level security;
alter table engineering.source_states enable row level security;
alter table engineering.source_sync_runs enable row level security;
alter table engineering.job_leases enable row level security;

alter table engineering.components force row level security;
alter table engineering.sbom_imports force row level security;
alter table engineering.installations force row level security;
alter table engineering.advisories force row level security;
alter table engineering.component_advisories force row level security;
alter table engineering.releases force row level security;
alter table engineering.source_states force row level security;
alter table engineering.source_sync_runs force row level security;
alter table engineering.job_leases force row level security;

create policy components_select_api on engineering.components
  for select to hivorr_api
  using (admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.engineering.read'));
create policy installs_select_api on engineering.installations
  for select to hivorr_api
  using (admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.engineering.read'));
create policy sbom_imports_select_api on engineering.sbom_imports
  for select to hivorr_api
  using (admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.engineering.read'));
create policy advisories_select_api on engineering.advisories
  for select to hivorr_api
  using (admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.engineering.read'));
create policy component_advisories_select_api on engineering.component_advisories
  for select to hivorr_api
  using (admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.engineering.read'));
create policy releases_select_api on engineering.releases
  for select to hivorr_api
  using (admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.engineering.read'));
create policy source_states_select_api on engineering.source_states
  for select to hivorr_api
  using (admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.engineering.read'));
create policy source_sync_runs_select_api on engineering.source_sync_runs
  for select to hivorr_api
  using (admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.engineering.read'));
create policy job_leases_select_api on engineering.job_leases
  for select to hivorr_api
  using (admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.engineering.read'));

create policy components_worker_select on engineering.components
  for select to hivorr_worker using (true);

create policy installations_worker_select on engineering.installations
  for select to hivorr_worker using (true);

create policy sbom_imports_worker_select on engineering.sbom_imports
  for select to hivorr_worker using (true);

create policy advisories_worker_select on engineering.advisories
  for select to hivorr_worker using (true);
create policy advisories_worker_insert on engineering.advisories
  for insert to hivorr_worker with check (true);
create policy advisories_worker_update on engineering.advisories
  for update to hivorr_worker using (true) with check (true);

create policy component_advisories_worker_select on engineering.component_advisories
  for select to hivorr_worker using (true);
create policy component_advisories_worker_insert on engineering.component_advisories
  for insert to hivorr_worker with check (true);
create policy component_advisories_worker_update on engineering.component_advisories
  for update to hivorr_worker using (true) with check (true);
create policy component_advisories_worker_delete on engineering.component_advisories
  for delete to hivorr_worker using (true);

create policy releases_worker_select on engineering.releases
  for select to hivorr_worker using (true);
create policy releases_worker_insert on engineering.releases
  for insert to hivorr_worker with check (true);
create policy releases_worker_update on engineering.releases
  for update to hivorr_worker using (true) with check (true);

create policy source_states_worker_select on engineering.source_states
  for select to hivorr_worker using (true);
create policy source_states_worker_insert on engineering.source_states
  for insert to hivorr_worker with check (true);
create policy source_states_worker_update on engineering.source_states
  for update to hivorr_worker using (true) with check (true);

create policy source_sync_runs_worker_select on engineering.source_sync_runs
  for select to hivorr_worker using (true);
create policy source_sync_runs_worker_insert on engineering.source_sync_runs
  for insert to hivorr_worker with check (true);
create policy source_sync_runs_worker_update on engineering.source_sync_runs
  for update to hivorr_worker using (true) with check (true);

create policy job_leases_worker_select on engineering.job_leases
  for select to hivorr_worker using (true);
create policy job_leases_worker_insert on engineering.job_leases
  for insert to hivorr_worker with check (true);
create policy job_leases_worker_update on engineering.job_leases
  for update to hivorr_worker using (true) with check (true);

grant select on engineering.components, engineering.installations,
  engineering.sbom_imports, engineering.advisories, engineering.component_advisories,
  engineering.releases, engineering.source_states, engineering.source_sync_runs,
  engineering.job_leases to hivorr_api;

grant select on engineering.components, engineering.installations,
  engineering.sbom_imports, engineering.advisories, engineering.component_advisories,
  engineering.releases, engineering.source_states, engineering.source_sync_runs,
  engineering.job_leases to hivorr_worker;
grant insert, update on engineering.advisories, engineering.releases,
  engineering.source_states, engineering.job_leases, engineering.component_advisories
  to hivorr_worker;
grant insert on engineering.source_sync_runs to hivorr_worker;
grant update (status, finished_at, records_observed, error_code)
  on engineering.source_sync_runs to hivorr_worker;
grant delete on engineering.component_advisories to hivorr_worker;

create function engineering.import_sbom(
  p_environment text,
  p_release_sha text,
  p_source_ref text,
  p_sbom_format text,
  p_spec_version text,
  p_sbom_digest text,
  p_imported_by text,
  p_components jsonb
)
returns table (import_id uuid, component_count integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_import_id uuid;
  v_item jsonb;
  v_key text;
  v_name text;
  v_version text;
  v_ecosystem text;
  v_category text;
  v_repo text;
  v_component_id uuid;
  v_count integer := 0;
begin
  if p_environment is null or p_environment not in ('development', 'test', 'staging', 'production') then
    raise exception 'engineering_sbom_environment_invalid' using errcode = '22023';
  end if;
  if p_release_sha is null or p_release_sha !~ '^[0-9a-f]{40}$' then
    raise exception 'engineering_sbom_release_invalid' using errcode = '22023';
  end if;
  if p_source_ref is null or length(btrim(p_source_ref)) not between 1 and 500 then
    raise exception 'engineering_sbom_source_invalid' using errcode = '22023';
  end if;
  if p_sbom_format is null or p_sbom_format <> 'cyclonedx-json' then
    raise exception 'engineering_sbom_format_invalid' using errcode = '22023';
  end if;
  if p_spec_version is null or length(btrim(p_spec_version)) not between 1 and 40 then
    raise exception 'engineering_sbom_spec_invalid' using errcode = '22023';
  end if;
  if p_sbom_digest is null or p_sbom_digest !~ '^[0-9a-f]{64}$' then
    raise exception 'engineering_sbom_digest_invalid' using errcode = '22023';
  end if;
  if p_imported_by is null or length(btrim(p_imported_by)) not between 1 and 200 then
    raise exception 'engineering_sbom_importer_invalid' using errcode = '22023';
  end if;
  if p_components is null or jsonb_typeof(p_components) <> 'array'
     or jsonb_array_length(p_components) > 10000 then
    raise exception 'engineering_sbom_components_invalid' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('engineering.import_sbom:' || p_environment, 0)
  );

  insert into engineering.sbom_imports
    (environment, release_sha, source_ref, sbom_format, spec_version, sbom_digest,
     component_count, imported_by)
  values
    (p_environment, p_release_sha, btrim(p_source_ref), p_sbom_format,
     btrim(p_spec_version), p_sbom_digest, jsonb_array_length(p_components),
     btrim(p_imported_by))
  on conflict (environment, release_sha, source_ref, sbom_digest) do update
    set imported_at = now(),
        spec_version = excluded.spec_version,
        imported_by = excluded.imported_by,
        component_count = excluded.component_count
  returning id into v_import_id;

  update engineering.installations
     set is_current = false
   where environment = p_environment
     and source = 'sbom'
     and is_current;

  for v_item in select value from jsonb_array_elements(p_components)
  loop
    v_key := lower(btrim(coalesce(v_item->>'key', '')));
    v_name := btrim(coalesce(v_item->>'name', ''));
    v_version := btrim(coalesce(v_item->>'version', ''));
    v_ecosystem := lower(btrim(coalesce(v_item->>'ecosystem', '')));
    v_category := coalesce(nullif(btrim(v_item->>'category'), ''), 'library');
    v_repo := nullif(btrim(coalesce(v_item->>'repositoryUrl', '')), '');

    if v_key !~ '^[a-z0-9][a-z0-9._:/@+-]{0,199}$' then
      raise exception 'engineering_sbom_component_key_invalid' using errcode = '22023';
    end if;
    if length(v_name) not between 1 and 200
       or length(v_version) not between 1 and 200
       or length(v_ecosystem) not between 1 and 80 then
      raise exception 'engineering_sbom_component_invalid' using errcode = '22023';
    end if;
    if v_category not in (
      'runtime', 'framework', 'library', 'database', 'storage', 'infrastructure',
      'security_tool', 'observability', 'testing', 'external_service', 'unknown'
    ) then
      raise exception 'engineering_sbom_component_category_invalid' using errcode = '22023';
    end if;
    if v_repo is not null and v_repo !~ '^https://' then
      v_repo := null;
    end if;

    insert into engineering.components
      (component_key, name, category, repository_url, inventory_source)
    values
      (v_key, v_name, v_category, v_repo, 'sbom')
    on conflict (component_key) do update
      set name = excluded.name,
          category = excluded.category,
          repository_url = coalesce(excluded.repository_url, engineering.components.repository_url),
          updated_at = now()
    returning id into v_component_id;

    insert into engineering.installations
      (component_id, sbom_import_id, environment, ecosystem, version, source, is_current)
    values
      (v_component_id, v_import_id, p_environment, v_ecosystem, v_version, 'sbom', true)
    on conflict (component_id, environment, version, source) do update
      set sbom_import_id = excluded.sbom_import_id,
          is_current = true,
          last_seen_at = now();

    v_count := v_count + 1;
  end loop;

  delete from engineering.component_advisories ca
   where not exists (
     select 1
       from engineering.installations i
      where i.component_id = ca.component_id
        and i.version = ca.installed_version
        and i.is_current
   );

  return query select v_import_id, v_count;
end;
$$;

comment on function engineering.import_sbom(text, text, text, text, text, text, text, jsonb) is
'Accepts one normalised SBOM snapshot, upserts components and replaces current installations for the environment. Security definer; no deployment or approval authority.';

revoke all on function engineering.import_sbom(text, text, text, text, text, text, text, jsonb) from public;
grant execute on function engineering.import_sbom(text, text, text, text, text, text, text, jsonb)
  to hivorr_worker;

insert into admin.permissions (key, namespace, description, sensitivity)
values
  ('admin.engineering.read', 'admin.engineering',
   'Read engineering inventory, advisory observations and monitoring health', 'standard')
on conflict (key) do nothing;

insert into admin.role_permissions (role_id, permission_key)
select r.id, p.key
  from admin.roles r
  join admin.permissions p on p.key = 'admin.engineering.read'
 where r.key in ('founder', 'governance_admin', 'auditor')
on conflict do nothing;
