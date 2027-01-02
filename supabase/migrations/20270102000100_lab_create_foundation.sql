-- Hivorr Lab module foundation (EP-09-002; EES v2.2 Amendment B).
--
-- Creates the lab schema and metadata tables for projects, templates, brand
-- kits, creative assets and export jobs. No rendering implementation, binary
-- content, AI provider or credential is stored here. Creative assets are
-- never admissible as verification, dispute or financial evidence.

set local lock_timeout = '5s';

create schema if not exists lab;

create table lab.projects (
  id uuid primary key default platform.uuidv7(),
  owner_account_id uuid not null references identity.accounts (id) on delete restrict,
  title text not null check (char_length(title) between 1 and 200),
  status text not null default 'draft'
    check (status in ('draft', 'approved', 'published', 'archived')),
  template_id uuid,
  brand_kit_id uuid,
  source_module text check (source_module in ('market', 'services', 'profile', 'grow')),
  source_entity_id uuid,
  created_by_user_id uuid not null references identity.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lab_projects_source_pair check (
    (source_module is null and source_entity_id is null)
    or (source_module is not null and source_entity_id is not null)
  )
);

create index lab_projects_owner_created_idx on lab.projects (owner_account_id, created_at desc);
alter table lab.projects add constraint lab_projects_id_owner_unique unique (id, owner_account_id);

create table lab.templates (
  id uuid primary key default platform.uuidv7(),
  owner_account_id uuid references identity.accounts (id) on delete restrict,
  name text not null check (char_length(name) between 1 and 160),
  category text not null check (category in ('flyer', 'graphic', 'document', 'presentation', 'report', 'other')),
  version integer not null default 1 check (version >= 1),
  metadata jsonb not null default '{}'::jsonb check (pg_column_size(metadata) <= 16384),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index lab_templates_owner_idx on lab.templates (owner_account_id, active);

create table lab.brand_kits (
  id uuid primary key default platform.uuidv7(),
  owner_account_id uuid not null references identity.accounts (id) on delete restrict,
  name text not null check (char_length(name) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index lab_brand_kits_owner_idx on lab.brand_kits (owner_account_id);
alter table lab.brand_kits add constraint lab_brand_kits_id_owner_unique unique (id, owner_account_id);

alter table lab.projects
  add constraint lab_projects_template_fk foreign key (template_id) references lab.templates (id) on delete set null,
  add constraint lab_projects_brand_kit_fk foreign key (brand_kit_id, owner_account_id) references lab.brand_kits (id, owner_account_id) on delete restrict;

create table lab.assets (
  id uuid primary key default platform.uuidv7(),
  owner_account_id uuid not null references identity.accounts (id) on delete restrict,
  project_id uuid not null references lab.projects (id) on delete restrict,
  kind text not null check (kind in ('image', 'video', 'audio', 'document')),
  format text not null check (format in ('png', 'jpg', 'pdf', 'svg', 'mp4')),
  storage_key text not null unique check (char_length(storage_key) between 1 and 500),
  sha256 text check (sha256 ~ '^[a-f0-9]{64}$'),
  version_number integer not null default 1 check (version_number >= 1),
  status text not null default 'pending' check (status in ('pending', 'approved', 'published', 'archived')),
  approved_by_user_id uuid references identity.users (id) on delete restrict,
  approved_at timestamptz,
  evidence_admissible boolean not null default false check (evidence_admissible = false),
  created_at timestamptz not null default now(),
  constraint lab_assets_approval_pair check (
    (status = 'pending' and approved_by_user_id is null and approved_at is null)
    or (status in ('approved', 'published', 'archived') and (
      (approved_by_user_id is null and approved_at is null)
      or (approved_by_user_id is not null and approved_at is not null)
    ))
  ),
  constraint lab_assets_project_owner_fk foreign key (project_id, owner_account_id)
    references lab.projects (id, owner_account_id) on delete restrict
);

create index lab_assets_owner_project_idx on lab.assets (owner_account_id, project_id, created_at desc);

create table lab.export_jobs (
  id uuid primary key default platform.uuidv7(),
  owner_account_id uuid not null references identity.accounts (id) on delete restrict,
  project_id uuid not null references lab.projects (id) on delete restrict,
  format text not null check (format in ('png', 'jpg', 'pdf', 'svg')),
  status text not null default 'queued'
    check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 120),
  attempts integer not null default 0 check (attempts between 0 and 5),
  error_code text check (error_code is null or char_length(error_code) <= 64),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_account_id, idempotency_key),
  constraint lab_export_jobs_project_owner_fk foreign key (project_id, owner_account_id)
    references lab.projects (id, owner_account_id) on delete restrict
);

create index lab_export_jobs_status_idx on lab.export_jobs (status, created_at);

alter table lab.projects enable row level security;
alter table lab.projects force row level security;
alter table lab.templates enable row level security;
alter table lab.templates force row level security;
alter table lab.brand_kits enable row level security;
alter table lab.brand_kits force row level security;
alter table lab.assets enable row level security;
alter table lab.assets force row level security;
alter table lab.export_jobs enable row level security;
alter table lab.export_jobs force row level security;

create policy lab_projects_select on lab.projects
  for select to hivorr_api
  using (owner_account_id = platform.current_account_id());
create policy lab_projects_insert on lab.projects
  for insert to hivorr_api
  with check (owner_account_id = platform.current_account_id() and created_by_user_id = platform.current_user_id());
create policy lab_projects_update on lab.projects
  for update to hivorr_api
  using (owner_account_id = platform.current_account_id())
  with check (owner_account_id = platform.current_account_id());

create policy lab_templates_owner_all on lab.templates
  for all to postgres, hivorr_migrator
  using (true)
  with check (true);
create policy lab_templates_select on lab.templates
  for select to hivorr_api
  using (owner_account_id is null or owner_account_id = platform.current_account_id());
create policy lab_templates_insert on lab.templates
  for insert to hivorr_api
  with check (owner_account_id = platform.current_account_id());
create policy lab_templates_update on lab.templates
  for update to hivorr_api
  using (owner_account_id = platform.current_account_id())
  with check (owner_account_id = platform.current_account_id());

create policy lab_brand_kits_select on lab.brand_kits
  for select to hivorr_api
  using (owner_account_id = platform.current_account_id());
create policy lab_brand_kits_insert on lab.brand_kits
  for insert to hivorr_api
  with check (owner_account_id = platform.current_account_id());
create policy lab_brand_kits_update on lab.brand_kits
  for update to hivorr_api
  using (owner_account_id = platform.current_account_id())
  with check (owner_account_id = platform.current_account_id());

create policy lab_assets_select on lab.assets
  for select to hivorr_api
  using (owner_account_id = platform.current_account_id());
create policy lab_assets_insert on lab.assets
  for insert to hivorr_api
  with check (owner_account_id = platform.current_account_id());
create policy lab_assets_update on lab.assets
  for update to hivorr_api
  using (owner_account_id = platform.current_account_id())
  with check (owner_account_id = platform.current_account_id());

create policy lab_export_jobs_select on lab.export_jobs
  for select to hivorr_api
  using (owner_account_id = platform.current_account_id());
create policy lab_export_jobs_insert on lab.export_jobs
  for insert to hivorr_api
  with check (owner_account_id = platform.current_account_id());
create policy lab_export_jobs_update on lab.export_jobs
  for update to hivorr_api
  using (owner_account_id = platform.current_account_id())
  with check (owner_account_id = platform.current_account_id());
create policy lab_export_jobs_worker_select on lab.export_jobs
  for select to hivorr_worker
  using (true);
create policy lab_export_jobs_worker_update on lab.export_jobs
  for update to hivorr_worker
  using (true)
  with check (true);

-- Ownership/transition/approval guards (defence in depth alongside RLS).
create function lab.guard_project_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  template_owner uuid;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'lab_project_initial_status_invalid';
    end if;
  elsif new.status <> old.status then
    if not (
      (old.status = 'draft' and new.status in ('approved', 'archived'))
      or (old.status = 'approved' and new.status in ('published', 'archived'))
      or (old.status = 'published' and new.status = 'archived')
    ) then
      raise exception 'lab_project_invalid_transition';
    end if;
  end if;
  if new.template_id is not null then
    select t.owner_account_id into template_owner from lab.templates t where t.id = new.template_id;
    if template_owner is not null and template_owner <> new.owner_account_id then
      raise exception 'lab_project_template_cross_account';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function lab.guard_project_changes() from public;

create trigger lab_projects_guard
  before insert or update on lab.projects
  for each row execute function lab.guard_project_changes();

create function lab.guard_asset_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'pending' then
      raise exception 'lab_asset_initial_status_invalid';
    end if;
  end if;
  if tg_op = 'UPDATE' then
    if old.status <> new.status and not (
      (old.status = 'pending' and new.status in ('approved', 'archived'))
      or (old.status = 'approved' and new.status in ('published', 'archived'))
      or (old.status = 'published' and new.status = 'archived')
    ) then
      raise exception 'lab_asset_invalid_transition';
    end if;
    if old.approved_by_user_id is not null and (
      new.storage_key <> old.storage_key
      or new.sha256 is distinct from old.sha256
      or new.format <> old.format
      or new.project_id <> old.project_id
      or new.kind <> old.kind
      or new.version_number <> old.version_number
    ) then
      raise exception 'lab_asset_approved_immutable';
    end if;
    if old.approved_by_user_id is not null and (
      new.approved_by_user_id is distinct from old.approved_by_user_id
      or new.approved_at is distinct from old.approved_at
    ) then
      raise exception 'lab_asset_approval_provenance_immutable';
    end if;
  end if;
  if new.status in ('approved', 'published') then
    if new.approved_by_user_id is null
       or new.approved_at is null
       or new.approved_by_user_id is distinct from platform.current_user_id() then
      raise exception 'lab_asset_approval_actor_required';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function lab.guard_asset_changes() from public;

create trigger lab_assets_guard
  before insert or update on lab.assets
  for each row execute function lab.guard_asset_changes();

grant usage on schema lab to hivorr_api, hivorr_worker;
grant select, insert, update on lab.projects to hivorr_api;
grant select, insert, update on lab.templates to hivorr_api;
grant select, insert, update on lab.brand_kits to hivorr_api;
grant select, insert, update on lab.assets to hivorr_api;
grant select, insert, update on lab.export_jobs to hivorr_api;
grant select on lab.export_jobs to hivorr_worker;
grant update (status, attempts, error_code, updated_at) on lab.export_jobs to hivorr_worker;
