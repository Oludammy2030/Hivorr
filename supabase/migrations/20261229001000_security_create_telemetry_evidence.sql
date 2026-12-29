-- HSI-002 Phase 2: security telemetry and evidence infrastructure.
--
-- Founder-approved defaults (29 December 2026): new `security` module/schema;
-- internal deterministic signals only (no Cloudflare/provider ingestion); no
-- retention deletion and no numeric retention periods ([OPEN], legal-hold
-- fields only); append-only tamper-evidence baseline with SHA-256 evidence
-- digests and append-only access auditing (no hash chain/signed manifest yet).
--
-- No public ingestion endpoint, no AI/provider/agent orchestration, no
-- blocking/containment action, no UI and no notification path is added here.
--
-- destructive-approved: adds guard triggers that reject TRUNCATE on append-only
-- security tables; this migration truncates no data.

set local lock_timeout = '5s';

create schema if not exists security;
comment on schema security is
  'Hivorr Security Intelligence (HSI) telemetry and evidence records: bounded events, private evidence metadata and append-only access audit';
revoke all on schema security from public;
grant usage on schema security to hivorr_api, hivorr_worker;

create table security.events (
  id uuid primary key default platform.uuidv7(),
  event_source text not null
    check (event_source in ('api', 'worker', 'security_service', 'admin_audit', 'identity_auth')),
  event_type text not null
    check (
      length(event_type) between 3 and 120
      and event_type ~ '^[a-z][a-z0-9_]{0,39}\.[a-z][a-z0-9_]{0,79}$'
    ),
  category text not null
    check (category in (
      'authentication', 'authorization', 'api_abuse', 'malware',
      'data_access', 'configuration', 'infrastructure', 'other'
    )),
  severity text not null
    check (severity in ('critical', 'high', 'medium', 'low', 'informational', 'unknown')),
  classification text not null default 'internal'
    check (classification in ('internal', 'sensitive', 'restricted')),
  request_method text
    check (
      request_method is null
      or request_method in ('GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS', 'OTHER')
    ),
  request_resource text
    check (
      request_resource is null
      or (
        length(request_resource) between 1 and 500
        and position('?' in request_resource) = 0
        and position('#' in request_resource) = 0
        and position(chr(10) in request_resource) = 0
        and position(chr(13) in request_resource) = 0
      )
    ),
  auth_result text
    check (
      auth_result is null
      or auth_result in ('authenticated', 'unauthenticated', 'denied', 'failed', 'not_applicable')
    ),
  rule_source text
    check (rule_source is null or length(btrim(rule_source)) between 1 and 120),
  defensive_action text not null default 'none'
    check (defensive_action in ('none', 'observed')),
  defensive_result text
    check (
      defensive_result is null
      or defensive_result in ('not_applicable', 'success', 'failure', 'unknown')
    ),
  network_identifier_hash text
    check (network_identifier_hash is null or network_identifier_hash ~ '^[0-9a-f]{64}$'),
  country_code text
    check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  actor_user_id uuid,
  correlation_id text
    check (correlation_id is null or length(btrim(correlation_id)) between 1 and 120),
  evidence_ref text
    check (evidence_ref is null or length(btrim(evidence_ref)) between 1 and 200),
  occurred_at timestamptz not null,
  captured_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
    check (
      jsonb_typeof(metadata) = 'object'
      and octet_length(metadata::text) <= 16384
      and lower(metadata::text) !~ '"[a-z0-9_-]*(password|passwd|secret|token|api_?key|apikey|authorization|cookie|private_?key|credential|card_?number|cvv)[a-z0-9_-]*"[[:space:]]*:'
    ),
  dedupe_fingerprint text not null unique
    check (dedupe_fingerprint ~ '^[0-9a-f]{64}$')
);

comment on table security.events is
  'Append-only bounded security event observations from the approved internal source catalogue. Raw credentials, secrets and unminimised PII are forbidden; network identifiers are stored only as SHA-256 hashes.';

create index security_events_recent_idx
  on security.events (occurred_at desc, id desc);
create index security_events_source_idx
  on security.events (event_source, occurred_at desc);
create index security_events_correlation_idx
  on security.events (correlation_id)
  where correlation_id is not null;
create index security_events_category_severity_idx
  on security.events (category, severity, occurred_at desc);

create table security.evidence (
  id uuid primary key default platform.uuidv7(),
  storage_key text not null unique
    check (
      length(storage_key) between 3 and 500
      and storage_key ~ '^security/[A-Za-z0-9][A-Za-z0-9._/-]*$'
      and position('..' in storage_key) = 0
      and position('//' in storage_key) = 0
    ),
  file_name text not null
    check (length(btrim(file_name)) between 1 and 255),
  mime_type text not null
    check (
      length(btrim(mime_type)) between 1 and 120
      and lower(btrim(mime_type)) in (
        'application/pdf', 'image/jpeg', 'image/png', 'text/plain',
        'application/json', 'application/zip', 'application/gzip',
        'application/octet-stream'
      )
    ),
  size_bytes bigint not null
    check (size_bytes between 1 and 104857600),
  sha256 text not null
    check (sha256 ~ '^[0-9a-f]{64}$'),
  classification text not null
    check (classification in ('internal', 'sensitive', 'restricted')),
  retention_class text not null default 'unset'
    check (retention_class in ('unset', 'standard', 'extended')),
  legal_hold boolean not null default false,
  status text not null default 'quarantined'
    check (status in ('quarantined', 'active', 'superseded', 'released')),
  supersedes_id uuid references security.evidence (id) on delete restrict,
  source_event_id uuid references security.events (id) on delete restrict,
  source_case_id uuid references admin.cases (id) on delete restrict,
  registered_by uuid,
  registered_by_service text
    check (registered_by_service is null or length(btrim(registered_by_service)) between 1 and 120),
  registered_at timestamptz not null default now(),
  scan_state text not null default 'PENDING'
    check (scan_state in ('PENDING', 'CLEAN', 'INFECTED', 'FAILED')),
  scan_detail text
    check (scan_detail is null or length(scan_detail) <= 500),
  scan_attempts integer not null default 0
    check (scan_attempts >= 0),
  scan_claimed_at timestamptz,
  scan_claimed_by text,
  scan_next_attempt_at timestamptz,
  scanned_at timestamptz,
  integrity_digest_version integer not null default 1
    check (integrity_digest_version = 1),
  constraint security_evidence_registrant_check
    check (registered_by is not null or registered_by_service is not null),
  constraint security_evidence_not_self_supersede
    check (supersedes_id is null or supersedes_id <> id),
  constraint security_evidence_active_requires_clean_scan
    check (status <> 'active' or scan_state = 'CLEAN'),
  constraint security_evidence_scan_shape
    check (scan_state = 'PENDING' or scanned_at is not null)
);

comment on table security.evidence is
  'Private R2 security evidence metadata with SHA-256 digest, classification, retention class (numeric periods remain OPEN; no automatic deletion) and legal-hold flag. Originals are immutable; scan verdict, supersession and (future approved) release are the only permitted transitions.';

create index security_evidence_recent_idx
  on security.evidence (registered_at desc, id desc);
create index security_evidence_status_idx
  on security.evidence (status, scan_state, registered_at desc);
create index security_evidence_source_event_idx
  on security.evidence (source_event_id)
  where source_event_id is not null;
create index security_evidence_supersedes_idx
  on security.evidence (supersedes_id)
  where supersedes_id is not null;

create table security.evidence_access (
  id uuid primary key default platform.uuidv7(),
  evidence_id uuid not null references security.evidence (id) on delete restrict,
  actor_user_id uuid,
  actor_system text
    check (actor_system is null or length(btrim(actor_system)) between 1 and 120),
  access_type text not null
    check (access_type in ('metadata_read', 'download', 'export')),
  result text not null
    check (result in ('allowed', 'denied', 'failed')),
  purpose text not null
    check (length(btrim(purpose)) between 3 and 500),
  correlation_id text
    check (correlation_id is null or length(btrim(correlation_id)) between 1 and 120),
  occurred_at timestamptz not null default now(),
  constraint security_evidence_access_actor_check
    check (actor_user_id is not null or actor_system is not null)
);

comment on table security.evidence_access is
  'Append-only audit of every security evidence metadata read, download or export attempt with actor/system, purpose, correlation and result. No evidence payload is stored here.';

create index security_evidence_access_evidence_idx
  on security.evidence_access (evidence_id, occurred_at desc, id desc);
create index security_evidence_access_recent_idx
  on security.evidence_access (occurred_at desc, id desc);

alter table security.events enable row level security;
alter table security.evidence enable row level security;
alter table security.evidence_access enable row level security;

alter table security.events force row level security;
alter table security.evidence force row level security;
alter table security.evidence_access force row level security;

create policy events_select_api on security.events
  for select to hivorr_api
  using (admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.security.read'));

create policy evidence_select_api on security.evidence
  for select to hivorr_api
  using (admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.security.read'));

create policy evidence_access_select_api on security.evidence_access
  for select to hivorr_api
  using (admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.security.read'));

create policy events_definer_all on security.events
  for all to hivorr_migrator, postgres using (true) with check (true);

create policy evidence_definer_all on security.evidence
  for all to hivorr_migrator, postgres using (true) with check (true);

create policy evidence_access_definer_all on security.evidence_access
  for all to hivorr_migrator, postgres using (true) with check (true);

create function security.guard_events_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'security.events is append-only' using errcode = '42501';
end;
$$;

revoke all on function security.guard_events_append_only() from public;

create trigger security_events_immutable
  before update or delete on security.events
  for each row execute function security.guard_events_append_only();

create function security.reject_events_truncate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'security.events is append-only and cannot be truncated' using errcode = 'P0001';
end;
$$;

revoke all on function security.reject_events_truncate() from public;

create trigger security_events_no_truncate
  before truncate on security.events
  for each statement execute function security.reject_events_truncate();

create function security.guard_evidence_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'security.evidence cannot be deleted' using errcode = '42501';
  end if;

  if current_user not in ('postgres', 'hivorr_migrator') then
    raise exception 'security.evidence is immutable except through audited definer operations'
      using errcode = '42501';
  end if;

  if new.id is distinct from old.id
     or new.storage_key is distinct from old.storage_key
     or new.file_name is distinct from old.file_name
     or new.mime_type is distinct from old.mime_type
     or new.size_bytes is distinct from old.size_bytes
     or new.sha256 is distinct from old.sha256
     or new.classification is distinct from old.classification
     or new.retention_class is distinct from old.retention_class
     or new.legal_hold is distinct from old.legal_hold
     or new.source_event_id is distinct from old.source_event_id
     or new.source_case_id is distinct from old.source_case_id
     or new.registered_by is distinct from old.registered_by
     or new.registered_by_service is distinct from old.registered_by_service
     or new.registered_at is distinct from old.registered_at
     or new.integrity_digest_version is distinct from old.integrity_digest_version then
    raise exception 'security.evidence original metadata fields are immutable' using errcode = '42501';
  end if;

  if old.status = 'superseded' then
    raise exception 'security.evidence_superseded_immutable' using errcode = '42501';
  end if;

  if old.scan_state <> 'PENDING' and new.scan_state is distinct from old.scan_state then
    raise exception 'security_evidence_scan_already_decided' using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function security.guard_evidence_update() from public;

create trigger security_evidence_guard
  before update or delete on security.evidence
  for each row execute function security.guard_evidence_update();

create function security.reject_evidence_truncate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'security.evidence cannot be truncated' using errcode = 'P0001';
end;
$$;

revoke all on function security.reject_evidence_truncate() from public;

create trigger security_evidence_no_truncate
  before truncate on security.evidence
  for each statement execute function security.reject_evidence_truncate();

create function security.guard_evidence_access_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'security.evidence_access is append-only' using errcode = '42501';
end;
$$;

revoke all on function security.guard_evidence_access_append_only() from public;

create trigger security_evidence_access_immutable
  before update or delete on security.evidence_access
  for each row execute function security.guard_evidence_access_append_only();

create function security.reject_evidence_access_truncate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'security.evidence_access is append-only and cannot be truncated'
    using errcode = 'P0001';
end;
$$;

revoke all on function security.reject_evidence_access_truncate() from public;

create trigger security_evidence_access_no_truncate
  before truncate on security.evidence_access
  for each statement execute function security.reject_evidence_access_truncate();

create function security.append_event(p_event jsonb)
returns table (event_id uuid, inserted boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_fingerprint text;
  v_occurred_at timestamptz;
begin
  if p_event is null or jsonb_typeof(p_event) <> 'object' then
    raise exception 'security_event_invalid' using errcode = '22023';
  end if;

  v_fingerprint := nullif(btrim(coalesce(p_event->>'dedupeFingerprint', '')), '');
  if v_fingerprint is null or v_fingerprint !~ '^[0-9a-f]{64}$' then
    raise exception 'security_event_fingerprint_invalid' using errcode = '22023';
  end if;

  v_occurred_at := coalesce(nullif(p_event->>'occurredAt', '')::timestamptz, now());

  insert into security.events
    (event_source, event_type, category, severity, classification,
     request_method, request_resource, auth_result, rule_source, defensive_action,
     defensive_result, network_identifier_hash, country_code, actor_user_id,
     correlation_id, evidence_ref, occurred_at, metadata, dedupe_fingerprint)
  values
    (p_event->>'eventSource', p_event->>'eventType', p_event->>'category',
     p_event->>'severity', coalesce(nullif(p_event->>'classification', ''), 'internal'),
     nullif(p_event->>'requestMethod', ''), nullif(p_event->>'requestResource', ''),
     nullif(p_event->>'authResult', ''), nullif(p_event->>'ruleSource', ''),
     coalesce(nullif(p_event->>'defensiveAction', ''), 'none'),
     nullif(p_event->>'defensiveResult', ''),
     nullif(p_event->>'networkIdentifierHash', ''),
     nullif(p_event->>'countryCode', ''),
     nullif(p_event->>'actorUserId', '')::uuid,
     nullif(p_event->>'correlationId', ''),
     nullif(p_event->>'evidenceRef', ''),
     v_occurred_at,
     coalesce(p_event->'metadata', '{}'::jsonb),
     v_fingerprint)
  on conflict (dedupe_fingerprint) do nothing
  returning id into v_id;

  if v_id is null then
    select e.id into v_id
      from security.events e
     where e.dedupe_fingerprint = v_fingerprint;
    return query select v_id, false;
  end if;

  return query select v_id, true;
end;
$$;

comment on function security.append_event(jsonb) is
  'Appends one bounded, validated security event and deduplicates on SHA-256 fingerprint. Security definer; no update/delete path.';

revoke all on function security.append_event(jsonb) from public;
grant execute on function security.append_event(jsonb) to hivorr_api, hivorr_worker;

create function security.register_evidence(
  p_actor_user_id uuid,
  p_storage_key text,
  p_file_name text,
  p_mime_type text,
  p_size_bytes bigint,
  p_sha256 text,
  p_classification text,
  p_retention_class text,
  p_legal_hold boolean,
  p_source_event_id uuid,
  p_source_case_id uuid,
  p_reason text
)
returns setof security.evidence
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_actor_user_id is null
     or platform.current_user_id() is distinct from p_actor_user_id
     or not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.security.manage') then
    raise exception 'security_evidence_manage_forbidden' using errcode = '42501';
  end if;

  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'security_reason_required' using errcode = '22023';
  end if;

  insert into security.evidence
    (storage_key, file_name, mime_type, size_bytes, sha256, classification,
     retention_class, legal_hold, source_event_id, source_case_id, registered_by)
  values
    (btrim(p_storage_key), btrim(p_file_name), btrim(p_mime_type), p_size_bytes,
     lower(p_sha256), p_classification, coalesce(nullif(p_retention_class, ''), 'unset'),
     coalesce(p_legal_hold, false), p_source_event_id, p_source_case_id, p_actor_user_id)
  returning id into v_id;

  return query select * from security.evidence e where e.id = v_id;
end;
$$;

comment on function security.register_evidence(uuid, text, text, text, bigint, text, text, text, boolean, uuid, uuid, text) is
  'Registers immutable private security evidence metadata in quarantined/PENDING scan state. Requires admin.security.manage; no delete or overwrite path.';

revoke all on function security.register_evidence(uuid, text, text, text, bigint, text, text, text, boolean, uuid, uuid, text) from public;
grant execute on function security.register_evidence(uuid, text, text, text, bigint, text, text, text, boolean, uuid, uuid, text) to hivorr_api;

create function security.supersede_evidence(
  p_actor_user_id uuid,
  p_evidence_id uuid,
  p_replacement_id uuid,
  p_reason text
)
returns setof security.evidence
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_original_status text;
  v_replacement_status text;
  v_replacement_scan text;
  v_replacement_supersedes uuid;
begin
  if p_actor_user_id is null
     or platform.current_user_id() is distinct from p_actor_user_id
     or not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.security.manage') then
    raise exception 'security_evidence_manage_forbidden' using errcode = '42501';
  end if;

  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'security_reason_required' using errcode = '22023';
  end if;

  if p_evidence_id = p_replacement_id then
    raise exception 'security_evidence_replacement_invalid' using errcode = '22023';
  end if;

  select e.status into v_original_status
    from security.evidence e
   where e.id = p_evidence_id
   for update;

  if not found then
    raise exception 'security_evidence_not_found' using errcode = 'P0002';
  end if;
  if v_original_status not in ('active', 'quarantined') then
    raise exception 'security_evidence_not_supersedable' using errcode = '23514';
  end if;

  select e.status, e.scan_state, e.supersedes_id
    into v_replacement_status, v_replacement_scan, v_replacement_supersedes
    from security.evidence e
   where e.id = p_replacement_id
   for update;

  if not found
     or v_replacement_status <> 'active'
     or v_replacement_scan <> 'CLEAN'
     or v_replacement_supersedes is not null then
    raise exception 'security_evidence_replacement_invalid' using errcode = '22023';
  end if;

  update security.evidence
     set status = 'superseded'
   where id = p_evidence_id;

  update security.evidence
     set supersedes_id = p_evidence_id
   where id = p_replacement_id;

  return query select * from security.evidence e where e.id = p_replacement_id;
end;
$$;

comment on function security.supersede_evidence(uuid, uuid, uuid, text) is
  'Marks an active evidence record superseded by a clean active replacement and records the traceable supersede link. Originals are retained.';

revoke all on function security.supersede_evidence(uuid, uuid, uuid, text) from public;
grant execute on function security.supersede_evidence(uuid, uuid, uuid, text) to hivorr_api;

create function security.record_evidence_access(
  p_actor_user_id uuid,
  p_evidence_id uuid,
  p_access_type text,
  p_purpose text,
  p_correlation_id text,
  p_result text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_actor_user_id is null
     or platform.current_user_id() is distinct from p_actor_user_id
     or not (
       admin.actor_holds_platform_permission(p_actor_user_id, 'admin.security.read')
       or admin.actor_holds_platform_permission(p_actor_user_id, 'admin.security.manage')
     ) then
    raise exception 'security_evidence_read_forbidden' using errcode = '42501';
  end if;

  if p_access_type is null or p_access_type not in ('metadata_read', 'download', 'export') then
    raise exception 'security_evidence_access_type_invalid' using errcode = '22023';
  end if;
  if p_result is null or p_result not in ('allowed', 'denied', 'failed') then
    raise exception 'security_evidence_access_result_invalid' using errcode = '22023';
  end if;
  if p_purpose is null or length(btrim(p_purpose)) < 3 then
    raise exception 'security_evidence_access_purpose_required' using errcode = '22023';
  end if;

  if not exists (select 1 from security.evidence e where e.id = p_evidence_id) then
    raise exception 'security_evidence_not_found' using errcode = 'P0002';
  end if;

  insert into security.evidence_access
    (evidence_id, actor_user_id, access_type, result, purpose, correlation_id)
  values
    (p_evidence_id, p_actor_user_id, p_access_type, p_result, btrim(p_purpose),
     nullif(btrim(coalesce(p_correlation_id, '')), ''))
  returning id into v_id;

  return v_id;
end;
$$;

comment on function security.record_evidence_access(uuid, uuid, text, text, text, text) is
  'Appends one security evidence access/export audit record. Requires admin.security.read or admin.security.manage; no payload data is recorded.';

revoke all on function security.record_evidence_access(uuid, uuid, text, text, text, text) from public;
grant execute on function security.record_evidence_access(uuid, uuid, text, text, text, text) to hivorr_api;

create function security.claim_evidence_for_scan(
  p_worker text,
  p_limit integer,
  p_lease_ms bigint
)
returns table (
  id uuid,
  account_id uuid,
  object_key text,
  content_type text,
  size_bytes bigint,
  sha256 text,
  attempts integer,
  uploaded_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_worker is null or length(btrim(p_worker)) = 0 then
    raise exception 'evidence_scan_worker_required' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'evidence_scan_limit_invalid: %', coalesce(p_limit::text, 'null')
      using errcode = '22023';
  end if;
  if p_lease_ms is null or p_lease_ms < 1000 then
    raise exception 'evidence_scan_lease_invalid: %', coalesce(p_lease_ms::text, 'null')
      using errcode = '22023';
  end if;

  return query
  with claimable as (
    select e.id
      from security.evidence e
     where e.status = 'quarantined'
       and e.scan_state = 'PENDING'
       and (e.scan_next_attempt_at is null or e.scan_next_attempt_at <= now())
       and (
         e.scan_claimed_at is null
         or e.scan_claimed_at < now() - make_interval(secs => (p_lease_ms / 1000.0)::double precision)
       )
     order by e.registered_at, e.id
     limit p_limit
     for update skip locked
  )
  update security.evidence e
     set scan_claimed_at = now(),
         scan_claimed_by = p_worker,
         scan_attempts = e.scan_attempts + 1
    from claimable c
   where e.id = c.id
  returning e.id,
            '00000000-0000-0000-0000-000000000000'::uuid as account_id,
            e.storage_key,
            e.mime_type,
            e.size_bytes,
            e.sha256,
            e.scan_attempts,
            e.registered_at;
end;
$$;

comment on function security.claim_evidence_for_scan(text, integer, bigint) is
  'Claims up to p_limit pending security evidence records for one worker, leasing each for p_lease_ms. Oldest first; a live claim or backoff window is skipped.';

revoke all on function security.claim_evidence_for_scan(text, integer, bigint) from public;
grant execute on function security.claim_evidence_for_scan(text, integer, bigint) to hivorr_worker;

create function security.record_evidence_scan(
  p_id uuid,
  p_worker text,
  p_state text,
  p_detail text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state text;
  v_claimed_by text;
begin
  if p_state is null or p_state not in ('CLEAN', 'INFECTED', 'FAILED') then
    raise exception 'evidence_scan_state_invalid: %', coalesce(p_state, 'null')
      using errcode = '22023';
  end if;

  select e.scan_state, e.scan_claimed_by
    into v_state, v_claimed_by
    from security.evidence e
   where e.id = p_id
   for update;

  if not found then
    raise exception 'evidence_scan_not_found: %', p_id using errcode = 'P0002';
  end if;
  if v_state <> 'PENDING' then
    raise exception 'evidence_scan_already_decided: % is %', p_id, v_state
      using errcode = '23514';
  end if;
  if v_claimed_by is distinct from p_worker then
    raise exception 'evidence_scan_claim_mismatch: % is held by %', p_id,
      coalesce(v_claimed_by, 'nobody')
      using errcode = '42501';
  end if;

  update security.evidence
     set scan_state = p_state,
         scanned_at = now(),
         scan_detail = left(p_detail, 500),
         status = case when p_state = 'CLEAN' then 'active' else 'quarantined' end,
         scan_claimed_at = null,
         scan_claimed_by = null,
         scan_next_attempt_at = null
   where id = p_id;

  return p_state;
end;
$$;

comment on function security.record_evidence_scan(uuid, text, text, text) is
  'Records the terminal malware scan result for a security evidence record the caller holds. CLEAN moves quarantined evidence to active; other verdicts keep it quarantined.';

revoke all on function security.record_evidence_scan(uuid, text, text, text) from public;
grant execute on function security.record_evidence_scan(uuid, text, text, text) to hivorr_worker;

create function security.release_evidence_scan(
  p_id uuid,
  p_worker text,
  p_detail text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update security.evidence e
     set scan_claimed_at = null,
         scan_claimed_by = null,
         scan_detail = left(p_detail, 500),
         scan_next_attempt_at = now() + make_interval(
           secs => least(
             30.0 * power(2::double precision, least(greatest(e.scan_attempts - 1, 0), 20)::double precision),
             1800.0
           )
         )
   where e.id = p_id
     and e.scan_state = 'PENDING'
     and e.scan_claimed_by = p_worker;

  return found;
end;
$$;

comment on function security.release_evidence_scan(uuid, text, text) is
  'Drops a security evidence scan claim without deciding the record, for transient failures. Retry backoff is 30s doubling to a 30-minute ceiling.';

revoke all on function security.release_evidence_scan(uuid, text, text) from public;
grant execute on function security.release_evidence_scan(uuid, text, text) to hivorr_worker;

grant select on security.events, security.evidence, security.evidence_access to hivorr_api;

revoke all on all functions in schema security from public;

insert into admin.permissions (key, namespace, description, sensitivity)
values
  ('admin.security.read', 'admin.security',
   'Read bounded security events and security evidence metadata', 'sensitive'),
  ('admin.security.manage', 'admin.security',
   'Register and supersede security evidence metadata', 'critical')
on conflict (key) do nothing;

insert into admin.role_permissions (role_id, permission_key)
select r.id, p.key
  from admin.roles r
  join admin.permissions p on p.key = 'admin.security.read'
 where r.key in ('founder', 'governance_admin', 'auditor')
on conflict do nothing;

insert into admin.role_permissions (role_id, permission_key)
select r.id, p.key
  from admin.roles r
  join admin.permissions p on p.key = 'admin.security.manage'
 where r.key in ('founder', 'governance_admin')
on conflict do nothing;
