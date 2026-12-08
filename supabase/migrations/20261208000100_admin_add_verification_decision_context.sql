-- Prior state for a verification decision (EP-02-056).
--
-- An audit row must say what a decision changed. `record_verification_decision`
-- locks the case and the submission but returns only the decided state, and no
-- application role holds a table grant on the admin case tables. This narrow
-- security-definer read returns the state as it stands, so the caller can write
-- the prior state into the same transaction as the decision.
--
-- It reads only. It writes nothing, and it grants no table access: the
-- privilege check is the same `admin.verification.review` capability the
-- decision itself requires.

create function admin.verification_decision_context(
  p_actor_user_id uuid,
  p_case_id uuid
)
returns table (
  review_status text,
  case_status text,
  submission_state text,
  lane text
)
language plpgsql
security definer
stable
set search_path = ''
as $$
begin
  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.verification.review') then
    raise exception 'verification_forbidden' using errcode = '42501';
  end if;

  if p_case_id is null then
    raise exception 'verification_case_required' using errcode = '22023';
  end if;

  return query
    select coalesce(v.status, 'not_reviewed')::text,
           c.status::text,
           s.state::text,
           coalesce(v.lane, s.lane, 'identity')::text
      from admin.cases c
      left join admin.verification_reviews v on v.case_id = c.id
      left join profile.verification_submissions s
             on c.subject_type = 'verification_submission'
            and s.id::text = c.subject_id
     where c.id = p_case_id;
end;
$$;

comment on function admin.verification_decision_context(uuid, uuid) is
  'Read-only prior state for a verification decision so the audit row can record what changed. Requires admin.verification.review.';

revoke all on function admin.verification_decision_context(uuid, uuid) from public;
grant execute on function admin.verification_decision_context(uuid, uuid) to hivorr_api;
