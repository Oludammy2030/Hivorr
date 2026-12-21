-- Public ranking input for service discovery (EP-03-011, used by EP-03-013).
--
-- A professional's completed-engagement count is an approved ordering input
-- (`EP-03-RANKING-SPECIFICATION.md` §2.3), but `services.engagements` is
-- readable only by the two parties to each engagement. This narrow
-- security-definer read-model function returns the aggregate count only, never
-- engagement rows, parties, terms or amounts. It lives in the owning module
-- schema (not an exposed Data API schema), pins an empty search_path, revokes
-- PUBLIC execute and grants execute only to the application roles that read
-- discovery data. The function owner is granted a select policy so FORCE RLS
-- does not turn the aggregate into zero.

set local lock_timeout = '5s';

create policy engagements_definer_select on services.engagements
  for select to hivorr_migrator, postgres using (true);

create function services.public_completed_engagement_count(
  p_professional_account_id uuid
)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
    from services.engagements e
   where e.professional_account_id = p_professional_account_id
     and e.status = 'COMPLETED'
$$;

comment on function services.public_completed_engagement_count(uuid) is
  'Public ranking input: count of COMPLETED engagements for one professional account. Returns an integer only, never engagement details; granted to the API role for discovery ordering.';

revoke all on function services.public_completed_engagement_count(uuid) from public;
grant execute on function services.public_completed_engagement_count(uuid)
  to hivorr_api, hivorr_readonly;
