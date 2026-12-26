-- Local Market commerce schema, constraints and row-level security (EP-04-010).
--
-- Tables for stores, products, product media, inventory, carts, cart items,
-- orders, order items, fulfilments, append-only order events, invoices and
-- order ratings. Behaviour (services, endpoints, analytics read models) arrives
-- in EP-04-011/012/024/040/041; this migration makes ownership, seller-lane
-- boundaries, the three-party order relationship and legal transitions
-- structural.
--
-- Recorded rules implemented structurally:
--   * D-04-07 three-party boundary: exactly one buyer and one seller account on
--     every order with distinct accounts; a rider is a nullable third distinct
--     account until dispatch, required from DISPATCHED onward; there is no
--     fourth-party payee column.
--   * D-04-08 NGN only: every currency column is constrained to 'NGN'; money
--     columns are numeric(20,4), never floating point.
--   * D-04-06 state vocabulary: order and fulfilment statuses mirror the shared
--     contracts; pre-dispatch cancellation is allowed, after dispatch is
--     dispute-only. The exact pre/post boundary remains G0-10 and lives in the
--     service layer. Release/auto-release is not implemented here.
--   * G0-08 interim retain-and-hold: no delete/update path exists for order
--     items, order events, invoices or ratings; order/financial records are
--     never deleted.
--   * G0-01 remains open: order ratings use only the minimal generic shape
--     (integer >= 1, SUBMITTED/MODERATED status); no rating scale, reveal,
--     response or moderation rule is invented here.
--
-- No service module code, endpoint or UI is added. Every table forces RLS with
-- one policy per permitted operation and least-privilege grants; the read-only
-- role receives catalogue tables only, never cart/order/personal-data tables.

set local lock_timeout = '5s';

-- --- Tables -----------------------------------------------------------------

create table market.stores (
  id uuid primary key default platform.uuidv7(),
  owner_account_id uuid not null references identity.accounts (id) on delete restrict,
  business_id uuid references profile.businesses (id) on delete restrict,
  name text not null check (length(btrim(name)) between 3 and 160),
  description text check (description is null or length(description) <= 2000),
  category_id uuid,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'SUSPENDED', 'CLOSED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_account_id)
);

comment on table market.stores is
  'A seller storefront. One store per seller account; a business-backed store references the account''s profile.businesses row and is not a second account, wallet or login.';
comment on column market.stores.business_id is
  'Optional profile.businesses row owned by the same account; ownership is validated by trigger and approved business verification is enforced by the service (G0-08). The registered legal name is never projected publicly.';
comment on column market.stores.status is
  'ACTIVE, SUSPENDED or CLOSED. Suspended/closed stores cannot publish products or accept new orders; history is retained.';

create table market.products (
  id uuid primary key default platform.uuidv7(),
  store_id uuid not null references market.stores (id) on delete restrict,
  seller_account_id uuid not null references identity.accounts (id) on delete restrict,
  title text not null check (length(btrim(title)) between 3 and 160),
  description text not null check (length(btrim(description)) between 1 and 4000),
  category_id uuid not null,
  subcategory_id uuid,
  product_type_id uuid,
  attributes jsonb not null default '{}'::jsonb check (jsonb_typeof(attributes) = 'object'),
  price_amount numeric(20, 4) not null check (price_amount > 0),
  currency text not null default 'NGN' check (currency = 'NGN'),
  weight_kg numeric(10, 3) not null check (weight_kg >= 0 and weight_kg <= 99999.999),
  sku text check (sku is null or length(btrim(sku)) between 1 and 80),
  status text not null default 'DRAFT' check (status in (
    'DRAFT',
    'PUBLISHED',
    'PAUSED',
    'ARCHIVED'
  )),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'PUBLISHED' or published_at is not null)
);

comment on table market.products is
  'A store product. Drafts are private to the seller; only PUBLISHED rows are publicly discoverable. Category/subcategory/product-type identifiers bind to the platform product taxonomy (validated by the catalogue service in EP-04-011).';
comment on column market.products.seller_account_id is
  'Denormalised owner account for RLS and ownership filters; must equal the store owner and is immutable after insert.';
comment on column market.products.price_amount is
  'Server-owned NGN price as numeric(20,4); clients never supply authoritative prices or totals.';
comment on column market.products.weight_kg is
  'Product weight in kilograms (three decimal places) used by the delivery fee formula.';

create unique index products_store_sku_idx
  on market.products (store_id, sku)
  where sku is not null;
create index products_store_status_idx on market.products (store_id, status);
create index products_public_idx on market.products (status, published_at desc);
create index products_category_idx on market.products (category_id, status);

create table market.product_media (
  id uuid primary key default platform.uuidv7(),
  product_id uuid not null references market.products (id) on delete restrict,
  store_id uuid not null references market.stores (id) on delete restrict,
  media_key text not null check (
    length(btrim(media_key)) between 1 and 512
    and media_key like 'public-media/%'
  ),
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  position integer not null default 0 check (position >= 0 and position <= 20),
  created_at timestamptz not null default now(),
  unique (product_id, position)
);

comment on table market.product_media is
  'Product media metadata. Only public-media object keys with allowlisted image types and sizes are permitted; private-documents keys are rejected by check constraint and never projected.';
comment on column market.product_media.store_id is
  'Denormalised owning store derived from the product by trigger; clients never supply it.';
comment on column market.product_media.media_key is
  'Object key in the public-media bucket beginning with public-media/; never a private-documents key or URL with credentials.';

create index product_media_product_idx on market.product_media (product_id, position);
create index product_media_store_idx on market.product_media (store_id);

create table market.inventory (
  product_id uuid primary key references market.products (id) on delete restrict,
  store_id uuid not null references market.stores (id) on delete restrict,
  available_quantity integer not null default 0 check (available_quantity >= 0),
  reserved_quantity integer not null default 0 check (reserved_quantity >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table market.inventory is
  'Stock per product. Non-negative quantities only; reservations and decrements are serialized by the service in EP-04-024 to prevent oversell.';
comment on column market.inventory.store_id is
  'Denormalised owning store derived from the product by trigger; clients never supply it.';

create index inventory_store_idx on market.inventory (store_id);

create table market.carts (
  id uuid primary key default platform.uuidv7(),
  buyer_account_id uuid not null references identity.accounts (id) on delete restrict,
  store_id uuid references market.stores (id) on delete restrict,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'CHECKED_OUT', 'ABANDONED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table market.carts is
  'Buyer cart. One ACTIVE cart per buyer; a cart carries products from one store only (D-04-07: one seller per order). Totals are always derived server-side.';
comment on column market.carts.store_id is
  'Store bound on the first added item; null while the cart is empty.';

create unique index carts_one_active_per_buyer_idx
  on market.carts (buyer_account_id)
  where status = 'ACTIVE';
create index carts_buyer_idx on market.carts (buyer_account_id, status);

create table market.cart_items (
  id uuid primary key default platform.uuidv7(),
  cart_id uuid not null references market.carts (id) on delete restrict,
  product_id uuid not null references market.products (id) on delete restrict,
  store_id uuid not null references market.stores (id) on delete restrict,
  quantity integer not null check (quantity between 1 and 99),
  unit_price_amount numeric(20, 4) not null check (unit_price_amount > 0),
  currency text not null default 'NGN' check (currency = 'NGN'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (cart_id, product_id)
);

comment on table market.cart_items is
  'Cart line for one product. The trigger derives store, unit_price_amount and currency from the current published product; clients never supply price, store or currency.';

create index cart_items_cart_idx on market.cart_items (cart_id);
create index cart_items_product_idx on market.cart_items (product_id);

create table market.orders (
  id uuid primary key default platform.uuidv7(),
  buyer_account_id uuid not null references identity.accounts (id) on delete restrict,
  seller_account_id uuid not null references identity.accounts (id) on delete restrict,
  store_id uuid not null references market.stores (id) on delete restrict,
  rider_account_id uuid references identity.accounts (id) on delete restrict,
  cart_id uuid references market.carts (id) on delete restrict,
  status text not null default 'PENDING_PAYMENT' check (status in (
    'PENDING_PAYMENT',
    'PAID',
    'ACCEPTED',
    'READY_FOR_DISPATCH',
    'DISPATCHED',
    'DELIVERED',
    'COMPLETED',
    'CANCELLED',
    'DISPUTED',
    'REFUNDED'
  )),
  item_subtotal numeric(20, 4) not null check (item_subtotal > 0),
  delivery_fee numeric(20, 4) not null check (delivery_fee >= 0),
  buyer_payment numeric(20, 4) not null check (buyer_payment > 0),
  currency text not null default 'NGN' check (currency = 'NGN'),
  delivery_address jsonb not null check (jsonb_typeof(delivery_address) = 'object'),
  invoice_reference text check (
    invoice_reference is null or length(btrim(invoice_reference)) between 1 and 64
  ),
  placed_at timestamptz not null default now(),
  paid_at timestamptz,
  accepted_at timestamptz,
  dispatched_at timestamptz,
  delivered_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (buyer_account_id <> seller_account_id),
  check (
    rider_account_id is null
    or (rider_account_id <> buyer_account_id and rider_account_id <> seller_account_id)
  ),
  check (buyer_payment = item_subtotal + delivery_fee),
  check (status not in ('DISPATCHED', 'DELIVERED', 'COMPLETED') or rider_account_id is not null)
);

comment on table market.orders is
  'Three-party commerce order: exactly one buyer, one seller (store owner) and a distinct rider once dispatched; no fourth-party payee column. Amounts are server-computed NGN; delivery_address is participant-scoped personal data.';
comment on column market.orders.buyer_payment is
  'Server-computed buyerPayment = item_subtotal + delivery_fee (D-04-05); never supplied by a client.';
comment on column market.orders.status is
  'Lifecycle constrained by trigger; cancellation before dispatch is allowed, after dispatch only through DISPUTED; release/refund settlement lives in later EP-04 tasks.';
comment on column market.orders.delivery_address is
  'Participant-only delivery address (jsonb). Never projected to the public, request pool, logs or notifications.';

create unique index orders_cart_idx on market.orders (cart_id) where cart_id is not null;
create index orders_buyer_idx on market.orders (buyer_account_id, status);
create index orders_seller_idx on market.orders (seller_account_id, status);
create index orders_store_idx on market.orders (store_id, status);
create index orders_rider_idx on market.orders (rider_account_id, status) where rider_account_id is not null;

create table market.order_items (
  id uuid primary key default platform.uuidv7(),
  order_id uuid not null references market.orders (id) on delete restrict,
  product_id uuid not null references market.products (id) on delete restrict,
  store_id uuid not null references market.stores (id) on delete restrict,
  product_title text not null check (length(btrim(product_title)) between 3 and 160),
  sku text check (sku is null or length(btrim(sku)) between 1 and 80),
  unit_price_amount numeric(20, 4) not null check (unit_price_amount > 0),
  quantity integer not null check (quantity between 1 and 99),
  line_subtotal numeric(20, 4) not null check (line_subtotal > 0),
  currency text not null default 'NGN' check (currency = 'NGN'),
  created_at timestamptz not null default now(),
  unique (order_id, product_id),
  check (line_subtotal = unit_price_amount * quantity)
);

comment on table market.order_items is
  'Immutable order line snapshot. product_title, sku, unit_price_amount, currency and line_subtotal are derived from the product by trigger at insert; append-only, never updated or deleted.';

create index order_items_order_idx on market.order_items (order_id);
create index order_items_product_idx on market.order_items (product_id);

create table market.fulfilments (
  id uuid primary key default platform.uuidv7(),
  order_id uuid not null references market.orders (id) on delete restrict,
  store_id uuid not null references market.stores (id) on delete restrict,
  status text not null default 'PENDING' check (status in (
    'PENDING',
    'ACCEPTED',
    'READY_FOR_DISPATCH',
    'DISPATCHED',
    'DELIVERED',
    'CANCELLED'
  )),
  accepted_at timestamptz,
  ready_for_dispatch_at timestamptz,
  dispatched_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table market.fulfilments is
  'Seller-side order fulfilment. One active fulfilment per order (partial unique index); status transitions are constrained by trigger; cancellation is only legal before DISPATCHED.';
comment on column market.fulfilments.status is
  'PENDING -> ACCEPTED -> READY_FOR_DISPATCH -> DISPATCHED -> DELIVERED; pre-dispatch CANCELLED only.';

create unique index fulfilments_one_active_per_order_idx
  on market.fulfilments (order_id)
  where status in ('PENDING', 'ACCEPTED', 'READY_FOR_DISPATCH', 'DISPATCHED');
create index fulfilments_order_idx on market.fulfilments (order_id, status);
create index fulfilments_store_idx on market.fulfilments (store_id, status);

create table market.order_events (
  id uuid primary key default platform.uuidv7(),
  order_id uuid not null references market.orders (id) on delete restrict,
  status text not null check (status in (
    'PENDING_PAYMENT',
    'PAID',
    'ACCEPTED',
    'READY_FOR_DISPATCH',
    'DISPATCHED',
    'DELIVERED',
    'COMPLETED',
    'CANCELLED',
    'DISPUTED',
    'REFUNDED'
  )),
  summary text not null check (length(btrim(summary)) between 1 and 500),
  actor_account_id uuid references identity.accounts (id) on delete restrict,
  occurred_at timestamptz not null default now()
);

comment on table market.order_events is
  'Append-only order status history. No update or delete path; order analytics and notification handlers read these events.';

create index order_events_order_idx on market.order_events (order_id, occurred_at);

create table market.invoices (
  id uuid primary key default platform.uuidv7(),
  order_id uuid not null unique references market.orders (id) on delete restrict,
  store_id uuid not null references market.stores (id) on delete restrict,
  seller_account_id uuid not null references identity.accounts (id) on delete restrict,
  reference text not null unique check (length(btrim(reference)) between 3 and 64),
  currency text not null default 'NGN' check (currency = 'NGN'),
  item_subtotal numeric(20, 4) not null check (item_subtotal > 0),
  delivery_fee numeric(20, 4) not null check (delivery_fee >= 0),
  buyer_payment numeric(20, 4) not null check (buyer_payment > 0),
  issued_at timestamptz not null default now(),
  check (buyer_payment = item_subtotal + delivery_fee)
);

comment on table market.invoices is
  'Immutable server-generated invoice/reference record for an order. Totals must match the order by trigger; no update or delete path.';

create table market.order_ratings (
  id uuid primary key default platform.uuidv7(),
  order_id uuid not null references market.orders (id) on delete restrict,
  rater_account_id uuid not null references identity.accounts (id) on delete restrict,
  target_account_id uuid not null references identity.accounts (id) on delete restrict,
  target_role text not null check (target_role in ('buyer', 'seller', 'rider')),
  rating integer not null check (rating >= 1),
  comment text check (comment is null or length(comment) <= 2000),
  status text not null default 'SUBMITTED' check (status in ('SUBMITTED', 'MODERATED')),
  created_at timestamptz not null default now(),
  unique (order_id, rater_account_id, target_role),
  check (rater_account_id <> target_account_id)
);

comment on table market.order_ratings is
  'Buyer/seller/rider rating metadata for completed orders. Minimal generic shape pending G0-01: integer >= 1, one rating per party per order; scale, reveal, response and moderation rules are not invented here.';
comment on column market.order_ratings.rating is
  'Integer rating lower-bounded at 1; upper bound, reveal and moderation semantics follow the open G0-01 decision (EP-04-040).';
comment on column market.order_ratings.status is
  'Starts SUBMITTED on insert; MODERATED is reserved for the moderation workflow decided with G0-01.';

create index order_ratings_order_idx on market.order_ratings (order_id, target_role);
create index order_ratings_target_idx on market.order_ratings (target_account_id, status);

-- --- Validation and state-machine functions ---------------------------------

create function private.market_order_transition_allowed(
  p_from text,
  p_to text
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_from = p_to then true
    when p_from = 'PENDING_PAYMENT' and p_to in ('PAID', 'CANCELLED') then true
    when p_from = 'PAID' and p_to in ('ACCEPTED', 'CANCELLED', 'DISPUTED') then true
    when p_from = 'ACCEPTED' and p_to in ('READY_FOR_DISPATCH', 'CANCELLED', 'DISPUTED') then true
    when p_from = 'READY_FOR_DISPATCH' and p_to in ('DISPATCHED', 'CANCELLED', 'DISPUTED') then true
    when p_from = 'DISPATCHED' and p_to in ('DELIVERED', 'DISPUTED') then true
    when p_from = 'DELIVERED' and p_to in ('COMPLETED', 'DISPUTED') then true
    when p_from = 'DISPUTED' and p_to in ('COMPLETED', 'REFUNDED', 'CANCELLED') then true
    when p_from = 'CANCELLED' and p_to = 'REFUNDED' then true
    else false
  end
$$;

comment on function private.market_order_transition_allowed(text, text) is
  'Market order state transition table mirroring the shared ORDER_STATUSES vocabulary and D-04-06 cancellation boundary (pre-dispatch cancel allowed, post-dispatch dispute-only).';

create function private.enforce_market_order_transition()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from old.status
     and not private.market_order_transition_allowed(old.status, new.status) then
    raise exception 'market_order_transition_invalid: % -> %', old.status, new.status
      using errcode = '23514';
  end if;
  return new;
end;
$$;

comment on function private.enforce_market_order_transition() is
  'Rejects illegal order status transitions at the database boundary.';

create function private.market_fulfilment_transition_allowed(
  p_from text,
  p_to text
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_from = p_to then true
    when p_from = 'PENDING' and p_to in ('ACCEPTED', 'CANCELLED') then true
    when p_from = 'ACCEPTED' and p_to in ('READY_FOR_DISPATCH', 'CANCELLED') then true
    when p_from = 'READY_FOR_DISPATCH' and p_to in ('DISPATCHED', 'CANCELLED') then true
    when p_from = 'DISPATCHED' and p_to = 'DELIVERED' then true
    else false
  end
$$;

comment on function private.market_fulfilment_transition_allowed(text, text) is
  'Fulfilment state transition table; cancellation is only legal before dispatch.';

create function private.enforce_market_fulfilment_transition()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from old.status
     and not private.market_fulfilment_transition_allowed(old.status, new.status) then
    raise exception 'market_fulfilment_transition_invalid: % -> %', old.status, new.status
      using errcode = '23514';
  end if;
  return new;
end;
$$;

comment on function private.enforce_market_fulfilment_transition() is
  'Rejects illegal fulfilment status transitions at the database boundary.';

create function private.reject_market_append_only()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'market_record_append_only' using errcode = '42501';
end;
$$;

comment on function private.reject_market_append_only() is
  'Rejects update/delete of append-only market records (order items, order events, invoices) under retain-and-hold.';

create function private.reject_market_retained()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'market_record_retained' using errcode = '42501';
end;
$$;

comment on function private.reject_market_retained() is
  'Rejects hard deletion of retained market records (stores, products, media, inventory, carts, orders, fulfilments, ratings) under G0-08 retain-and-hold.';

create function private.validate_market_store()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_owner uuid;
begin
  if tg_op = 'UPDATE' then
    if new.owner_account_id <> old.owner_account_id
       or new.created_at <> old.created_at then
      raise exception 'store_owner_immutable' using errcode = '23514';
    end if;
  end if;

  if new.business_id is not null then
    select b.account_id into v_business_owner
      from profile.businesses b
     where b.id = new.business_id;
    if not found then
      raise exception 'store_business_not_found' using errcode = '23503';
    end if;
    if v_business_owner <> new.owner_account_id then
      raise exception 'store_business_owner_mismatch' using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

comment on function private.validate_market_store() is
  'Keeps store ownership immutable and requires a business-backed store to reference the same account''s verified business profile.';

create function private.validate_market_product()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store_owner uuid;
  v_store_status text;
begin
  select s.owner_account_id, s.status into v_store_owner, v_store_status
    from market.stores s
   where s.id = new.store_id;
  if not found then
    raise exception 'store_not_found' using errcode = '23503';
  end if;

  if tg_op = 'INSERT' then
    new.seller_account_id := v_store_owner;
  elsif new.store_id <> old.store_id
     or new.seller_account_id <> old.seller_account_id
     or new.created_at <> old.created_at then
    raise exception 'product_identity_immutable' using errcode = '23514';
  end if;

  if v_store_owner <> new.seller_account_id then
    raise exception 'product_seller_store_mismatch' using errcode = '23514';
  end if;

  if new.status = 'PUBLISHED' then
    if v_store_status <> 'ACTIVE' then
      raise exception 'store_not_active' using errcode = '23514';
    end if;
    if new.published_at is null then
      new.published_at := case when tg_op = 'UPDATE' then coalesce(old.published_at, now()) else now() end;
    end if;
  end if;

  return new;
end;
$$;

comment on function private.validate_market_product() is
  'Requires a product''s seller account to be its store owner and a published product''s store to be active; sets published_at server-side.';

create function private.validate_market_product_media()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store_id uuid;
begin
  select p.store_id into v_store_id
    from market.products p
   where p.id = new.product_id;
  if not found then
    raise exception 'product_not_found' using errcode = '23503';
  end if;

  if tg_op = 'INSERT' then
    new.store_id := v_store_id;
    return new;
  end if;

  if new.product_id <> old.product_id
     or new.store_id <> old.store_id
     or new.store_id <> v_store_id
     or new.created_at <> old.created_at then
    raise exception 'product_media_identity_immutable' using errcode = '23514';
  end if;

  return new;
end;
$$;

comment on function private.validate_market_product_media() is
  'Derives product media store from the owning product on insert and keeps media identity immutable.';

create function private.validate_market_inventory()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store_id uuid;
begin
  select p.store_id into v_store_id
    from market.products p
   where p.id = new.product_id;
  if not found then
    raise exception 'product_not_found' using errcode = '23503';
  end if;

  if tg_op = 'INSERT' then
    new.store_id := v_store_id;
    return new;
  end if;

  if new.product_id <> old.product_id
     or new.store_id <> old.store_id
     or new.store_id <> v_store_id
     or new.created_at <> old.created_at then
    raise exception 'inventory_identity_immutable' using errcode = '23514';
  end if;

  return new;
end;
$$;

comment on function private.validate_market_inventory() is
  'Derives inventory store from the owning product on insert and keeps inventory identity immutable.';

create function private.validate_market_cart_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cart_status text;
  v_cart_store_id uuid;
  v_product_store_id uuid;
  v_product_status text;
  v_product_price numeric(20, 4);
  v_product_currency text;
begin
  select c.status, c.store_id into v_cart_status, v_cart_store_id
    from market.carts c
   where c.id = new.cart_id;
  if not found then
    raise exception 'cart_not_found' using errcode = '23503';
  end if;
  if v_cart_status <> 'ACTIVE' then
    raise exception 'cart_not_active' using errcode = '23514';
  end if;

  select p.store_id, p.status, p.price_amount, p.currency
    into v_product_store_id, v_product_status, v_product_price, v_product_currency
    from market.products p
   where p.id = new.product_id;
  if not found then
    raise exception 'product_not_found' using errcode = '23503';
  end if;
  if v_product_status <> 'PUBLISHED' then
    raise exception 'product_not_published' using errcode = '23514';
  end if;

  if tg_op = 'INSERT' then
    new.store_id := v_product_store_id;
  elsif new.cart_id <> old.cart_id
     or new.product_id <> old.product_id
     or new.store_id <> old.store_id
     or new.store_id <> v_product_store_id
     or new.created_at <> old.created_at then
    raise exception 'cart_item_identity_immutable' using errcode = '23514';
  end if;

  if v_cart_store_id is null then
    update market.carts
       set store_id = new.store_id
     where id = new.cart_id and store_id is null;
  elsif v_cart_store_id <> new.store_id then
    raise exception 'cart_store_mismatch' using errcode = '23514';
  end if;

  -- Server authority: store, prices and currency always come from the product.
  new.unit_price_amount := v_product_price;
  new.currency := v_product_currency;

  return new;
end;
$$;

comment on function private.validate_market_cart_item() is
  'Enforces one-store active carts with published products and derives cart item store/price/currency from the product; never trusts client store or price input.';

create function private.validate_market_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store_owner uuid;
  v_cart_buyer uuid;
  v_cart_store uuid;
begin
  select s.owner_account_id into v_store_owner
    from market.stores s
   where s.id = new.store_id;
  if not found then
    raise exception 'store_not_found' using errcode = '23503';
  end if;

  if tg_op = 'INSERT' then
    new.seller_account_id := v_store_owner;
  end if;

  if v_store_owner <> new.seller_account_id then
    raise exception 'order_seller_store_mismatch' using errcode = '23514';
  end if;

  if new.cart_id is not null then
    select c.buyer_account_id, c.store_id into v_cart_buyer, v_cart_store
      from market.carts c
     where c.id = new.cart_id;
    if not found then
      raise exception 'cart_not_found' using errcode = '23503';
    end if;
    if v_cart_buyer <> new.buyer_account_id or v_cart_store is distinct from new.store_id then
      raise exception 'order_cart_mismatch' using errcode = '23514';
    end if;
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'PENDING_PAYMENT' then
      raise exception 'order_initial_status_invalid' using errcode = '23514';
    end if;
    new.placed_at := coalesce(new.placed_at, now());
    new.paid_at := null;
    new.accepted_at := null;
    new.dispatched_at := null;
    new.delivered_at := null;
    new.completed_at := null;
    new.cancelled_at := null;
    return new;
  end if;

  if new.buyer_account_id <> old.buyer_account_id
     or new.seller_account_id <> old.seller_account_id
     or new.store_id <> old.store_id
     or new.cart_id is distinct from old.cart_id
     or new.item_subtotal <> old.item_subtotal
     or new.delivery_fee <> old.delivery_fee
     or new.buyer_payment <> old.buyer_payment
     or new.currency <> old.currency
     or new.delivery_address <> old.delivery_address
     or new.placed_at <> old.placed_at
     or new.created_at <> old.created_at then
    raise exception 'order_terms_immutable' using errcode = '23514';
  end if;

  if new.status = 'PAID' and new.paid_at is null then
    new.paid_at := now();
  elsif new.status = 'ACCEPTED' and new.accepted_at is null then
    new.accepted_at := now();
  elsif new.status = 'DISPATCHED' and new.dispatched_at is null then
    new.dispatched_at := now();
  elsif new.status = 'DELIVERED' and new.delivered_at is null then
    new.delivered_at := now();
  elsif new.status = 'COMPLETED' and new.completed_at is null then
    new.completed_at := now();
  elsif new.status = 'CANCELLED' and new.cancelled_at is null then
    new.cancelled_at := now();
  end if;

  return new;
end;
$$;

comment on function private.validate_market_order() is
  'Derives the order seller from the store, validates cart consistency, immutable terms, initial PENDING_PAYMENT state and server timestamps.';

create function private.validate_market_order_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_store uuid;
  v_order_status text;
  v_product_store uuid;
  v_product_title text;
  v_product_sku text;
  v_product_price numeric(20, 4);
  v_product_currency text;
  v_product_status text;
begin
  select o.store_id, o.status into v_order_store, v_order_status
    from market.orders o
   where o.id = new.order_id;
  if not found then
    raise exception 'order_not_found' using errcode = '23503';
  end if;
  if tg_op = 'INSERT' and v_order_status <> 'PENDING_PAYMENT' then
    raise exception 'order_items_locked' using errcode = '23514';
  end if;

  select p.store_id, p.title, p.sku, p.price_amount, p.currency, p.status
    into v_product_store, v_product_title, v_product_sku, v_product_price, v_product_currency, v_product_status
    from market.products p
   where p.id = new.product_id;
  if not found then
    raise exception 'product_not_found' using errcode = '23503';
  end if;
  if v_product_status <> 'PUBLISHED' then
    raise exception 'product_not_published' using errcode = '23514';
  end if;
  if v_product_store <> v_order_store then
    raise exception 'order_item_store_mismatch' using errcode = '23514';
  end if;

  -- Server authority: the order line is a snapshot derived from the product.
  new.store_id := v_product_store;
  new.product_title := v_product_title;
  new.sku := v_product_sku;
  new.unit_price_amount := v_product_price;
  new.currency := v_product_currency;
  new.line_subtotal := v_product_price * new.quantity;

  return new;
end;
$$;

comment on function private.validate_market_order_item() is
  'Builds an immutable order line snapshot from the published product and order store; clients supply only product_id and quantity.';

create function private.market_assert_order_items_total()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id uuid;
  v_expected numeric(20, 4);
  v_count integer;
  v_sum numeric(20, 4);
begin
  if tg_table_name = 'orders' then
    v_order_id := new.id;
  elsif tg_op = 'DELETE' then
    v_order_id := old.order_id;
  else
    v_order_id := new.order_id;
  end if;

  select o.item_subtotal into v_expected
    from market.orders o
   where o.id = v_order_id;
  if not found then
    return null;
  end if;

  select count(*)::integer, coalesce(sum(oi.line_subtotal), 0)::numeric(20, 4)
    into v_count, v_sum
    from market.order_items oi
   where oi.order_id = v_order_id;

  if v_count = 0 then
    raise exception 'order_items_required' using errcode = '23514';
  end if;
  if v_sum <> v_expected then
    raise exception 'order_items_total_mismatch' using errcode = '23514';
  end if;

  return null;
end;
$$;

comment on function private.market_assert_order_items_total() is
  'Deferred constraint: every order has at least one item and order item subtotals sum exactly to orders.item_subtotal.';

create function private.validate_market_fulfilment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_store uuid;
begin
  select o.store_id into v_order_store
    from market.orders o
   where o.id = new.order_id;
  if not found then
    raise exception 'order_not_found' using errcode = '23503';
  end if;

  if tg_op = 'INSERT' then
    new.store_id := v_order_store;
    if new.status <> 'PENDING' then
      raise exception 'fulfilment_initial_status_invalid' using errcode = '23514';
    end if;
    new.accepted_at := null;
    new.ready_for_dispatch_at := null;
    new.dispatched_at := null;
    new.delivered_at := null;
    new.cancelled_at := null;
    return new;
  end if;

  if new.order_id <> old.order_id
     or new.store_id <> old.store_id
     or new.store_id <> v_order_store
     or new.created_at <> old.created_at then
    raise exception 'fulfilment_identity_immutable' using errcode = '23514';
  end if;

  if new.status = 'ACCEPTED' and new.accepted_at is null then
    new.accepted_at := now();
  elsif new.status = 'READY_FOR_DISPATCH' and new.ready_for_dispatch_at is null then
    new.ready_for_dispatch_at := now();
  elsif new.status = 'DISPATCHED' and new.dispatched_at is null then
    new.dispatched_at := now();
  elsif new.status = 'DELIVERED' and new.delivered_at is null then
    new.delivered_at := now();
  elsif new.status = 'CANCELLED' and new.cancelled_at is null then
    new.cancelled_at := now();
  end if;

  return new;
end;
$$;

comment on function private.validate_market_fulfilment() is
  'Derives fulfilment store from the order on insert, starts PENDING and stamps lifecycle timestamps.';

create function private.validate_market_invoice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
begin
  select o.store_id, o.seller_account_id, o.currency, o.item_subtotal, o.delivery_fee, o.buyer_payment
    into v_order
    from market.orders o
   where o.id = new.order_id;
  if not found then
    raise exception 'order_not_found' using errcode = '23503';
  end if;

  if new.store_id <> v_order.store_id
     or new.seller_account_id <> v_order.seller_account_id
     or new.currency <> v_order.currency
     or new.item_subtotal <> v_order.item_subtotal
     or new.delivery_fee <> v_order.delivery_fee
     or new.buyer_payment <> v_order.buyer_payment then
    raise exception 'invoice_order_mismatch' using errcode = '23514';
  end if;

  return new;
end;
$$;

comment on function private.validate_market_invoice() is
  'Requires the invoice seller, store, currency and totals to match the order exactly.';

create function private.validate_market_order_rating()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
  v_expected_target uuid;
  v_is_party boolean;
begin
  select o.buyer_account_id, o.seller_account_id, o.rider_account_id, o.status
    into v_order
    from market.orders o
   where o.id = new.order_id;
  if not found then
    raise exception 'order_not_found' using errcode = '23503';
  end if;

  if v_order.status <> 'COMPLETED' then
    raise exception 'order_not_completed' using errcode = '23514';
  end if;

  v_is_party := new.rater_account_id in (
    v_order.buyer_account_id,
    v_order.seller_account_id,
    coalesce(v_order.rider_account_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );
  if not v_is_party then
    raise exception 'rating_rater_not_party' using errcode = '23514';
  end if;

  v_expected_target := case new.target_role
    when 'buyer' then v_order.buyer_account_id
    when 'seller' then v_order.seller_account_id
    when 'rider' then v_order.rider_account_id
    else null
  end;
  if v_expected_target is null or new.target_account_id <> v_expected_target then
    raise exception 'rating_target_role_mismatch' using errcode = '23514';
  end if;

  if tg_op = 'INSERT' then
    new.status := 'SUBMITTED';
  elsif new.order_id <> old.order_id
     or new.rater_account_id <> old.rater_account_id
     or new.target_account_id <> old.target_account_id
     or new.target_role <> old.target_role
     or new.rating <> old.rating
     or new.comment is distinct from old.comment
     or new.created_at <> old.created_at then
    raise exception 'rating_content_immutable' using errcode = '23514';
  end if;

  return new;
end;
$$;

comment on function private.validate_market_order_rating() is
  'Allows ratings only on completed orders from a participant to the participant holding the target role; keeps content immutable.';

-- --- Triggers ---------------------------------------------------------------

create trigger stores_touch_updated_at
before update on market.stores
for each row execute function platform.touch_updated_at();
create trigger products_touch_updated_at
before update on market.products
for each row execute function platform.touch_updated_at();
create trigger inventory_touch_updated_at
before update on market.inventory
for each row execute function platform.touch_updated_at();
create trigger carts_touch_updated_at
before update on market.carts
for each row execute function platform.touch_updated_at();
create trigger cart_items_touch_updated_at
before update on market.cart_items
for each row execute function platform.touch_updated_at();
create trigger orders_touch_updated_at
before update on market.orders
for each row execute function platform.touch_updated_at();
create trigger fulfilments_touch_updated_at
before update on market.fulfilments
for each row execute function platform.touch_updated_at();

create trigger stores_validate
before insert or update on market.stores
for each row execute function private.validate_market_store();
create trigger products_validate
before insert or update on market.products
for each row execute function private.validate_market_product();
create trigger product_media_validate
before insert or update on market.product_media
for each row execute function private.validate_market_product_media();
create trigger inventory_validate
before insert or update on market.inventory
for each row execute function private.validate_market_inventory();
create trigger cart_items_validate
before insert or update on market.cart_items
for each row execute function private.validate_market_cart_item();
create trigger orders_validate
before insert or update on market.orders
for each row execute function private.validate_market_order();
create trigger orders_status_transition
before update of status on market.orders
for each row execute function private.enforce_market_order_transition();
create trigger order_items_validate
before insert on market.order_items
for each row execute function private.validate_market_order_item();
create trigger fulfilments_validate
before insert or update on market.fulfilments
for each row execute function private.validate_market_fulfilment();
create trigger fulfilments_status_transition
before update of status on market.fulfilments
for each row execute function private.enforce_market_fulfilment_transition();
create trigger invoices_validate
before insert on market.invoices
for each row execute function private.validate_market_invoice();
create trigger order_ratings_validate
before insert or update on market.order_ratings
for each row execute function private.validate_market_order_rating();

create constraint trigger orders_items_total_check
after insert or update on market.orders
deferrable initially deferred
for each row execute function private.market_assert_order_items_total();
create constraint trigger order_items_total_check
after insert or update or delete on market.order_items
deferrable initially deferred
for each row execute function private.market_assert_order_items_total();

create trigger order_items_append_only
before update or delete on market.order_items
for each row execute function private.reject_market_append_only();
create trigger order_events_append_only
before update or delete on market.order_events
for each row execute function private.reject_market_append_only();
create trigger invoices_append_only
before update or delete on market.invoices
for each row execute function private.reject_market_append_only();
create trigger order_ratings_retain
before delete on market.order_ratings
for each row execute function private.reject_market_retained();
create trigger stores_retain
before delete on market.stores
for each row execute function private.reject_market_retained();
create trigger products_retain
before delete on market.products
for each row execute function private.reject_market_retained();
create trigger product_media_retain
before delete on market.product_media
for each row execute function private.reject_market_retained();
create trigger inventory_retain
before delete on market.inventory
for each row execute function private.reject_market_retained();
create trigger carts_retain
before delete on market.carts
for each row execute function private.reject_market_retained();
create trigger orders_retain
before delete on market.orders
for each row execute function private.reject_market_retained();
create trigger fulfilments_retain
before delete on market.fulfilments
for each row execute function private.reject_market_retained();

-- --- Row-level security -----------------------------------------------------

alter table market.stores enable row level security;
alter table market.stores force row level security;
alter table market.products enable row level security;
alter table market.products force row level security;
alter table market.product_media enable row level security;
alter table market.product_media force row level security;
alter table market.inventory enable row level security;
alter table market.inventory force row level security;
alter table market.carts enable row level security;
alter table market.carts force row level security;
alter table market.cart_items enable row level security;
alter table market.cart_items force row level security;
alter table market.orders enable row level security;
alter table market.orders force row level security;
alter table market.order_items enable row level security;
alter table market.order_items force row level security;
alter table market.fulfilments enable row level security;
alter table market.fulfilments force row level security;
alter table market.order_events enable row level security;
alter table market.order_events force row level security;
alter table market.invoices enable row level security;
alter table market.invoices force row level security;
alter table market.order_ratings enable row level security;
alter table market.order_ratings force row level security;

revoke all on market.stores from public;
revoke all on market.products from public;
revoke all on market.product_media from public;
revoke all on market.inventory from public;
revoke all on market.carts from public;
revoke all on market.cart_items from public;
revoke all on market.orders from public;
revoke all on market.order_items from public;
revoke all on market.fulfilments from public;
revoke all on market.order_events from public;
revoke all on market.invoices from public;
revoke all on market.order_ratings from public;

create policy stores_select on market.stores
  for select using (
    platform.current_account_id() is not null
    and (owner_account_id = platform.current_account_id() or status = 'ACTIVE')
  );
create policy stores_insert on market.stores
  for insert with check (owner_account_id = platform.current_account_id());
create policy stores_update on market.stores
  for update
  using (owner_account_id = platform.current_account_id())
  with check (owner_account_id = platform.current_account_id());

create policy products_select on market.products
  for select using (
    platform.current_account_id() is not null
    and (seller_account_id = platform.current_account_id() or status = 'PUBLISHED')
  );
create policy products_insert on market.products
  for insert with check (
    seller_account_id = platform.current_account_id()
    and exists (
      select 1 from market.stores s
       where s.id = store_id
         and s.owner_account_id = platform.current_account_id()
    )
  );
create policy products_update on market.products
  for update
  using (seller_account_id = platform.current_account_id())
  with check (seller_account_id = platform.current_account_id());

create policy product_media_select on market.product_media
  for select using (
    platform.current_account_id() is not null
    and exists (
      select 1 from market.products p
       where p.id = product_id
         and (p.seller_account_id = platform.current_account_id() or p.status = 'PUBLISHED')
    )
  );
create policy product_media_insert on market.product_media
  for insert with check (
    exists (
      select 1 from market.products p
       where p.id = product_id
         and p.seller_account_id = platform.current_account_id()
         and p.store_id = store_id
    )
  );
create policy product_media_update on market.product_media
  for update
  using (
    exists (
      select 1 from market.products p
       where p.id = product_id
         and p.seller_account_id = platform.current_account_id()
    )
  )
  with check (
    exists (
      select 1 from market.products p
       where p.id = product_id
         and p.seller_account_id = platform.current_account_id()
    )
  );

create policy inventory_select on market.inventory
  for select using (
    platform.current_account_id() is not null
    and exists (
      select 1 from market.products p
       where p.id = product_id
         and (p.seller_account_id = platform.current_account_id() or p.status = 'PUBLISHED')
    )
  );
create policy inventory_insert on market.inventory
  for insert with check (
    exists (
      select 1 from market.products p
       where p.id = product_id
         and p.seller_account_id = platform.current_account_id()
    )
  );
create policy inventory_update on market.inventory
  for update
  using (
    exists (
      select 1 from market.products p
       where p.id = product_id
         and p.seller_account_id = platform.current_account_id()
    )
  )
  with check (
    exists (
      select 1 from market.products p
       where p.id = product_id
         and p.seller_account_id = platform.current_account_id()
    )
  );

create policy carts_select on market.carts
  for select using (buyer_account_id = platform.current_account_id());
create policy carts_insert on market.carts
  for insert with check (buyer_account_id = platform.current_account_id());
create policy carts_update on market.carts
  for update
  using (buyer_account_id = platform.current_account_id())
  with check (buyer_account_id = platform.current_account_id());

create policy cart_items_select on market.cart_items
  for select using (
    exists (
      select 1 from market.carts c
       where c.id = cart_id
         and c.buyer_account_id = platform.current_account_id()
    )
  );
create policy cart_items_insert on market.cart_items
  for insert with check (
    exists (
      select 1 from market.carts c
       where c.id = cart_id
         and c.buyer_account_id = platform.current_account_id()
    )
  );
create policy cart_items_update on market.cart_items
  for update
  using (
    exists (
      select 1 from market.carts c
       where c.id = cart_id
         and c.buyer_account_id = platform.current_account_id()
    )
  )
  with check (
    exists (
      select 1 from market.carts c
       where c.id = cart_id
         and c.buyer_account_id = platform.current_account_id()
    )
  );
create policy cart_items_delete on market.cart_items
  for delete using (
    exists (
      select 1 from market.carts c
       where c.id = cart_id
         and c.buyer_account_id = platform.current_account_id()
    )
  );

create policy orders_select on market.orders
  for select using (
    buyer_account_id = platform.current_account_id()
    or seller_account_id = platform.current_account_id()
    or rider_account_id = platform.current_account_id()
  );
create policy orders_insert on market.orders
  for insert with check (
    buyer_account_id = platform.current_account_id()
    and buyer_account_id <> seller_account_id
    and exists (
      select 1 from market.stores s
       where s.id = store_id
         and s.owner_account_id = seller_account_id
    )
  );
create policy orders_update on market.orders
  for update
  using (
    buyer_account_id = platform.current_account_id()
    or seller_account_id = platform.current_account_id()
    or rider_account_id = platform.current_account_id()
  )
  with check (
    buyer_account_id = platform.current_account_id()
    or seller_account_id = platform.current_account_id()
    or rider_account_id = platform.current_account_id()
  );

create policy order_items_select on market.order_items
  for select using (
    exists (
      select 1 from market.orders o
       where o.id = order_id
         and (
           o.buyer_account_id = platform.current_account_id()
           or o.seller_account_id = platform.current_account_id()
           or o.rider_account_id = platform.current_account_id()
         )
    )
  );
create policy order_items_insert on market.order_items
  for insert with check (
    exists (
      select 1 from market.orders o
       where o.id = order_id
         and o.buyer_account_id = platform.current_account_id()
         and o.status = 'PENDING_PAYMENT'
    )
  );

create policy fulfilments_select on market.fulfilments
  for select using (
    exists (
      select 1 from market.orders o
       where o.id = order_id
         and (
           o.buyer_account_id = platform.current_account_id()
           or o.seller_account_id = platform.current_account_id()
           or o.rider_account_id = platform.current_account_id()
         )
    )
  );
create policy fulfilments_insert on market.fulfilments
  for insert with check (
    exists (
      select 1 from market.orders o
       where o.id = order_id
         and o.seller_account_id = platform.current_account_id()
    )
  );
create policy fulfilments_update on market.fulfilments
  for update
  using (
    exists (
      select 1 from market.orders o
       where o.id = order_id
         and o.seller_account_id = platform.current_account_id()
    )
  )
  with check (
    exists (
      select 1 from market.orders o
       where o.id = order_id
         and o.seller_account_id = platform.current_account_id()
    )
  );

create policy order_events_select on market.order_events
  for select using (
    exists (
      select 1 from market.orders o
       where o.id = order_id
         and (
           o.buyer_account_id = platform.current_account_id()
           or o.seller_account_id = platform.current_account_id()
           or o.rider_account_id = platform.current_account_id()
         )
    )
  );
create policy order_events_insert on market.order_events
  for insert with check (
    exists (
      select 1 from market.orders o
       where o.id = order_id
         and (
           o.buyer_account_id = platform.current_account_id()
           or o.seller_account_id = platform.current_account_id()
           or o.rider_account_id = platform.current_account_id()
         )
    )
  );

create policy invoices_select on market.invoices
  for select using (
    exists (
      select 1 from market.orders o
       where o.id = order_id
         and (
           o.buyer_account_id = platform.current_account_id()
           or o.seller_account_id = platform.current_account_id()
           or o.rider_account_id = platform.current_account_id()
         )
    )
  );
create policy invoices_insert on market.invoices
  for insert with check (
    seller_account_id = platform.current_account_id()
    and exists (
      select 1 from market.orders o
       where o.id = order_id
         and o.seller_account_id = platform.current_account_id()
    )
  );

create policy order_ratings_select on market.order_ratings
  for select using (
    rater_account_id = platform.current_account_id()
    or target_account_id = platform.current_account_id()
  );
create policy order_ratings_insert on market.order_ratings
  for insert with check (rater_account_id = platform.current_account_id());

-- --- Grants -----------------------------------------------------------------

grant usage on schema market to hivorr_api, hivorr_readonly;

grant select, insert (owner_account_id, business_id, name, description, category_id)
  on market.stores to hivorr_api;
grant update (name, description, category_id, status) on market.stores to hivorr_api;
grant select on market.stores to hivorr_readonly;

grant select on market.products to hivorr_api;
grant insert (
  store_id,
  title,
  description,
  category_id,
  subcategory_id,
  product_type_id,
  attributes,
  price_amount,
  currency,
  weight_kg,
  sku
) on market.products to hivorr_api;
grant update (
  title,
  description,
  category_id,
  subcategory_id,
  product_type_id,
  attributes,
  price_amount,
  currency,
  weight_kg,
  sku,
  status
) on market.products to hivorr_api;
grant select on market.products to hivorr_readonly;

grant select on market.product_media to hivorr_api;
grant insert (product_id, media_key, content_type, size_bytes, position)
  on market.product_media to hivorr_api;
grant update (position) on market.product_media to hivorr_api;
grant select on market.product_media to hivorr_readonly;

grant select on market.inventory to hivorr_api;
grant insert (product_id, available_quantity) on market.inventory to hivorr_api;
grant update (available_quantity, reserved_quantity) on market.inventory to hivorr_api;
grant select on market.inventory to hivorr_readonly;

grant select on market.carts to hivorr_api;
grant insert (buyer_account_id) on market.carts to hivorr_api;
grant update (store_id, status) on market.carts to hivorr_api;

grant select on market.cart_items to hivorr_api;
grant insert (cart_id, product_id, quantity) on market.cart_items to hivorr_api;
grant update (quantity) on market.cart_items to hivorr_api;
grant delete on market.cart_items to hivorr_api;

grant select on market.orders to hivorr_api;
grant insert (
  buyer_account_id,
  store_id,
  rider_account_id,
  cart_id,
  item_subtotal,
  delivery_fee,
  buyer_payment,
  currency,
  delivery_address,
  invoice_reference
) on market.orders to hivorr_api;
grant update (rider_account_id, status, invoice_reference) on market.orders to hivorr_api;

grant select on market.order_items to hivorr_api;
grant insert (order_id, product_id, quantity) on market.order_items to hivorr_api;

grant select on market.fulfilments to hivorr_api;
grant insert (order_id) on market.fulfilments to hivorr_api;
grant update (status) on market.fulfilments to hivorr_api;

grant select on market.order_events to hivorr_api;
grant insert (order_id, status, summary, actor_account_id) on market.order_events to hivorr_api;

grant select on market.invoices to hivorr_api;
grant insert (
  order_id,
  store_id,
  seller_account_id,
  reference,
  currency,
  item_subtotal,
  delivery_fee,
  buyer_payment
) on market.invoices to hivorr_api;

grant select on market.order_ratings to hivorr_api;
grant insert (
  order_id,
  rater_account_id,
  target_account_id,
  target_role,
  rating,
  comment
) on market.order_ratings to hivorr_api;
