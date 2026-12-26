-- Commerce context messaging: order, errand and delivery threads (EP-04-042).
--
-- Additive extension of the existing context-scoped messaging system:
--   * messaging.threads accepts order, errand and delivery contexts; every
--     thread stays unique per (context_type, context_id);
--   * participant count stays exactly two for the existing job/engagement/
--     milestone/dispute contexts and becomes two or three for three-party
--     commerce contexts (buyer/requester, seller/store owner, assigned rider);
--   * logistics.delivery_messaging_context(uuid) is a narrow definer read of
--     the delivery's context/requester/provider ids for server-side messaging
--     derivation (no addresses, stops, proof or contact data);
--   * private.messaging_context_participants(text, uuid[]) derives the
--     authoritative participant set through the owning modules' public context
--     functions (market.order_dispatch_context, errands.errand_dispatch_context,
--     logistics.delivery_messaging_context) - no cross-schema table joins;
--   * claim/sync functions re-derive participants from those records and update
--     thread_participants in the same transaction, so assignment/lifecycle
--     changes cannot leave stale participant access (EP-03 H-02 lesson);
--   * no new messaging/attachment/encryption stack, no table changes other than
--     the context check, no delete/purge path for messages or attachments.
--
-- Encryption scope remains TLS plus encrypted storage at rest; no E2EE claim.

set local lock_timeout = '5s';

-- --- Context vocabulary and participant-count invariant --------------------

alter table messaging.threads drop constraint if exists threads_context_type_check;
alter table messaging.threads add constraint threads_context_type_check
  check (context_type in (
    'job',
    'engagement',
    'milestone',
    'dispute',
    'order',
    'errand',
    'delivery'
  ));

comment on table messaging.threads is
  'One context-scoped thread per job, engagement, milestone, dispute, order, errand or delivery. Participants are derived server-side; non-participants cannot read the thread.';
comment on table messaging.thread_participants is
  'Two participants per two-party context thread; two or three participants per order/errand/delivery thread (enforced by deferred trigger). Participant membership is synced from authoritative three-party records by messaging functions.';

create or replace function private.validate_messaging_thread_participant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
  v_context_type text;
  v_limit integer;
begin
  select t.context_type
    into v_context_type
    from messaging.threads t
   where t.id = new.thread_id;
  v_limit := case
    when v_context_type in ('order', 'errand', 'delivery') then 3
    else 2
  end;
  select count(*)::integer
    into v_count
    from messaging.thread_participants p
   where p.thread_id = new.thread_id;
  if v_count >= v_limit then
    raise exception 'thread_participant_limit' using errcode = '23514';
  end if;
  return new;
end;
$$;

comment on function private.validate_messaging_thread_participant() is
  'Refuses a participant above the context limit: two for existing contexts, three for three-party commerce contexts.';

create or replace function private.messaging_assert_thread_has_two_participants()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
  v_context_type text;
begin
  select count(*)::integer
    into v_count
    from messaging.thread_participants p
   where p.thread_id = new.id;
  select t.context_type
    into v_context_type
    from messaging.threads t
   where t.id = new.id;
  if v_context_type in ('order', 'errand', 'delivery') then
    if v_count < 2 or v_count > 3 then
      raise exception 'thread_participants_count_invalid' using errcode = '23514';
    end if;
  elsif v_count <> 2 then
    raise exception 'thread_requires_two_participants' using errcode = '23514';
  end if;
  return null;
end;
$$;

comment on function private.messaging_assert_thread_has_two_participants() is
  'Deferred constraint: two-party context threads have exactly two participants; commerce context threads have two or three.';

create or replace function private.messaging_assert_participant_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_thread_id uuid;
  v_count integer;
  v_context_type text;
begin
  v_thread_id := coalesce(new.thread_id, old.thread_id);
  select count(*)::integer
    into v_count
    from messaging.thread_participants p
   where p.thread_id = v_thread_id;
  select t.context_type
    into v_context_type
    from messaging.threads t
   where t.id = v_thread_id;
  if v_context_type in ('order', 'errand', 'delivery') then
    if v_count < 2 or v_count > 3 then
      raise exception 'thread_participants_count_invalid' using errcode = '23514';
    end if;
  elsif v_count <> 2 then
    raise exception 'thread_requires_two_participants' using errcode = '23514';
  end if;
  return null;
end;
$$;

comment on function private.messaging_assert_participant_count() is
  'Deferred constraint: participant changes and syncs leave two-party threads with exactly two participants and commerce threads with two or three.';

-- --- Narrow logistics delivery context read ---------------------------------

create function logistics.delivery_messaging_context(p_delivery_id uuid)
returns table (
  id uuid,
  context_type text,
  context_id uuid,
  requester_account_id uuid,
  provider_account_id uuid
)
language sql
stable
security definer
set search_path = ''
as $$
  select d.id,
         d.context_type,
         d.context_id,
         d.requester_account_id,
         d.provider_account_id
    from logistics.deliveries d
   where d.id = p_delivery_id
     and platform.current_account_id() is not null
$$;

comment on function logistics.delivery_messaging_context(uuid) is
  'Minimal server-side context read for messaging participant derivation: delivery id, owning context id, requester and provider ids only; never addresses, stops, evidence or contact details.';

revoke all on function logistics.delivery_messaging_context(uuid) from public;
grant execute on function logistics.delivery_messaging_context(uuid) to hivorr_api;

-- --- Authoritative participant derivation through owning module interfaces ---

create function private.messaging_context_participants(
  p_context_type text,
  p_context_id uuid
)
returns uuid[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  if p_context_id is null then
    return null;
  end if;

  if p_context_type = 'order' then
    if not exists (
      select 1 from market.order_dispatch_context(p_context_id)
    ) then
      return null;
    end if;
    with source as (
      select * from market.order_dispatch_context(p_context_id)
    )
    select coalesce(array_agg(distinct v.p order by v.p), '{}'::uuid[])
      into v_ids
      from source o
      cross join lateral (values
        (o.buyer_account_id),
        (o.seller_account_id),
        (o.rider_account_id)
      ) as v(p)
     where v.p is not null;
    return v_ids;
  end if;

  if p_context_type = 'errand' then
    if not exists (
      select 1 from errands.errand_dispatch_context(p_context_id)
    ) then
      return null;
    end if;
    with source as (
      select * from errands.errand_dispatch_context(p_context_id)
    )
    select coalesce(array_agg(distinct v.p order by v.p), '{}'::uuid[])
      into v_ids
      from source e
      cross join lateral (values
        (e.requester_account_id),
        (e.assigned_provider_account_id)
      ) as v(p)
     where v.p is not null;
    return v_ids;
  end if;

  if p_context_type = 'delivery' then
    if not exists (
      select 1 from logistics.delivery_messaging_context(p_context_id)
    ) then
      return null;
    end if;
    with delivery as (
      select * from logistics.delivery_messaging_context(p_context_id)
    ),
    seller as (
      select o.seller_account_id as account_id
        from delivery d
        cross join lateral market.order_dispatch_context(d.context_id) o
       where d.context_type = 'order'
    )
    select coalesce(array_agg(distinct v.p order by v.p), '{}'::uuid[])
      into v_ids
      from (
        select requester_account_id as p from delivery
        union all
        select provider_account_id as p from delivery
        union all
        select account_id as p from seller
      ) v
     where v.p is not null;
    return v_ids;
  end if;

  return null;
end;
$$;

comment on function private.messaging_context_participants(text, uuid) is
  'Derives the authoritative participant account ids for an order, errand or delivery context through the owning modules'' public context functions; null when the context does not exist.';

revoke all on function private.messaging_context_participants(text, uuid) from public;

-- --- Participant synchronization helpers ------------------------------------

create function private.messaging_sync_commerce_thread(p_thread_id uuid)
returns table (
  id uuid,
  context_type text,
  context_id uuid,
  created_at timestamptz,
  updated_at timestamptz,
  participants_changed boolean,
  previous_participant_count integer,
  participant_count integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := platform.current_account_id();
  v_thread messaging.threads%rowtype;
  v_current uuid[];
  v_current_sorted uuid[];
  v_stored uuid[];
  v_previous_count integer;
  v_changed boolean := false;
begin
  if v_caller is null or p_thread_id is null then
    return;
  end if;

  select t.*
    into v_thread
    from messaging.threads t
   where t.id = p_thread_id;
  if not found then
    return;
  end if;
  if v_thread.context_type not in ('order', 'errand', 'delivery') then
    return;
  end if;

  v_current := private.messaging_context_participants(
    v_thread.context_type,
    v_thread.context_id
  );
  if v_current is null
     or cardinality(v_current) < 2
     or cardinality(v_current) > 3
     or not (v_caller = any(v_current)) then
    return;
  end if;

  select coalesce(array_agg(distinct x order by x), '{}'::uuid[])
    into v_current_sorted
    from unnest(v_current) as x;

  select coalesce(array_agg(distinct p.account_id order by p.account_id), '{}'::uuid[])
    into v_stored
    from messaging.thread_participants p
   where p.thread_id = p_thread_id;
  v_previous_count := cardinality(v_stored);

  if v_stored is distinct from v_current_sorted then
    -- Serialise concurrent participant refreshes before replacing the set.
    select t.*
      into v_thread
      from messaging.threads t
     where t.id = p_thread_id
     for update;
    if not found then
      return;
    end if;

    select coalesce(array_agg(distinct p.account_id order by p.account_id), '{}'::uuid[])
      into v_stored
      from messaging.thread_participants p
     where p.thread_id = p_thread_id;
    v_previous_count := cardinality(v_stored);

    if v_stored is distinct from v_current_sorted then
      delete from messaging.thread_participants p
       where p.thread_id = p_thread_id;
      insert into messaging.thread_participants (thread_id, account_id)
        select p_thread_id, x
          from unnest(v_current_sorted) as x;
      v_changed := true;
    end if;
  end if;

  return query
    select v_thread.id,
           v_thread.context_type,
           v_thread.context_id,
           v_thread.created_at,
           v_thread.updated_at,
           v_changed,
           v_previous_count,
           cardinality(v_current_sorted);
end;
$$;

comment on function private.messaging_sync_commerce_thread(uuid) is
  'Internal commerce thread participant sync: derives current participants from owning context records and replaces thread_participants only when the caller is a current participant; returns no row for non-participants or non-commerce threads.';

revoke all on function private.messaging_sync_commerce_thread(uuid) from public;

create function messaging.claim_commerce_thread(
  p_context_type text,
  p_context_id uuid,
  p_created_by_account_id uuid
)
returns table (
  id uuid,
  context_type text,
  context_id uuid,
  created_at timestamptz,
  updated_at timestamptz,
  created boolean,
  participants_changed boolean,
  previous_participant_count integer,
  participant_count integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := platform.current_account_id();
  v_current uuid[];
  v_current_sorted uuid[];
  v_stored uuid[];
  v_previous_count integer;
  v_changed boolean := false;
  v_thread messaging.threads%rowtype;
begin
  if v_caller is null
     or p_created_by_account_id is null
     or v_caller is distinct from p_created_by_account_id then
    raise exception 'messaging_claim_forbidden' using errcode = '42501';
  end if;
  if p_context_type is null
     or p_context_type not in ('order', 'errand', 'delivery') then
    raise exception 'messaging_context_invalid' using errcode = '22023';
  end if;
  if p_context_id is null then
    return;
  end if;

  v_current := private.messaging_context_participants(p_context_type, p_context_id);
  if v_current is null
     or cardinality(v_current) < 2
     or cardinality(v_current) > 3
     or not (v_caller = any(v_current)) then
    return;
  end if;

  select coalesce(array_agg(distinct x order by x), '{}'::uuid[])
    into v_current_sorted
    from unnest(v_current) as x;

  perform pg_advisory_xact_lock(
    hashtextextended(
      'messaging-thread:' || p_context_type || ':' || p_context_id::text,
      0
    )
  );

  select t.*
    into v_thread
    from messaging.threads t
   where t.context_type = p_context_type
     and t.context_id = p_context_id
   for update;

  if not found then
    insert into messaging.threads (context_type, context_id, created_by_account_id)
      values (p_context_type, p_context_id, v_caller)
      returning * into v_thread;
    insert into messaging.thread_participants (thread_id, account_id)
      select v_thread.id, x
        from unnest(v_current_sorted) as x;
    return query
      select v_thread.id,
             v_thread.context_type,
             v_thread.context_id,
             v_thread.created_at,
             v_thread.updated_at,
             true,
             false,
             0,
             cardinality(v_current_sorted);
    return;
  end if;

  select coalesce(array_agg(distinct p.account_id order by p.account_id), '{}'::uuid[])
    into v_stored
    from messaging.thread_participants p
   where p.thread_id = v_thread.id;
  v_previous_count := cardinality(v_stored);

  if v_stored is distinct from v_current_sorted then
    delete from messaging.thread_participants p
     where p.thread_id = v_thread.id;
    insert into messaging.thread_participants (thread_id, account_id)
      select v_thread.id, x
        from unnest(v_current_sorted) as x;
    v_changed := true;
  end if;

  return query
    select v_thread.id,
           v_thread.context_type,
           v_thread.context_id,
           v_thread.created_at,
           v_thread.updated_at,
           false,
           v_changed,
           v_previous_count,
           cardinality(v_current_sorted);
end;
$$;

comment on function messaging.claim_commerce_thread(text, uuid, uuid) is
  'Atomically opens or returns the order/errand/delivery context thread after deriving current participants from owning records; only a current participant may claim it, and stale/added participants are refreshed in the same transaction.';

revoke all on function messaging.claim_commerce_thread(text, uuid, uuid) from public;
grant execute on function messaging.claim_commerce_thread(text, uuid, uuid) to hivorr_api;

create function messaging.sync_commerce_thread_participants(p_thread_id uuid)
returns table (
  id uuid,
  context_type text,
  context_id uuid,
  created_at timestamptz,
  updated_at timestamptz,
  participants_changed boolean,
  previous_participant_count integer,
  participant_count integer
)
language sql
security definer
set search_path = ''
as $$
  select h.id, h.context_type, h.context_id, h.created_at, h.updated_at,
         h.participants_changed, h.previous_participant_count, h.participant_count
    from private.messaging_sync_commerce_thread(p_thread_id) as h
$$;

comment on function messaging.sync_commerce_thread_participants(uuid) is
  'Re-derives a commerce thread''s participants from the owning context records for the current account; non-participants, missing contexts and non-commerce threads return no row.';

revoke all on function messaging.sync_commerce_thread_participants(uuid) from public;
grant execute on function messaging.sync_commerce_thread_participants(uuid) to hivorr_api;

create function messaging.sync_commerce_message_participants(p_message_id uuid)
returns table (
  id uuid,
  context_type text,
  context_id uuid,
  created_at timestamptz,
  updated_at timestamptz,
  participants_changed boolean,
  previous_participant_count integer,
  participant_count integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_thread_id uuid;
begin
  if platform.current_account_id() is null or p_message_id is null then
    return;
  end if;
  select m.thread_id
    into v_thread_id
    from messaging.messages m
   where m.id = p_message_id;
  if not found then
    return;
  end if;
  return query
    select h.id, h.context_type, h.context_id, h.created_at, h.updated_at,
           h.participants_changed, h.previous_participant_count, h.participant_count
      from private.messaging_sync_commerce_thread(v_thread_id) as h;
end;
$$;

comment on function messaging.sync_commerce_message_participants(uuid) is
  'Resolves the thread for a message and re-derives commerce participants for the current account; non-participants and non-commerce threads return no row.';

revoke all on function messaging.sync_commerce_message_participants(uuid) from public;
grant execute on function messaging.sync_commerce_message_participants(uuid) to hivorr_api;

create function messaging.commerce_threads_for_current_account()
returns table (
  id uuid,
  context_type text,
  context_id uuid,
  created_at timestamptz,
  updated_at timestamptz,
  participants_changed boolean,
  previous_participant_count integer,
  participant_count integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_thread record;
begin
  if platform.current_account_id() is null then
    return;
  end if;
  for v_thread in
    select t.id
      from messaging.threads t
     where t.context_type in ('order', 'errand', 'delivery')
     order by t.updated_at desc, t.id desc
  loop
    return query
      select h.id, h.context_type, h.context_id, h.created_at, h.updated_at,
             h.participants_changed, h.previous_participant_count, h.participant_count
        from private.messaging_sync_commerce_thread(v_thread.id) as h;
  end loop;
end;
$$;

comment on function messaging.commerce_threads_for_current_account() is
  'Lists and refreshes every commerce thread where the current account is a derived participant, so a newly assigned rider sees the thread and a replaced participant loses access; never returns threads outside the caller''s participation.';

revoke all on function messaging.commerce_threads_for_current_account() from public;
grant execute on function messaging.commerce_threads_for_current_account() to hivorr_api;

-- --- Definer policies for participant synchronization -----------------------

create policy threads_definer_insert on messaging.threads
  for insert to hivorr_migrator, postgres with check (true);
create policy threads_definer_update on messaging.threads
  for update to hivorr_migrator, postgres using (true) with check (true);
create policy thread_participants_definer_insert on messaging.thread_participants
  for insert to hivorr_migrator, postgres with check (true);
create policy thread_participants_definer_delete on messaging.thread_participants
  for delete to hivorr_migrator, postgres using (true);
