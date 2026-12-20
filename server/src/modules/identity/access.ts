import type {
  ActivityId,
  EnvironmentId,
  GrantId,
  KycTier,
  PortalId,
  VerificationLane,
  VerificationState,
} from "@hivorr/shared"
import type { PoolClient } from "pg"

import type { AccessContext } from "../../domain/capabilities"
import { listActiveActivities, listVerificationLaneStates } from "../profile"
import { grantIsActive } from "./domain/identity"

interface GrantRow {
  scope: string
  environment: string
  expires_at: string | null
  revoked_at: string | null
}

interface ActivityRow {
  id: string
  state: string
}

export interface AccessContextInputs {
  readonly audience: PortalId
  readonly environment: EnvironmentId
  readonly activities: readonly ActivityRow[]
  readonly grants: readonly GrantRow[]
  readonly kycTier: KycTier
  readonly verification?: Partial<Record<VerificationLane, VerificationState>>
  readonly member?: boolean
  readonly businessApproved?: boolean
}

/**
 * Pure mapping from the authoritative rows to the capability inputs. The same
 * function is used by the session view and by the guarded audit probe.
 */
export function buildAccessContext(inputs: AccessContextInputs): AccessContext {
  return {
    authenticated: true,
    audience: inputs.audience,
    environment: inputs.environment,
    grants: inputs.grants
      .filter(
        (grant) =>
          grant.environment === inputs.environment &&
          grantIsActive({
            expiresAt: grant.expires_at,
            revokedAt: grant.revoked_at,
          }),
      )
      .map((grant) => grant.scope as GrantId),
    // Only an ACTIVE activation grants capabilities. RESTRICTED and SUSPENDED
    // rows stay visible in the session so the switcher can explain the state,
    // but they are not active authority.
    activities: inputs.activities
      .filter((activity) => activity.state === "ACTIVE")
      .map((activity) => activity.id as ActivityId),
    kycTier: inputs.kycTier,
    member: inputs.member === true,
    businessApproved: inputs.businessApproved === true,
    ...(inputs.verification ? { verification: inputs.verification } : {}),
  }
}

export interface LoadAccessContextInput {
  readonly accountId: string
  readonly userId: string
  readonly audience: PortalId
  readonly environment: EnvironmentId
}

/**
 * Reads the identity grants and profile activities inside the caller's
 * transaction. Used where the capability check and the protected operation must
 * share one snapshot.
 */
export async function loadAccessContext(
  client: PoolClient,
  input: LoadAccessContextInput,
): Promise<AccessContext> {
  const grants = await client.query<GrantRow>(
    `select scope, environment, expires_at, revoked_at
     from identity.grants where user_id = $1`,
    [input.userId],
  )
  const activities = await listActiveActivities(client, input.accountId)
  const verification = await listVerificationLaneStates(client, input.accountId)
  const membership = await client.query<{ present: boolean }>(
    `select exists (
       select 1 from identity.memberships
        where user_id = $1 and account_id = $2
     ) as present`,
    [input.userId, input.accountId],
  )
  const account = await client.query<{ kyc_tier: KycTier }>(
    "select kyc_tier from identity.accounts where id = $1",
    [input.accountId],
  )
  return buildAccessContext({
    audience: input.audience,
    environment: input.environment,
    activities,
    grants: grants.rows,
    kycTier: account.rows[0]?.kyc_tier ?? "tier_0",
    verification,
    member: membership.rows[0]?.present === true,
    businessApproved: verification.business === "APPROVED",
  })
}
