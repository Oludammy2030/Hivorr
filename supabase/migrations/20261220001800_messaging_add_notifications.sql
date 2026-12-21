-- Notifications, versioned templates and transactional delivery attempts
-- (EP-03-041; G0-05 payload minimisation, G0-08 retain-and-hold interim).
--
-- One notification row per (outbox event, recipient account); delivery
-- attempts record one outcome per channel and attempt number. Templates are
-- versioned per key and channel and seeded v1 for every EP-03 notification
-- event type; rendering happens server-side in the worker. Recipients read
-- only their own notifications through forced owner-only RLS; ingestion and
-- delivery attempt recording are worker-only security-definer functions.
-- No delete or purge path exists (retain-and-hold under G0-08 interim).

set local lock_timeout = '5s';

-- --- Versioned templates -----------------------------------------------------

create table messaging.notification_templates (
  key text not null check (length(btrim(key)) between 1 and 80),
  version integer not null check (version > 0),
  channel text not null check (channel in ('in_app', 'email', 'sms')),
  subject text check (subject is null or length(btrim(subject)) between 1 and 200),
  body_template text not null check (length(btrim(body_template)) between 1 and 10000),
  created_at timestamptz not null default now(),
  primary key (key, version, channel)
);

comment on table messaging.notification_templates is
  'Versioned server-rendered notification templates per event key and channel. Templates contain static PII-free copy; versions are immutable and retained.';
comment on column messaging.notification_templates.subject is
  'Short title for in_app notifications or subject line for email; null for SMS.';
comment on column messaging.notification_templates.body_template is
  'Server-rendered body copy; only allowlisted non-PII variables may appear in {{variable}} placeholders.';

insert into messaging.notification_templates (key, version, channel, subject, body_template)
values
  -- job.application_submitted
  ('job.application_submitted', 1, 'in_app', 'New job application',
   'A professional has submitted an application to your job. Open Hivorr to review it.'),
  ('job.application_submitted', 1, 'email', 'New application for your job',
   E'Hello,\n\nA professional has submitted an application to your job on Hivorr.\n\nSign in to review the application.\n\n- The Hivorr team'),
  ('job.application_submitted', 1, 'sms', null,
   'Hivorr: a professional applied to your job. Sign in to review the application.'),
  -- application.decided
  ('application.decided', 1, 'in_app', 'Application update',
   'A decision has been made on your job application. Open Hivorr to see the outcome.'),
  ('application.decided', 1, 'email', 'Your job application has an update',
   E'Hello,\n\nA decision has been made on your job application on Hivorr.\n\nSign in to see the outcome.\n\n- The Hivorr team'),
  ('application.decided', 1, 'sms', null,
   'Hivorr: your job application has an update. Sign in to see the outcome.'),
  -- engagement.created
  ('engagement.created', 1, 'in_app', 'New engagement',
   'An engagement has been created with you on Hivorr. Open Hivorr to review the terms.'),
  ('engagement.created', 1, 'email', 'You have a new engagement on Hivorr',
   E'Hello,\n\nAn engagement has been created with you on Hivorr.\n\nSign in to review the terms and next steps.\n\n- The Hivorr team'),
  ('engagement.created', 1, 'sms', null,
   'Hivorr: a new engagement has been created with you. Sign in to review the terms.'),
  -- milestone.submitted
  ('milestone.submitted', 1, 'in_app', 'Deliverable submitted',
   'A deliverable has been submitted for your review. Open Hivorr to review it.'),
  ('milestone.submitted', 1, 'email', 'A deliverable is ready for your review',
   E'Hello,\n\nA deliverable has been submitted for your review on Hivorr.\n\nSign in to review it.\n\n- The Hivorr team'),
  ('milestone.submitted', 1, 'sms', null,
   'Hivorr: a deliverable is ready for your review. Sign in to review it.'),
  -- milestone.decided
  ('milestone.decided', 1, 'in_app', 'Milestone decision',
   'A decision has been made on a submitted milestone. Open Hivorr to see the outcome.'),
  ('milestone.decided', 1, 'email', 'A milestone decision is available',
   E'Hello,\n\nA decision has been made on a submitted milestone on Hivorr.\n\nSign in to see the outcome.\n\n- The Hivorr team'),
  ('milestone.decided', 1, 'sms', null,
   'Hivorr: a decision has been made on a submitted milestone. Sign in to see the outcome.'),
  -- escrow.funded
  ('escrow.funded', 1, 'in_app', 'Milestone funded',
   'A milestone has been funded into escrow. Open Hivorr to view the engagement.'),
  ('escrow.funded', 1, 'email', 'A milestone has been funded',
   E'Hello,\n\nA milestone on your engagement has been funded into escrow on Hivorr.\n\nSign in to view the engagement.\n\n- The Hivorr team'),
  ('escrow.funded', 1, 'sms', null,
   'Hivorr: a milestone has been funded into escrow. Sign in to view the engagement.'),
  -- escrow.released
  ('escrow.released', 1, 'in_app', 'Escrow released',
   'Escrow funds have been released for a milestone. Open Hivorr to view the details.'),
  ('escrow.released', 1, 'email', 'Escrow funds have been released',
   E'Hello,\n\nEscrow funds have been released for a milestone on Hivorr.\n\nSign in to view the details.\n\n- The Hivorr team'),
  ('escrow.released', 1, 'sms', null,
   'Hivorr: escrow funds have been released for a milestone. Sign in to view the details.'),
  -- escrow.refunded
  ('escrow.refunded', 1, 'in_app', 'Escrow refunded',
   'Escrow funds have been refunded for a milestone. Open Hivorr to view the details.'),
  ('escrow.refunded', 1, 'email', 'Escrow funds have been refunded',
   E'Hello,\n\nEscrow funds have been refunded for a milestone on Hivorr.\n\nSign in to view the details.\n\n- The Hivorr team'),
  ('escrow.refunded', 1, 'sms', null,
   'Hivorr: escrow funds have been refunded for a milestone. Sign in to view the details.'),
  -- review.submitted
  ('review.submitted', 1, 'in_app', 'Review submitted',
   'Your review has been submitted. It will be revealed when the review window allows.'),
  ('review.submitted', 1, 'email', 'Your review has been submitted',
   E'Hello,\n\nYour review has been submitted on Hivorr. It will be revealed when the review window allows.\n\n- The Hivorr team'),
  ('review.submitted', 1, 'sms', null,
   'Hivorr: your review has been submitted.'),
  -- review.revealed
  ('review.revealed', 1, 'in_app', 'Reviews revealed',
   'Reviews for your engagement are now revealed. Open Hivorr to read them.'),
  ('review.revealed', 1, 'email', 'Your engagement reviews are revealed',
   E'Hello,\n\nReviews for your engagement are now revealed on Hivorr.\n\nSign in to read them.\n\n- The Hivorr team'),
  ('review.revealed', 1, 'sms', null,
   'Hivorr: reviews for your engagement are now revealed. Sign in to read them.'),
  -- review.response_posted
  ('review.response_posted', 1, 'in_app', 'Review response posted',
   'A response has been posted to your review. Open Hivorr to read it.'),
  ('review.response_posted', 1, 'email', 'A response was posted to your review',
   E'Hello,\n\nA response has been posted to your review on Hivorr.\n\nSign in to read it.\n\n- The Hivorr team'),
  ('review.response_posted', 1, 'sms', null,
   'Hivorr: a response was posted to your review. Sign in to read it.'),
  -- review.moderated
  ('review.moderated', 1, 'in_app', 'Review moderation update',
   'A review on your engagement was moderated. Open Hivorr to see the current status.'),
  ('review.moderated', 1, 'email', 'A review on your engagement was moderated',
   E'Hello,\n\nA review on your engagement was moderated on Hivorr.\n\nSign in to see the current status.\n\n- The Hivorr team'),
  ('review.moderated', 1, 'sms', null,
   'Hivorr: a review on your engagement was moderated. Sign in to see the status.'),
  -- dispute.opened
  ('dispute.opened', 1, 'in_app', 'Dispute opened',
   'A dispute has been opened on an engagement. Open Hivorr to view the case status.'),
  ('dispute.opened', 1, 'email', 'A dispute has been opened on Hivorr',
   E'Hello,\n\nA dispute has been opened on an engagement on Hivorr.\n\nSign in to view the case status.\n\n- The Hivorr team'),
  ('dispute.opened', 1, 'sms', null,
   'Hivorr: a dispute has been opened on an engagement. Sign in to view the case status.'),
  -- dispute.updated
  ('dispute.updated', 1, 'in_app', 'Dispute update',
   'There is an update on an open dispute. Open Hivorr to view the case status.'),
  ('dispute.updated', 1, 'email', 'There is an update on your dispute',
   E'Hello,\n\nThere is an update on an open dispute on Hivorr.\n\nSign in to view the case status.\n\n- The Hivorr team'),
  ('dispute.updated', 1, 'sms', null,
   'Hivorr: there is an update on an open dispute. Sign in to view the case status.'),
  -- message.received
  ('message.received', 1, 'in_app', 'New message',
   'You have a new message on Hivorr. Open Hivorr to read it.'),
  ('message.received', 1, 'email', 'You have a new message on Hivorr',
   E'Hello,\n\nYou have a new message on Hivorr.\n\nSign in to read it. For privacy, the message content is not included in this email.\n\n- The Hivorr team'),
  ('message.received', 1, 'sms', null,
   'Hivorr: you have a new message. Sign in to read it.'),
  -- appointment.reminder
  ('appointment.reminder', 1, 'in_app', 'Appointment reminder',
   'Reminder: you have an appointment in 24 hours. Open Hivorr to view the details.'),
  ('appointment.reminder', 1, 'email', 'Reminder: your appointment is coming up',
   E'Hello,\n\nThis is a reminder that you have an appointment in 24 hours on Hivorr.\n\nSign in to view the details.\n\n- The Hivorr team'),
  ('appointment.reminder', 1, 'sms', null,
   'Hivorr: reminder that you have an appointment in 24 hours. Sign in to view the details.');

-- --- Notifications and delivery attempts ------------------------------------

create table messaging.notifications (
  id uuid primary key default platform.uuidv7(),
  event_id uuid not null,
  event_type text not null check (event_type in (
    'job.application_submitted',
    'application.decided',
    'engagement.created',
    'milestone.submitted',
    'milestone.decided',
    'escrow.funded',
    'escrow.released',
    'escrow.refunded',
    'review.submitted',
    'review.revealed',
    'review.response_posted',
    'review.moderated',
    'dispute.opened',
    'dispute.updated',
    'message.received',
    'appointment.reminder'
  )),
  recipient_account_id uuid not null references identity.accounts (id) on delete restrict,
  template_key text not null check (length(btrim(template_key)) between 1 and 80),
  template_version integer not null check (template_version > 0),
  title text not null check (length(btrim(title)) between 1 and 200),
  body text not null check (length(btrim(body)) between 1 and 4000),
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (event_id, recipient_account_id)
);

comment on table messaging.notifications is
  'One notification per outbox event and recipient account. Content is rendered server-side from a versioned template and is readable only by its recipient.';
comment on column messaging.notifications.event_id is
  'Platform outbox event id that produced this notification; replay never creates a second row for the same recipient.';
comment on column messaging.notifications.read_at is
  'Owner read timestamp; null until the recipient marks the notification read. Content and recipient are immutable.';

create index notifications_recipient_feed_idx
  on messaging.notifications (recipient_account_id, created_at desc, id desc);
create index notifications_recipient_unread_idx
  on messaging.notifications (recipient_account_id, created_at desc)
  where read_at is null;

create table messaging.notification_delivery_attempts (
  id uuid primary key default platform.uuidv7(),
  notification_id uuid not null references messaging.notifications (id) on delete restrict,
  channel text not null check (channel in ('in_app', 'email', 'sms')),
  status text not null check (status in ('PENDING', 'SENT', 'FAILED')),
  attempt_number integer not null check (attempt_number > 0),
  provider_reference text check (
    provider_reference is null or length(btrim(provider_reference)) <= 120
  ),
  failure_code text check (
    failure_code is null or length(btrim(failure_code)) between 1 and 64
  ),
  attempted_at timestamptz not null default now(),
  unique (notification_id, channel, attempt_number),
  check (
    (status = 'PENDING' and failure_code is null)
    or (status = 'SENT' and failure_code is null)
    or (status = 'FAILED' and failure_code is not null)
  )
);

comment on table messaging.notification_delivery_attempts is
  'Per-channel delivery attempt records for notifications. Written only by worker security-definer functions; no provider secrets or message content are stored.';
comment on column messaging.notification_delivery_attempts.failure_code is
  'Stable non-PII failure category such as CONTACT_MISSING or PROVIDER_ERROR; never a provider message or recipient address.';

create index notification_delivery_attempts_notification_idx
  on messaging.notification_delivery_attempts (notification_id, channel, attempt_number);

-- --- Validation and retention triggers --------------------------------------

create function private.validate_notification_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.id <> old.id
     or new.event_id <> old.event_id
     or new.event_type <> old.event_type
     or new.recipient_account_id <> old.recipient_account_id
     or new.template_key <> old.template_key
     or new.template_version <> old.template_version
     or new.title <> old.title
     or new.body <> old.body
     or new.created_at <> old.created_at then
    raise exception 'notification_content_immutable' using errcode = '23514';
  end if;
  if old.read_at is not null and new.read_at is distinct from old.read_at then
    raise exception 'notification_read_at_immutable' using errcode = '23514';
  end if;
  if new.read_at is null then
    raise exception 'notification_read_at_required' using errcode = '23514';
  end if;
  return new;
end;
$$;

comment on function private.validate_notification_update() is
  'Only the read_at marker may change on a notification, and it can never be cleared once set.';

revoke all on function private.validate_notification_update() from public;

create function private.validate_notification_attempt_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.notification_id <> old.notification_id
     or new.channel <> old.channel
     or new.attempt_number <> old.attempt_number then
    raise exception 'notification_attempt_identity_immutable' using errcode = '23514';
  end if;
  if old.status = 'SENT' and new.status <> 'SENT' then
    raise exception 'notification_attempt_sent_immutable' using errcode = '23514';
  end if;
  return new;
end;
$$;

comment on function private.validate_notification_attempt_update() is
  'A delivery attempt identity is immutable and a SENT attempt can never be downgraded.';

revoke all on function private.validate_notification_attempt_update() from public;

create function private.reject_notification_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'notification_record_retained' using errcode = '42501';
end;
$$;

comment on function private.reject_notification_delete() is
  'Notifications, templates and delivery attempts are retained under the G0-08 interim position; no delete or purge path exists.';

revoke all on function private.reject_notification_delete() from public;

create trigger notifications_validate_update
before update on messaging.notifications
for each row execute function private.validate_notification_update();

create trigger notification_delivery_attempts_validate_update
before update on messaging.notification_delivery_attempts
for each row execute function private.validate_notification_attempt_update();

create trigger notification_templates_retain
before delete on messaging.notification_templates
for each row execute function private.reject_notification_delete();

create trigger notifications_retain
before delete on messaging.notifications
for each row execute function private.reject_notification_delete();

create trigger notification_delivery_attempts_retain
before delete on messaging.notification_delivery_attempts
for each row execute function private.reject_notification_delete();

-- --- Row-level security -----------------------------------------------------

alter table messaging.notification_templates enable row level security;
alter table messaging.notification_templates force row level security;
alter table messaging.notifications enable row level security;
alter table messaging.notifications force row level security;
alter table messaging.notification_delivery_attempts enable row level security;
alter table messaging.notification_delivery_attempts force row level security;

revoke all on messaging.notification_templates from public;
revoke all on messaging.notifications from public;
revoke all on messaging.notification_delivery_attempts from public;

create policy notification_templates_definer_select on messaging.notification_templates
  for select to hivorr_migrator, postgres using (true);

create policy notifications_definer_select on messaging.notifications
  for select to hivorr_migrator, postgres using (true);
create policy notifications_definer_insert on messaging.notifications
  for insert to hivorr_migrator, postgres with check (true);

create policy notification_delivery_attempts_definer_select on messaging.notification_delivery_attempts
  for select to hivorr_migrator, postgres using (true);
create policy notification_delivery_attempts_definer_insert on messaging.notification_delivery_attempts
  for insert to hivorr_migrator, postgres with check (true);
create policy notification_delivery_attempts_definer_update on messaging.notification_delivery_attempts
  for update to hivorr_migrator, postgres using (true) with check (true);

create policy notifications_owner_select on messaging.notifications
  for select using (recipient_account_id = platform.current_account_id());
create policy notifications_owner_update on messaging.notifications
  for update
  using (recipient_account_id = platform.current_account_id())
  with check (recipient_account_id = platform.current_account_id());

-- --- Grants -----------------------------------------------------------------

grant select on messaging.notifications to hivorr_api, hivorr_readonly;
grant update (read_at) on messaging.notifications to hivorr_api;

-- --- Worker notification functions ------------------------------------------

create function identity.notification_contact(p_account_id uuid)
returns table (
  email text,
  phone text
)
language sql
stable
security definer
set search_path = ''
as $$
  select u.email, u.phone
    from identity.users u
   where u.account_id = p_account_id
     and u.status = 'active'
   order by u.created_at asc, u.id asc
   limit 1
$$;

comment on function identity.notification_contact(uuid) is
  'Narrow worker-only lookup of the active contact email and phone for one account. Never exposed to an application role.';

revoke all on function identity.notification_contact(uuid) from public;
grant execute on function identity.notification_contact(uuid) to hivorr_worker;

create function messaging.notification_template(
  p_key text,
  p_channel text
)
returns table (
  key text,
  version integer,
  channel text,
  subject text,
  body_template text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select t.key, t.version, t.channel, t.subject, t.body_template, t.created_at
    from messaging.notification_templates t
   where t.key = p_key
     and t.channel = p_channel
   order by t.version desc
   limit 1
$$;

comment on function messaging.notification_template(text, text) is
  'Returns the latest version of a notification template for one key and channel. Worker-only.';

revoke all on function messaging.notification_template(text, text) from public;
grant execute on function messaging.notification_template(text, text) to hivorr_worker;

create function messaging.ingest_notification(
  p_event_id uuid,
  p_event_type text,
  p_recipient_account_id uuid,
  p_template_key text,
  p_template_version integer,
  p_title text,
  p_body text
)
returns table (
  id uuid,
  event_id uuid,
  event_type text,
  recipient_account_id uuid,
  template_key text,
  template_version integer,
  title text,
  body text,
  read_at timestamptz,
  created_at timestamptz,
  created boolean
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_id uuid;
  v_created boolean := false;
begin
  with inserted as (
    insert into messaging.notifications
      (event_id, event_type, recipient_account_id, template_key, template_version, title, body)
    values
      (p_event_id, p_event_type, p_recipient_account_id, p_template_key, p_template_version, p_title, p_body)
    on conflict (event_id, recipient_account_id) do nothing
    returning id
  )
  select inserted.id into v_id from inserted;

  if v_id is not null then
    v_created := true;
  else
    select n.id
      into v_id
      from messaging.notifications n
     where n.event_id = p_event_id
       and n.recipient_account_id = p_recipient_account_id;
    if v_id is null then
      raise exception 'notification_ingest_failed' using errcode = 'P0002';
    end if;
  end if;

  insert into messaging.notification_delivery_attempts
    (notification_id, channel, status, attempt_number)
  values (v_id, 'in_app', 'SENT', 1)
  on conflict (notification_id, channel, attempt_number) do nothing;

  return query
  select n.id, n.event_id, n.event_type, n.recipient_account_id, n.template_key,
         n.template_version, n.title, n.body, n.read_at, n.created_at, v_created
    from messaging.notifications n
   where n.id = v_id;
end;
$$;

comment on function messaging.ingest_notification(uuid, text, uuid, text, integer, text, text) is
  'Idempotently records one notification per (event id, recipient account) and its in-app SENT attempt. Worker-only.';

revoke all on function messaging.ingest_notification(uuid, text, uuid, text, integer, text, text) from public;
grant execute on function messaging.ingest_notification(uuid, text, uuid, text, integer, text, text) to hivorr_worker;

create function messaging.list_notification_attempts(p_notification_id uuid)
returns table (
  id uuid,
  notification_id uuid,
  channel text,
  status text,
  attempt_number integer,
  provider_reference text,
  failure_code text,
  attempted_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.notification_id, a.channel, a.status, a.attempt_number,
         a.provider_reference, a.failure_code, a.attempted_at
    from messaging.notification_delivery_attempts a
   where a.notification_id = p_notification_id
   order by a.channel asc, a.attempt_number asc, a.id asc
$$;

comment on function messaging.list_notification_attempts(uuid) is
  'Lists delivery attempts for one notification so a replay can skip channels already SENT. Worker-only.';

revoke all on function messaging.list_notification_attempts(uuid) from public;
grant execute on function messaging.list_notification_attempts(uuid) to hivorr_worker;

create function messaging.record_notification_attempt(
  p_notification_id uuid,
  p_channel text,
  p_attempt_number integer,
  p_status text,
  p_provider_reference text,
  p_failure_code text
)
returns table (
  id uuid,
  notification_id uuid,
  channel text,
  status text,
  attempt_number integer,
  provider_reference text,
  failure_code text,
  attempted_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_id uuid;
begin
  with upserted as (
    insert into messaging.notification_delivery_attempts
      (notification_id, channel, status, attempt_number, provider_reference, failure_code)
    values
      (p_notification_id, p_channel, p_status, p_attempt_number, p_provider_reference, p_failure_code)
    on conflict (notification_id, channel, attempt_number) do update
      set status = excluded.status,
          provider_reference = excluded.provider_reference,
          failure_code = excluded.failure_code,
          attempted_at = now()
      where messaging.notification_delivery_attempts.status <> 'SENT'
         or excluded.status = 'SENT'
    returning id
  )
  select upserted.id into v_id from upserted;

  if v_id is null then
    select a.id
      into v_id
      from messaging.notification_delivery_attempts a
     where a.notification_id = p_notification_id
       and a.channel = p_channel
       and a.attempt_number = p_attempt_number;
  end if;

  if v_id is null then
    raise exception 'notification_attempt_record_failed' using errcode = 'P0002';
  end if;

  return query
  select a.id, a.notification_id, a.channel, a.status, a.attempt_number,
         a.provider_reference, a.failure_code, a.attempted_at
    from messaging.notification_delivery_attempts a
   where a.id = v_id;
end;
$$;

comment on function messaging.record_notification_attempt(uuid, text, integer, text, text, text) is
  'Records or updates one delivery attempt outcome; a SENT attempt is never downgraded. Worker-only.';

revoke all on function messaging.record_notification_attempt(uuid, text, integer, text, text, text) from public;
grant execute on function messaging.record_notification_attempt(uuid, text, integer, text, text, text) to hivorr_worker;
