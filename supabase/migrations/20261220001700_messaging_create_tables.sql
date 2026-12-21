-- Messaging schema: context-scoped threads, participants, messages, read state
-- and private attachments (EP-03-040, G0-05/G0-08 decisions recorded 2026-12-20).
--
-- Encryption scope (G0-05): transport encryption (TLS) and encrypted storage
-- at rest; server-side access is retained for scanning and abuse handling. No
-- end-to-end encryption is implemented or claimed. Retention is retain-and-hold
-- under the G0-08 interim position: no purge/delete path is created.
--
-- Attachments are private-documents references only. The API role holds no
-- UPDATE on message_attachments; the existing evidence scan worker claims and
-- decides pending attachments through narrow security-definer functions.

set local lock_timeout = '5s';

grant usage on schema messaging to hivorr_api, hivorr_readonly;

-- --- Tables -----------------------------------------------------------------

create table messaging.threads (
  id uuid primary key default platform.uuidv7(),
  context_type text not null check (context_type in (
    'job',
    'engagement',
    'milestone',
    'dispute'
  )),
  context_id uuid not null,
  created_by_account_id uuid not null references identity.accounts (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (context_type, context_id)
);

comment on table messaging.threads is
  'One context-scoped thread per job, engagement, milestone or dispute. Participants live in thread_participants; a non-participant cannot read the thread.';
comment on column messaging.threads.created_by_account_id is
  'Account that opened the thread; internal only and never projected.';
comment on column messaging.threads.updated_at is
  'Last message/read activity timestamp for inbox ordering.';

create index threads_updated_idx
  on messaging.threads (updated_at desc, id desc);

create table messaging.thread_participants (
  thread_id uuid not null references messaging.threads (id) on delete restrict,
  account_id uuid not null references identity.accounts (id) on delete restrict,
  joined_at timestamptz not null default now(),
  primary key (thread_id, account_id)
);

comment on table messaging.thread_participants is
  'Exactly two participants per context thread (enforced by deferred trigger). Participant checks are enforced in service and RLS.';

create index thread_participants_account_idx
  on messaging.thread_participants (account_id, thread_id);

create table messaging.messages (
  id uuid primary key default platform.uuidv7(),
  thread_id uuid not null references messaging.threads (id) on delete restrict,
  sender_account_id uuid not null references identity.accounts (id) on delete restrict,
  body text not null check (length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);

comment on table messaging.messages is
  'Append-only thread messages. Message content is never included in analytics read models or audit summaries.';

create index messages_thread_idx
  on messaging.messages (thread_id, created_at, id);

create table messaging.thread_read_states (
  thread_id uuid not null references messaging.threads (id) on delete restrict,
  account_id uuid not null references identity.accounts (id) on delete restrict,
  last_read_message_id uuid references messaging.messages (id) on delete restrict,
  last_read_at timestamptz,
  primary key (thread_id, account_id),
  check ((last_read_message_id is null) = (last_read_at is null))
);

comment on table messaging.thread_read_states is
  'Per-participant read marker for a thread; owner-only RLS. A read marker must reference a message in the same thread.';

create table messaging.message_attachments (
  id uuid primary key default platform.uuidv7(),
  message_id uuid not null references messaging.messages (id) on delete restrict,
  owner_account_id uuid not null references identity.accounts (id) on delete restrict,
  bucket text not null default 'private-documents' check (bucket = 'private-documents'),
  object_key text not null unique check (
    object_key ~ '^messaging/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  ),
  file_name text not null check (length(btrim(file_name)) between 1 and 255),
  content_type text not null check (content_type in ('application/pdf', 'image/jpeg', 'image/png')),
  size_bytes integer not null check (size_bytes between 1 and 26214400),
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  scan_state text not null default 'PENDING' check (scan_state in (
    'PENDING',
    'CLEAN',
    'INFECTED',
    'FAILED'
  )),
  scan_claimed_at timestamptz,
  scan_claimed_by text check (
    scan_claimed_by is null or length(btrim(scan_claimed_by)) between 1 and 120
  ),
  scan_attempts integer not null default 0 check (scan_attempts >= 0),
  scan_next_attempt_at timestamptz,
  scanned_at timestamptz,
  scan_detail text check (scan_detail is null or length(scan_detail) <= 200),
  created_at timestamptz not null default now(),
  check ((scan_state = 'PENDING') = (scanned_at is null))
);

comment on table messaging.message_attachments is
  'Private message attachment metadata (private-documents bucket only). Object keys and URLs are never projected; the uploader must be the message sender.';
comment on column messaging.message_attachments.object_key is
  'Private-documents object key; never a public URL or public-media key.';
comment on column messaging.message_attachments.scan_state is
  'PENDING until the evidence scan worker records one terminal CLEAN, INFECTED or FAILED verdict.';

create index message_attachments_message_idx
  on messaging.message_attachments (message_id, created_at, id);
create index message_attachments_scan_queue_idx
  on messaging.message_attachments (created_at)
  where scan_state = 'PENDING';

-- --- Participant helpers and validation triggers ----------------------------

create function private.messaging_thread_participant(p_thread_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from messaging.thread_participants p
     where p.thread_id = p_thread_id
       and p.account_id = platform.current_account_id()
  )
$$;

comment on function private.messaging_thread_participant(uuid) is
  'True when the current account is a participant of the thread.';

revoke all on function private.messaging_thread_participant(uuid) from public;
grant execute on function private.messaging_thread_participant(uuid) to hivorr_api, hivorr_readonly;

create function private.messaging_thread_created_by_current(p_thread_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from messaging.threads t
     where t.id = p_thread_id
       and t.created_by_account_id = platform.current_account_id()
  )
$$;

comment on function private.messaging_thread_created_by_current(uuid) is
  'True when the current account created the thread; lets the creator add the second participant in the creation transaction.';

revoke all on function private.messaging_thread_created_by_current(uuid) from public;
grant execute on function private.messaging_thread_created_by_current(uuid) to hivorr_api;

create function private.messaging_message_participant(p_message_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from messaging.messages m
      join messaging.thread_participants p on p.thread_id = m.thread_id
     where m.id = p_message_id
       and p.account_id = platform.current_account_id()
  )
$$;

comment on function private.messaging_message_participant(uuid) is
  'True when the current account is a participant of the message''s thread.';

revoke all on function private.messaging_message_participant(uuid) from public;
grant execute on function private.messaging_message_participant(uuid) to hivorr_api, hivorr_readonly;

create function private.validate_messaging_thread_participant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  select count(*)::integer
    into v_count
    from messaging.thread_participants p
   where p.thread_id = new.thread_id;
  if v_count >= 2 then
    raise exception 'thread_participant_limit' using errcode = '23514';
  end if;
  return new;
end;
$$;

comment on function private.validate_messaging_thread_participant() is
  'Refuses a third participant in a context thread; two-party invariant.';

revoke all on function private.validate_messaging_thread_participant() from public;

create function private.messaging_assert_thread_has_two_participants()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  select count(*)::integer
    into v_count
    from messaging.thread_participants p
   where p.thread_id = new.id;
  if v_count <> 2 then
    raise exception 'thread_requires_two_participants' using errcode = '23514';
  end if;
  return null;
end;
$$;

comment on function private.messaging_assert_thread_has_two_participants() is
  'Deferred constraint: every context thread has exactly two participants at commit.';

revoke all on function private.messaging_assert_thread_has_two_participants() from public;

create function private.messaging_assert_participant_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_thread_id uuid;
  v_count integer;
begin
  v_thread_id := coalesce(new.thread_id, old.thread_id);
  select count(*)::integer
    into v_count
    from messaging.thread_participants p
   where p.thread_id = v_thread_id;
  if v_count <> 2 then
    raise exception 'thread_requires_two_participants' using errcode = '23514';
  end if;
  return null;
end;
$$;

comment on function private.messaging_assert_participant_count() is
  'Deferred constraint: participant changes keep exactly two participants per thread.';

revoke all on function private.messaging_assert_participant_count() from public;

create function private.validate_messaging_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
      from messaging.thread_participants p
     where p.thread_id = new.thread_id
       and p.account_id = new.sender_account_id
  ) then
    raise exception 'message_sender_not_participant' using errcode = '23514';
  end if;
  return new;
end;
$$;

comment on function private.validate_messaging_message() is
  'Refuses a message whose sender is not a participant of the thread.';

revoke all on function private.validate_messaging_message() from public;

create function private.validate_messaging_attachment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sender uuid;
begin
  if tg_op = 'INSERT' then
    select m.sender_account_id
      into v_sender
      from messaging.messages m
     where m.id = new.message_id;
    if not found then
      raise exception 'message_not_found' using errcode = '23503';
    end if;
    if new.owner_account_id <> v_sender then
      raise exception 'attachment_owner_not_sender' using errcode = '23514';
    end if;
  else
    if new.message_id <> old.message_id
       or new.owner_account_id <> old.owner_account_id
       or new.bucket <> old.bucket
       or new.object_key <> old.object_key
       or new.file_name <> old.file_name
       or new.content_type <> old.content_type
       or new.size_bytes <> old.size_bytes
       or new.sha256 <> old.sha256
       or new.created_at <> old.created_at then
      raise exception 'attachment_content_immutable' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

comment on function private.validate_messaging_attachment() is
  'Attachment metadata is private-documents-only, owned by the message sender and immutable except scan state fields.';

revoke all on function private.validate_messaging_attachment() from public;

create function private.validate_messaging_read_state()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
      from messaging.thread_participants p
     where p.thread_id = new.thread_id
       and p.account_id = new.account_id
  ) then
    raise exception 'read_state_not_participant' using errcode = '23514';
  end if;
  if new.last_read_message_id is not null and not exists (
    select 1
      from messaging.messages m
     where m.id = new.last_read_message_id
       and m.thread_id = new.thread_id
  ) then
    raise exception 'read_state_message_thread_mismatch' using errcode = '23514';
  end if;
  return new;
end;
$$;

comment on function private.validate_messaging_read_state() is
  'A read marker belongs to a thread participant and references a message in the same thread.';

revoke all on function private.validate_messaging_read_state() from public;

create function private.reject_messaging_append_only()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'messaging_record_append_only' using errcode = '42501';
end;
$$;

comment on function private.reject_messaging_append_only() is
  'Messages are append-only; corrections are new messages, never edits or deletes.';

revoke all on function private.reject_messaging_append_only() from public;

create trigger threads_touch_updated_at
before update on messaging.threads
for each row execute function platform.touch_updated_at();

create trigger thread_participants_validate
before insert on messaging.thread_participants
for each row execute function private.validate_messaging_thread_participant();

create trigger messages_validate
before insert on messaging.messages
for each row execute function private.validate_messaging_message();

create trigger message_attachments_validate
before insert or update on messaging.message_attachments
for each row execute function private.validate_messaging_attachment();

create trigger thread_read_states_validate
before insert or update on messaging.thread_read_states
for each row execute function private.validate_messaging_read_state();

create trigger messages_append_only
before update or delete on messaging.messages
for each row execute function private.reject_messaging_append_only();

create constraint trigger threads_participants_check
after insert or update on messaging.threads
deferrable initially deferred
for each row execute function private.messaging_assert_thread_has_two_participants();

create constraint trigger thread_participants_count_check
after insert or update or delete on messaging.thread_participants
deferrable initially deferred
for each row execute function private.messaging_assert_participant_count();

-- --- Row-level security -----------------------------------------------------

alter table messaging.threads enable row level security;
alter table messaging.threads force row level security;
alter table messaging.thread_participants enable row level security;
alter table messaging.thread_participants force row level security;
alter table messaging.messages enable row level security;
alter table messaging.messages force row level security;
alter table messaging.thread_read_states enable row level security;
alter table messaging.thread_read_states force row level security;
alter table messaging.message_attachments enable row level security;
alter table messaging.message_attachments force row level security;

revoke all on messaging.threads from public;
revoke all on messaging.thread_participants from public;
revoke all on messaging.messages from public;
revoke all on messaging.thread_read_states from public;
revoke all on messaging.message_attachments from public;

create policy threads_definer_select on messaging.threads
  for select to hivorr_migrator, postgres using (true);
create policy thread_participants_definer_select on messaging.thread_participants
  for select to hivorr_migrator, postgres using (true);
create policy messages_definer_select on messaging.messages
  for select to hivorr_migrator, postgres using (true);
create policy message_attachments_definer_select on messaging.message_attachments
  for select to hivorr_migrator, postgres using (true);
create policy message_attachments_definer_update on messaging.message_attachments
  for update to hivorr_migrator, postgres using (true) with check (true);

create policy threads_select on messaging.threads
  for select using (
    created_by_account_id = platform.current_account_id()
    or private.messaging_thread_participant(id)
  );
create policy threads_insert on messaging.threads
  for insert with check (
    platform.current_account_id() is not null
    and created_by_account_id = platform.current_account_id()
  );
create policy threads_update on messaging.threads
  for update
  using (private.messaging_thread_participant(id))
  with check (private.messaging_thread_participant(id));

create policy thread_participants_select on messaging.thread_participants
  for select using (private.messaging_thread_participant(thread_id));
create policy thread_participants_insert on messaging.thread_participants
  for insert with check (
    platform.current_account_id() is not null
    and (
      account_id = platform.current_account_id()
      or private.messaging_thread_created_by_current(thread_id)
    )
  );

create policy messages_select on messaging.messages
  for select using (private.messaging_thread_participant(thread_id));
create policy messages_insert on messaging.messages
  for insert with check (
    platform.current_account_id() is not null
    and sender_account_id = platform.current_account_id()
    and private.messaging_thread_participant(thread_id)
  );

create policy thread_read_states_select on messaging.thread_read_states
  for select using (
    account_id = platform.current_account_id()
    and private.messaging_thread_participant(thread_id)
  );
create policy thread_read_states_insert on messaging.thread_read_states
  for insert with check (
    account_id = platform.current_account_id()
    and private.messaging_thread_participant(thread_id)
  );
create policy thread_read_states_update on messaging.thread_read_states
  for update
  using (
    account_id = platform.current_account_id()
    and private.messaging_thread_participant(thread_id)
  )
  with check (
    account_id = platform.current_account_id()
    and private.messaging_thread_participant(thread_id)
  );

create policy message_attachments_select on messaging.message_attachments
  for select using (private.messaging_message_participant(message_id));
create policy message_attachments_insert on messaging.message_attachments
  for insert with check (
    platform.current_account_id() is not null
    and owner_account_id = platform.current_account_id()
    and bucket = 'private-documents'
    and private.messaging_message_participant(message_id)
  );

-- --- Grants -----------------------------------------------------------------

grant select, insert on messaging.threads to hivorr_api;
grant update (updated_at) on messaging.threads to hivorr_api;
grant select on messaging.threads to hivorr_readonly;

grant select, insert on messaging.thread_participants to hivorr_api;
grant select on messaging.thread_participants to hivorr_readonly;

grant select, insert on messaging.messages to hivorr_api;
grant select on messaging.messages to hivorr_readonly;

grant select, insert on messaging.thread_read_states to hivorr_api;
grant update (last_read_message_id, last_read_at) on messaging.thread_read_states to hivorr_api;
grant select on messaging.thread_read_states to hivorr_readonly;

grant select, insert on messaging.message_attachments to hivorr_api;
grant select on messaging.message_attachments to hivorr_readonly;

-- --- Attachment scan queue ---------------------------------------------------

create function messaging.claim_attachments_for_scan(
  p_worker text,
  p_limit integer,
  p_lease_ms bigint
)
returns table (
  id uuid,
  owner_account_id uuid,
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
    raise exception 'attachment_scan_worker_required' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'attachment_scan_limit_invalid: %', coalesce(p_limit::text, 'null')
      using errcode = '22023';
  end if;
  if p_lease_ms is null or p_lease_ms < 1000 then
    raise exception 'attachment_scan_lease_invalid: %', coalesce(p_lease_ms::text, 'null')
      using errcode = '22023';
  end if;

  return query
  with claimable as (
    select a.id
      from messaging.message_attachments a
     where a.scan_state = 'PENDING'
       and (a.scan_next_attempt_at is null or a.scan_next_attempt_at <= now())
       and (
         a.scan_claimed_at is null
         or a.scan_claimed_at < now() - make_interval(secs => (p_lease_ms / 1000.0)::double precision)
       )
     order by a.created_at
     limit p_limit
     for update skip locked
  )
  update messaging.message_attachments a
     set scan_claimed_at = now(),
         scan_claimed_by = p_worker,
         scan_attempts = a.scan_attempts + 1
    from claimable c
   where a.id = c.id
  returning a.id,
            a.owner_account_id,
            a.object_key,
            a.content_type,
            a.size_bytes::bigint,
            a.sha256,
            a.scan_attempts,
            a.created_at;
end;
$$;

comment on function messaging.claim_attachments_for_scan(text, integer, bigint) is
  'Claims up to p_limit pending private message attachments for one worker, leasing each for p_lease_ms. Oldest first; live claims and backoff windows are skipped.';

revoke all on function messaging.claim_attachments_for_scan(text, integer, bigint) from public;
grant execute on function messaging.claim_attachments_for_scan(text, integer, bigint)
  to hivorr_api, hivorr_worker;

create function messaging.record_attachment_scan(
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
    raise exception 'attachment_scan_state_invalid: %', coalesce(p_state, 'null')
      using errcode = '22023';
  end if;

  select a.scan_state, a.scan_claimed_by
    into v_state, v_claimed_by
    from messaging.message_attachments a
   where a.id = p_id
   for update;

  if not found then
    raise exception 'attachment_scan_not_found: %', p_id using errcode = 'P0002';
  end if;
  if v_state <> 'PENDING' then
    raise exception 'attachment_scan_already_decided: % is %', p_id, v_state
      using errcode = '23514';
  end if;
  if v_claimed_by is distinct from p_worker then
    raise exception 'attachment_scan_claim_mismatch: % is held by %', p_id,
      coalesce(v_claimed_by, 'nobody')
      using errcode = '42501';
  end if;

  update messaging.message_attachments
     set scan_state = p_state,
         scanned_at = now(),
         scan_detail = left(p_detail, 200),
         scan_claimed_at = null,
         scan_claimed_by = null,
         scan_next_attempt_at = null
   where id = p_id;

  if not found then
    raise exception 'attachment_scan_record_failed: %', p_id using errcode = 'P0002';
  end if;

  return p_state;
end;
$$;

comment on function messaging.record_attachment_scan(uuid, text, text, text) is
  'Records the one terminal scan result for a pending message attachment the caller holds. Refuses a decided attachment or another worker''s claim.';

revoke all on function messaging.record_attachment_scan(uuid, text, text, text) from public;
grant execute on function messaging.record_attachment_scan(uuid, text, text, text)
  to hivorr_api, hivorr_worker;

create function messaging.release_attachment_scan(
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
  update messaging.message_attachments a
     set scan_claimed_at = null,
         scan_claimed_by = null,
         scan_detail = left(p_detail, 200),
         scan_next_attempt_at = now() + make_interval(
           secs => least(
             30.0 * power(2::double precision, least(greatest(a.scan_attempts - 1, 0), 20)::double precision),
             1800.0
           )
         )
   where a.id = p_id
     and a.scan_state = 'PENDING'
     and a.scan_claimed_by = p_worker;

  return found;
end;
$$;

comment on function messaging.release_attachment_scan(uuid, text, text) is
  'Drops a claim without deciding a pending message attachment, for a transient failure retried after exponential backoff (30s doubling to a 30-minute ceiling).';

revoke all on function messaging.release_attachment_scan(uuid, text, text) from public;
grant execute on function messaging.release_attachment_scan(uuid, text, text)
  to hivorr_api, hivorr_worker;
