import { renderToStaticMarkup } from "react-dom/server"
import { StaticRouter } from "react-router"
import { describe, expect, it } from "vitest"

import type { SessionResponse } from "../packages/api-client/src/index"
import { AppProviders, createQueryClient } from "../src/app/providers"
import { SESSION_QUERY_KEY } from "../src/app/session-context"
import { WalletScreen } from "../src/features/finance/wallet-screen"

/**
 * The `tier_0` wallet.
 *
 * A tier-0 account carries no financial limits, so the API refuses withdrawals
 * and payout binding. The screen must say that *before* the form rather than
 * surfacing a refusal afterwards, and it must point at verification, which is
 * what lifts the restriction.
 */
function session(kycTier: SessionResponse["kycTier"]): SessionResponse {
  return {
    sessionId: "session-1",
    accountId: "account-1",
    userId: "user-1",
    email: "person@example.test",
    audience: "app",
    environment: "staging",
    expiresAt: "2026-12-01T00:00:00.000Z",
    idleExpiresAt: "2026-11-30T12:00:00.000Z",
    account: {
      id: "account-1",
      email: "person@example.test",
      displayName: "Person",
      status: "active",
    },
    activities: [{ id: "market.buy", state: "ACTIVE" }],
    capabilities: ["session.read", "profile.read.self", "wallet.read"],
    kycTier,
  }
}

function renderWallet(kycTier: SessionResponse["kycTier"]): string {
  const data = session(kycTier)
  const queryClient = createQueryClient()
  queryClient.setQueryData(SESSION_QUERY_KEY, data)

  return renderToStaticMarkup(
    <StaticRouter location="/wallet">
      <AppProviders client={{ session: async () => data }} queryClient={queryClient}>
        <WalletScreen />
      </AppProviders>
    </StaticRouter>,
  )
}

describe("wallet at tier 0", () => {
  it("explains the restriction before any attempt", () => {
    const html = renderWallet("tier_0")

    expect(html).toContain("Withdrawals are locked at tier 0")
    expect(html).toContain("Start verification")
  })

  it("disables withdrawal and payout binding", () => {
    const html = renderWallet("tier_0")

    // Both controls render with the disabled attribute; the API would refuse
    // them anyway, and a clickable button that always fails is worse.
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Add account<\/button>/)
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Withdraw<\/button>/)
  })

  it("does not show the banner once the account is above tier 0", () => {
    const html = renderWallet("tier_1")

    expect(html).not.toContain("Withdrawals are locked at tier 0")
  })
})
