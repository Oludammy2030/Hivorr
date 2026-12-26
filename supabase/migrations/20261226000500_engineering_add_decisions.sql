-- Engineering Update Management Phase 2: decision and risk-acceptance workflow.
--
-- destructive-approved: this migration does not truncate anything; it adds a
-- trigger that makes TRUNCATE on engineering.decisions fail so governance
-- decision and evidence records cannot be erased by a statement-level path.
--
-- Extends the existing typed approval engine (admin.approval_requests /
-- approval_steps / approval_decisions) with two engineering action types.
-- A requester holds admin.engineering.request; a different approver must hold
-- admin.approval.decide and admin.engineering.decide. Evidence is captured
-- server-side at request time and bounded; decisions never install, deploy or
-- approve a release.

set local lock_timeout = '5s';

insert into admin.permissions (key, namespace, description, sensitivity) values
  ('admin.engineering.request', 'admin.engineering',
   'Request engineering update or risk-acceptance decisions', 'standard'),
  ('admin.engineering.decide', 'admin.engineering',
   'Approve or reject engineering update or risk-acceptance decisions', 'critical')
on conflict (key) do nothing;

insert into admin.role_permissions (role_id, permission_key)
select r.id, p.key
  from admin.roles r
  join admin.permissions p
    on p.key in ('admin.engineering.request', 'admin.engineering.decide')
 where r.key in ('founder', 'governance_admin')
on conflict do nothing;

create table engineering.decisions (
  id uuid primary key default platform.uuidv7(),
  approval_request_id uuid not null unique
    references admin.approval_requests (id) on delete restrict,
  approval_reference text not null unique
    check (length(btrim(approval_reference)) between 5 and 40),
  action_type text not null
    check (action_type in ('engineering.update_decision', 'engineering.risk_acceptance')),
  component_id uuid not null references engineering.components (id) on delete restrict,
  installed_version text not null
    check (length(btrim(installed_version)) between 1 and 200),
  target_version text
    check (target_version is null or length(btrim(target_version)) between 1 and 200),
  advisory_id uuid references engineering.advisories (id) on delete restrict,
  rationale text not null check (length(btrim(rationale)) between 5 and 2000),
  evidence jsonb not null default '{}'::jsonb
    check (jsonb_typeof(evidence) = 'object' and octet_length(evidence::text) <= 65536),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  requested_by uuid not null references identity.users (id) on delete restrict,
  requested_at timestamptz not null default now(),
  requester_name text,
  requester_email text,
  decided_by uuid references identity.users (id) on delete restrict,
  decided_at timestamptz,
  decider_name text,
  decision_reason text
    check (decision_reason is null or length(btrim(decision_reason)) between 5 and 2000),
  constraint decisions_status_shape_check check (
    (status = 'pending' and decided_by is null and decided_at is null
      and decision_reason is null and decider_name is null)
    or (status in ('approved', 'rejected') and decided_by is not null
        and decided_at is not null and decision_reason is not null)
  ),
  constraint decisions_action_target_check check (
    (action_type = 'engineering.update_decision'
      and target_version is not null and advisory_id is null)
    or (action_type = 'engineering.risk_acceptance'
        and advisory_id is not null and target_version is null)
  )
);

comment on table engineering.decisions is
  'Engineering update decision and risk-acceptance records bound to admin approval requests; governance records only, never installation or deployment authority.';

create index engineering_decisions_component_idx
  on engineering.decisions (component_id, requested_at desc);
create index engineering_decisions_status_idx
  on engineering.decisions (status, requested_at desc);
create unique index engineering_decisions_pending_unique_idx
  on engineering.decisions (
    action_type, component_id, installed_version,
    coalesce(advisory_id, '00000000-0000-0000-0000-000000000000'::uuid)
  )
  where status = 'pending';

alter table engineering.decisions enable row level security;
alter table engineering.decisions force row level security;

create policy decisions_select_api on engineering.decisions
  for select to hivorr_api
  using (admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.engineering.read'));

grant select on engineering.decisions to hivorr_api;

-- Definer/migration-owner policies under forced RLS for all engineering tables
-- reached by the security-definer functions. Never granted to API/worker/readonly.
create policy components_definer_all on engineering.components
  for all to hivorr_migrator, postgres using (true) with check (true);
create policy sbom_imports_definer_all on engineering.sbom_imports
  for all to hivorr_migrator, postgres using (true) with check (true);
create policy installations_definer_all on engineering.installations
  for all to hivorr_migrator, postgres using (true) with check (true);
create policy advisories_definer_all on engineering.advisories
  for all to hivorr_migrator, postgres using (true) with check (true);
create policy component_advisories_definer_all on engineering.component_advisories
  for all to hivorr_migrator, postgres using (true) with check (true);
create policy releases_definer_all on engineering.releases
  for all to hivorr_migrator, postgres using (true) with check (true);
create policy source_states_definer_all on engineering.source_states
  for all to hivorr_migrator, postgres using (true) with check (true);
create policy source_sync_runs_definer_all on engineering.source_sync_runs
  for all to hivorr_migrator, postgres using (true) with check (true);
create policy job_leases_definer_all on engineering.job_leases
  for all to hivorr_migrator, postgres using (true) with check (true);
create policy decisions_definer_all on engineering.decisions
  for all to hivorr_migrator, postgres using (true) with check (true);

create function engineering.guard_decisions()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'engineering_decision_immutable' using errcode = '42501';
  end if;

  if old.id is distinct from new.id
     or old.approval_request_id is distinct from new.approval_request_id
     or old.approval_reference is distinct from new.approval_reference
     or old.action_type is distinct from new.action_type
     or old.component_id is distinct from new.component_id
     or old.installed_version is distinct from new.installed_version
     or old.target_version is distinct from new.target_version
     or old.advisory_id is distinct from new.advisory_id
     or old.rationale is distinct from new.rationale
     or old.evidence is distinct from new.evidence
     or old.requested_by is distinct from new.requested_by
     or old.requested_at is distinct from new.requested_at
     or old.requester_name is distinct from new.requester_name
     or old.requester_email is distinct from new.requester_email then
    raise exception 'engineering_decision_immutable' using errcode = '22023';
  end if;

  if old.status <> 'pending' then
    raise exception 'engineering_decision_already_decided' using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function engineering.guard_decisions() from public;

create trigger engineering_decisions_guard
  before update or delete on engineering.decisions
  for each row execute function engineering.guard_decisions();

create function engineering.reject_decision_truncate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'engineering.decisions is append-only and cannot be truncated'
    using errcode = 'P0001';
end;
$$;

revoke all on function engineering.reject_decision_truncate() from public;

create trigger engineering_decisions_no_truncate
  before truncate on engineering.decisions
  for each statement execute function engineering.reject_decision_truncate();

create function engineering.get_decision(
  p_actor_user_id uuid,
  p_approval_request_id uuid
)
returns table (
  id uuid,
  approval_request_id uuid,
  reference text,
  action_type text,
  component_id uuid,
  component_name text,
  component_key text,
  installed_version text,
  target_version text,
  advisory_id uuid,
  advisory_code text,
  status text,
  rationale text,
  requester_user_id uuid,
  requester_name text,
  requester_email text,
  requested_at timestamptz,
  decided_at timestamptz,
  decider_name text,
  decision_reason text,
  evidence jsonb
)
language plpgsql
security definer
stable
set search_path = ''
as $$
begin
  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.engineering.read') then
    raise exception 'engineering_decision_read_forbidden' using errcode = '42501';
  end if;

  return query
    select d.id, d.approval_request_id, d.approval_reference, d.action_type,
           d.component_id, c.name, c.component_key, d.installed_version,
           d.target_version, d.advisory_id, a.advisory_id, d.status,
           d.rationale, d.requested_by, d.requester_name,
           d.requester_email, d.requested_at, d.decided_at,
           d.decider_name, d.decision_reason, d.evidence
      from engineering.decisions d
      join engineering.components c on c.id = d.component_id
      left join engineering.advisories a on a.id = d.advisory_id
     where d.approval_request_id = p_approval_request_id;
end;
$$;

comment on function engineering.get_decision(uuid, uuid) is
  'Returns one engineering decision/evidence row to a platform engineering reader; no mutation.';

revoke all on function engineering.get_decision(uuid, uuid) from public;
grant execute on function engineering.get_decision(uuid, uuid) to hivorr_api;

create function engineering.list_decisions(
  p_actor_user_id uuid
)
returns table (
  id uuid,
  approval_request_id uuid,
  reference text,
  action_type text,
  component_id uuid,
  component_name text,
  component_key text,
  installed_version text,
  target_version text,
  advisory_id uuid,
  advisory_code text,
  status text,
  rationale text,
  requester_user_id uuid,
  requester_name text,
  requester_email text,
  requested_at timestamptz,
  decided_at timestamptz,
  decider_name text,
  decision_reason text,
  evidence jsonb
)
language plpgsql
security definer
stable
set search_path = ''
as $$
begin
  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.engineering.read') then
    raise exception 'engineering_decision_read_forbidden' using errcode = '42501';
  end if;

  return query
    select d.id, d.approval_request_id, d.approval_reference, d.action_type,
           d.component_id, c.name, c.component_key, d.installed_version,
           d.target_version, d.advisory_id, a.advisory_id, d.status,
           d.rationale, d.requested_by, d.requester_name,
           d.requester_email, d.requested_at, d.decided_at,
           d.decider_name, d.decision_reason, d.evidence
      from engineering.decisions d
      join engineering.components c on c.id = d.component_id
      left join engineering.advisories a on a.id = d.advisory_id
     order by (d.status = 'pending') desc, d.requested_at desc, d.id
     limit 200;
end;
$$;

comment on function engineering.list_decisions(uuid) is
  'Returns up to 200 bounded engineering decision/evidence rows, pending first.';

revoke all on function engineering.list_decisions(uuid) from public;
grant execute on function engineering.list_decisions(uuid) to hivorr_api;

create function admin.create_engineering_approval_request(
  p_actor_user_id uuid,
  p_action_type text,
  p_component_id uuid,
  p_rationale text
)
returns table (
  approval_request_id uuid,
  reference text,
  requester_name text,
  requester_email text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request_id uuid := platform.uuidv7();
  v_reference text := 'APR-' || upper(substr(replace(v_request_id::text, '-', ''), 24, 9));
  v_requester_name text;
  v_requester_email text;
begin
  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.engineering.request') then
    raise exception 'engineering_decision_request_forbidden' using errcode = '42501';
  end if;

  if p_action_type is null
     or p_action_type not in ('engineering.update_decision', 'engineering.risk_acceptance') then
    raise exception 'engineering_decision_action_unsupported' using errcode = '22023';
  end if;

  if p_rationale is null or length(btrim(p_rationale)) not between 5 and 2000 then
    raise exception 'engineering_decision_rationale_required' using errcode = '22023';
  end if;

  if not exists (select 1 from engineering.components c where c.id = p_component_id) then
    raise exception 'engineering_decision_component_not_found' using errcode = 'P0002';
  end if;

  select u.display_name, u.email
    into v_requester_name, v_requester_email
    from identity.users u
   where u.id = p_actor_user_id;

  insert into admin.approval_requests
    (id, reference, action_type, target_type, target_id, risk_level,
     requester_user_id, reason)
  values
    (v_request_id, v_reference, p_action_type, 'engineering_component',
     p_component_id::text, 'high', p_actor_user_id, btrim(p_rationale));

  insert into admin.approval_steps
    (request_id, stage, required_permission, status)
  values
    (v_request_id, 1, 'admin.engineering.decide', 'pending');

  return query select v_request_id, v_reference, v_requester_name, v_requester_email;
end;
$$;

comment on function admin.create_engineering_approval_request(uuid, text, uuid, text) is
  'Creates the admin approval request and step for an engineering decision; the engineering module owns the decision record and evidence.';

revoke all on function admin.create_engineering_approval_request(uuid, text, uuid, text)
  from public, hivorr_api;

create function engineering.request_decision(
  p_actor_user_id uuid,
  p_action_type text,
  p_component_id uuid,
  p_installed_version text,
  p_target_version text,
  p_advisory_code text,
  p_rationale text
)
returns table (
  id uuid,
  approval_request_id uuid,
  reference text,
  action_type text,
  component_id uuid,
  component_name text,
  component_key text,
  installed_version text,
  target_version text,
  advisory_id uuid,
  advisory_code text,
  status text,
  rationale text,
  requester_user_id uuid,
  requester_name text,
  requester_email text,
  requested_at timestamptz,
  decided_at timestamptz,
  decider_name text,
  decision_reason text,
  evidence jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_decision_id uuid := platform.uuidv7();
  v_request_id uuid;
  v_reference text;
  v_requester_name text;
  v_requester_email text;
  v_component engineering.components%rowtype;
  v_installed text := btrim(coalesce(p_installed_version, ''));
  v_target text := nullif(btrim(coalesce(p_target_version, '')), '');
  v_advisory_code text := nullif(btrim(coalesce(p_advisory_code, '')), '');
  v_advisory_id uuid;
  v_advisory_withdrawn_at timestamptz;
  v_advisory_match_status text;
  v_evidence jsonb;
begin
  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.engineering.request') then
    raise exception 'engineering_decision_request_forbidden' using errcode = '42501';
  end if;

  if p_action_type is null
     or p_action_type not in ('engineering.update_decision', 'engineering.risk_acceptance') then
    raise exception 'engineering_decision_action_unsupported' using errcode = '22023';
  end if;

  if p_rationale is null or length(btrim(p_rationale)) not between 5 and 2000 then
    raise exception 'engineering_decision_rationale_required' using errcode = '22023';
  end if;

  select * into v_component from engineering.components c where c.id = p_component_id;
  if v_component.id is null then
    raise exception 'engineering_decision_component_not_found' using errcode = 'P0002';
  end if;

  if length(v_installed) not between 1 and 200 then
    raise exception 'engineering_decision_version_invalid' using errcode = '22023';
  end if;

  if not exists (
    select 1 from engineering.installations i
     where i.component_id = p_component_id
       and i.version = v_installed
       and i.is_current
  ) then
    raise exception 'engineering_decision_version_not_current' using errcode = '22023';
  end if;

  if p_action_type = 'engineering.update_decision' then
    if v_target is null or length(v_target) not between 1 and 200 then
      raise exception 'engineering_decision_target_version_required' using errcode = '22023';
    end if;
  elsif v_target is not null then
    raise exception 'engineering_decision_target_not_allowed' using errcode = '22023';
  end if;

  if p_action_type = 'engineering.update_decision' then
    if v_advisory_code is not null then
      raise exception 'engineering_decision_advisory_not_allowed' using errcode = '22023';
    end if;
  elsif v_advisory_code is null then
    raise exception 'engineering_decision_advisory_required' using errcode = '22023';
  else
    select a.id, a.withdrawn_at
      into v_advisory_id, v_advisory_withdrawn_at
      from engineering.advisories a
     where a.advisory_id = v_advisory_code
     order by a.id
     limit 1;
    if v_advisory_id is null then
      raise exception 'engineering_decision_advisory_not_found' using errcode = 'P0002';
    end if;

    if v_advisory_withdrawn_at is not null then
      raise exception 'engineering_decision_advisory_withdrawn' using errcode = '22023';
    end if;

    select ca.match_status
      into v_advisory_match_status
      from engineering.component_advisories ca
     where ca.component_id = p_component_id
       and ca.advisory_id = v_advisory_id
       and ca.installed_version = v_installed;
    if v_advisory_match_status is null then
      raise exception 'engineering_decision_advisory_not_linked' using errcode = '22023';
    end if;
    if v_advisory_match_status = 'withdrawn' then
      raise exception 'engineering_decision_advisory_withdrawn' using errcode = '22023';
    end if;
    if v_advisory_match_status <> 'affected' then
      raise exception 'engineering_decision_advisory_match_unknown' using errcode = '22023';
    end if;
  end if;

  if exists (
    select 1 from engineering.decisions d
     where d.action_type = p_action_type
       and d.component_id = p_component_id
       and d.installed_version = v_installed
       and coalesce(d.advisory_id, '00000000-0000-0000-0000-000000000000'::uuid)
           = coalesce(v_advisory_id, '00000000-0000-0000-0000-000000000000'::uuid)
       and d.status = 'pending'
  ) then
    raise exception 'engineering_decision_pending' using errcode = '23505';
  end if;

  v_evidence := jsonb_build_object(
    'component', jsonb_build_object(
      'id', v_component.id,
      'key', v_component.component_key,
      'name', v_component.name,
      'category', v_component.category,
      'criticality', v_component.criticality,
      'lifecycleStatus', v_component.lifecycle_status
    ),
    'installed', jsonb_build_object(
      'version', v_installed,
      'environments', coalesce(
        (select jsonb_agg(distinct i.environment order by i.environment)
           from engineering.installations i
          where i.component_id = v_component.id
            and i.version = v_installed
            and i.is_current),
        '[]'::jsonb
      )
    ),
    'latestRelease', coalesce(
      (select jsonb_build_object(
                'version', r.version,
                'channel', r.channel,
                'releaseUrl', r.release_url,
                'fetchedAt', r.fetched_at
              )
         from engineering.releases r
        where r.component_id = v_component.id
          and r.is_latest
        limit 1),
      'null'::jsonb
    ),
    'advisory', coalesce(
      (select jsonb_build_object(
                'id', a.advisory_id,
                'severity', a.severity,
                'summary', left(a.summary, 500),
                'withdrawnAt', a.withdrawn_at,
                'fixedVersion', ca.fixed_version
              )
         from engineering.advisories a
         left join engineering.component_advisories ca
           on ca.advisory_id = a.id
          and ca.component_id = v_component.id
          and ca.installed_version = v_installed
        where a.id = v_advisory_id
        limit 1),
      'null'::jsonb
    ),
    'capturedAt', now()
  );

  select r.approval_request_id, r.reference, r.requester_name, r.requester_email
    into v_request_id, v_reference, v_requester_name, v_requester_email
    from admin.create_engineering_approval_request(
      p_actor_user_id,
      p_action_type,
      p_component_id,
      p_rationale
    ) r;

  insert into engineering.decisions
    (id, approval_request_id, approval_reference, action_type, component_id,
     installed_version, target_version, advisory_id, rationale, evidence,
     requested_by, requester_name, requester_email)
  values
    (v_decision_id, v_request_id, v_reference, p_action_type, p_component_id,
     v_installed, v_target, v_advisory_id, btrim(p_rationale), v_evidence,
     p_actor_user_id, v_requester_name, v_requester_email);

  return query
    select d.id, d.approval_request_id, d.approval_reference, d.action_type,
           d.component_id, c.name, c.component_key, d.installed_version,
           d.target_version, d.advisory_id, a.advisory_id, d.status,
           d.rationale, d.requested_by, d.requester_name,
           d.requester_email, d.requested_at, d.decided_at,
           d.decider_name, d.decision_reason, d.evidence
      from engineering.decisions d
      join engineering.components c on c.id = d.component_id
      left join engineering.advisories a on a.id = d.advisory_id
     where d.id = v_decision_id;
end;
$$;

comment on function engineering.request_decision(uuid, text, uuid, text, text, text, text) is
  'Creates an engineering decision request and its admin approval request/step with a server-captured bounded evidence snapshot; governance record only.';

revoke all on function engineering.request_decision(uuid, text, uuid, text, text, text, text) from public;
grant execute on function engineering.request_decision(uuid, text, uuid, text, text, text, text)
  to hivorr_api;

create function engineering.decide_decision(
  p_actor_user_id uuid,
  p_approval_request_id uuid,
  p_decision text,
  p_reason text
)
returns table (
  id uuid,
  approval_request_id uuid,
  reference text,
  action_type text,
  component_id uuid,
  component_name text,
  component_key text,
  installed_version text,
  target_version text,
  advisory_id uuid,
  advisory_code text,
  status text,
  rationale text,
  requester_user_id uuid,
  requester_name text,
  requester_email text,
  requested_at timestamptz,
  decided_at timestamptz,
  decider_name text,
  decision_reason text,
  evidence jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_action_type text;
begin
  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.approval.decide') then
    raise exception 'approval_decide_forbidden' using errcode = '42501';
  end if;

  select ar.action_type into v_action_type
    from admin.approval_requests ar
   where ar.id = p_approval_request_id;

  if v_action_type is null then
    raise exception 'approval_not_found' using errcode = 'P0002';
  end if;

  if v_action_type not in ('engineering.update_decision', 'engineering.risk_acceptance') then
    raise exception 'engineering_decision_action_unsupported' using errcode = '22023';
  end if;

  perform 1
    from admin.decide_approval(
      p_actor_user_id,
      p_approval_request_id,
      p_decision,
      p_reason
    );

  return query
    select d.id, d.approval_request_id, d.approval_reference, d.action_type,
           d.component_id, c.name, c.component_key, d.installed_version,
           d.target_version, d.advisory_id, a.advisory_id, d.status,
           d.rationale, d.requested_by, d.requester_name,
           d.requester_email, d.requested_at, d.decided_at,
           d.decider_name, d.decision_reason, d.evidence
      from engineering.decisions d
      join engineering.components c on c.id = d.component_id
      left join engineering.advisories a on a.id = d.advisory_id
     where d.approval_request_id = p_approval_request_id;
end;
$$;

comment on function engineering.decide_decision(uuid, uuid, text, text) is
  'Delegates to the existing admin approval engine and returns the updated engineering decision without requiring engineering read authority; requires approval and engineering decision permissions.';

revoke all on function engineering.decide_decision(uuid, uuid, text, text) from public;
grant execute on function engineering.decide_decision(uuid, uuid, text, text) to hivorr_api;

-- Latest approval decision implementation extended with engineering branches.
create or replace function admin.decide_approval(
  p_actor_user_id uuid,
  p_request_id uuid,
  p_decision text,
  p_reason text
)
returns table (
  id uuid,
  reference text,
  action_type text,
  target_type text,
  target_id text,
  status text,
  reason text,
  requester_user_id uuid,
  requester_name text,
  requester_email text,
  created_at timestamptz,
  decided_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request admin.approval_requests%rowtype;
  v_action_type text;
  v_step_id uuid;
  v_outcome text;
  v_lane_case_id uuid;
  v_override_account uuid;
  v_override_lane text;
  v_from_state text;
  v_override_submission uuid;
begin
  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.approval.decide') then
    raise exception 'approval_decide_forbidden' using errcode = '42501';
  end if;

  select ar.action_type into v_action_type
    from admin.approval_requests ar
   where ar.id = p_request_id;

  if v_action_type in ('engineering.update_decision', 'engineering.risk_acceptance')
     and not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.engineering.decide') then
    raise exception 'approval_action_permission_required' using errcode = '42501';
  end if;

  if p_decision is null or p_decision not in ('approve', 'reject') then
    raise exception 'approval_decision_invalid' using errcode = '22023';
  end if;

  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'approval_reason_required' using errcode = '22023';
  end if;

  select * into v_request
    from admin.approval_requests ar
   where ar.id = p_request_id
   for update;

  if v_request.id is null then
    raise exception 'approval_not_found' using errcode = 'P0002';
  end if;

  if v_request.status <> 'pending' then
    raise exception 'approval_already_decided' using errcode = '23514';
  end if;

  if v_request.requester_user_id = p_actor_user_id then
    raise exception 'approval_self_decision_forbidden' using errcode = '42501';
  end if;

  select s.id into v_step_id
    from admin.approval_steps s
   where s.request_id = p_request_id
     and s.status = 'pending'
   order by s.stage
   limit 1;

  if v_step_id is null then
    raise exception 'approval_step_missing' using errcode = 'P0002';
  end if;

  insert into admin.approval_decisions
    (request_id, step_id, decision, decided_by, reason)
  values
    (p_request_id, v_step_id, p_decision, p_actor_user_id, btrim(p_reason));

  if p_decision = 'reject' then
    update admin.approval_steps s
       set status = 'rejected', decided_by = p_actor_user_id,
           decided_at = now(), reason = btrim(p_reason)
     where s.id = v_step_id;
    update admin.approval_requests ar
       set status = 'rejected', decided_at = now(), updated_at = now()
     where ar.id = p_request_id;

    if v_request.action_type = 'case.decision' then
      insert into admin.case_events (case_id, event_type, actor_user_id, summary)
      values (v_request.target_id::uuid, 'decision_rejected', p_actor_user_id,
              'Decision rejected: ' || btrim(p_reason));
    elsif v_request.action_type in ('engineering.update_decision', 'engineering.risk_acceptance') then
      if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.engineering.decide') then
        raise exception 'approval_action_permission_required' using errcode = '42501';
      end if;

      update engineering.decisions d
         set status = 'rejected',
             decided_by = p_actor_user_id,
             decided_at = now(),
             decider_name = (select u.display_name from identity.users u where u.id = p_actor_user_id),
             decision_reason = btrim(p_reason)
       where d.approval_request_id = p_request_id
         and d.status = 'pending';
      if not found then
        raise exception 'engineering_decision_missing' using errcode = 'P0002';
      end if;
    end if;
  else
    if v_request.action_type = 'account.closure' then
      if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.user.manage') then
        raise exception 'approval_action_permission_required' using errcode = '42501';
      end if;
      perform 1
        from admin.govern_user(
          p_actor_user_id,
          v_request.target_id::uuid,
          'close',
          v_request.reason
        ) g;
    elsif v_request.action_type = 'case.decision' then
      if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.case.approve') then
        raise exception 'approval_action_permission_required' using errcode = '42501';
      end if;

      v_outcome := v_request.payload->>'outcome';

      update admin.cases c
         set status = 'DECIDED',
             outcome = v_outcome,
             closure_reason = btrim(p_reason),
             updated_at = now()
       where c.id = v_request.target_id::uuid;

      insert into admin.case_events (case_id, event_type, actor_user_id, summary)
      values (v_request.target_id::uuid, 'decision_recorded', p_actor_user_id,
              'Decision recorded: ' || coalesce(v_outcome, '—'));
    elsif v_request.action_type = 'verification_override' then
      if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.verification.review') then
        raise exception 'approval_action_permission_required' using errcode = '42501';
      end if;

      if v_request.requested_state is null then
        raise exception 'approval_override_state_missing' using errcode = '22023';
      end if;

      select s.case_id
        into v_lane_case_id
        from admin.cases c
        join profile.verification_submissions s on s.id = c.subject_id::uuid
       where c.id = v_request.target_id::uuid
         and c.subject_type = 'verification_submission';

      if v_lane_case_id is null then
        raise exception 'verification_case_not_found' using errcode = 'P0002';
      end if;

      select c2.account_id, c2.lane, c2.state
        into v_override_account, v_override_lane, v_from_state
        from profile.verification_cases c2
       where c2.id = v_lane_case_id
       for update;

      select s.id into v_override_submission
        from profile.verification_submissions s
       where s.account_id = v_override_account
         and s.lane = v_override_lane
       order by s.created_at desc
       limit 1;

      perform set_config('app.verification_override', 'on', true);
      update profile.verification_cases c
         set state = v_request.requested_state,
             state_changed_at = now(),
             updated_at = now()
       where c.id = v_lane_case_id;

      if v_override_submission is not null then
        update profile.verification_submissions s
           set state = v_request.requested_state,
               decided_at = now(),
               updated_at = now()
         where s.id = v_override_submission;
      end if;
      perform set_config('app.verification_override', 'off', true);

      insert into profile.verification_decisions
        (case_id, admin_case_id, submission_id, account_id, lane, decision,
         reason_code, reason, decided_by, decided_at, from_state, to_state,
         evidence_ids, requested_by)
      values
        (v_lane_case_id, v_request.target_id::uuid, v_override_submission,
         v_override_account, v_override_lane, v_request.requested_state,
         'verification_override', btrim(p_reason),
         p_actor_user_id, now(), v_from_state, v_request.requested_state,
         coalesce(
           (select array_agg(e.id order by e.uploaded_at)
              from profile.verification_evidence e
             where e.submission_id = v_override_submission),
           '{}'::uuid[]
         ),
         v_request.requester_user_id);
    elsif v_request.action_type in ('engineering.update_decision', 'engineering.risk_acceptance') then
      if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.engineering.decide') then
        raise exception 'approval_action_permission_required' using errcode = '42501';
      end if;

      update engineering.decisions d
         set status = 'approved',
             decided_by = p_actor_user_id,
             decided_at = now(),
             decider_name = (select u.display_name from identity.users u where u.id = p_actor_user_id),
             decision_reason = btrim(p_reason)
       where d.approval_request_id = p_request_id
         and d.status = 'pending';
      if not found then
        raise exception 'engineering_decision_missing' using errcode = 'P0002';
      end if;
    else
      raise exception 'approval_action_unsupported' using errcode = '22023';
    end if;

    update admin.approval_steps s
       set status = 'approved', decided_by = p_actor_user_id,
           decided_at = now(), reason = btrim(p_reason)
     where s.id = v_step_id;
    update admin.approval_requests ar
       set status = 'approved', decided_at = now(), updated_at = now()
     where ar.id = p_request_id;
  end if;

  return query
    select ar.id, ar.reference, ar.action_type, ar.target_type, ar.target_id,
           ar.status, ar.reason, ar.requester_user_id, u.display_name, u.email,
           ar.created_at, ar.decided_at
      from admin.approval_requests ar
      join identity.users u on u.id = ar.requester_user_id
     where ar.id = p_request_id;
end;
$$;

revoke all on function admin.decide_approval(uuid, uuid, text, text) from public;
grant execute on function admin.decide_approval(uuid, uuid, text, text) to hivorr_api;
