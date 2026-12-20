-- Double-blind review workflow, moderation and aggregate rating read model
-- (EP-03-022, G0-04 decided 2026-12-20).
--
-- Reviews are immutable after submission. The API role keeps SELECT/INSERT on
-- services.reviews but loses the column UPDATE grants: reveal and moderation
-- run only through the narrow security-definer functions below, which enforce
-- the reveal rule, the moderation permission and the audit contract.
--
-- Reveal rule (G0-04): a SUBMITTED review becomes REVEALED when both parties to
-- the completed engagement have submitted or the 14-day review window closes,
-- whichever happens first. Aggregates count REVEALED reviews only; moderation
-- moves a review to MODERATED, which removes it from aggregates and from the
-- counterparty/public projection.

set local lock_timeout = '5s';

revoke update (status, revealed_at, moderated_at, moderation_reason, moderated_by)
  on services.reviews from hivorr_api;

-- Definer owner policies for FORCE RLS so the security-definer functions below
-- can read and update reviews without broadening API-role access.
create policy reviews_definer_select on services.reviews
  for select to hivorr_migrator, postgres using (true);
create policy reviews_definer_update on services.reviews
  for update to hivorr_migrator, postgres using (true) with check (true);

create function services.reveal_due_reviews(
  p_engagement_id uuid
)
returns table (
  review_id uuid,
  engagement_id uuid,
  reviewer_account_id uuid,
  reviewee_account_id uuid,
  revealed_at timestamptz,
  trigger_reason text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_review record;
  v_revealed_at timestamptz;
begin
  if platform.current_account_id() is null then
    raise exception 'review_reveal_unauthenticated' using errcode = '42501';
  end if;

  for v_review in
    select r.id,
           r.engagement_id,
           r.reviewer_account_id,
           r.reviewee_account_id,
           case
             when (
               select count(*)
                 from services.reviews r2
                where r2.engagement_id = r.engagement_id
             ) >= 2 then 'BOTH_SUBMITTED'
             else 'WINDOW_CLOSED'
           end as trigger_reason
      from services.reviews r
      join services.engagements e on e.id = r.engagement_id
     where r.status = 'SUBMITTED'
       and e.status = 'COMPLETED'
       and (p_engagement_id is null or e.id = p_engagement_id)
       and (
         (
           select count(*)
             from services.reviews r2
            where r2.engagement_id = e.id
         ) >= 2
         or (
           e.review_window_closes_at is not null
           and e.review_window_closes_at <= now()
         )
       )
     order by r.created_at, r.id
     for update of r
  loop
    update services.reviews r
       set status = 'REVEALED',
           revealed_at = coalesce(r.revealed_at, now())
     where r.id = v_review.id
    returning r.revealed_at into v_revealed_at;

    return query
      select v_review.id,
             v_review.engagement_id,
             v_review.reviewer_account_id,
             v_review.reviewee_account_id,
             v_revealed_at,
             v_review.trigger_reason;
  end loop;
end;
$$;

comment on function services.reveal_due_reviews(uuid) is
  'Reveals SUBMITTED reviews for one engagement (or all when null) when both parties have submitted or the 14-day review window has closed. Returns only the reviews transitioned by this call, with the server-computed trigger reason.';

revoke all on function services.reveal_due_reviews(uuid) from public;
grant execute on function services.reveal_due_reviews(uuid) to hivorr_api;

create function services.moderate_review(
  p_actor_user_id uuid,
  p_review_id uuid,
  p_reason text
)
returns table (
  id uuid,
  engagement_id uuid,
  reviewer_account_id uuid,
  reviewee_account_id uuid,
  rating integer,
  comment text,
  status text,
  created_at timestamptz,
  revealed_at timestamptz,
  moderated_at timestamptz,
  moderation_reason text,
  previous_status text,
  changed boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row services.reviews%rowtype;
  v_previous text;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if platform.current_account_id() is null
     or platform.current_user_id() is distinct from p_actor_user_id then
    raise exception 'review_moderation_unauthenticated' using errcode = '42501';
  end if;

  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.dispute.resolve') then
    raise exception 'review_moderation_forbidden' using errcode = '42501';
  end if;

  if length(v_reason) < 3 or length(v_reason) > 1000 then
    raise exception 'review_moderation_reason_invalid' using errcode = '22023';
  end if;

  select *
    into v_row
    from services.reviews r
   where r.id = p_review_id
   for update;

  if not found then
    raise exception 'review_not_found' using errcode = 'P0002';
  end if;

  v_previous := v_row.status;

  if v_previous = 'MODERATED' then
    return query
      select v_row.id,
             v_row.engagement_id,
             v_row.reviewer_account_id,
             v_row.reviewee_account_id,
             v_row.rating,
             v_row.comment,
             v_row.status,
             v_row.created_at,
             v_row.revealed_at,
             v_row.moderated_at,
             v_row.moderation_reason,
             v_previous,
             false;
    return;
  end if;

  update services.reviews r
     set status = 'MODERATED',
         moderation_reason = v_reason,
         moderated_at = coalesce(r.moderated_at, now()),
         moderated_by = p_actor_user_id
   where r.id = p_review_id
  returning * into v_row;

  return query
    select v_row.id,
           v_row.engagement_id,
           v_row.reviewer_account_id,
           v_row.reviewee_account_id,
           v_row.rating,
           v_row.comment,
           v_row.status,
           v_row.created_at,
           v_row.revealed_at,
           v_row.moderated_at,
           v_row.moderation_reason,
           v_previous,
           true;
end;
$$;

comment on function services.moderate_review(uuid, uuid, text) is
  'Moderates one review to MODERATED with a reason and audit actor. Requires admin.dispute.resolve; content stays immutable and repeated moderation is a no-op.';

revoke all on function services.moderate_review(uuid, uuid, text) from public;
grant execute on function services.moderate_review(uuid, uuid, text) to hivorr_api;

create function services.public_rating_summary(
  p_reviewee_account_ids uuid[]
)
returns table (
  reviewee_account_id uuid,
  review_count integer,
  rating_average numeric(5, 2)
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.reviewee_account_id,
         count(*)::integer as review_count,
         round(avg(r.rating)::numeric, 2)::numeric(5, 2) as rating_average
    from services.reviews r
   where r.reviewee_account_id = any(p_reviewee_account_ids)
     and r.status = 'REVEALED'
   group by r.reviewee_account_id
$$;

comment on function services.public_rating_summary(uuid[]) is
  'Server-computed aggregate rating per reviewee account over REVEALED, non-moderated reviews only; returns count and two-decimal average, never review rows or personal data.';

revoke all on function services.public_rating_summary(uuid[]) from public;
grant execute on function services.public_rating_summary(uuid[])
  to hivorr_api, hivorr_readonly;

create view services.rating_summary
with (security_invoker = true) as
  select r.reviewee_account_id,
         count(*)::integer as review_count,
         round(avg(r.rating)::numeric, 2)::numeric(5, 2) as rating_average
    from services.reviews r
   where r.status = 'REVEALED'
   group by r.reviewee_account_id;

comment on view services.rating_summary is
  'Aggregate rating read model derived from REVEALED, non-moderated reviews; security_invoker so owner RLS applies.';

grant select on services.rating_summary to hivorr_api, hivorr_readonly;
