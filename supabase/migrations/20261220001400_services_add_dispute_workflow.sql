-- Services dispute workflow: private evidence linkage, escrow dispute/refund
-- transitions and the finance helpers used by the services dispute adapter
-- (EP-03-032, BD-D03 decided 2026-12-20).
--
-- BD-D03 approved transitions enabled here: held -> refunded, held -> cancelled,
-- disputed -> released and disputed -> refunded (held -> released was enabled
-- by EP-03-030; held -> disputed was already enabled by EP-02). The services
-- dispute record itself lives on the admin case/dispute spine; this migration
-- adds only the services-owned evidence linkage and the narrow finance helpers
-- needed for a party or an authorised control operator to transition the
-- milestone escrow reservation.

set local lock_timeout = '5s';

-- --- Finance: BD-D03 escrow transitions -------------------------------------

create or replace function private.validate_escrow_transition()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.state is not distinct from old.state then
    return new;
  end if;

  new.updated_at := now();

  -- Dispute while funds are held.
  if old.state = 'held' and new.state = 'disputed' then
    if new.resolved_at is not null then
      raise exception 'escrow_resolved_at_invalid' using errcode = '23514';
    end if;
    return new;
  end if;

  -- BD-D03 release, refund and pre-submission cancellation outcomes.
  if old.state = 'held' and new.state in ('released', 'refunded', 'cancelled') then
    if new.resolved_at is null then
      raise exception 'escrow_resolved_at_invalid' using errcode = '23514';
    end if;
    return new;
  end if;

  -- BD-D03 dispute outcomes.
  if old.state = 'disputed' and new.state in ('released', 'refunded') then
    if new.resolved_at is null then
      raise exception 'escrow_resolved_at_invalid' using errcode = '23514';
    end if;
    return new;
  end if;

  raise exception 'escrow_transition_invalid' using errcode = '23514';
end;
$$;

comment on function private.validate_escrow_transition() is
  'Escrow lifecycle gate: BD-D03 approves held->disputed, held->released/refunded/cancelled and disputed->released/refunded; every other transition is refused.';

create function finance.dispute_escrow_view(p_escrow_id uuid)
returns table (
  id uuid,
  ledger_account_id uuid,
  payer_account_id uuid,
  activity_id text,
  activity_ref uuid,
  currency text,
  state text,
  created_at timestamptz,
  updated_at timestamptz,
  resolved_at timestamptz
)
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_escrow finance.escrow_accounts%rowtype;
  v_party boolean;
  v_admin boolean;
begin
  if platform.current_account_id() is null then
    raise exception 'escrow_context_missing' using errcode = '42501';
  end if;

  select * into v_escrow
    from finance.escrow_accounts ea
   where ea.id = p_escrow_id;
  if not found then
    return;
  end if;
  if v_escrow.activity_id <> 'services.hire' then
    raise exception 'escrow_dispute_activity_invalid' using errcode = '22023';
  end if;

  select exists (
    select 1
      from services.milestones m
      join services.engagements e on e.id = m.engagement_id
     where m.id = v_escrow.activity_ref
       and (
         e.client_account_id = platform.current_account_id()
         or e.professional_account_id = platform.current_account_id()
       )
  ) into v_party;
  select (
    admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.dispute.resolve')
    or admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.case.approve')
  ) into v_admin;
  if not (v_party or v_admin) then
    raise exception 'escrow_dispute_forbidden' using errcode = '42501';
  end if;

  return query
    select ea.id, ea.ledger_account_id, ea.payer_account_id, ea.activity_id,
           ea.activity_ref, ea.currency, ea.state, ea.created_at,
           ea.updated_at, ea.resolved_at
      from finance.escrow_accounts ea
     where ea.id = p_escrow_id;
end;
$$;

comment on function finance.dispute_escrow_view(uuid) is
  'Party or authorised control-operator read of a services escrow reservation for dispute handling; other callers are refused.';

revoke all on function finance.dispute_escrow_view(uuid) from public;
grant execute on function finance.dispute_escrow_view(uuid) to hivorr_api;

create function finance.apply_dispute_escrow_transition(
  p_escrow_id uuid,
  p_activity_id text,
  p_activity_ref uuid,
  p_to_state text,
  p_reason text
)
returns table (
  id uuid,
  ledger_account_id uuid,
  payer_account_id uuid,
  activity_id text,
  activity_ref uuid,
  currency text,
  state text,
  created_at timestamptz,
  updated_at timestamptz,
  resolved_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_escrow finance.escrow_accounts%rowtype;
  v_party boolean;
  v_admin boolean;
begin
  if platform.current_account_id() is null then
    raise exception 'escrow_context_missing' using errcode = '42501';
  end if;
  if p_activity_id is distinct from 'services.hire' then
    raise exception 'escrow_dispute_activity_invalid' using errcode = '22023';
  end if;
  if p_to_state is null or p_to_state not in ('disputed', 'released', 'refunded', 'cancelled') then
    raise exception 'escrow_transition_invalid' using errcode = '22023';
  end if;

  select * into v_escrow
    from finance.escrow_accounts ea
   where ea.id = p_escrow_id
     and ea.activity_id = p_activity_id
     and ea.activity_ref = p_activity_ref
   for update;
  if not found then
    raise exception 'escrow_not_found' using errcode = 'P0002';
  end if;

  select exists (
    select 1
      from services.milestones m
      join services.engagements e on e.id = m.engagement_id
     where m.id = p_activity_ref
       and (
         e.client_account_id = platform.current_account_id()
         or e.professional_account_id = platform.current_account_id()
       )
  ) into v_party;
  select (
    admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.dispute.resolve')
    or admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.case.approve')
  ) into v_admin;
  if not (v_party or v_admin) then
    raise exception 'escrow_dispute_forbidden' using errcode = '42501';
  end if;

  update finance.escrow_accounts ea
     set state = p_to_state,
         updated_at = now(),
         resolved_at = case
           when p_to_state in ('released', 'refunded', 'cancelled')
             then coalesce(ea.resolved_at, now())
           else ea.resolved_at
         end
   where ea.id = p_escrow_id;

  return query
    select ea.id, ea.ledger_account_id, ea.payer_account_id, ea.activity_id,
           ea.activity_ref, ea.currency, ea.state, ea.created_at,
           ea.updated_at, ea.resolved_at
      from finance.escrow_accounts ea
     where ea.id = p_escrow_id;
end;
$$;

comment on function finance.apply_dispute_escrow_transition(uuid, text, uuid, text, text) is
  'Applies one BD-D03 dispute/refund/cancellation transition to a services escrow reservation for a party or authorised control operator; the escrow trigger remains the invariant backstop.';

revoke all on function finance.apply_dispute_escrow_transition(uuid, text, uuid, text, text) from public;
grant execute on function finance.apply_dispute_escrow_transition(uuid, text, uuid, text, text)
  to hivorr_api;

-- --- Services: private dispute evidence linkage -----------------------------

create table services.dispute_evidence (
  id uuid primary key default platform.uuidv7(),
  dispute_id uuid not null references admin.disputes (id) on delete restrict,
  engagement_id uuid not null references services.engagements (id) on delete restrict,
  evidence_id uuid not null unique references services.evidence_references (id) on delete restrict,
  added_by_account_id uuid not null references identity.accounts (id) on delete restrict,
  created_at timestamptz not null default now()
);

comment on table services.dispute_evidence is
  'Private evidence linkage for a services dispute. Metadata only; the object lives in private-documents storage and is read through signed, audited URLs after scanning.';

create index dispute_evidence_dispute_idx
  on services.dispute_evidence (dispute_id, created_at);
create index dispute_evidence_engagement_idx
  on services.dispute_evidence (engagement_id);

alter table services.dispute_evidence enable row level security;
alter table services.dispute_evidence force row level security;
revoke all on services.dispute_evidence from public;

create policy dispute_evidence_select on services.dispute_evidence
  for select using (private.services_engagement_participant(engagement_id));
create policy dispute_evidence_insert on services.dispute_evidence
  for insert with check (
    added_by_account_id = platform.current_account_id()
    and private.services_engagement_participant(engagement_id)
    and exists (
      select 1 from services.evidence_references e
       where e.id = evidence_id
         and e.owner_account_id = platform.current_account_id()
    )
  );
create policy dispute_evidence_definer_select on services.dispute_evidence
  for select to hivorr_migrator, postgres using (true);

grant select, insert on services.dispute_evidence to hivorr_api;
grant select on services.dispute_evidence to hivorr_readonly;

create function services.dispute_evidence_metadata(
  p_dispute_id uuid
)
returns table (
  evidence_id uuid,
  content_type text,
  size_bytes bigint,
  sha256 text,
  scan_state text
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id as evidence_id,
         e.content_type,
         e.size_bytes,
         e.sha256,
         e.scan_state
    from services.dispute_evidence de
    join services.engagements g on g.id = de.engagement_id
    join services.evidence_references e on e.id = de.evidence_id
   where de.dispute_id = p_dispute_id
     and platform.current_account_id() is not null
     and (
       g.client_account_id = platform.current_account_id()
       or g.professional_account_id = platform.current_account_id()
     )
   order by e.uploaded_at, e.id
$$;

comment on function services.dispute_evidence_metadata(uuid) is
  'Party-only metadata projection for a services dispute''s private evidence references; never returns object keys or URLs.';

revoke all on function services.dispute_evidence_metadata(uuid) from public;
grant execute on function services.dispute_evidence_metadata(uuid)
  to hivorr_api, hivorr_readonly;

create function services.dispute_evidence_read(
  p_dispute_id uuid,
  p_evidence_id uuid
)
returns table (
  owner_account_id uuid,
  object_key text,
  scan_state text
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.owner_account_id,
         e.object_key,
         e.scan_state
    from services.dispute_evidence de
    join services.engagements g on g.id = de.engagement_id
    join services.evidence_references e on e.id = de.evidence_id
   where de.dispute_id = p_dispute_id
     and de.evidence_id = p_evidence_id
     and platform.current_account_id() is not null
     and (
       g.client_account_id = platform.current_account_id()
       or g.professional_account_id = platform.current_account_id()
     )
$$;

comment on function services.dispute_evidence_read(uuid, uuid) is
  'Party-only lookup of a private dispute evidence object key for signed, audited reads; never returns a public URL.';

revoke all on function services.dispute_evidence_read(uuid, uuid) from public;
grant execute on function services.dispute_evidence_read(uuid, uuid)
  to hivorr_api, hivorr_readonly;
