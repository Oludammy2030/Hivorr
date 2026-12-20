-- Claim a submitted lane at review time (EP-02-070).
--
-- A lane submission opens its control-portal review while still SUBMITTED:
-- `open_verification_review` only checks and records the pending review, and no
-- production path moves the attempt to UNDER_REVIEW. The decision function then
-- refused every real portal approval with `verification_submission_not_under_review`
-- (SQLSTATE 23514) even though both lane transitions are in the approved table.
--
-- Replace `record_verification_decision` so a reviewer decision on a SUBMITTED
-- lane claims the attempt and its lane case into UNDER_REVIEW inside the same
-- transaction, then applies the existing decision, KYC tier effect and immutable
-- decision record. The transition table still enforces both edges. The decision
-- row keeps `from_state = 'UNDER_REVIEW'`, the review state the decision moved
-- from; the caller's prior-state read still records the pre-call SUBMITTED state
-- in the audit row. An attempt that is neither SUBMITTED nor UNDER_REVIEW is
-- refused exactly as before.

create or replace function admin.record_verification_decision(
  p_actor_user_id uuid,
  p_case_id uuid,
  p_decision text,
  p_reason text
)
returns table (
  case_id uuid,
  reference text,
  title text,
  lane text,
  review_status text,
  case_status text,
  priority text,
  subject_type text,
  subject_id text,
  assignee_email text,
  evidence_count bigint,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_case_type text;
  v_evidence bigint;
  v_review_status text;
  v_case_status text;
  v_outcome text;
  v_lane text;
  v_subject_type text;
  v_subject_id text;
  v_submission_id uuid;
  v_submission_state text;
  v_lane_case_id uuid;
  v_account_id uuid;
  v_requested_tier text;
  v_next_state text;
  v_decision text;
begin
  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.verification.review') then
    raise exception 'verification_forbidden' using errcode = '42501';
  end if;

  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'verification_reason_required' using errcode = '22023';
  end if;

  if p_decision is null
     or p_decision not in ('approve', 'reject', 'request_information') then
    raise exception 'verification_decision_invalid' using errcode = '22023';
  end if;

  select c.case_type, c.subject_type, c.subject_id
    into v_case_type, v_subject_type, v_subject_id
    from admin.cases c
   where c.id = p_case_id
   for update;

  if v_case_type is null then
    raise exception 'verification_case_not_found' using errcode = 'P0002';
  end if;

  if v_case_type <> 'verification_review' then
    raise exception 'verification_case_invalid' using errcode = '22023';
  end if;

  select count(*) into v_evidence
    from admin.case_evidence e
   where e.case_id = p_case_id and e.status = 'active';

  select v.lane into v_lane
    from admin.verification_reviews v
   where v.case_id = p_case_id;

  -- A lane submission carries its own evidence; the control-portal case evidence
  -- is not used for it. Resolve the attempt when the case points at one.
  if v_subject_type = 'verification_submission' and v_subject_id is not null then
    select s.id, s.state, s.case_id, s.account_id, s.requested_kyc_tier
      into v_submission_id, v_submission_state, v_lane_case_id, v_account_id, v_requested_tier
      from profile.verification_submissions s
     where s.id = v_subject_id::uuid
     for update;

    if v_submission_id is null then
      raise exception 'verification_submission_not_found' using errcode = 'P0002';
    end if;

    if v_submission_state = 'SUBMITTED' then
      update profile.verification_submissions s
         set state = 'UNDER_REVIEW',
             frozen_at = coalesce(frozen_at, now()),
             updated_at = now()
       where s.id = v_submission_id;

      update profile.verification_cases c
         set state = 'UNDER_REVIEW',
             state_changed_at = now(),
             updated_at = now()
       where c.account_id = v_account_id
         and c.lane = v_lane;

      v_submission_state := 'UNDER_REVIEW';
    end if;

    if v_submission_state <> 'UNDER_REVIEW' then
      raise exception 'verification_submission_not_under_review' using errcode = '23514';
    end if;
  end if;

  if p_decision = 'approve' and v_submission_id is null and v_evidence = 0 then
    raise exception 'verification_evidence_required' using errcode = '23514';
  end if;

  insert into admin.verification_reviews
    (case_id, lane, status, decided_by, decided_at, decision_reason)
  values
    (p_case_id, coalesce(v_lane, 'identity'),
     case p_decision
       when 'approve' then 'approved'
       when 'reject' then 'rejected'
       else 'information_requested'
     end,
     p_actor_user_id, now(), btrim(p_reason))
  on conflict on constraint verification_reviews_case_id_key do update
    set status = excluded.status,
        decided_by = excluded.decided_by,
        decided_at = excluded.decided_at,
        decision_reason = excluded.decision_reason,
        updated_at = now();

  if p_decision = 'approve' then
    v_review_status := 'approved';
    v_case_status := 'DECIDED';
    v_outcome := 'verification_approved';
    v_next_state := 'APPROVED';
    v_decision := 'APPROVED';
  elsif p_decision = 'reject' then
    v_review_status := 'rejected';
    v_case_status := 'DECIDED';
    v_outcome := 'verification_rejected';
    v_next_state := 'REJECTED';
    v_decision := 'REJECTED';
  else
    v_review_status := 'information_requested';
    v_case_status := 'PENDING_INFORMATION';
    v_outcome := null;
    -- The shared state set has no information-requested state; the attempt is
    -- rejected with a reason so the lane reopens for resubmission.
    v_next_state := 'REJECTED';
    v_decision := 'REJECTED';
  end if;

  if v_submission_id is not null then
    update profile.verification_submissions s
       set state = v_next_state,
           decided_at = now(),
           reason_code = case
             when p_decision = 'request_information' then 'information_required'
             else null
           end,
           updated_at = now()
     where s.id = v_submission_id;

    update profile.verification_cases c
       set state = v_next_state,
           reason_code = case
             when p_decision = 'request_information' then 'information_required'
             else null
           end,
           state_changed_at = now(),
           updated_at = now()
     where c.account_id = v_account_id
       and c.lane = v_lane;

    insert into profile.verification_decisions
      (case_id, admin_case_id, submission_id, account_id, lane, decision,
       reason_code, reason, decided_by, decided_at, from_state, to_state,
       evidence_ids)
    values
      (v_lane_case_id, p_case_id, v_submission_id, v_account_id, v_lane, v_decision,
       case when p_decision = 'request_information' then 'information_required'
            else 'reviewer_decision' end,
       btrim(p_reason), p_actor_user_id, now(),
       v_submission_state, v_next_state,
       coalesce(
         (select array_agg(e.id order by e.uploaded_at)
            from profile.verification_evidence e
           where e.submission_id = v_submission_id),
         '{}'::uuid[]
       ));

    if v_lane = 'kyc' and p_decision = 'approve' and v_requested_tier is not null then
      perform 1 from identity.set_kyc_tier(
        p_actor_user_id, v_account_id, v_requested_tier, btrim(p_reason)
      );
    end if;
  end if;

  update admin.cases c
     set status = v_case_status,
         outcome = v_outcome,
         closure_reason = btrim(p_reason),
         closed_at = case when v_case_status = 'DECIDED' then now() else c.closed_at end,
         updated_at = now()
   where c.id = p_case_id;

  insert into admin.case_events (case_id, event_type, actor_user_id, summary)
  values (p_case_id, 'verification_' || v_review_status, p_actor_user_id,
          'Verification decision: ' || v_review_status || ' — ' || btrim(p_reason));

  return query
    select q.* from admin.list_verification_queue(p_actor_user_id, '') q
     where q.case_id = p_case_id;
end;
$$;

revoke all on function admin.record_verification_decision(uuid, uuid, text, text) from public;
grant execute on function admin.record_verification_decision(uuid, uuid, text, text) to hivorr_api;
