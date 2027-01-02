-- HSI-007 Phase 7: deterministic GitHub remediation issue integration foundation.
--
-- Founder-approved internal deterministic foundation (2 January 2027,
-- FOUNDER-HSI-007-2027-01-02): durable remediation issue requests/attempts,
-- deterministic screened payload binding to an accepted OYE review, and a
-- restricted worker claim/complete path for a separate least-privilege GitHub
-- issue adapter. No AI provider/model call, no code/PR/merge/deploy/settings
-- write, no UI, notification, blocking action, retention deletion or production
-- change is added here.
--
-- destructive-approved: adds guard triggers that reject TRUNCATE on the
-- append-only remediation attempt table; this migration truncates no data.

set local lock_timeout = '5s';

create table security.remediation_issue_requests (
  id uuid primary key default platform.uuidv7(),
  incident_id uuid not null references security.incidents (id) on delete restrict,
  report_id uuid not null references security.investigation_reports (id) on delete restrict,
  review_id uuid not null references security.investigation_reviews (id) on delete restrict,
  dedupe_key text not null unique
    check (length(dedupe_key) between 8 and 200),
  github_marker text not null
    check (length(github_marker) between 10 and 120),
  title text not null
    check (length(btrim(title)) between 5 and 200),
  body text not null
    check (length(btrim(body)) between 10 and 8000),
  payload_digest text not null
    check (payload_digest ~ '^[0-9a-f]{64}$'),
  status text not null default 'pending'
    check (status in ('pending', 'claimed', 'created', 'linked_existing', 'failed')),
  github_issue_number integer
    check (github_issue_number is null or github_issue_number > 0),
  github_issue_url text
    check (
      github_issue_url is null
      or (
        length(github_issue_url) between 20 and 500
        and github_issue_url ~ '^https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/issues/[0-9]+$'
        and position('..' in github_issue_url) = 0
        and github_issue_url !~ '[[:cntrl:]]'
      )
    ),
  attempts integer not null default 0
    check (attempts between 0 and 20),
  last_error_code text
    check (last_error_code is null or (length(last_error_code) between 1 and 100 and last_error_code !~ '[[:cntrl:]]')),
  next_attempt_at timestamptz not null default now(),
  claimed_by text
    check (claimed_by is null or (length(claimed_by) between 1 and 200 and claimed_by !~ '[[:cntrl:]]')),
  claimed_until timestamptz,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint remediation_issue_result_check check (
    (status in ('created', 'linked_existing')
      and github_issue_number is not null and github_issue_url is not null)
    or (status in ('pending', 'claimed', 'failed')
      and github_issue_number is null and github_issue_url is null)
  )
);

comment on table security.remediation_issue_requests is
  'Durable deterministic GitHub remediation issue requests linked to a security incident, its validated report and an accepted OYE review. The issue payload is validated/screened before persistence and processed asynchronously by a restricted worker with bounded retries; GitHub state never changes the incident state.';

create index security_remediation_issue_requests_incident_idx
  on security.remediation_issue_requests (incident_id, created_at desc, id desc);
create index security_remediation_issue_requests_claim_idx
  on security.remediation_issue_requests (status, next_attempt_at, created_at, id);

create table security.remediation_issue_attempts (
  id uuid primary key default platform.uuidv7(),
  request_id uuid not null references security.remediation_issue_requests (id) on delete restrict,
  attempt integer not null check (attempt between 1 and 20),
  outcome text not null check (outcome in ('created', 'linked_existing', 'failed')),
  github_issue_number integer check (github_issue_number is null or github_issue_number > 0),
  github_issue_url text
    check (
      github_issue_url is null
      or (
        length(github_issue_url) between 20 and 500
        and github_issue_url ~ '^https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/issues/[0-9]+$'
        and position('..' in github_issue_url) = 0
      )
    ),
  error_code text
    check (error_code is null or (length(error_code) between 1 and 100 and error_code !~ '[[:cntrl:]]')),
  actor_kind text not null check (actor_kind in ('user', 'worker')),
  worker_id text
    check (worker_id is null or (length(worker_id) between 1 and 200 and worker_id !~ '[[:cntrl:]]')),
  recorded_at timestamptz not null default now(),
  constraint remediation_issue_attempts_unique unique (request_id, attempt),
  constraint remediation_issue_attempt_result_check check (
    (outcome in ('created', 'linked_existing')
      and github_issue_number is not null and github_issue_url is not null and error_code is null)
    or (outcome = 'failed'
      and github_issue_number is null and github_issue_url is null and error_code is not null)
  )
);

comment on table security.remediation_issue_attempts is
  'Append-only immutable history of bounded GitHub remediation issue worker attempts and outcomes; one row per claim/attempt, never overwritten or truncated.';

create index security_remediation_issue_attempts_request_idx
  on security.remediation_issue_attempts (request_id, attempt asc);

alter table security.remediation_issue_requests enable row level security;
alter table security.remediation_issue_requests force row level security;
alter table security.remediation_issue_attempts enable row level security;
alter table security.remediation_issue_attempts force row level security;

create policy remediation_issue_requests_select_api on security.remediation_issue_requests
  for select to hivorr_api
  using (admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.security.read'));

create policy remediation_issue_requests_definer_all on security.remediation_issue_requests
  for all to hivorr_migrator, postgres using (true) with check (true);

create policy remediation_issue_attempts_select_api on security.remediation_issue_attempts
  for select to hivorr_api
  using (admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.security.read'));

create policy remediation_issue_attempts_definer_all on security.remediation_issue_attempts
  for all to hivorr_migrator, postgres using (true) with check (true);

create function security.guard_remediation_issue_request_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'security.remediation_issue_requests cannot be deleted' using errcode = '42501';
  end if;
  if current_user not in ('postgres', 'hivorr_migrator') then
    raise exception 'security.remediation_issue_requests is workflow-managed' using errcode = '42501';
  end if;
  if new.id is distinct from old.id
     or new.incident_id is distinct from old.incident_id
     or new.report_id is distinct from old.report_id
     or new.review_id is distinct from old.review_id
     or new.dedupe_key is distinct from old.dedupe_key
     or new.github_marker is distinct from old.github_marker
     or new.title is distinct from old.title
     or new.body is distinct from old.body
     or new.payload_digest is distinct from old.payload_digest
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at then
    raise exception 'security_remediation_request_immutable' using errcode = '42501';
  end if;
  if old.status in ('created', 'linked_existing')
     and (new.status is distinct from old.status
          or new.github_issue_number is distinct from old.github_issue_number
          or new.github_issue_url is distinct from old.github_issue_url
          or new.attempts is distinct from old.attempts) then
    raise exception 'security_remediation_request_terminal' using errcode = '23514';
  end if;
  if old.github_issue_number is not null
     and (new.github_issue_number is distinct from old.github_issue_number
          or new.github_issue_url is distinct from old.github_issue_url) then
    raise exception 'security_remediation_request_issue_immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function security.guard_remediation_issue_request_update() from public;

create trigger security_remediation_issue_requests_guard
  before update or delete on security.remediation_issue_requests
  for each row execute function security.guard_remediation_issue_request_update();

create function security.reject_remediation_issue_requests_truncate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'security.remediation_issue_requests cannot be truncated' using errcode = 'P0001';
end;
$$;

revoke all on function security.reject_remediation_issue_requests_truncate() from public;

create trigger security_remediation_issue_requests_no_truncate
  before truncate on security.remediation_issue_requests
  for each statement execute function security.reject_remediation_issue_requests_truncate();

create function security.guard_remediation_issue_attempts_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'security.remediation_issue_attempts is append-only' using errcode = '42501';
end;
$$;

revoke all on function security.guard_remediation_issue_attempts_immutable() from public;

create trigger security_remediation_issue_attempts_immutable
  before update or delete on security.remediation_issue_attempts
  for each row execute function security.guard_remediation_issue_attempts_immutable();

create function security.reject_remediation_issue_attempts_truncate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'security.remediation_issue_attempts is append-only and cannot be truncated'
    using errcode = 'P0001';
end;
$$;

revoke all on function security.reject_remediation_issue_attempts_truncate() from public;

create trigger security_remediation_issue_attempts_no_truncate
  before truncate on security.remediation_issue_attempts
  for each statement execute function security.reject_remediation_issue_attempts_truncate();

create function security.request_remediation_issue(
  p_actor_user_id uuid,
  p_incident_id uuid,
  p_title text,
  p_body text,
  p_digest text
)
returns setof security.remediation_issue_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_request security.remediation_issue_requests%rowtype;
  v_state text;
  v_report_id uuid;
  v_review_id uuid;
  v_marker text;
  v_dedupe text;
  v_id uuid;
begin
  if p_actor_user_id is null
     or platform.current_user_id() is distinct from p_actor_user_id
     or not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.security.remediation')
     or not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.security.read') then
    raise exception 'security_remediation_forbidden' using errcode = '42501';
  end if;
  if p_incident_id is null then
    raise exception 'security_remediation_incident_required' using errcode = '22023';
  end if;
  if length(v_title) not between 5 and 200 or length(v_body) not between 10 and 8000 then
    raise exception 'security_remediation_payload_invalid' using errcode = '22023';
  end if;
  if p_digest is null or p_digest !~ '^[0-9a-f]{64}$' then
    raise exception 'security_remediation_digest_invalid' using errcode = '22023';
  end if;
  if encode(sha256(convert_to(v_title || E'\n' || v_body, 'UTF8')), 'hex') <> p_digest then
    raise exception 'security_remediation_digest_mismatch' using errcode = '22023';
  end if;
  if v_body ~* '([0-9]{1,3}\.){3}[0-9]{1,3}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|bearer[[:space:]]+[^[:space:]]+|basic[[:space:]]+[^[:space:]]+|sk_(live|test)_[a-z0-9]+|ghp_[a-z0-9]+|github_pat_[a-z0-9_]+|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+|-----BEGIN [A-Z ]*PRIVATE KEY-----|(token|password|passwd|secret|api[_-]?key)[[:space:]]*[=:][[:space:]]*[^[:space:]]+'
     or v_title ~* '([0-9]{1,3}\.){3}[0-9]{1,3}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|bearer[[:space:]]+[^[:space:]]+|basic[[:space:]]+[^[:space:]]+|sk_(live|test)_[a-z0-9]+|ghp_[a-z0-9]+|github_pat_[a-z0-9_]+|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+|-----BEGIN [A-Z ]*PRIVATE KEY-----|(token|password|passwd|secret|api[_-]?key)[[:space:]]*[=:][[:space:]]*[^[:space:]]+' then
    raise exception 'security_remediation_payload_sensitive' using errcode = '22023';
  end if;

  select i.state into v_state
    from security.incidents i
   where i.id = p_incident_id
   for update;
  if not found then
    raise exception 'security_remediation_incident_not_found' using errcode = 'P0002';
  end if;
  if v_state not in ('REVIEW_ACCEPTED', 'REMEDIATION_INITIATED', 'REMEDIATION_VERIFIED', 'INCIDENT_RESOLVED', 'INCIDENT_CLOSED') then
    raise exception 'security_remediation_incident_ineligible' using errcode = '23514';
  end if;

  select t.report_id, t.review_id
    into v_report_id, v_review_id
    from security.workflow_transitions t
   where t.incident_id = p_incident_id
     and t.to_state = 'REVIEW_ACCEPTED'
     and t.report_id is not null
     and t.review_id is not null
   order by t.created_at desc, t.id desc
   limit 1;
  if v_report_id is null or v_review_id is null then
    raise exception 'security_remediation_review_required' using errcode = '23514';
  end if;
  if not exists (
    select 1
      from security.investigation_reviews r
      join security.investigation_reports p on p.id = r.report_id
     where r.id = v_review_id
       and r.report_id = v_report_id
       and r.decision = 'ACCEPTED'
  ) then
    raise exception 'security_remediation_review_required' using errcode = '23514';
  end if;

  v_marker := 'hivorr-remediation:' || p_incident_id::text || ':' || v_review_id::text;
  v_dedupe := v_marker;
  if v_title not like 'Security remediation:%'
     or v_title like '%hivorr-remediation:%'
     or position(v_marker in v_body) = 0
     or replace(v_body, v_marker, '') like '%hivorr-remediation:%' then
    raise exception 'security_remediation_payload_invalid' using errcode = '22023';
  end if;
  select * into v_request
    from security.remediation_issue_requests q
   where q.dedupe_key = v_dedupe;
  if found then
    return query select * from security.remediation_issue_requests q where q.id = v_request.id;
    return;
  end if;

  insert into security.remediation_issue_requests
    (incident_id, report_id, review_id, dedupe_key, github_marker, title, body,
     payload_digest, created_by)
  values
    (p_incident_id, v_report_id, v_review_id, v_dedupe, v_marker, v_title, v_body,
     p_digest, p_actor_user_id)
  returning id into v_id;

  return query select * from security.remediation_issue_requests q where q.id = v_id;
end;
$$;

comment on function security.request_remediation_issue(uuid, uuid, text, text, text) is
  'Creates an idempotent durable remediation GitHub issue request only for an incident with an accepted OYE review, with deterministic screened title/body/digest binding. Requires actor-bound admin.security.remediation and admin.security.read; makes no external GitHub call.';

revoke all on function security.request_remediation_issue(uuid, uuid, text, text, text) from public;
grant execute on function security.request_remediation_issue(uuid, uuid, text, text, text) to hivorr_api;

create function security.request_remediation_issue_retry(
  p_actor_user_id uuid,
  p_request_id uuid
)
returns setof security.remediation_issue_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request security.remediation_issue_requests%rowtype;
begin
  if p_actor_user_id is null
     or platform.current_user_id() is distinct from p_actor_user_id
     or not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.security.remediation')
     or not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.security.read') then
    raise exception 'security_remediation_forbidden' using errcode = '42501';
  end if;
  if p_request_id is null then
    raise exception 'security_remediation_request_required' using errcode = '22023';
  end if;
  select * into v_request
    from security.remediation_issue_requests q
   where q.id = p_request_id
   for update;
  if not found then
    raise exception 'security_remediation_request_not_found' using errcode = 'P0002';
  end if;
  if v_request.status <> 'failed' or v_request.attempts >= 20 then
    raise exception 'security_remediation_retry_not_allowed' using errcode = '23514';
  end if;
  update security.remediation_issue_requests q
     set status = 'pending',
         claimed_by = null,
         claimed_until = null,
         last_error_code = null,
         next_attempt_at = now(),
         updated_at = now()
   where q.id = p_request_id;
  return query select * from security.remediation_issue_requests q where q.id = p_request_id;
end;
$$;

comment on function security.request_remediation_issue_retry(uuid, uuid) is
  'Explicitly requeues a failed remediation issue request below the attempt cap for another bounded worker attempt while preserving all prior attempts. Requires actor-bound admin.security.remediation and admin.security.read; no GitHub call occurs here.';

revoke all on function security.request_remediation_issue_retry(uuid, uuid) from public;
grant execute on function security.request_remediation_issue_retry(uuid, uuid) to hivorr_api;

create function security.claim_remediation_issue_requests(
  p_worker_id text,
  p_limit integer,
  p_lease_seconds integer
)
returns setof security.remediation_issue_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_worker text := btrim(coalesce(p_worker_id, ''));
  v_expired record;
  v_attempt integer;
  v_next_attempt_at timestamptz;
begin
  if length(v_worker) not between 1 and 200 or v_worker ~ '[[:cntrl:]]' then
    raise exception 'security_remediation_worker_invalid' using errcode = '22023';
  end if;
  if p_limit is null or p_limit not between 1 and 50 then
    raise exception 'security_remediation_limit_invalid' using errcode = '22023';
  end if;
  if p_lease_seconds is null or p_lease_seconds not between 5 and 3600 then
    raise exception 'security_remediation_lease_invalid' using errcode = '22023';
  end if;

  -- A lease that expired without completion is a failed attempt: consume an
  -- attempt, record the immutable failure, apply backoff and fail visibly once
  -- the automatic retry bound is reached. Never silently re-lease unbounded.
  for v_expired in
    select q.id, q.attempts
      from security.remediation_issue_requests q
     where q.status = 'claimed'
       and q.claimed_until <= now()
     order by q.claimed_until asc, q.id asc
     for update skip locked
     limit 50
  loop
    v_attempt := v_expired.attempts + 1;
    if v_attempt > 20 then
      update security.remediation_issue_requests q
         set status = 'failed',
             last_error_code = 'security_remediation_attempts_exhausted',
             claimed_by = null,
             claimed_until = null,
             updated_at = now()
       where q.id = v_expired.id;
    else
      insert into security.remediation_issue_attempts
        (request_id, attempt, outcome, github_issue_number, github_issue_url,
         error_code, actor_kind, worker_id)
      values
        (v_expired.id, v_attempt, 'failed', null, null,
         'worker_lease_expired', 'worker', v_worker);
      v_next_attempt_at := now() + make_interval(
        secs => least(3600, (15 * power(2, least(v_attempt, 5)))::integer)
      );
      update security.remediation_issue_requests q
         set status = case when v_attempt < 5 then 'pending' else 'failed' end,
             attempts = v_attempt,
             last_error_code = 'worker_lease_expired',
             next_attempt_at = v_next_attempt_at,
             claimed_by = null,
             claimed_until = null,
             updated_at = now()
       where q.id = v_expired.id;
      perform security.append_event(jsonb_build_object(
        'eventSource', 'worker',
        'eventType', 'security.remediation_issue_lease_expired',
        'category', 'data_access',
        'severity', 'low',
        'classification', 'internal',
        'authResult', 'not_applicable',
        'defensiveAction', 'none',
        'defensiveResult', 'not_applicable',
        'metadata', jsonb_build_object(
          'requestId', v_expired.id,
          'attempt', v_attempt,
          'errorCode', 'worker_lease_expired'
        ),
        'dedupeFingerprint', encode(sha256(convert_to(
          'security.remediation_issue_attempt:' || v_expired.id::text || ':' || v_attempt::text,
          'UTF8'
        )), 'hex')
      ));
    end if;
  end loop;

  return query
    with picked as (
      select q.id
        from security.remediation_issue_requests q
       where q.status = 'pending'
         and q.attempts < 20
         and q.next_attempt_at <= now()
       order by q.created_at asc, q.id asc
       for update skip locked
       limit p_limit
    )
    update security.remediation_issue_requests q
       set status = 'claimed',
           claimed_by = v_worker,
           claimed_until = now() + (p_lease_seconds * interval '1 second'),
           updated_at = now()
      from picked
     where q.id = picked.id
    returning q.*;
end;
$$;

comment on function security.claim_remediation_issue_requests(text, integer, integer) is
  'Settles expired remediation issue leases as bounded failed attempts with backoff, then claims pending due remediation issue requests for a restricted worker using SKIP LOCKED leases; execute granted only to hivorr_worker.';

revoke all on function security.claim_remediation_issue_requests(text, integer, integer) from public;
grant execute on function security.claim_remediation_issue_requests(text, integer, integer) to hivorr_worker;

create function security.complete_remediation_issue_attempt(
  p_worker_id text,
  p_request_id uuid,
  p_outcome text,
  p_issue_number integer,
  p_issue_url text,
  p_error_code text
)
returns setof security.remediation_issue_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_worker text := btrim(coalesce(p_worker_id, ''));
  v_request security.remediation_issue_requests%rowtype;
  v_attempt integer;
  v_next_attempt_at timestamptz := now();
  v_status text;
begin
  if length(v_worker) not between 1 and 200 or v_worker ~ '[[:cntrl:]]' then
    raise exception 'security_remediation_worker_invalid' using errcode = '22023';
  end if;
  if p_outcome is null or p_outcome not in ('created', 'linked_existing', 'failed') then
    raise exception 'security_remediation_outcome_invalid' using errcode = '22023';
  end if;
  select * into v_request
    from security.remediation_issue_requests q
   where q.id = p_request_id
   for update;
  if not found then
    raise exception 'security_remediation_request_not_found' using errcode = 'P0002';
  end if;
  if v_request.status <> 'claimed' or v_request.claimed_by is distinct from v_worker then
    raise exception 'security_remediation_not_claimed' using errcode = '23514';
  end if;
  v_attempt := v_request.attempts + 1;
  if v_attempt > 20 then
    raise exception 'security_remediation_attempts_exhausted' using errcode = '23514';
  end if;
  if p_outcome in ('created', 'linked_existing') then
    if p_issue_number is null or p_issue_number < 1
       or p_issue_url is null
       or length(p_issue_url) not between 20 and 500
       or p_issue_url !~ '^https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/issues/[0-9]+$'
       or position('..' in p_issue_url) > 0
       or p_issue_url ~ '[[:cntrl:]]'
       or p_error_code is not null then
      raise exception 'security_remediation_result_invalid' using errcode = '22023';
    end if;
    v_status := p_outcome;
  else
    if p_error_code is null
       or length(btrim(p_error_code)) not between 1 and 100
       or p_error_code ~ '[[:cntrl:]]'
       or p_issue_number is not null
       or p_issue_url is not null then
      raise exception 'security_remediation_result_invalid' using errcode = '22023';
    end if;
    v_status := case when v_attempt < 5 then 'pending' else 'failed' end;
    v_next_attempt_at := now() + make_interval(
      secs => least(3600, (15 * power(2, least(v_attempt, 5)))::integer)
    );
  end if;

  insert into security.remediation_issue_attempts
    (request_id, attempt, outcome, github_issue_number, github_issue_url,
     error_code, actor_kind, worker_id)
  values
    (p_request_id, v_attempt, p_outcome,
     case when p_outcome <> 'failed' then p_issue_number else null end,
     case when p_outcome <> 'failed' then nullif(btrim(p_issue_url), '') else null end,
     case when p_outcome = 'failed' then btrim(p_error_code) else null end,
     'worker', v_worker);

  update security.remediation_issue_requests q
     set status = v_status,
         github_issue_number = case when p_outcome <> 'failed' then p_issue_number else null end,
         github_issue_url = case when p_outcome <> 'failed' then nullif(btrim(p_issue_url), '') else null end,
         attempts = v_attempt,
         last_error_code = case when p_outcome = 'failed' then btrim(p_error_code) else null end,
         next_attempt_at = v_next_attempt_at,
         claimed_by = null,
         claimed_until = null,
         updated_at = now()
   where q.id = p_request_id;

  perform security.append_event(jsonb_build_object(
    'eventSource', 'worker',
    'eventType', case p_outcome
      when 'created' then 'security.remediation_issue_created'
      when 'linked_existing' then 'security.remediation_issue_linked'
      else 'security.remediation_issue_failed'
    end,
    'category', 'data_access',
    'severity', case when p_outcome = 'failed' then 'low' else 'informational' end,
    'classification', 'internal',
    'authResult', 'not_applicable',
    'defensiveAction', 'none',
    'defensiveResult', 'not_applicable',
    'metadata', jsonb_build_object(
      'requestId', p_request_id,
      'incidentId', v_request.incident_id,
      'attempt', v_attempt,
      'outcome', p_outcome,
      'issueNumber', case when p_outcome <> 'failed' then p_issue_number else null end,
      'errorCode', case when p_outcome = 'failed' then btrim(p_error_code) else null end
    ),
    'dedupeFingerprint', encode(sha256(convert_to(
      'security.remediation_issue_attempt:' || p_request_id::text || ':' || v_attempt::text,
      'UTF8'
    )), 'hex')
  ));

  return query select * from security.remediation_issue_requests q where q.id = p_request_id;
end;
$$;

comment on function security.complete_remediation_issue_attempt(text, uuid, text, integer, text, text) is
  'Records one immutable worker attempt outcome for a claimed remediation issue request. Bounded automatic retries remain pending until attempt 5 then fail visibly; created/linked_existing store the issue reference and terminal state. Execute granted only to hivorr_worker.';

revoke all on function security.complete_remediation_issue_attempt(text, uuid, text, integer, text, text) from public;
grant execute on function security.complete_remediation_issue_attempt(text, uuid, text, integer, text, text) to hivorr_worker;

grant select on security.remediation_issue_requests to hivorr_api;
grant select on security.remediation_issue_attempts to hivorr_api;

revoke all on all functions in schema security from public;

insert into admin.permissions (key, namespace, description, sensitivity)
values
  ('admin.security.remediation', 'admin.security',
   'Request, inspect and retry deterministic GitHub remediation issue requests for validated security incidents', 'critical')
on conflict (key) do nothing;

insert into admin.role_permissions (role_id, permission_key)
select r.id, p.key
  from admin.roles r
  join admin.permissions p on p.key = 'admin.security.remediation'
 where r.key in ('founder', 'governance_admin')
on conflict do nothing;
