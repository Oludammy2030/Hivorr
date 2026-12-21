-- Public completed-client-engagement count for job discovery (EP-03-013).
--
-- `completedEngagements` is an approved ordering input for the pure ranking
-- engine (`EP-03-RANKING-SPECIFICATION.md` §2.3). For a job candidate
-- the server-owned count is the job owner's completed engagements as a client.
-- `services.engagements` is readable only by its two parties, so this narrow
-- security-definer read-model function returns the aggregate integer only,
-- never engagement rows, terms or amounts. The owner select policy on
-- `services.engagements` was added by migration 20261220000400.

set local lock_timeout = '5s';

create function services.public_completed_client_engagement_count(
  p_client_account_id uuid
)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
    from services.engagements e
   where e.client_account_id = p_client_account_id
     and e.status = 'COMPLETED'
$$;

comment on function services.public_completed_client_engagement_count(uuid) is
  'Discovery eligibility input: count of COMPLETED engagements where the account is the client; returns an integer only, never engagement details.';

revoke all on function services.public_completed_client_engagement_count(uuid) from public;
grant execute on function services.public_completed_client_engagement_count(uuid)
  to hivorr_api, hivorr_readonly;
