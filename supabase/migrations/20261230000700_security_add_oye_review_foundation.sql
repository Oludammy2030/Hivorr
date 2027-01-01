-- HSI-005 Phase 5: ÒYE (`oye`) independent review capability foundation.
--
-- Founder-directed internal deterministic foundation (30 December 2026):
-- append-only immutable independent review records linked to a specific
-- validated ỌGBỌ́N report version, exact ACCEPTED / NEEDS REVISION / REJECTED
-- decisions, read-only original evidence references, separation from the
-- report submitter (no self-approval), bounded review cycles with deterministic
-- escalation and canonical review digest. No external AI provider/model call,
-- credential, prompt execution, agent orchestration, notification/UI/GitHub
-- write, blocking action or retention deletion is added here.
--
-- destructive-approved: adds guard triggers that reject TRUNCATE on the
-- append-only investigation review table; this migration truncates no data.

set local lock_timeout = '5s';

create table security.investigation_reviews (
  id uuid primary key default platform.uuidv7(),
  run_id uuid not null references security.investigation_runs (id) on delete restrict,
  report_id uuid not null references security.investigation_reports (id) on delete restrict,
  review_round integer not null
    check (review_round between 1 and 3),
  reviewer_identity text not null default 'oye'
    check (reviewer_identity = 'oye'),
  decision text not null
    check (decision in ('ACCEPTED', 'NEEDS REVISION', 'REJECTED')),
  review jsonb not null
    check (
      case
        when jsonb_typeof(review) = 'object' then
          octet_length(review::text) <= 32768
          and lower(review::text) !~ '"[^"]*(password|passwd|secret|token|api_?key|apikey|authorization|cookie|private_?key|credential|card_?number|cvv)[^"]*"[[:space:]]*:'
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
  review_digest text not null
    check (review_digest ~ '^[0-9a-f]{64}$'),
  escalation_required boolean not null default false,
  validation_status text not null default 'validated'
    check (validation_status = 'validated'),
  submitted_by uuid not null,
  submitted_at timestamptz not null default now(),
  constraint investigation_reviews_round_unique unique (run_id, review_round)
);

comment on table security.investigation_reviews is
  'Append-only immutable ÒYE (oye) independent review records linked to a specific validated ỌGBỌ́N report version, with exact ACCEPTED/NEEDS REVISION/REJECTED decisions, evidence references, canonical SHA-256 digest, bounded review cycles and deterministic escalation. No AI provider call is performed.';

create index security_investigation_reviews_report_idx
  on security.investigation_reviews (report_id, submitted_at desc);
create index security_investigation_reviews_recent_idx
  on security.investigation_reviews (submitted_at desc, id desc);

alter table security.investigation_reviews enable row level security;
alter table security.investigation_reviews force row level security;

create policy investigation_reviews_select_api on security.investigation_reviews
  for select to hivorr_api
  using (admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.security.read'));

create policy investigation_reviews_definer_all on security.investigation_reviews
  for all to hivorr_migrator, postgres using (true) with check (true);

create function security.guard_investigation_reviews_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'security.investigation_reviews is append-only' using errcode = '42501';
end;
$$;

revoke all on function security.guard_investigation_reviews_immutable() from public;

create trigger security_investigation_reviews_immutable
  before update or delete on security.investigation_reviews
  for each row execute function security.guard_investigation_reviews_immutable();

create function security.reject_investigation_reviews_truncate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'security.investigation_reviews is append-only and cannot be truncated'
    using errcode = 'P0001';
end;
$$;

revoke all on function security.reject_investigation_reviews_truncate() from public;

create trigger security_investigation_reviews_no_truncate
  before truncate on security.investigation_reviews
  for each statement execute function security.reject_investigation_reviews_truncate();

create function security.reject_investigation_report_after_terminal_review()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from security.investigation_reviews r
     where r.run_id = new.run_id
       and r.decision in ('ACCEPTED', 'REJECTED')
  ) then
    raise exception 'security_investigation_report_review_terminal' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function security.reject_investigation_report_after_terminal_review() from public;

create trigger security_investigation_reports_review_terminal
  before insert on security.investigation_reports
  for each row execute function security.reject_investigation_report_after_terminal_review();

create function security.oye_review_digest(p_review jsonb)
returns text
language sql
immutable
security definer
set search_path = ''
as $$
  select encode(
    sha256(convert_to(security.canonical_jsonb(p_review), 'UTF8')),
    'hex'
  );
$$;

comment on function security.oye_review_digest(jsonb) is
  'Canonical SHA-256 hex digest of a structured ÒYE independent review; key order is sorted lexicographically to match the service canonical JSON contract.';

revoke all on function security.oye_review_digest(jsonb) from public;
grant execute on function security.oye_review_digest(jsonb) to hivorr_api;

create function security.submit_oye_review(
  p_actor_user_id uuid,
  p_run_id uuid,
  p_report_id uuid,
  p_review jsonb,
  p_evidence_refs jsonb,
  p_digest text
)
returns setof security.investigation_reviews
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_run_evidence_ids jsonb;
  v_run_registered_by uuid;
  v_report_submitter uuid;
  v_report_version integer;
  v_latest_version integer;
  v_decision text;
  v_next_round integer;
  v_terminal_count integer;
  v_uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if p_actor_user_id is null
     or platform.current_user_id() is distinct from p_actor_user_id
     or not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.security.review')
     or not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.security.read') then
    raise exception 'security_oye_review_forbidden' using errcode = '42501';
  end if;

  if p_run_id is null or p_report_id is null then
    raise exception 'security_oye_review_target_required' using errcode = '22023';
  end if;
  if p_review is null or jsonb_typeof(p_review) <> 'object'
     or octet_length(p_review::text) > 32768 then
    raise exception 'security_oye_review_invalid' using errcode = '22023';
  end if;
  if p_evidence_refs is null or jsonb_typeof(p_evidence_refs) <> 'array'
     or jsonb_array_length(p_evidence_refs) not between 1 and 100
     or octet_length(p_evidence_refs::text) > 8192 then
    raise exception 'security_oye_review_evidence_required' using errcode = '22023';
  end if;
  if p_digest is null or p_digest !~ '^[0-9a-f]{64}$' then
    raise exception 'security_oye_review_digest_invalid' using errcode = '22023';
  end if;
  if (p_review - array[
       'summary', 'decision', 'attackerAssessmentReview', 'validatedFindings',
       'challengedConclusions', 'missingEvidence', 'unsupportedConclusions',
       'additionalRisks', 'remediationAssessment', 'requiredCorrections',
       'residualRisks', 'evidenceRefs'
     ]) <> '{}'::jsonb then
    raise exception 'security_oye_review_invalid' using errcode = '22023';
  end if;
  if p_review->'attackerAssessmentReview' is not null
     and jsonb_typeof(p_review->'attackerAssessmentReview') = 'object'
     and ((p_review->'attackerAssessmentReview')
          - array['assessment', 'commentary', 'evidenceRefs']) <> '{}'::jsonb then
    raise exception 'security_oye_review_invalid' using errcode = '22023';
  end if;

  v_decision := p_review->>'decision';
  if v_decision is null or v_decision not in ('ACCEPTED', 'NEEDS REVISION', 'REJECTED') then
    raise exception 'security_oye_review_decision_invalid' using errcode = '22023';
  end if;
  if jsonb_typeof(p_review->'summary') is distinct from 'string'
     or length(btrim(p_review->>'summary')) not between 5 and 2000 then
    raise exception 'security_oye_review_invalid' using errcode = '22023';
  end if;
  if p_review->'attackerAssessmentReview' is null
     or jsonb_typeof(p_review->'attackerAssessmentReview') <> 'object'
     or p_review->'attackerAssessmentReview'->>'assessment' is null
     or p_review->'attackerAssessmentReview'->>'assessment' not in
        ('validated', 'challenged', 'insufficient_evidence')
     or jsonb_typeof(p_review->'attackerAssessmentReview'->'commentary') is distinct from 'string'
     or length(btrim(p_review->'attackerAssessmentReview'->>'commentary')) not between 5 and 2000
     or p_review->'attackerAssessmentReview'->'evidenceRefs' is null
     or jsonb_typeof(p_review->'attackerAssessmentReview'->'evidenceRefs') <> 'array'
     or jsonb_array_length(p_review->'attackerAssessmentReview'->'evidenceRefs') not between 1 and 20 then
    raise exception 'security_oye_review_invalid' using errcode = '22023';
  end if;
  if p_review->'validatedFindings' is null
     or jsonb_typeof(p_review->'validatedFindings') <> 'array'
     or jsonb_array_length(p_review->'validatedFindings') > 50
     or p_review->'challengedConclusions' is null
     or jsonb_typeof(p_review->'challengedConclusions') <> 'array'
     or jsonb_array_length(p_review->'challengedConclusions') > 50
     or p_review->'missingEvidence' is null
     or jsonb_typeof(p_review->'missingEvidence') <> 'array'
     or jsonb_array_length(p_review->'missingEvidence') > 50
     or p_review->'unsupportedConclusions' is null
     or jsonb_typeof(p_review->'unsupportedConclusions') <> 'array'
     or jsonb_array_length(p_review->'unsupportedConclusions') > 50
     or p_review->'additionalRisks' is null
     or jsonb_typeof(p_review->'additionalRisks') <> 'array'
     or jsonb_array_length(p_review->'additionalRisks') > 50
     or p_review->'residualRisks' is null
     or jsonb_typeof(p_review->'residualRisks') <> 'array'
     or jsonb_array_length(p_review->'residualRisks') > 50
     or p_review->'requiredCorrections' is null
     or jsonb_typeof(p_review->'requiredCorrections') <> 'array'
     or jsonb_array_length(p_review->'requiredCorrections') > 50
     or jsonb_typeof(p_review->'remediationAssessment') is distinct from 'string'
     or length(btrim(p_review->>'remediationAssessment')) not between 5 and 2000
     or p_review->'evidenceRefs' is null
     or jsonb_typeof(p_review->'evidenceRefs') <> 'array'
     or jsonb_array_length(p_review->'evidenceRefs') not between 1 and 100 then
    raise exception 'security_oye_review_invalid' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_review->'validatedFindings') f
     where jsonb_typeof(f) <> 'object'
        or jsonb_typeof(f->'statement') is distinct from 'string'
        or length(btrim(f->>'statement')) not between 5 and 1000
        or f->'evidenceRefs' is null
        or jsonb_typeof(f->'evidenceRefs') <> 'array'
        or jsonb_array_length(f->'evidenceRefs') not between 1 and 20
        or (f - array['statement', 'evidenceRefs']) <> '{}'::jsonb
  ) or exists (
    select 1 from jsonb_array_elements(p_review->'challengedConclusions') f
     where jsonb_typeof(f) <> 'object'
        or jsonb_typeof(f->'statement') is distinct from 'string'
        or length(btrim(f->>'statement')) not between 5 and 1000
        or jsonb_typeof(f->'reason') is distinct from 'string'
        or length(btrim(f->>'reason')) not between 5 and 1000
        or f->'evidenceRefs' is null
        or jsonb_typeof(f->'evidenceRefs') <> 'array'
        or jsonb_array_length(f->'evidenceRefs') not between 1 and 20
        or (f - array['statement', 'reason', 'evidenceRefs']) <> '{}'::jsonb
  ) then
    raise exception 'security_oye_review_invalid' using errcode = '22023';
  end if;
  if exists (
    select 1
      from jsonb_array_elements(
        p_review->'missingEvidence' || p_review->'unsupportedConclusions' ||
        p_review->'additionalRisks' || p_review->'residualRisks' ||
        p_review->'requiredCorrections'
      ) e
     where jsonb_typeof(e) <> 'string'
        or length(btrim(e #>> '{}')) not between 1 and 1000
  ) then
    raise exception 'security_oye_review_invalid' using errcode = '22023';
  end if;
  if v_decision = 'ACCEPTED' and jsonb_array_length(p_review->'requiredCorrections') <> 0 then
    raise exception 'security_oye_review_decision_invalid' using errcode = '22023';
  end if;
  if v_decision = 'NEEDS REVISION'
     and jsonb_array_length(p_review->'requiredCorrections') < 1 then
    raise exception 'security_oye_review_decision_invalid' using errcode = '22023';
  end if;
  if p_digest <> security.oye_review_digest(p_review) then
    raise exception 'security_oye_review_digest_mismatch' using errcode = '22023';
  end if;
  if lower(p_review::text) ~ '"[^"]*(password|passwd|secret|token|api_?key|apikey|authorization|cookie|private_?key|credential|card_?number|cvv)[^"]*"[[:space:]]*:'
     or p_review::text ~* '([0-9]{1,3}\.){3}[0-9]{1,3}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|bearer[[:space:]]+[^[:space:]]+|basic[[:space:]]+[^[:space:]]+|sk_(live|test)_[a-z0-9]+|ghp_[a-z0-9]+|github_pat_[a-z0-9_]+|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+|-----BEGIN [A-Z ]*PRIVATE KEY-----|(token|password|passwd|secret|api[_-]?key)[[:space:]]*[=:][[:space:]]*[^[:space:]]+' then
    raise exception 'security_oye_review_sensitive' using errcode = '22023';
  end if;

  select r.evidence_ids, r.registered_by
    into v_run_evidence_ids, v_run_registered_by
    from security.investigation_runs r
   where r.id = p_run_id
   for update;
  if v_run_evidence_ids is null then
    raise exception 'security_oye_review_run_not_found' using errcode = 'P0002';
  end if;

  select p.submitted_by, p.version
    into v_report_submitter, v_report_version
    from security.investigation_reports p
   where p.id = p_report_id
     and p.run_id = p_run_id;
  if v_report_submitter is null then
    raise exception 'security_oye_review_report_not_found' using errcode = 'P0002';
  end if;

  if p_actor_user_id = v_report_submitter then
    raise exception 'security_oye_review_self_approval_forbidden' using errcode = '42501';
  end if;
  if p_actor_user_id = v_run_registered_by then
    raise exception 'security_oye_review_registrant_forbidden' using errcode = '42501';
  end if;

  select max(p.version) into v_latest_version
    from security.investigation_reports p
   where p.run_id = p_run_id;
  if v_report_version is distinct from v_latest_version then
    raise exception 'security_oye_review_stale_report' using errcode = '22023';
  end if;

  select count(*) into v_terminal_count
    from security.investigation_reviews r
   where r.run_id = p_run_id
     and r.decision in ('ACCEPTED', 'REJECTED');
  if v_terminal_count > 0 then
    raise exception 'security_oye_review_terminal' using errcode = '23514';
  end if;

  select coalesce(max(r.review_round), 0) into v_next_round
    from security.investigation_reviews r
   where r.run_id = p_run_id;
  if v_next_round >= 3 then
    raise exception 'security_oye_review_cycle_exhausted' using errcode = '23514';
  end if;
  if v_next_round > 0 then
    select max(p.version) into v_latest_version
      from security.investigation_reviews r
      join security.investigation_reports p on p.id = r.report_id
     where r.run_id = p_run_id;
    if v_report_version <= v_latest_version then
      raise exception 'security_oye_review_revision_required' using errcode = '22023';
    end if;
  end if;
  v_next_round := v_next_round + 1;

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
    raise exception 'security_oye_review_evidence_invalid' using errcode = '22023';
  end if;

  if (select count(distinct j.id)
        from jsonb_array_elements_text(p_evidence_refs) j(id))
       <> jsonb_array_length(p_evidence_refs)
     or (select count(distinct r.id)
           from jsonb_array_elements_text(p_review->'evidenceRefs') r(id))
       <> jsonb_array_length(p_review->'evidenceRefs')
     or exists (
       select 1 from jsonb_array_elements_text(p_evidence_refs) j(id)
        where not exists (
          select 1 from jsonb_array_elements_text(p_review->'evidenceRefs') r(id)
           where r.id = j.id
        )
     )
     or exists (
       select 1 from jsonb_array_elements_text(p_review->'evidenceRefs') r(id)
        where not exists (
          select 1 from jsonb_array_elements_text(p_evidence_refs) e(id)
           where e.id = r.id
        )
     ) then
    raise exception 'security_oye_review_evidence_invalid' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements_text(p_review->'attackerAssessmentReview'->'evidenceRefs') r(id)
     where not exists (
       select 1 from jsonb_array_elements_text(p_review->'evidenceRefs') e(id)
        where e.id = r.id
     )
  ) then
    raise exception 'security_oye_review_evidence_invalid' using errcode = '22023';
  end if;
  if exists (
    select 1
      from jsonb_array_elements(p_review->'validatedFindings') f,
           jsonb_array_elements_text(f->'evidenceRefs') r(id)
     where not exists (
       select 1 from jsonb_array_elements_text(p_review->'evidenceRefs') e(id)
        where e.id = r.id
     )
  ) then
    raise exception 'security_oye_review_finding_evidence_invalid' using errcode = '22023';
  end if;
  if exists (
    select 1
      from jsonb_array_elements(p_review->'challengedConclusions') f,
           jsonb_array_elements_text(f->'evidenceRefs') r(id)
     where not exists (
       select 1 from jsonb_array_elements_text(p_review->'evidenceRefs') e(id)
        where e.id = r.id
     )
  ) then
    raise exception 'security_oye_review_challenge_evidence_invalid' using errcode = '22023';
  end if;

  insert into security.investigation_reviews
    (run_id, report_id, review_round, reviewer_identity, decision, review,
     evidence_refs, review_digest, escalation_required, submitted_by)
  values
    (p_run_id, p_report_id, v_next_round, 'oye', v_decision, p_review,
     p_evidence_refs, p_digest,
     (v_decision = 'REJECTED' or (v_decision = 'NEEDS REVISION' and v_next_round >= 3)),
     p_actor_user_id)
  returning id into v_id;

  return query select * from security.investigation_reviews r where r.id = v_id;
end;
$$;

comment on function security.submit_oye_review(uuid, uuid, uuid, jsonb, jsonb, text) is
  'Appends one immutable validated ÒYE (oye) independent review linked to the latest validated ỌGBỌ́N report version. Requires actor-bound admin.security.review and admin.security.read, separation from the report submitter and run registrant, active clean evidence on the run, bounded review cycles and canonical digest verification; no AI provider call occurs.';

revoke all on function security.submit_oye_review(uuid, uuid, uuid, jsonb, jsonb, text) from public;
grant execute on function security.submit_oye_review(uuid, uuid, uuid, jsonb, jsonb, text) to hivorr_api;

grant select on security.investigation_reviews to hivorr_api;

revoke all on all functions in schema security from public;

insert into admin.permissions (key, namespace, description, sensitivity)
values
  ('admin.security.review', 'admin.security',
   'Submit immutable ÒYE independent reviews for validated ỌGBỌ́N investigation reports', 'critical')
on conflict (key) do nothing;

insert into admin.role_permissions (role_id, permission_key)
select r.id, p.key
  from admin.roles r
  join admin.permissions p on p.key = 'admin.security.review'
 where r.key in ('founder', 'governance_admin')
on conflict do nothing;
