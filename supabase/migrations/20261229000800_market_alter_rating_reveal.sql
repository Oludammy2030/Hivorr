-- G4-006 (M-08 / DB-EP04-07): bind rating reveal functions to the order/errand
-- context and keep the cross-context aggregate refresh minimal.
--
-- * market.reveal_due_order_ratings(uuid) / errands.reveal_due_errand_ratings(uuid)
--   now require a non-null context id and a caller who is a party to that
--   order (buyer/seller/rider) or errand (requester/assigned provider); null,
--   foreign or outsider calls fail closed with 42501. The participant path may
--   return the revealed rows for that participant's own context only.
-- * market.reveal_all_due_order_ratings() / errands.reveal_all_due_errand_ratings()
--   are participant-scoped bounded (limit 100) refresh helpers used by rating
--   summary/rider-stat reads; they require an authenticated caller, only touch
--   the caller's own orders/errands, and return only transitioned event
--   identifiers/metadata (rating id, context id, rater/target account ids and
--   roles, revealed_at, trigger reason) — never the rating value or comment.
--
-- All functions remain SECURITY DEFINER with pinned search_path and API-only
-- execute; readonly/worker/public receive no execute grant.

create or replace function market.reveal_due_order_ratings(
  p_order_id uuid
)
returns table (
  rating_id uuid,
  order_id uuid,
  rater_account_id uuid,
  rater_role text,
  target_account_id uuid,
  target_role text,
  rating integer,
  revealed_at timestamptz,
  trigger_reason text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rating record;
  v_revealed_at timestamptz;
begin
  if platform.current_account_id() is null or p_order_id is null then
    raise exception 'rating_reveal_forbidden' using errcode = '42501';
  end if;

  if not exists (
    select 1
      from market.orders o
     where o.id = p_order_id
       and (
         o.buyer_account_id = platform.current_account_id()
         or o.seller_account_id = platform.current_account_id()
         or o.rider_account_id = platform.current_account_id()
       )
  ) then
    raise exception 'rating_reveal_forbidden' using errcode = '42501';
  end if;

  for v_rating in
    select r.id,
           r.order_id,
           r.rater_account_id,
           r.rater_role,
           r.target_account_id,
           r.target_role,
           r.rating,
           case
             when exists (
               select 1 from market.order_ratings c
                where c.order_id = r.order_id
                  and c.rater_account_id = r.target_account_id
                  and c.target_account_id = r.rater_account_id
                  and c.rater_role = r.target_role
                  and c.target_role = r.rater_role
             ) then 'BOTH_SUBMITTED'
             else 'WINDOW_CLOSED'
           end as trigger_reason
      from market.order_ratings r
      join market.orders o on o.id = r.order_id
     where r.status = 'SUBMITTED'
       and r.order_id = p_order_id
       and (
         exists (
           select 1 from market.order_ratings c
            where c.order_id = r.order_id
              and c.rater_account_id = r.target_account_id
              and c.target_account_id = r.rater_account_id
              and c.rater_role = r.target_role
              and c.target_role = r.rater_role
         )
         or (
           o.status = 'COMPLETED'
           and o.completed_at is not null
           and o.completed_at + interval '14 days' <= now()
         )
       )
     order by r.created_at, r.id
     for update of r
  loop
    update market.order_ratings r
       set status = 'REVEALED',
           revealed_at = coalesce(r.revealed_at, now())
     where r.id = v_rating.id
    returning r.revealed_at into v_revealed_at;

    return query
      select v_rating.id,
             v_rating.order_id,
             v_rating.rater_account_id,
             v_rating.rater_role,
             v_rating.target_account_id,
             v_rating.target_role,
             v_rating.rating,
             v_revealed_at,
             v_rating.trigger_reason;
  end loop;
end;
$$;

comment on function market.reveal_due_order_ratings(uuid) is
  'Reveals due SUBMITTED order ratings for one order when the counterparty pair both submitted or the 14-day window closed, only for a party to that order (buyer/seller/rider); null/foreign/outsider callers fail closed 42501; returns the revealed rows for that order.';

revoke all on function market.reveal_due_order_ratings(uuid) from public;
grant execute on function market.reveal_due_order_ratings(uuid) to hivorr_api;

create function market.reveal_all_due_order_ratings()
returns table (
  rating_id uuid,
  order_id uuid,
  rater_account_id uuid,
  rater_role text,
  target_account_id uuid,
  target_role text,
  revealed_at timestamptz,
  trigger_reason text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rating record;
  v_revealed_at timestamptz;
begin
  if platform.current_account_id() is null then
    raise exception 'rating_reveal_forbidden' using errcode = '42501';
  end if;

  for v_rating in
    select r.id,
           r.order_id,
           r.rater_account_id,
           r.rater_role,
           r.target_account_id,
           r.target_role,
           case
             when exists (
               select 1 from market.order_ratings c
                where c.order_id = r.order_id
                  and c.rater_account_id = r.target_account_id
                  and c.target_account_id = r.rater_account_id
                  and c.rater_role = r.target_role
                  and c.target_role = r.rater_role
             ) then 'BOTH_SUBMITTED'
             else 'WINDOW_CLOSED'
           end as trigger_reason
      from market.order_ratings r
      join market.orders o on o.id = r.order_id
     where r.status = 'SUBMITTED'
       and (
         o.buyer_account_id = platform.current_account_id()
         or o.seller_account_id = platform.current_account_id()
         or o.rider_account_id = platform.current_account_id()
       )
       and (
         exists (
           select 1 from market.order_ratings c
            where c.order_id = r.order_id
              and c.rater_account_id = r.target_account_id
              and c.target_account_id = r.rater_account_id
              and c.rater_role = r.target_role
              and c.target_role = r.rater_role
         )
         or (
           o.status = 'COMPLETED'
           and o.completed_at is not null
           and o.completed_at + interval '14 days' <= now()
         )
       )
     order by r.created_at, r.id
     limit 100
     for update of r
  loop
    update market.order_ratings r
       set status = 'REVEALED',
           revealed_at = coalesce(r.revealed_at, now())
     where r.id = v_rating.id
    returning r.revealed_at into v_revealed_at;

    return query
      select v_rating.id,
             v_rating.order_id,
             v_rating.rater_account_id,
             v_rating.rater_role,
             v_rating.target_account_id,
             v_rating.target_role,
             v_revealed_at,
             v_rating.trigger_reason;
  end loop;
end;
$$;

comment on function market.reveal_all_due_order_ratings() is
  'Participant-scoped bounded (limit 100) aggregate-refresh reveal of due order ratings for the authenticated caller own orders; returns only transitioned event identifiers/metadata (no rating value or comment) for system audit/outbox, never raw cross-context rating rows.';

revoke all on function market.reveal_all_due_order_ratings() from public;
grant execute on function market.reveal_all_due_order_ratings() to hivorr_api;

create or replace function errands.reveal_due_errand_ratings(
  p_errand_id uuid
)
returns table (
  rating_id uuid,
  errand_id uuid,
  rater_account_id uuid,
  rater_role text,
  target_account_id uuid,
  target_role text,
  rating integer,
  revealed_at timestamptz,
  trigger_reason text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rating record;
  v_revealed_at timestamptz;
begin
  if platform.current_account_id() is null or p_errand_id is null then
    raise exception 'rating_reveal_forbidden' using errcode = '42501';
  end if;

  if not exists (
    select 1
      from errands.errand_requests e
     where e.id = p_errand_id
       and (
         e.requester_account_id = platform.current_account_id()
         or e.assigned_provider_account_id = platform.current_account_id()
       )
  ) then
    raise exception 'rating_reveal_forbidden' using errcode = '42501';
  end if;

  for v_rating in
    select r.id,
           r.errand_id,
           r.rater_account_id,
           r.rater_role,
           r.target_account_id,
           r.target_role,
           r.rating,
           case
             when exists (
               select 1 from errands.errand_ratings c
                where c.errand_id = r.errand_id
                  and c.rater_account_id = r.target_account_id
                  and c.target_account_id = r.rater_account_id
                  and c.rater_role = r.target_role
                  and c.target_role = r.rater_role
             ) then 'BOTH_SUBMITTED'
             else 'WINDOW_CLOSED'
           end as trigger_reason
      from errands.errand_ratings r
      join errands.errand_requests e on e.id = r.errand_id
     where r.status = 'SUBMITTED'
       and r.errand_id = p_errand_id
       and (
         exists (
           select 1 from errands.errand_ratings c
            where c.errand_id = r.errand_id
              and c.rater_account_id = r.target_account_id
              and c.target_account_id = r.rater_account_id
              and c.rater_role = r.target_role
              and c.target_role = r.rater_role
         )
         or (
           e.completed_at is not null
           and e.completed_at + interval '14 days' <= now()
         )
       )
     order by r.created_at, r.id
     for update of r
  loop
    update errands.errand_ratings r
       set status = 'REVEALED',
           revealed_at = coalesce(r.revealed_at, now())
     where r.id = v_rating.id
    returning r.revealed_at into v_revealed_at;

    return query
      select v_rating.id,
             v_rating.errand_id,
             v_rating.rater_account_id,
             v_rating.rater_role,
             v_rating.target_account_id,
             v_rating.target_role,
             v_rating.rating,
             v_revealed_at,
             v_rating.trigger_reason;
  end loop;
end;
$$;

comment on function errands.reveal_due_errand_ratings(uuid) is
  'Reveals due SUBMITTED errand ratings for one errand when the counterparty pair both submitted or the 14-day window closed, only for the requester or assigned provider; null/foreign/outsider callers fail closed 42501; returns the revealed rows for that errand.';

revoke all on function errands.reveal_due_errand_ratings(uuid) from public;
grant execute on function errands.reveal_due_errand_ratings(uuid) to hivorr_api;

create function errands.reveal_all_due_errand_ratings()
returns table (
  rating_id uuid,
  errand_id uuid,
  rater_account_id uuid,
  rater_role text,
  target_account_id uuid,
  target_role text,
  revealed_at timestamptz,
  trigger_reason text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rating record;
  v_revealed_at timestamptz;
begin
  if platform.current_account_id() is null then
    raise exception 'rating_reveal_forbidden' using errcode = '42501';
  end if;

  for v_rating in
    select r.id,
           r.errand_id,
           r.rater_account_id,
           r.rater_role,
           r.target_account_id,
           r.target_role,
           case
             when exists (
               select 1 from errands.errand_ratings c
                where c.errand_id = r.errand_id
                  and c.rater_account_id = r.target_account_id
                  and c.target_account_id = r.rater_account_id
                  and c.rater_role = r.target_role
                  and c.target_role = r.rater_role
             ) then 'BOTH_SUBMITTED'
             else 'WINDOW_CLOSED'
           end as trigger_reason
      from errands.errand_ratings r
      join errands.errand_requests e on e.id = r.errand_id
     where r.status = 'SUBMITTED'
       and (
         e.requester_account_id = platform.current_account_id()
         or e.assigned_provider_account_id = platform.current_account_id()
       )
       and (
         exists (
           select 1 from errands.errand_ratings c
            where c.errand_id = r.errand_id
              and c.rater_account_id = r.target_account_id
              and c.target_account_id = r.rater_account_id
              and c.rater_role = r.target_role
              and c.target_role = r.rater_role
         )
         or (
           e.completed_at is not null
           and e.completed_at + interval '14 days' <= now()
         )
       )
     order by r.created_at, r.id
     limit 100
     for update of r
  loop
    update errands.errand_ratings r
       set status = 'REVEALED',
           revealed_at = coalesce(r.revealed_at, now())
     where r.id = v_rating.id
    returning r.revealed_at into v_revealed_at;

    return query
      select v_rating.id,
             v_rating.errand_id,
             v_rating.rater_account_id,
             v_rating.rater_role,
             v_rating.target_account_id,
             v_rating.target_role,
             v_revealed_at,
             v_rating.trigger_reason;
  end loop;
end;
$$;

comment on function errands.reveal_all_due_errand_ratings() is
  'Participant-scoped bounded (limit 100) aggregate-refresh reveal of due errand ratings for the authenticated caller own errands; returns only transitioned event identifiers/metadata (no rating value or comment) for system audit/outbox, never raw cross-context rating rows.';

revoke all on function errands.reveal_all_due_errand_ratings() from public;
grant execute on function errands.reveal_all_due_errand_ratings() to hivorr_api;

-- Also bind the revealed-rating RLS read surface to participants so the API
-- role cannot read another account's revealed rating rows directly; raters
-- keep reading their own submitted rows.
drop policy order_ratings_select on market.order_ratings;
create policy order_ratings_select on market.order_ratings
  for select to hivorr_api using (
    platform.current_account_id() is not null
    and (
      rater_account_id = platform.current_account_id()
      or (
        status = 'REVEALED'
        and exists (
          select 1
            from market.orders o
           where o.id = order_id
             and (
               o.buyer_account_id = platform.current_account_id()
               or o.seller_account_id = platform.current_account_id()
               or o.rider_account_id = platform.current_account_id()
             )
        )
      )
    )
  );

drop policy order_rating_responses_select on market.order_rating_responses;
create policy order_rating_responses_select on market.order_rating_responses
  for select to hivorr_api using (
    platform.current_account_id() is not null
    and exists (
      select 1
        from market.order_ratings r
        join market.orders o on o.id = r.order_id
       where r.id = rating_id
         and (
           r.rater_account_id = platform.current_account_id()
           or (
             r.status = 'REVEALED'
             and (
               o.buyer_account_id = platform.current_account_id()
               or o.seller_account_id = platform.current_account_id()
               or o.rider_account_id = platform.current_account_id()
             )
           )
         )
    )
  );

drop policy errand_ratings_select on errands.errand_ratings;
create policy errand_ratings_select on errands.errand_ratings
  for select to hivorr_api using (
    platform.current_account_id() is not null
    and (
      rater_account_id = platform.current_account_id()
      or (
        status = 'REVEALED'
        and exists (
          select 1 from errands.errand_rating_context(errand_id)
        )
      )
    )
  );

drop policy errand_rating_responses_select on errands.errand_rating_responses;
create policy errand_rating_responses_select on errands.errand_rating_responses
  for select to hivorr_api using (
    platform.current_account_id() is not null
    and exists (
      select 1
        from errands.errand_ratings r
       where r.id = rating_id
         and (
           r.rater_account_id = platform.current_account_id()
           or (
             r.status = 'REVEALED'
             and exists (select 1 from errands.errand_rating_context(r.errand_id))
           )
         )
    )
  );
