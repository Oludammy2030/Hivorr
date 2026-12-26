import { useQuery } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import type { Assignment, DenialCopy, LaneStatus } from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"

import { logisticsAccessFrom, type LogisticsAccess, type LogisticsPayoutAccount } from "./shared"

/**
 * Account-scoped query keys are defence in depth alongside the central
 * session-change cache clear: cached rider financial, payout, profile and
 * delivery data never resolves across accounts.
 */
export function logisticsQueryKey(
  accountId: string,
  ...parts: readonly unknown[]
): readonly unknown[] {
  return ["logistics", accountId, ...parts]
}

/**
 * Active obligations are queried with explicit ACCEPTED/IN_PROGRESS status
 * filters so older rows outside an unfiltered first page cannot hide them.
 */
export async function listActiveAssignments(): Promise<readonly Assignment[]> {
  const [accepted, inProgress] = await Promise.all([
    expectResult(await apiClient.listMyAssignments({ status: "ACCEPTED", limit: "100" })),
    expectResult(await apiClient.listMyAssignments({ status: "IN_PROGRESS", limit: "100" })),
  ])
  return [...(accepted as readonly Assignment[]), ...(inProgress as readonly Assignment[])]
}

/**
 * Dispatch offers are fetched page by page (bounded) so an addressed offer
 * beyond the first server page is not silently hidden.
 */
export async function listAllOfferedAssignments(): Promise<readonly Assignment[]> {
  const collected: Assignment[] = []
  let cursor: string | undefined
  for (let page = 0; page < 10; page += 1) {
    const rows = expectResult(
      await apiClient.listMyAssignments({
        status: "OFFERED",
        limit: "100",
        ...(cursor ? { cursor } : {}),
      }),
    ) as readonly Assignment[]
    collected.push(...rows)
    if (rows.length < 100) break
    cursor = rows[rows.length - 1]?.id
    if (!cursor) break
  }
  return collected
}

/**
 * Shared Logistics provider gate data (EP-04-053).
 *
 * Verification lanes and payout accounts are read from the existing profile
 * and finance APIs; no eligibility is inferred from route or local state.
 */
export function useLogisticsAccessData(session: SessionResponse): {
  readonly lanes: readonly LaneStatus[]
  readonly payoutAccounts: readonly LogisticsPayoutAccount[]
  readonly access: LogisticsAccess
  readonly lanesLoading: boolean
  readonly payoutAccountsLoading: boolean
  readonly accessDenial?: DenialCopy
} {
  const lanesQuery = useQuery({
    queryKey: logisticsQueryKey(session.accountId, "lanes"),
    queryFn: async () => {
      const results = await Promise.all([
        expectResult(await apiClient.getVerificationLane({ lane: "identity" })),
        expectResult(await apiClient.getVerificationLane({ lane: "logistics" })),
      ])
      return results as unknown as readonly LaneStatus[]
    },
  })
  const accountsQuery = useQuery({
    queryKey: logisticsQueryKey(session.accountId, "payout-accounts"),
    queryFn: async () =>
      expectResult(
        await apiClient.listPayoutAccounts(),
      ) as unknown as readonly LogisticsPayoutAccount[],
  })
  const lanes = lanesQuery.data ?? []
  const payoutAccounts = accountsQuery.data ?? []
  const access = logisticsAccessFrom(session, lanes, payoutAccounts)
  const error = lanesQuery.error ?? accountsQuery.error
  return {
    lanes,
    payoutAccounts,
    access,
    lanesLoading: lanesQuery.isPending,
    payoutAccountsLoading: accountsQuery.isPending,
    accessDenial: error ? denialFrom(error) : undefined,
  }
}
