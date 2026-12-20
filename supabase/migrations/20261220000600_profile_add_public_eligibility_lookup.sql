-- Public profile eligibility lookup for deterministic discovery (EP-03-013).
--
-- Discovery must exclude candidates whose owning account lacks the expected
-- active activity or, for service listings, lacks approved identity/trade
-- lanes. `profile.activity_activations` and `profile.verification_cases` are
-- scoped to the owning account by FORCE ROW LEVEL SECURITY. This narrow
-- security-definer read-model function returns boolean eligibility flags for
-- the supplied candidate accounts only; it never exposes evidence, reasons,
-- submission content or profile fields.
--
-- It lives in the owning profile module schema (not an exposed Data API
-- schema), pins an empty search_path, revokes PUBLIC execute and grants execute
-- only to the application roles that read discovery data.

set local lock_timeout = '5s';

create policy activity_activations_definer_select on profile.activity_activations
  for select to hivorr_migrator, postgres using (true);

create policy verification_cases_definer_select on profile.verification_cases
  for select to hivorr_migrator, postgres using (true);

create function profile.public_account_service_eligibility(
  p_account_ids uuid[]
)
returns table (
  account_id uuid,
  offer_active boolean,
  hire_active boolean,
  identity_approved boolean,
  trade_approved boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.account_id,
         exists (
           select 1
             from profile.activity_activations aa
            where aa.account_id = a.account_id
              and aa.activity_id = 'services.offer'
              and aa.state = 'ACTIVE'
         ) as offer_active,
         exists (
           select 1
             from profile.activity_activations ah
            where ah.account_id = a.account_id
              and ah.activity_id = 'services.hire'
              and ah.state = 'ACTIVE'
         ) as hire_active,
         exists (
           select 1
             from profile.verification_cases vi
            where vi.account_id = a.account_id
              and vi.lane = 'identity'
              and vi.state = 'APPROVED'
         ) as identity_approved,
         exists (
           select 1
             from profile.verification_cases vt
            where vt.account_id = a.account_id
              and vt.lane = 'trade'
              and vt.state = 'APPROVED'
         ) as trade_approved
    from unnest(p_account_ids) as a(account_id)
$$;

comment on function profile.public_account_service_eligibility(uuid[]) is
  'Discovery eligibility inputs: active services.offer/services.hire activity flags and approved identity/trade lane flags for supplied candidate accounts; boolean flags only.';

revoke all on function profile.public_account_service_eligibility(uuid[]) from public;
grant execute on function profile.public_account_service_eligibility(uuid[])
  to hivorr_api, hivorr_readonly;
