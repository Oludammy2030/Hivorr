-- Public profile logistics eligibility lookup for deterministic dispatch
-- (EP-04-020, D-04-02/TG-03).
--
-- Dispatch candidate evaluation needs active `logistics.provide`, approved
-- identity lane and approved logistics lane for candidate accounts that are
-- not the caller. Both profile tables are protected by FORCE ROW LEVEL
-- SECURITY scoped to the owning account, so this narrow security-definer
-- read-model returns boolean flags for the supplied candidate set only. It
-- never exposes verification evidence, reasons, submissions or profile fields.
--
-- It lives in the owning profile schema, pins an empty search_path, revokes
-- PUBLIC execute and grants execute only to the API role.

set local lock_timeout = '5s';

create function profile.public_logistics_eligibility(
  p_account_ids uuid[]
)
returns table (
  account_id uuid,
  logistics_active boolean,
  identity_approved boolean,
  logistics_approved boolean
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
              and aa.activity_id = 'logistics.provide'
              and aa.state = 'ACTIVE'
         ) as logistics_active,
         exists (
           select 1
             from profile.verification_cases vi
            where vi.account_id = a.account_id
              and vi.lane = 'identity'
              and vi.state = 'APPROVED'
         ) as identity_approved,
         exists (
           select 1
             from profile.verification_cases vl
            where vl.account_id = a.account_id
              and vl.lane = 'logistics'
              and vl.state = 'APPROVED'
         ) as logistics_approved
    from unnest(p_account_ids) as a(account_id)
   order by a.account_id
$$;

comment on function profile.public_logistics_eligibility(uuid[]) is
  'Dispatch/logistics eligibility inputs: active logistics.provide activity and approved identity/logistics lane boolean flags for supplied candidate accounts; no evidence or private fields.';

revoke all on function profile.public_logistics_eligibility(uuid[]) from public;
grant execute on function profile.public_logistics_eligibility(uuid[])
  to hivorr_api;
