-- Portfolio workflow and public-media ownership constraints (EP-03-024,
-- portfolio publication/privacy rule recorded 2026-12-20).
--
-- Portfolio items stay owner-managed rows with forced RLS. The migration adds:
--   * `services.portfolio_media_uploads`, an owner-only registry of validated
--     public-media image keys issued by the API;
--   * a database guard that media keys are public-media portfolio image paths
--     (never `private-documents`, URLs or traversal) and belong to the item's
--     professional account;
--   * a validation trigger enforcing DRAFT initial state, immutable ownership,
--     constrained DRAFT/PUBLISHED/ARCHIVED transitions and terminal ARCHIVED.
--
-- Publication capability checks, upload signing and public projection allowlists
-- live in the services layer; no private evidence or contract data is stored or
-- projected here.

set local lock_timeout = '5s';

-- --- Validated public-media upload registry ---------------------------------

create table services.portfolio_media_uploads (
  id uuid primary key default platform.uuidv7(),
  owner_account_id uuid not null references identity.accounts (id) on delete restrict,
  media_key text not null unique check (
    media_key ~ '^public-media/portfolio/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$'
    and media_key not ilike '%private-documents%'
  ),
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  created_at timestamptz not null default now()
);

comment on table services.portfolio_media_uploads is
  'Owner-only registry of validated public-media portfolio image uploads. A portfolio item may reference only a key issued to its professional account; no private-documents keys or public URLs are stored.';
comment on column services.portfolio_media_uploads.media_key is
  'Public-media bucket object key prefixed public-media/portfolio/<uuid>.<ext>; never a private-documents key or URL.';
comment on column services.portfolio_media_uploads.owner_account_id is
  'Professional account that owns the issued media key.';

create index portfolio_media_uploads_owner_idx
  on services.portfolio_media_uploads (owner_account_id, created_at desc);

alter table services.portfolio_media_uploads enable row level security;
alter table services.portfolio_media_uploads force row level security;

revoke all on services.portfolio_media_uploads from public;

create policy portfolio_media_uploads_select on services.portfolio_media_uploads
  for select using (owner_account_id = platform.current_account_id());
create policy portfolio_media_uploads_insert on services.portfolio_media_uploads
  for insert with check (owner_account_id = platform.current_account_id());

grant select, insert on services.portfolio_media_uploads to hivorr_api;
grant select on services.portfolio_media_uploads to hivorr_readonly;

-- --- Portfolio item media and transition constraints ------------------------

alter table services.portfolio_items
  add constraint portfolio_items_public_media_key_check check (
    media_key is null
    or (
      media_key ~ '^public-media/portfolio/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$'
      and media_key not ilike '%private-documents%'
      and media_key not like '%..%'
      and media_key not like '%//%'
    )
  );

create function private.validate_services_portfolio_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'DRAFT' then
      raise exception 'portfolio_initial_status_invalid' using errcode = '23514';
    end if;
  else
    if new.professional_account_id <> old.professional_account_id
       or new.created_at <> old.created_at then
      raise exception 'portfolio_identity_immutable' using errcode = '23514';
    end if;
    if old.status = 'ARCHIVED' then
      raise exception 'portfolio_archived_immutable' using errcode = '23514';
    end if;
    if new.status is distinct from old.status then
      if not (
        (old.status = 'DRAFT' and new.status in ('PUBLISHED', 'ARCHIVED'))
        or (old.status = 'PUBLISHED' and new.status in ('DRAFT', 'ARCHIVED'))
      ) then
        raise exception 'portfolio_transition_invalid: % -> %', old.status, new.status
          using errcode = '23514';
      end if;
    end if;
  end if;

  if new.media_key is not null then
    if not exists (
      select 1
        from services.portfolio_media_uploads u
       where u.media_key = new.media_key
         and u.owner_account_id = new.professional_account_id
    ) then
      raise exception 'portfolio_media_not_owned' using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

comment on function private.validate_services_portfolio_item() is
  'Portfolio item gate: DRAFT initial state, immutable ownership, DRAFT<->PUBLISHED/unpublish and ARCHIVED terminal; media keys must be owned public-media uploads registered to the same professional account.';

revoke all on function private.validate_services_portfolio_item() from public;

create trigger portfolio_items_validate
before insert or update on services.portfolio_items
for each row execute function private.validate_services_portfolio_item();
