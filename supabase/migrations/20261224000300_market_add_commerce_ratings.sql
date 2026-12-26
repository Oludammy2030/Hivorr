-- Commerce and errand ratings (EP-04-040, D-04-09 decided 2026-12-24).
--
-- Reuses the EP-03 double-blind review pattern per module-owned schema. The
-- EP-04-010 market.order_ratings placeholder is extended additively: a
-- server-derived rater_role, reveal/moderation columns, tightened 1-5 scale
-- and immutable-content constraints, a hardened validator and party-safe RLS.
-- Errand ratings/responses and order rating responses are added.
--
-- One integer 1-5 rating per rater per target role per completed transaction;
-- a 14-day window from the recorded completion timestamp; pair-specific reveal
-- when both sides of a pair submit or the window closes; one immutable response
-- from the reviewed party after reveal; moderation hides a rating with reason
-- and audit. Ratings and responses are immutable, and aggregates derive only
-- from REVEALED (non-moderated) ratings. No ranking or dispatch weight is added.

set local lock_timeout = '5s';

-- --- Shared rating transition/guard helpers --------------------------------

create function private.commerce_rating_transition_allowed(
  p_from text,
  p_to text
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_from = p_to
      or (p_from = 'SUBMITTED' and p_to in ('REVEALED', 'MODERATED'))
      or (p_from = 'REVEALED' and p_to = 'MODERATED')
$$;

comment on function private.commerce_rating_transition_allowed(text, text) is
  'D-04-09 rating status transitions: SUBMITTED -> REVEALED/MODERATED, REVEALED -> MODERATED, MODERATED terminal.';

revoke all on function private.commerce_rating_transition_allowed(text, text) from public;

create function private.reject_commerce_rating_response_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'rating_response_append_only' using errcode = '42501';
end;
$$;

comment on function private.reject_commerce_rating_response_mutation() is
  'Rating responses are immutable after insertion.';

revoke all on function private.reject_commerce_rating_response_mutation() from public;

-- --- Extend the EP-04-010 market.order_ratings placeholder -----------------

alter table market.order_ratings
  add column rater_role text,
  add column revealed_at timestamptz,
  add column moderated_at timestamptz,
  add column moderation_reason text,
  add column moderated_by uuid references identity.users (id) on delete restrict;

update market.order_ratings r
   set rater_role = case
     when r.rater_account_id = o.buyer_account_id then 'buyer'
     when r.rater_account_id = o.seller_account_id then 'seller'
     when r.rater_account_id = o.rider_account_id then 'rider'
   end
  from market.orders o
 where o.id = r.order_id
   and r.rater_role is null;

alter table market.order_ratings
  alter column rater_role set not null,
  drop constraint order_ratings_status_check,
  drop constraint order_ratings_rating_check,
  drop constraint order_ratings_comment_check;

alter table market.order_ratings
  add constraint order_ratings_rater_role_check
    check (rater_role in ('buyer', 'seller', 'rider')),
  add constraint order_ratings_status_check
    check (status in ('SUBMITTED', 'REVEALED', 'MODERATED')),
  add constraint order_ratings_rating_check
    check (rating between 1 and 5),
  add constraint order_ratings_comment_check
    check (
      comment is null
      or (
        length(btrim(comment)) between 1 and 2000
        and comment !~* '(private-documents|X-Amz-(Signature|Credential|Security-Token|Algorithm)|https?://|www\.|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})'
      )
    ),
  add constraint order_ratings_moderation_reason_check
    check (
      moderation_reason is null
      or length(btrim(moderation_reason)) between 1 and 1000
    ),
  add constraint order_ratings_moderation_state_check
    check (
      (status = 'MODERATED')
      = (moderated_at is not null and moderation_reason is not null and moderated_by is not null)
    ),
  add constraint order_ratings_submitted_reveal_check
    check (status <> 'SUBMITTED' or revealed_at is null),
  add constraint order_ratings_revealed_at_check
    check (status <> 'REVEALED' or revealed_at is not null);

comment on table market.order_ratings is
  'D-04-09 double-blind order ratings: one 1-5 rating per rater per target role (buyer<->seller, buyer<->rider; no seller-rider pair), 14-day window from order completion, immutable content, pair-specific reveal and moderation with reason/audit.';
comment on column market.order_ratings.rater_role is
  'Server-derived role of the rater from the order parties (buyer/seller/rider); never client-supplied.';
comment on column market.order_ratings.rating is
  'D-04-09 integer rating from 1 to 5.';
comment on column market.order_ratings.status is
  'SUBMITTED (hidden), REVEALED (visible, aggregate-eligible) or MODERATED (hidden with reason/audit).';
comment on column market.order_ratings.comment is
  'Optional public-safe comment up to 2000 characters; private evidence references, storage links, URLs and email addresses are rejected.';

create table market.order_rating_responses (
  id uuid primary key default platform.uuidv7(),
  rating_id uuid not null unique references market.order_ratings (id) on delete restrict,
  responder_account_id uuid not null references identity.accounts (id) on delete restrict,
  body text not null check (
    length(btrim(body)) between 1 and 2000
    and body !~* '(private-documents|X-Amz-(Signature|Credential|Security-Token|Algorithm)|https?://|www\.|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})'
  ),
  created_at timestamptz not null default now()
);

comment on table market.order_rating_responses is
  'One immutable response by the reviewed party to a revealed order rating (D-04-09).';

create index order_ratings_order_status_idx
  on market.order_ratings (order_id, status);
create index order_ratings_rater_idx
  on market.order_ratings (rater_account_id);
create index order_rating_responses_responder_idx
  on market.order_rating_responses (responder_account_id);

-- Replace the placeholder validator: D-04-09 pair matrix, completed-only and
-- 14-day window checks, server-derived rater role, immutability and status
-- reveal/moderation rules. The existing order_ratings_validate trigger already
-- calls this function.
create or replace function private.validate_market_order_rating()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order market.orders%rowtype;
  v_rater_role text;
begin
  if tg_op = 'INSERT' then
    if new.status is distinct from 'SUBMITTED'
       or new.revealed_at is not null
       or new.moderated_at is not null
       or new.moderation_reason is not null
       or new.moderated_by is not null then
      raise exception 'rating_initial_status_invalid' using errcode = '23514';
    end if;

    select * into v_order
      from market.orders o
     where o.id = new.order_id;
    if not found then
      raise exception 'order_not_found' using errcode = '23503';
    end if;

    if new.rater_account_id = v_order.buyer_account_id then
      if new.target_role = 'seller'
         and new.target_account_id = v_order.seller_account_id then
        v_rater_role := 'buyer';
      elsif new.target_role = 'rider'
         and v_order.rider_account_id is not null
         and new.target_account_id = v_order.rider_account_id then
        v_rater_role := 'buyer';
      else
        raise exception 'rating_pair_invalid' using errcode = '23514';
      end if;
    elsif new.rater_account_id = v_order.seller_account_id then
      if new.target_role = 'buyer'
         and new.target_account_id = v_order.buyer_account_id then
        v_rater_role := 'seller';
      else
        raise exception 'rating_pair_invalid' using errcode = '23514';
      end if;
    elsif v_order.rider_account_id is not null
       and new.rater_account_id = v_order.rider_account_id then
      if new.target_role = 'buyer'
         and new.target_account_id = v_order.buyer_account_id then
        v_rater_role := 'rider';
      else
        raise exception 'rating_pair_invalid' using errcode = '23514';
      end if;
    else
      raise exception 'rating_rater_not_party' using errcode = '23514';
    end if;

    if v_order.status <> 'COMPLETED' or v_order.completed_at is null then
      raise exception 'rating_context_not_completed' using errcode = '23514';
    end if;
    if now() > v_order.completed_at + interval '14 days' then
      raise exception 'rating_window_closed' using errcode = '23514';
    end if;

    new.rater_role := v_rater_role;
    return new;
  end if;

  if new.order_id <> old.order_id
     or new.rater_account_id <> old.rater_account_id
     or new.rater_role <> old.rater_role
     or new.target_account_id <> old.target_account_id
     or new.target_role <> old.target_role
     or new.rating <> old.rating
     or new.comment is distinct from old.comment
     or new.created_at <> old.created_at then
    raise exception 'rating_content_immutable' using errcode = '23514';
  end if;

  if new.status is distinct from old.status
     and not private.commerce_rating_transition_allowed(old.status, new.status) then
    raise exception 'rating_status_transition_invalid' using errcode = '23514';
  end if;

  if old.status = 'MODERATED' then
    if new.status is distinct from old.status
       or new.revealed_at is distinct from old.revealed_at
       or new.moderated_at is distinct from old.moderated_at
       or new.moderation_reason is distinct from old.moderation_reason
       or new.moderated_by is distinct from old.moderated_by then
      raise exception 'rating_moderation_immutable' using errcode = '23514';
    end if;
    return new;
  end if;

  if old.revealed_at is not null and new.revealed_at is distinct from old.revealed_at then
    raise exception 'rating_reveal_immutable' using errcode = '23514';
  end if;

  if new.status = 'REVEALED' then
    if new.revealed_at is null then
      new.revealed_at := now();
    end if;
    if new.moderated_at is not null
       or new.moderation_reason is not null
       or new.moderated_by is not null then
      raise exception 'rating_moderation_fields_invalid' using errcode = '23514';
    end if;
  elsif new.status = 'MODERATED' then
    if new.moderation_reason is null then
      raise exception 'rating_moderation_reason_required' using errcode = '23514';
    end if;
    if new.moderated_at is null then
      new.moderated_at := now();
    end if;
    if new.moderated_by is null then
      raise exception 'rating_moderation_actor_required' using errcode = '23514';
    end if;
    if old.status = 'SUBMITTED' and new.revealed_at is not null then
      raise exception 'rating_reveal_fields_invalid' using errcode = '23514';
    end if;
  elsif new.status = 'SUBMITTED' then
    if new.revealed_at is not null
       or new.moderated_at is not null
       or new.moderation_reason is not null
       or new.moderated_by is not null then
      raise exception 'rating_initial_status_invalid' using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

comment on function private.validate_market_order_rating() is
  'Validates D-04-09 order rating direction, completed-only/window timing, server-derived rater role, immutability and status reveal/moderation rules.';

revoke all on function private.validate_market_order_rating() from public;

create function private.validate_market_order_rating_response()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_target_account_id uuid;
  v_status text;
begin
  select r.target_account_id, r.status
    into v_target_account_id, v_status
    from market.order_ratings r
   where r.id = new.rating_id;
  if not found then
    raise exception 'rating_not_found' using errcode = '23503';
  end if;
  if new.responder_account_id <> v_target_account_id then
    raise exception 'rating_response_responder_invalid' using errcode = '23514';
  end if;
  if v_status <> 'REVEALED' then
    raise exception 'rating_not_revealed' using errcode = '23514';
  end if;
  return new;
end;
$$;

comment on function private.validate_market_order_rating_response() is
  'A response is allowed once, only from the reviewed party and only to a REVEALED rating.';

revoke all on function private.validate_market_order_rating_response() from public;

create trigger order_rating_responses_validate
before insert on market.order_rating_responses
for each row execute function private.validate_market_order_rating_response();

create trigger order_rating_responses_append_only
before update or delete on market.order_rating_responses
for each row execute function private.reject_commerce_rating_response_mutation();

alter table market.order_ratings enable row level security;
alter table market.order_ratings force row level security;
alter table market.order_rating_responses enable row level security;
alter table market.order_rating_responses force row level security;
revoke all on market.order_ratings from public;
revoke all on market.order_rating_responses from public;

drop policy order_ratings_select on market.order_ratings;
drop policy order_ratings_insert on market.order_ratings;

create policy order_ratings_select on market.order_ratings
  for select to hivorr_api using (
    platform.current_account_id() is not null
    and (
      status = 'REVEALED'
      or rater_account_id = platform.current_account_id()
    )
  );
create policy order_ratings_insert on market.order_ratings
  for insert to hivorr_api with check (
    platform.current_account_id() is not null
    and rater_account_id = platform.current_account_id()
    and status = 'SUBMITTED'
  );
create policy order_ratings_definer_select on market.order_ratings
  for select to hivorr_migrator, postgres using (true);
create policy order_ratings_definer_update on market.order_ratings
  for update to hivorr_migrator, postgres using (true) with check (true);

create policy order_rating_responses_select on market.order_rating_responses
  for select to hivorr_api using (
    platform.current_account_id() is not null
    and exists (
      select 1 from market.order_ratings r
       where r.id = rating_id
         and (
           r.status = 'REVEALED'
           or r.rater_account_id = platform.current_account_id()
         )
    )
  );
create policy order_rating_responses_insert on market.order_rating_responses
  for insert to hivorr_api with check (
    responder_account_id = platform.current_account_id()
    and exists (
      select 1 from market.order_ratings r
       where r.id = rating_id
         and r.target_account_id = platform.current_account_id()
         and r.status = 'REVEALED'
    )
  );

grant select on market.order_ratings to hivorr_api;
grant insert (order_id, rater_account_id, target_account_id, target_role, rating, comment)
  on market.order_ratings to hivorr_api;
grant select on market.order_rating_responses to hivorr_api;
grant insert (rating_id, responder_account_id, body)
  on market.order_rating_responses to hivorr_api;

-- --- Errand ratings --------------------------------------------------------

create table errands.errand_ratings (
  id uuid primary key default platform.uuidv7(),
  errand_id uuid not null references errands.errand_requests (id) on delete restrict,
  rater_account_id uuid not null references identity.accounts (id) on delete restrict,
  rater_role text not null check (rater_role in ('requester', 'rider')),
  target_account_id uuid not null references identity.accounts (id) on delete restrict,
  target_role text not null check (target_role in ('requester', 'rider')),
  rating integer not null check (rating between 1 and 5),
  comment text check (
    comment is null
    or (
      length(btrim(comment)) between 1 and 2000
      and comment !~* '(private-documents|X-Amz-(Signature|Credential|Security-Token|Algorithm)|https?://|www\.|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})'
    )
  ),
  status text not null default 'SUBMITTED' check (status in ('SUBMITTED', 'REVEALED', 'MODERATED')),
  created_at timestamptz not null default now(),
  revealed_at timestamptz,
  moderated_at timestamptz,
  moderation_reason text check (
    moderation_reason is null
    or length(btrim(moderation_reason)) between 1 and 1000
  ),
  moderated_by uuid references identity.users (id) on delete restrict,
  unique (errand_id, rater_account_id, target_role),
  check (rater_account_id <> target_account_id),
  check (
    (status = 'MODERATED')
    = (moderated_at is not null and moderation_reason is not null and moderated_by is not null)
  ),
  check (status <> 'SUBMITTED' or revealed_at is null),
  check (status <> 'REVEALED' or revealed_at is not null)
);

comment on table errands.errand_ratings is
  'D-04-09 double-blind errand ratings: one 1-5 rating per rater per target role (requester<->rider), 14-day window from errand completion, immutable content, pair-specific reveal and moderation with reason/audit.';
comment on column errands.errand_ratings.rater_role is
  'Server-derived role of the rater from the errand parties (requester/rider); never client-supplied.';
comment on column errands.errand_ratings.rating is
  'D-04-09 integer rating from 1 to 5.';
comment on column errands.errand_ratings.status is
  'SUBMITTED (hidden), REVEALED (visible, aggregate-eligible) or MODERATED (hidden with reason/audit).';
comment on column errands.errand_ratings.comment is
  'Optional public-safe comment up to 2000 characters; private evidence references, storage links, URLs and email addresses are rejected.';

create table errands.errand_rating_responses (
  id uuid primary key default platform.uuidv7(),
  rating_id uuid not null unique references errands.errand_ratings (id) on delete restrict,
  responder_account_id uuid not null references identity.accounts (id) on delete restrict,
  body text not null check (
    length(btrim(body)) between 1 and 2000
    and body !~* '(private-documents|X-Amz-(Signature|Credential|Security-Token|Algorithm)|https?://|www\.|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})'
  ),
  created_at timestamptz not null default now()
);

comment on table errands.errand_rating_responses is
  'One immutable response by the reviewed party to a revealed errand rating (D-04-09).';

create index errand_ratings_errand_idx
  on errands.errand_ratings (errand_id, status);
create index errand_ratings_rater_idx
  on errands.errand_ratings (rater_account_id);
create index errand_ratings_target_idx
  on errands.errand_ratings (target_account_id, status);
create index errand_rating_responses_responder_idx
  on errands.errand_rating_responses (responder_account_id);

create function private.validate_errand_rating()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_errand errands.errand_requests%rowtype;
  v_rater_role text;
begin
  if tg_op = 'INSERT' then
    if new.status is distinct from 'SUBMITTED'
       or new.revealed_at is not null
       or new.moderated_at is not null
       or new.moderation_reason is not null
       or new.moderated_by is not null then
      raise exception 'rating_initial_status_invalid' using errcode = '23514';
    end if;

    select * into v_errand
      from errands.errand_requests e
     where e.id = new.errand_id;
    if not found then
      raise exception 'errand_not_found' using errcode = '23503';
    end if;

    if new.rater_account_id = v_errand.requester_account_id then
      if new.target_role = 'rider'
         and v_errand.assigned_provider_account_id is not null
         and new.target_account_id = v_errand.assigned_provider_account_id then
        v_rater_role := 'requester';
      else
        raise exception 'rating_pair_invalid' using errcode = '23514';
      end if;
    elsif v_errand.assigned_provider_account_id is not null
       and new.rater_account_id = v_errand.assigned_provider_account_id then
      if new.target_role = 'requester'
         and new.target_account_id = v_errand.requester_account_id then
        v_rater_role := 'rider';
      else
        raise exception 'rating_pair_invalid' using errcode = '23514';
      end if;
    else
      raise exception 'rating_rater_not_party' using errcode = '23514';
    end if;

    if v_errand.status <> 'COMPLETED' or v_errand.completed_at is null then
      raise exception 'rating_context_not_completed' using errcode = '23514';
    end if;
    if now() > v_errand.completed_at + interval '14 days' then
      raise exception 'rating_window_closed' using errcode = '23514';
    end if;

    new.rater_role := v_rater_role;
    return new;
  end if;

  if new.errand_id <> old.errand_id
     or new.rater_account_id <> old.rater_account_id
     or new.rater_role <> old.rater_role
     or new.target_account_id <> old.target_account_id
     or new.target_role <> old.target_role
     or new.rating <> old.rating
     or new.comment is distinct from old.comment
     or new.created_at <> old.created_at then
    raise exception 'rating_content_immutable' using errcode = '23514';
  end if;

  if new.status is distinct from old.status
     and not private.commerce_rating_transition_allowed(old.status, new.status) then
    raise exception 'rating_status_transition_invalid' using errcode = '23514';
  end if;

  if old.status = 'MODERATED' then
    if new.status is distinct from old.status
       or new.revealed_at is distinct from old.revealed_at
       or new.moderated_at is distinct from old.moderated_at
       or new.moderation_reason is distinct from old.moderation_reason
       or new.moderated_by is distinct from old.moderated_by then
      raise exception 'rating_moderation_immutable' using errcode = '23514';
    end if;
    return new;
  end if;

  if old.revealed_at is not null and new.revealed_at is distinct from old.revealed_at then
    raise exception 'rating_reveal_immutable' using errcode = '23514';
  end if;

  if new.status = 'REVEALED' then
    if new.revealed_at is null then
      new.revealed_at := now();
    end if;
    if new.moderated_at is not null
       or new.moderation_reason is not null
       or new.moderated_by is not null then
      raise exception 'rating_moderation_fields_invalid' using errcode = '23514';
    end if;
  elsif new.status = 'MODERATED' then
    if new.moderation_reason is null then
      raise exception 'rating_moderation_reason_required' using errcode = '23514';
    end if;
    if new.moderated_at is null then
      new.moderated_at := now();
    end if;
    if new.moderated_by is null then
      raise exception 'rating_moderation_actor_required' using errcode = '23514';
    end if;
    if old.status = 'SUBMITTED' and new.revealed_at is not null then
      raise exception 'rating_reveal_fields_invalid' using errcode = '23514';
    end if;
  elsif new.status = 'SUBMITTED' then
    if new.revealed_at is not null
       or new.moderated_at is not null
       or new.moderation_reason is not null
       or new.moderated_by is not null then
      raise exception 'rating_initial_status_invalid' using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

comment on function private.validate_errand_rating() is
  'Validates D-04-09 errand rating direction, completed-only/window timing, server-derived rater role, immutability and status reveal/moderation rules.';

revoke all on function private.validate_errand_rating() from public;

create trigger errand_ratings_validate
before insert or update on errands.errand_ratings
for each row execute function private.validate_errand_rating();

create function private.validate_errand_rating_response()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_target_account_id uuid;
  v_status text;
begin
  select r.target_account_id, r.status
    into v_target_account_id, v_status
    from errands.errand_ratings r
   where r.id = new.rating_id;
  if not found then
    raise exception 'rating_not_found' using errcode = '23503';
  end if;
  if new.responder_account_id <> v_target_account_id then
    raise exception 'rating_response_responder_invalid' using errcode = '23514';
  end if;
  if v_status <> 'REVEALED' then
    raise exception 'rating_not_revealed' using errcode = '23514';
  end if;
  return new;
end;
$$;

comment on function private.validate_errand_rating_response() is
  'An errand rating response is allowed once, only from the reviewed party and only to a REVEALED rating.';

revoke all on function private.validate_errand_rating_response() from public;

create trigger errand_rating_responses_validate
before insert on errands.errand_rating_responses
for each row execute function private.validate_errand_rating_response();

create trigger errand_rating_responses_append_only
before update or delete on errands.errand_rating_responses
for each row execute function private.reject_commerce_rating_response_mutation();

create trigger errand_ratings_retain
before delete on errands.errand_ratings
for each row execute function private.reject_errand_retained();

alter table errands.errand_ratings enable row level security;
alter table errands.errand_ratings force row level security;
alter table errands.errand_rating_responses enable row level security;
alter table errands.errand_rating_responses force row level security;
revoke all on errands.errand_ratings from public;
revoke all on errands.errand_rating_responses from public;

create policy errand_ratings_select on errands.errand_ratings
  for select to hivorr_api using (
    platform.current_account_id() is not null
    and (
      status = 'REVEALED'
      or rater_account_id = platform.current_account_id()
    )
  );
create policy errand_ratings_insert on errands.errand_ratings
  for insert to hivorr_api with check (
    platform.current_account_id() is not null
    and rater_account_id = platform.current_account_id()
    and status = 'SUBMITTED'
  );
create policy errand_ratings_definer_select on errands.errand_ratings
  for select to hivorr_migrator, postgres using (true);
create policy errand_ratings_definer_update on errands.errand_ratings
  for update to hivorr_migrator, postgres using (true) with check (true);

create policy errand_rating_responses_select on errands.errand_rating_responses
  for select to hivorr_api using (
    platform.current_account_id() is not null
    and exists (
      select 1 from errands.errand_ratings r
       where r.id = rating_id
         and (
           r.status = 'REVEALED'
           or r.rater_account_id = platform.current_account_id()
         )
    )
  );
create policy errand_rating_responses_insert on errands.errand_rating_responses
  for insert to hivorr_api with check (
    responder_account_id = platform.current_account_id()
    and exists (
      select 1 from errands.errand_ratings r
       where r.id = rating_id
         and r.target_account_id = platform.current_account_id()
         and r.status = 'REVEALED'
    )
  );

grant select on errands.errand_ratings to hivorr_api;
grant insert (errand_id, rater_account_id, target_account_id, target_role, rating, comment)
  on errands.errand_ratings to hivorr_api;
grant select on errands.errand_rating_responses to hivorr_api;
grant insert (rating_id, responder_account_id, body)
  on errands.errand_rating_responses to hivorr_api;

-- --- Minimal participant errand context for rating window checks -----------

create function errands.errand_rating_context(
  p_errand_id uuid
)
returns table (
  id uuid,
  requester_account_id uuid,
  assigned_provider_account_id uuid,
  status text,
  completed_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id,
         e.requester_account_id,
         e.assigned_provider_account_id,
         e.status,
         e.completed_at
    from errands.errand_requests e
   where e.id = p_errand_id
     and platform.current_account_id() is not null
     and (
       e.requester_account_id = platform.current_account_id()
       or e.assigned_provider_account_id = platform.current_account_id()
     )
$$;

comment on function errands.errand_rating_context(uuid) is
  'Participant-only minimal errand context for ratings (parties, status, completion timestamp); non-participants receive no row.';

revoke all on function errands.errand_rating_context(uuid) from public;
grant execute on function errands.errand_rating_context(uuid) to hivorr_api;

-- --- Pair-specific reveal functions ----------------------------------------

create function market.reveal_due_order_ratings(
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
       and (p_order_id is null or r.order_id = p_order_id)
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
  'Reveals SUBMITTED order ratings for one order (or all when null) when the counterparty pair both submitted or the 14-day window closed; returns only transitioned rows with the server-computed trigger reason.';

revoke all on function market.reveal_due_order_ratings(uuid) from public;
grant execute on function market.reveal_due_order_ratings(uuid) to hivorr_api;

create function errands.reveal_due_errand_ratings(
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
       and (p_errand_id is null or r.errand_id = p_errand_id)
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
  'Reveals SUBMITTED errand ratings for one errand (or all when null) when the counterparty pair both submitted or the 14-day window closed; returns only transitioned rows with the server-computed trigger reason.';

revoke all on function errands.reveal_due_errand_ratings(uuid) from public;
grant execute on function errands.reveal_due_errand_ratings(uuid) to hivorr_api;

-- --- Moderation functions ---------------------------------------------------

create function market.moderate_order_rating(
  p_actor_user_id uuid,
  p_rating_id uuid,
  p_reason text
)
returns table (
  id uuid,
  order_id uuid,
  rater_account_id uuid,
  rater_role text,
  target_account_id uuid,
  target_role text,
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
  v_row market.order_ratings%rowtype;
  v_previous text;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if platform.current_account_id() is null
     or platform.current_user_id() is distinct from p_actor_user_id then
    raise exception 'rating_moderation_unauthenticated' using errcode = '42501';
  end if;
  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.dispute.resolve') then
    raise exception 'rating_moderation_forbidden' using errcode = '42501';
  end if;
  if length(v_reason) < 3 or length(v_reason) > 1000 then
    raise exception 'rating_moderation_reason_invalid' using errcode = '22023';
  end if;

  select * into v_row
    from market.order_ratings r
   where r.id = p_rating_id
   for update;
  if not found then
    raise exception 'rating_not_found' using errcode = 'P0002';
  end if;

  v_previous := v_row.status;
  if v_previous = 'MODERATED' then
    return query
      select v_row.id, v_row.order_id, v_row.rater_account_id, v_row.rater_role,
             v_row.target_account_id, v_row.target_role, v_row.rating,
             v_row.comment, v_row.status, v_row.created_at, v_row.revealed_at,
             v_row.moderated_at, v_row.moderation_reason, v_previous, false;
    return;
  end if;

  update market.order_ratings r
     set status = 'MODERATED',
         moderation_reason = v_reason,
         moderated_at = coalesce(r.moderated_at, now()),
         moderated_by = p_actor_user_id
   where r.id = p_rating_id
  returning * into v_row;

  return query
    select v_row.id, v_row.order_id, v_row.rater_account_id, v_row.rater_role,
           v_row.target_account_id, v_row.target_role, v_row.rating,
           v_row.comment, v_row.status, v_row.created_at, v_row.revealed_at,
           v_row.moderated_at, v_row.moderation_reason, v_previous, true;
end;
$$;

comment on function market.moderate_order_rating(uuid, uuid, text) is
  'Moderates one order rating to MODERATED with a reason and audit actor. Requires admin.dispute.resolve; content stays immutable and repeated moderation is a no-op.';

revoke all on function market.moderate_order_rating(uuid, uuid, text) from public;
grant execute on function market.moderate_order_rating(uuid, uuid, text) to hivorr_api;

create function errands.moderate_errand_rating(
  p_actor_user_id uuid,
  p_rating_id uuid,
  p_reason text
)
returns table (
  id uuid,
  errand_id uuid,
  rater_account_id uuid,
  rater_role text,
  target_account_id uuid,
  target_role text,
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
  v_row errands.errand_ratings%rowtype;
  v_previous text;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if platform.current_account_id() is null
     or platform.current_user_id() is distinct from p_actor_user_id then
    raise exception 'rating_moderation_unauthenticated' using errcode = '42501';
  end if;
  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.dispute.resolve') then
    raise exception 'rating_moderation_forbidden' using errcode = '42501';
  end if;
  if length(v_reason) < 3 or length(v_reason) > 1000 then
    raise exception 'rating_moderation_reason_invalid' using errcode = '22023';
  end if;

  select * into v_row
    from errands.errand_ratings r
   where r.id = p_rating_id
   for update;
  if not found then
    raise exception 'rating_not_found' using errcode = 'P0002';
  end if;

  v_previous := v_row.status;
  if v_previous = 'MODERATED' then
    return query
      select v_row.id, v_row.errand_id, v_row.rater_account_id, v_row.rater_role,
             v_row.target_account_id, v_row.target_role, v_row.rating,
             v_row.comment, v_row.status, v_row.created_at, v_row.revealed_at,
             v_row.moderated_at, v_row.moderation_reason, v_previous, false;
    return;
  end if;

  update errands.errand_ratings r
     set status = 'MODERATED',
         moderation_reason = v_reason,
         moderated_at = coalesce(r.moderated_at, now()),
         moderated_by = p_actor_user_id
   where r.id = p_rating_id
  returning * into v_row;

  return query
    select v_row.id, v_row.errand_id, v_row.rater_account_id, v_row.rater_role,
           v_row.target_account_id, v_row.target_role, v_row.rating,
           v_row.comment, v_row.status, v_row.created_at, v_row.revealed_at,
           v_row.moderated_at, v_row.moderation_reason, v_previous, true;
end;
$$;

comment on function errands.moderate_errand_rating(uuid, uuid, text) is
  'Moderates one errand rating to MODERATED with a reason and audit actor. Requires admin.dispute.resolve; content stays immutable and repeated moderation is a no-op.';

revoke all on function errands.moderate_errand_rating(uuid, uuid, text) from public;
grant execute on function errands.moderate_errand_rating(uuid, uuid, text) to hivorr_api;

-- --- Server-computed aggregate read models ---------------------------------

create function market.public_order_rating_summary(
  p_target_account_ids uuid[]
)
returns table (
  target_account_id uuid,
  target_role text,
  rating_count integer,
  rating_average numeric(5, 2)
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.target_account_id,
         r.target_role,
         count(*)::integer as rating_count,
         round(avg(r.rating)::numeric, 2)::numeric(5, 2) as rating_average
    from market.order_ratings r
   where r.target_account_id = any(p_target_account_ids)
     and r.status = 'REVEALED'
   group by r.target_account_id, r.target_role
$$;

comment on function market.public_order_rating_summary(uuid[]) is
  'Server-computed order rating aggregates per target account and target role over REVEALED, non-moderated ratings only; returns counts and two-decimal averages, never rating rows or personal data.';

revoke all on function market.public_order_rating_summary(uuid[]) from public;
grant execute on function market.public_order_rating_summary(uuid[])
  to hivorr_api, hivorr_readonly;

create view market.order_rating_summary
with (security_invoker = true) as
  select r.target_account_id,
         r.target_role,
         count(*)::integer as rating_count,
         round(avg(r.rating)::numeric, 2)::numeric(5, 2) as rating_average
    from market.order_ratings r
   where r.status = 'REVEALED'
   group by r.target_account_id, r.target_role;

comment on view market.order_rating_summary is
  'Aggregate order rating read model derived from REVEALED, non-moderated ratings only; security_invoker so owner RLS applies.';

grant select on market.order_rating_summary to hivorr_api;

create function errands.public_errand_rating_summary(
  p_target_account_ids uuid[]
)
returns table (
  target_account_id uuid,
  target_role text,
  rating_count integer,
  rating_average numeric(5, 2)
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.target_account_id,
         r.target_role,
         count(*)::integer as rating_count,
         round(avg(r.rating)::numeric, 2)::numeric(5, 2) as rating_average
    from errands.errand_ratings r
   where r.target_account_id = any(p_target_account_ids)
     and r.status = 'REVEALED'
   group by r.target_account_id, r.target_role
$$;

comment on function errands.public_errand_rating_summary(uuid[]) is
  'Server-computed errand rating aggregates per target account and target role over REVEALED, non-moderated ratings only; returns counts and two-decimal averages, never rating rows or personal data.';

revoke all on function errands.public_errand_rating_summary(uuid[]) from public;
grant execute on function errands.public_errand_rating_summary(uuid[])
  to hivorr_api;

create view errands.errand_rating_summary
with (security_invoker = true) as
  select r.target_account_id,
         r.target_role,
         count(*)::integer as rating_count,
         round(avg(r.rating)::numeric, 2)::numeric(5, 2) as rating_average
    from errands.errand_ratings r
   where r.status = 'REVEALED'
   group by r.target_account_id, r.target_role;

comment on view errands.errand_rating_summary is
  'Aggregate errand rating read model derived from REVEALED, non-moderated ratings only; security_invoker so owner RLS applies.';

grant select on errands.errand_rating_summary to hivorr_api;
