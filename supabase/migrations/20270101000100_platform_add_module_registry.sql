-- Top-level module registry (FND-001; matrix §9.6, ARCHITECTURE §9.2).
--
-- Stores module descriptors for top-level environments (Hivorr Lab, Hivorr
-- Grow). Descriptors are migration-seeded and read-only for the API role;
-- availability is computed server-side per caller by the API from the
-- descriptor state and the capability engine. Unreleased modules are seeded
-- hidden and disabled: no route or UI is exposed until a separately approved
-- migration/configuration changes the descriptor.

set local lock_timeout = '5s';

create table platform.module_registry (
  id text primary key
    check (id in ('lab', 'grow')),
  kind text not null default 'module'
    check (kind = 'module'),
  display_name text not null,
  description text not null,
  icon_token text not null,
  accent_token text not null,
  route_base text not null,
  required_capability text not null
    check (
      required_capability in (
        'lab.access',
        'grow.access'
      )
    ),
  eligibility text not null
    check (eligibility in ('authenticated', 'business_verified')),
  availability_state text not null default 'hidden'
    check (availability_state in ('hidden', 'available')),
  surface text not null default 'contextual_only'
    check (surface in ('hub', 'contextual_only', 'both')),
  sort_order integer not null default 0 check (sort_order >= 0),
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint module_registry_id_policy check (
    (id = 'lab' and required_capability = 'lab.access' and eligibility = 'authenticated')
    or (id = 'grow' and required_capability = 'grow.access' and eligibility = 'business_verified')
  )
);

comment on table platform.module_registry is
  'Top-level module environments (not activities). Read-only for the API role; availability is computed per caller from descriptor state and capabilities.';

insert into platform.module_registry (
  id,
  display_name,
  description,
  icon_token,
  accent_token,
  route_base,
  required_capability,
  eligibility,
  availability_state,
  surface,
  sort_order,
  enabled
)
values
  (
    'lab',
    'Hivorr Lab',
    'Create flyers, graphics, promo videos, and business documents with AI.',
    'palette',
    'brand',
    '/lab',
    'lab.access',
    'authenticated',
    'hidden',
    'contextual_only',
    1,
    false
  ),
  (
    'grow',
    'Hivorr Grow',
    'AI-powered insights to help your business grow.',
    'trending-up',
    'success',
    '/grow',
    'grow.access',
    'business_verified',
    'hidden',
    'contextual_only',
    2,
    false
  )
on conflict (id) do nothing;

alter table platform.module_registry enable row level security;

create policy module_registry_select on platform.module_registry
  for select to hivorr_api
  using (true);

grant select on platform.module_registry to hivorr_api;
