-- Verification review detail read (control portal).
--
-- A reviewer opening a verification queue case needs the case, its lane
-- submission, the applicant context and the submitted evidence metadata beside
-- the decision actions. The control-portal API role holds no table grant on the
-- admin case tables and RLS on the profile tables is owner-scoped, so the read
-- is narrow, security-definer and gated by `admin.verification.review`.
--
-- Three read-only functions:
--
-- - `admin.verification_review_detail` returns one row for a
--   `verification_review` case: case fields, review state, the linked
--   submission (when the subject is a lane submission), applicant account/user/
--   profile/business context and the current decision metadata.
-- - `admin.verification_review_evidence` returns metadata for the case's
--   evidence: `profile.verification_evidence` rows for a lane submission
--   (`source = 'submission'`, carrying `doc_kind` and `scan_state`), or
--   read-only metadata for `admin.case_evidence` on a control-created case
--   (`source = 'case'`, no scan state, never signed by this path). Neither
--   returns `object_key` or `storage_key`.
-- - `admin.verification_review_evidence_read` resolves the object key for one
--   clean submitted evidence row that belongs to the case's submission. It
--   refuses non-verification cases, foreign evidence, manual case evidence and
--   any evidence whose `scan_state` is not `CLEAN`.
--
-- All three require `admin.verification.review`, pin `search_path = ''`, fully
-- qualify every name and raise `P0002` for a missing or non-verification case
-- so an unrelated case type is not distinguishable from a missing one. No
-- table grants are widened.

create function admin.verification_review_detail(
  p_actor_user_id uuid,
  p_case_id uuid
)
returns table (
  case_id uuid,
  reference text,
  title text,
  description text,
  case_status text,
  case_priority text,
  case_severity text,
  outcome text,
  closure_reason text,
  created_at timestamptz,
  closed_at timestamptz,
  assignee_name text,
  assignee_email text,
  lane text,
  review_status text,
  decided_at timestamptz,
  decision_reason text,
  decided_by_name text,
  decided_by_email text,
  submission_id uuid,
  submission_state text,
  submission_reason_code text,
  submitted_at timestamptz,
  submission_decided_at timestamptz,
  frozen_at timestamptz,
  requested_kyc_tier text,
  account_id uuid,
  account_status text,
  legal_name text,
  current_kyc_tier text,
  profile_display_name text,
  profile_locale text,
  profile_timezone text,
  applicant_email text,
  applicant_phone text,
  applicant_display_name text,
  applicant_user_status text,
  email_verified_at timestamptz,
  phone_verified_at timestamptz,
  business_trading_name text,
  business_legal_name text,
  business_registration_number text,
  business_jurisdiction text
)
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_case record;
  v_submission_id uuid;
  v_submission_state text;
  v_submission_reason_code text;
  v_submission_submitted_at timestamptz;
  v_submission_decided_at timestamptz;
  v_submission_frozen_at timestamptz;
  v_submission_requested_kyc_tier text;
  v_submission_lane text;
  v_submission_account_id uuid;
begin
  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.verification.review') then
    raise exception 'verification_forbidden' using errcode = '42501';
  end if;

  select c.*
    into v_case
    from admin.cases c
   where c.id = p_case_id
     and c.case_type = 'verification_review';

  if v_case.id is null then
    raise exception 'verification_case_not_found' using errcode = 'P0002';
  end if;

  if v_case.subject_type = 'verification_submission' and v_case.subject_id is not null then
    select s.id, s.state, s.reason_code, s.submitted_at, s.decided_at, s.frozen_at,
           s.requested_kyc_tier, s.lane, s.account_id
      into v_submission_id, v_submission_state, v_submission_reason_code,
           v_submission_submitted_at, v_submission_decided_at, v_submission_frozen_at,
           v_submission_requested_kyc_tier, v_submission_lane, v_submission_account_id
      from profile.verification_submissions s
     where s.id::text = v_case.subject_id;
  end if;

  return query
    select
      v_case.id,
      v_case.reference,
      v_case.title,
      v_case.description,
      v_case.status,
      v_case.priority,
      v_case.severity,
      v_case.outcome,
      v_case.closure_reason,
      v_case.created_at,
      v_case.closed_at,
      assignee.display_name,
      assignee.email,
      coalesce(review.lane, v_submission_lane, 'identity'),
      coalesce(review.status, 'pending'),
      review.decided_at,
      review.decision_reason,
      decider.display_name,
      decider.email,
      v_submission_id,
      v_submission_state,
      v_submission_reason_code,
      v_submission_submitted_at,
      v_submission_decided_at,
      v_submission_frozen_at,
      v_submission_requested_kyc_tier,
      acct.id,
      acct.status,
      acct.legal_name,
      acct.kyc_tier,
      pr.display_name,
      pr.locale,
      pr.timezone,
      applicant.email,
      applicant.phone,
      applicant.display_name,
      applicant.status,
      applicant.email_verified_at,
      applicant.phone_verified_at,
      biz.trading_name,
      biz.legal_name,
      biz.registration_number,
      biz.jurisdiction
    from (select 1) as anchor
    left join admin.verification_reviews review on review.case_id = v_case.id
    left join identity.users assignee on assignee.id = v_case.assignee_id
    left join identity.users decider on decider.id = review.decided_by
    left join identity.accounts acct on acct.id = v_submission_account_id
    left join profile.profiles pr on pr.account_id = v_submission_account_id
    left join lateral (
      select u.email, u.phone, u.display_name, u.status,
             u.email_verified_at, u.phone_verified_at
        from identity.users u
       where u.account_id = v_submission_account_id
       order by u.created_at, u.id
       limit 1
    ) applicant on true
    left join profile.businesses biz on biz.account_id = v_submission_account_id;
end;
$$;

comment on function admin.verification_review_detail(uuid, uuid) is
  'Read-only verification review detail for a verification_review case: case, review, linked submission, applicant and business context. Requires admin.verification.review; refuses other case types as not found.';

revoke all on function admin.verification_review_detail(uuid, uuid) from public;
grant execute on function admin.verification_review_detail(uuid, uuid) to hivorr_api;

create function admin.verification_review_evidence(
  p_actor_user_id uuid,
  p_case_id uuid
)
returns table (
  evidence_id uuid,
  source text,
  doc_kind text,
  file_name text,
  content_type text,
  size_bytes bigint,
  sha256 text,
  scan_state text,
  evidence_status text,
  uploaded_at timestamptz
)
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_case_id uuid;
  v_subject_type text;
  v_subject_id text;
begin
  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.verification.review') then
    raise exception 'verification_forbidden' using errcode = '42501';
  end if;

  select c.id, c.subject_type, c.subject_id
    into v_case_id, v_subject_type, v_subject_id
    from admin.cases c
   where c.id = p_case_id
     and c.case_type = 'verification_review';

  if v_case_id is null then
    raise exception 'verification_case_not_found' using errcode = 'P0002';
  end if;

  if v_subject_type = 'verification_submission' and v_subject_id is not null then
    return query
      select e.id, 'submission'::text, e.doc_kind, null::text, e.content_type,
             e.size_bytes, e.sha256, e.scan_state, null::text, e.uploaded_at
        from profile.verification_evidence e
        join profile.verification_submissions s on s.id = e.submission_id
       where s.id::text = v_subject_id
       order by e.uploaded_at, e.id;
  else
    return query
      select ce.id, 'case'::text, null::text, ce.file_name, ce.mime_type,
             ce.size_bytes, ce.sha256, null::text, ce.status, ce.uploaded_at
        from admin.case_evidence ce
       where ce.case_id = v_case_id
       order by (ce.status = 'active') desc, ce.uploaded_at desc, ce.id;
  end if;
end;
$$;

comment on function admin.verification_review_evidence(uuid, uuid) is
  'Evidence metadata for one verification_review case without object keys: submission evidence with doc_kind and scan_state, or read-only case evidence for a control-created case. Requires admin.verification.review.';

revoke all on function admin.verification_review_evidence(uuid, uuid) from public;
grant execute on function admin.verification_review_evidence(uuid, uuid) to hivorr_api;

create function admin.verification_review_evidence_read(
  p_actor_user_id uuid,
  p_case_id uuid,
  p_evidence_id uuid
)
returns table (
  evidence_id uuid,
  submission_id uuid,
  lane text,
  object_key text,
  content_type text,
  doc_kind text,
  scan_state text
)
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_case_id uuid;
  v_subject_type text;
  v_subject_id text;
  v_evidence_id uuid;
  v_submission_id uuid;
  v_lane text;
  v_object_key text;
  v_content_type text;
  v_doc_kind text;
  v_scan_state text;
begin
  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.verification.review') then
    raise exception 'verification_forbidden' using errcode = '42501';
  end if;

  select c.id, c.subject_type, c.subject_id
    into v_case_id, v_subject_type, v_subject_id
    from admin.cases c
   where c.id = p_case_id
     and c.case_type = 'verification_review';

  if v_case_id is null then
    raise exception 'verification_case_not_found' using errcode = 'P0002';
  end if;

  if v_subject_type is distinct from 'verification_submission' or v_subject_id is null then
    raise exception 'verification_evidence_not_found' using errcode = 'P0002';
  end if;

  select e.id, e.submission_id, s.lane, e.object_key, e.content_type, e.doc_kind, e.scan_state
    into v_evidence_id, v_submission_id, v_lane, v_object_key, v_content_type, v_doc_kind, v_scan_state
    from profile.verification_evidence e
    join profile.verification_submissions s on s.id = e.submission_id
   where e.id = p_evidence_id
     and s.id::text = v_subject_id;

  if v_evidence_id is null then
    raise exception 'verification_evidence_not_found' using errcode = 'P0002';
  end if;

  if v_scan_state <> 'CLEAN' then
    raise exception 'verification_evidence_not_clean' using errcode = '23514';
  end if;

  return query
    select v_evidence_id, v_submission_id, v_lane, v_object_key, v_content_type, v_doc_kind, v_scan_state;
end;
$$;

comment on function admin.verification_review_evidence_read(uuid, uuid, uuid) is
  'Resolves the object key for one CLEAN submitted evidence row belonging to the case submission. Requires admin.verification.review; refuses non-verification cases, foreign evidence, manual case evidence and non-clean scan states.';

revoke all on function admin.verification_review_evidence_read(uuid, uuid, uuid) from public;
grant execute on function admin.verification_review_evidence_read(uuid, uuid, uuid) to hivorr_api;
