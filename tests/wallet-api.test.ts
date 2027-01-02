import { describe, expect, it } from "vitest"
import type { FastifyRequest } from "fastify"

import type { ApiConfig } from "../server/src/config"
import { WalletController } from "../server/src/api/wallet.controller"
import type { IdentityService } from "../server/src/modules/identity"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const OTHER_ACCOUNT_ID = "99999999-9999-4999-8999-999999999999"
const OTHER_USER_ID = "88888888-8888-4888-8888-888888888888"
const PAYOUT_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"

const bindBody = {
  bankCode: "058",
  bankName: "Guaranty Trust Bank",
  accountNumber: "0123456789",
}

const withdrawBody = {
  payoutAccountId: PAYOUT_ACCOUNT_ID,
  amount: "10.0000",
  currency: "NGN",
}

function request(): FastifyRequest {
  return {
    audience: "app",
    headers: { "idempotency-key": "idem-key-0123456789" },
    cookies: { "__Host-hivorr_app_sid": "session-token" },
    id: "request-1",
    ip: "127.0.0.1",
    url: "/v1/wallet/withdrawals",
    method: "POST",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as FastifyRequest
}

function harness() {
  const calls: string[] = []
  const cancelInputs: Record<string, unknown>[] = []
  const session = { accountId: ACCOUNT_ID, userId: USER_ID }

  const identity = {
    getSession: async () => ({
      accountId: session.accountId,
      userId: session.userId,
      kycTier: "tier_1",
      email: "user@example.test",
      account: { displayName: "Test User" },
    }),
  } as unknown as IdentityService

  const payoutAccounts = {
    bind: async () => {
      calls.push("bind")
      return { id: PAYOUT_ACCOUNT_ID }
    },
    disable: async () => {
      calls.push("disable")
      return { id: PAYOUT_ACCOUNT_ID }
    },
    list: async () => [],
  }

  const collections = {
    create: async () => {
      calls.push("collection")
      return { id: "collection-1" }
    },
    get: async () => null,
  }

  const requests = {
    request: async () => {
      calls.push("request")
      return { id: "44444444-4444-4444-8444-444444444444" }
    },
    list: async () => [],
    cancel: async (input: { accountId: string; userId: string; requestId: string }) => {
      calls.push(`cancel:${input.requestId}`)
      cancelInputs.push(input)
      return { id: input.requestId, status: "CANCELLED" }
    },
  }

  const execution = {
    execute: async () => {
      calls.push("execute")
      return { id: "44444444-4444-4444-8444-444444444444", status: "PROCESSING" }
    },
  }

  const wallet = {
    balances: async () => [],
    statement: async () => [],
  }

  const config = {
    environment: "staging",
    logLevel: "silent",
  } as unknown as ApiConfig

  const controller = new WalletController(
    identity,
    requests as never,
    execution as never,
    payoutAccounts as never,
    collections as never,
    wallet as never,
    config,
  )

  return { controller, calls, cancelInputs, session }
}

describe("wallet provider writes", () => {
  it("rate limits repeated payout-account binds per user", async () => {
    const { controller } = harness()

    for (let attempt = 0; attempt < 10; attempt += 1) {
      await controller.bindPayoutAccount(bindBody, request())
    }

    await expect(controller.bindPayoutAccount(bindBody, request())).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      headers: { "retry-after": expect.any(String) },
    })
  })

  it("rate limits repeated withdrawals per user", async () => {
    const { controller } = harness()

    for (let attempt = 0; attempt < 10; attempt += 1) {
      await controller.withdraw(withdrawBody, request())
    }

    await expect(controller.withdraw(withdrawBody, request())).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      headers: { "retry-after": expect.any(String) },
    })
  })

  it("cancels the caller's requested payout through the payout request service", async () => {
    const { controller, calls, cancelInputs } = harness()
    await expect(
      controller.cancelPayout("44444444-4444-4444-8444-444444444444", request()),
    ).resolves.toMatchObject({
      id: "44444444-4444-4444-8444-444444444444",
      status: "CANCELLED",
    })
    expect(calls).toContain("cancel:44444444-4444-4444-8444-444444444444")
    expect(cancelInputs[0]).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      requestId: "44444444-4444-4444-8444-444444444444",
    })
  })

  it("rate limits repeated collection-account provisions per user", async () => {
    const { controller } = harness()

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await controller.createCollection(request())
    }

    await expect(controller.createCollection(request())).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      headers: { "retry-after": expect.any(String) },
    })
  })

  it("does not spend another user's rate-limit budget", async () => {
    const test = harness()

    for (let attempt = 0; attempt < 10; attempt += 1) {
      await test.controller.bindPayoutAccount(bindBody, request())
    }

    test.session.accountId = OTHER_ACCOUNT_ID
    test.session.userId = OTHER_USER_ID

    await expect(test.controller.bindPayoutAccount(bindBody, request())).resolves.toMatchObject({
      id: PAYOUT_ACCOUNT_ID,
    })
  })
})
