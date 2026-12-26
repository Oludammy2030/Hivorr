-- Owned public-media upload registry and ownership guard for product media
-- (EP-04-011; R-04). Product media keys are issued by the API under the
-- public-media/products/ prefix; a product may reference only a key issued to
-- the seller account that owns the product's store. Private-documents keys,
-- URLs, traversal and inline blobs are never accepted.
--
-- Additive migration: adds one owner-only registry table with forced RLS and
-- least-privilege grants, plus a database guard on market.product_media. It
-- does not edit the applied EP-04-010 migration.

set local lock_timeout = '5s';

-- --- Validated public-media upload registry ---------------------------------

create table market.product_media_uploads (
  id uuid primary key default platform.uuidv7(),
  owner_account_id uuid not null references identity.accounts (id) on delete restrict,
  media_key text not null unique check (
    media_key ~ '^public-media/products/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$'
    and media_key not ilike '%private-documents%'
    and media_key not like '%..%'
    and media_key not like '%//%'
  ),
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  created_at timestamptz not null default now()
);

comment on table market.product_media_uploads is
  'Owner-only registry of validated public-media product image uploads. A product media row may reference only a key issued to the seller account that owns the product store; no private-documents keys, URLs or inline blobs are stored.';
comment on column market.product_media_uploads.media_key is
  'Public-media bucket object key prefixed public-media/products/<uuid>.<ext>; never a private-documents key or URL.';
comment on column market.product_media_uploads.owner_account_id is
  'Seller account that owns the issued product media key.';

create index product_media_uploads_owner_idx
  on market.product_media_uploads (owner_account_id, created_at desc);

alter table market.product_media_uploads enable row level security;
alter table market.product_media_uploads force row level security;

revoke all on market.product_media_uploads from public;

create policy product_media_uploads_select on market.product_media_uploads
  for select using (owner_account_id = platform.current_account_id());
create policy product_media_uploads_insert on market.product_media_uploads
  for insert with check (owner_account_id = platform.current_account_id());

grant select on market.product_media_uploads to hivorr_api;
grant insert (owner_account_id, media_key, content_type, size_bytes)
  on market.product_media_uploads to hivorr_api;

-- --- Product media ownership guard ------------------------------------------

create function private.validate_market_product_media_upload()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_seller_account_id uuid;
  v_upload_owner_id uuid;
begin
  select s.owner_account_id into v_seller_account_id
    from market.products p
    join market.stores s on s.id = p.store_id
   where p.id = new.product_id;
  if not found then
    raise exception 'product_not_found' using errcode = '23503';
  end if;

  select u.owner_account_id into v_upload_owner_id
    from market.product_media_uploads u
   where u.media_key = new.media_key;
  if not found then
    raise exception 'product_media_not_registered' using errcode = '23514';
  end if;

  if v_upload_owner_id <> v_seller_account_id then
    raise exception 'product_media_not_owned' using errcode = '23514';
  end if;

  return new;
end;
$$;

comment on function private.validate_market_product_media_upload() is
  'Requires a product media key to be a registered public-media upload owned by the seller account that owns the product store.';

revoke all on function private.validate_market_product_media_upload() from public;

create trigger product_media_upload_guard
before insert or update of product_id, media_key on market.product_media
for each row execute function private.validate_market_product_media_upload();
