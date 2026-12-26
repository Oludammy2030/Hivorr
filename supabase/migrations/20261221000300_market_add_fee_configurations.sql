-- Effective-dated Local Market fee configuration (EP-04-012 read path; admin
-- write surface is owned by EP-04-031; D-04-05, D-04-08, G0-02).
--
-- Two server-owned configuration families are read at checkout/order placement:
-- delivery/errand charge parameters and the seller commission schedule. No row
-- is seeded by this migration; missing, ambiguous or malformed configuration
-- fails closed through the `ep04-v1` pricing engine. Exact production values
-- and effective dates remain operator configuration (G0-02).
--
-- Additive migration: creates two reference tables with forced RLS and
-- read-only API/read-only-role policies. The API role has no write grant here;
-- configuration administration arrives with EP-04-031.

set local lock_timeout = '5s';

-- --- Delivery fee configuration ---------------------------------------------

create table market.delivery_fee_configurations (
  id uuid primary key default platform.uuidv7(),
  currency text not null check (currency = 'NGN'),
  base_fee numeric(20, 4) not null check (base_fee >= 0),
  included_km numeric(10, 3) not null check (included_km >= 0 and included_km < 100000),
  per_km_fee numeric(20, 4) not null check (per_km_fee >= 0),
  included_kg numeric(10, 3) not null check (included_kg >= 0 and included_kg < 100000),
  per_kg_fee numeric(20, 4) not null check (per_kg_fee >= 0),
  rider_share_bps integer not null check (rider_share_bps between 0 and 10000),
  effective_from timestamptz not null,
  effective_to timestamptz,
  created_by uuid references identity.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (currency, effective_from),
  check (effective_to is null or effective_to > effective_from)
);

comment on table market.delivery_fee_configurations is
  'Effective-dated NGN delivery/errand fee configuration (D-04-05). No value is hard-coded or seeded; a missing, ambiguous or malformed applicable row denies checkout/order placement.';
comment on column market.delivery_fee_configurations.base_fee is
  'Base delivery/errand fee in NGN numeric(20,4); configuration only.';
comment on column market.delivery_fee_configurations.included_km is
  'Included distance in kilometres (three decimal places); excess rounds up to whole kilometres.';
comment on column market.delivery_fee_configurations.included_kg is
  'Included weight in kilograms (three decimal places); excess rounds up to whole kilograms.';
comment on column market.delivery_fee_configurations.rider_share_bps is
  'Rider share of the delivery fee in basis points (0-10000); platform delivery margin is the remainder.';

-- --- Seller commission configuration ----------------------------------------

create table market.seller_commission_configurations (
  id uuid primary key default platform.uuidv7(),
  seller_commission_bps integer not null check (seller_commission_bps between 0 and 10000),
  currency text not null check (currency = 'NGN'),
  effective_from timestamptz not null,
  effective_to timestamptz,
  created_by uuid references identity.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (currency, effective_from),
  check (effective_to is null or effective_to > effective_from)
);

comment on table market.seller_commission_configurations is
  'Effective-dated NGN seller commission schedule (D-04-05). No rate is hard-coded or seeded; a missing, ambiguous or malformed applicable row denies checkout/order placement.';
comment on column market.seller_commission_configurations.seller_commission_bps is
  'Seller commission in basis points (0-10000); applied half-up per component in integer minor units.';

-- --- Forced RLS and narrow read-only exposure -------------------------------

alter table market.delivery_fee_configurations enable row level security;
alter table market.delivery_fee_configurations force row level security;
alter table market.seller_commission_configurations enable row level security;
alter table market.seller_commission_configurations force row level security;

revoke all on market.delivery_fee_configurations from public;
revoke all on market.seller_commission_configurations from public;

create policy delivery_fee_configurations_select on market.delivery_fee_configurations
  for select using (platform.current_account_id() is not null);
create policy seller_commission_configurations_select on market.seller_commission_configurations
  for select using (platform.current_account_id() is not null);

grant select on market.delivery_fee_configurations to hivorr_api, hivorr_readonly;
grant select on market.seller_commission_configurations to hivorr_api, hivorr_readonly;
