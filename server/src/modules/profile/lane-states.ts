import type { VerificationLane, VerificationState } from "@hivorr/shared"
import type { PoolClient } from "pg"

/**
 * Public profile interface for verification lane states. Identity and the
 * services module call this instead of reading `profile.verification_cases`
 * directly; the schema stays owned by the profile module.
 */
interface LaneStateRow {
  lane: string
  state: string
}

export async function listVerificationLaneStates(
  client: PoolClient,
  accountId: string,
): Promise<Partial<Record<VerificationLane, VerificationState>>> {
  const result = await client.query<LaneStateRow>(
    `select lane, state
       from profile.verification_cases
      where account_id = $1
      order by lane`,
    [accountId],
  )
  const states: Partial<Record<VerificationLane, VerificationState>> = {}
  for (const row of result.rows) {
    states[row.lane as VerificationLane] = row.state as VerificationState
  }
  return states
}
