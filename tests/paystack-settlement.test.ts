import { describe, expect, it } from "vitest"

import {
  PaymentProviderError,
  type PaymentProviderErrorCode,
} from "../server/src/integrations/payments/payment-provider"
import { PaystackSettlementClient } from "../server/src/integrations/paystack"

const SECRET = "sk_test_fake_paystack_key"
const WINDOW = {
  from: "2026-12-01T00:00:00.000Z",
  to: "2026-12-02T00:00:00.000Z",
  currency: "NGN",
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })
}

function options(overrides: Record<string, unknown> = {}) {
  return {
    baseUrl: "https://api.paystack.co",
    mode: "test" as const,
    secretKey: SECRET,
    requestTimeoutMs: 1_000,
    maxRetries: 0,
    retryBaseMs: 10,
    maxPages: 5,
    ...overrides,
  }
}

interface FetchCall {
  readonly url: string
  readonly init?: RequestInit
}

function harness(
  handler: (url: string, init?: RequestInit) => Promise<Response>,
  overrides: Record<string, unknown> = {},
) {
  const calls: FetchCall[] = []
  const client = new PaystackSettlementClient(options(overrides) as never, {
    fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init })
      return handler(String(url), init)
    }) as typeof fetch,
    sleep: async () => undefined,
    now: () => Date.parse("2026-12-02T00:00:00.000Z"),
  })
  return { client, calls }
}

function transactionPage(rows: unknown[], pageCount = 1) {
  return { status: true, data: rows, meta: { page: 1, pageCount } }
}

function emptyTransfers() {
  return { status: true, data: [], meta: { page: 1, pageCount: 1 } }
}

async function codeOf(promise: Promise<unknown>): Promise<PaymentProviderErrorCode> {
  try {
    await promise
  } catch (error) {
    expect(error).toBeInstanceOf(PaymentProviderError)
    return (error as PaymentProviderError).code
  }
  throw new Error("expected the call to fail")
}

describe("Paystack settlement source", () => {
  it("lists collections and payouts in one neutral shape", async () => {
    const { client } = harness(async (url) =>
      url.includes("/transfer")
        ? jsonResponse(
            transactionPage([
              {
                transfer_code: "TRF_1",
                amount: 255000,
                currency: "NGN",
                status: "success",
                transferred_at: "2026-12-01T10:00:00.000Z",
              },
            ]),
          )
        : jsonResponse(
            transactionPage([
              {
                reference: "DEP_1",
                amount: 1500000,
                currency: "NGN",
                status: "success",
                paid_at: "2026-12-01T09:00:00.000Z",
              },
              {
                reference: "DEP_2",
                amount: 10000,
                currency: "NGN",
                status: "abandoned",
                created_at: "2026-12-01T09:30:00.000Z",
              },
            ]),
          ),
    )

    const records = await client.listSettlements(WINDOW)

    expect(records).toEqual([
      {
        providerReference: "DEP_1",
        direction: "deposit",
        status: "settled",
        amount: "15000.0000",
        currency: "NGN",
        occurredAt: "2026-12-01T09:00:00.000Z",
      },
      {
        providerReference: "DEP_2",
        direction: "deposit",
        status: "pending",
        amount: "100.0000",
        currency: "NGN",
        occurredAt: "2026-12-01T09:30:00.000Z",
      },
      {
        providerReference: "TRF_1",
        direction: "payout",
        status: "settled",
        amount: "2550.0000",
        currency: "NGN",
        occurredAt: "2026-12-01T10:00:00.000Z",
      },
    ])
  })

  it("pages until a short page and sends the period, currency and bearer key", async () => {
    const full = Array.from({ length: 100 }, (_, index) => ({
      reference: `DEP_${index}`,
      amount: 100,
      currency: "NGN",
      status: "success",
      paid_at: "2026-12-01T09:00:00.000Z",
    }))
    const { client, calls } = harness(async (url) => {
      if (url.includes("/transfer")) return jsonResponse(emptyTransfers())
      const page = new URL(url).searchParams.get("page")
      return jsonResponse(
        transactionPage(page === "1" ? full : full.slice(0, 2), page === "1" ? 2 : 2),
      ) as Response
    })

    const records = await client.listSettlements(WINDOW)

    expect(records).toHaveLength(102)
    const transactionCalls = calls.filter((call) => call.url.includes("/transaction"))
    expect(transactionCalls.map((call) => new URL(call.url).searchParams.get("page"))).toEqual([
      "1",
      "2",
    ])
    const first = new URL(transactionCalls[0]!.url)
    expect(first.searchParams.get("from")).toBe(WINDOW.from)
    expect(first.searchParams.get("to")).toBe(WINDOW.to)
    expect(first.searchParams.get("currency")).toBe("NGN")
    expect(transactionCalls[0]!.init?.headers).toMatchObject({
      authorization: `Bearer ${SECRET}`,
    })
  })

  it("fails closed when no secret key is configured", async () => {
    const { client, calls } = harness(async () => jsonResponse(emptyTransfers()), {
      secretKey: undefined,
    })
    expect(await codeOf(client.listSettlements(WINDOW))).toBe("PROVIDER_AUTH_FAILED")
    expect(calls).toHaveLength(0)
  })

  it("maps a rejected key to an auth failure without retrying", async () => {
    const { client, calls } = harness(async () => jsonResponse({ message: "bad key" }, 401))
    expect(await codeOf(client.listSettlements(WINDOW))).toBe("PROVIDER_AUTH_FAILED")
    expect(calls).toHaveLength(1)
  })

  it("retries an unavailable provider and then fails", async () => {
    const { client, calls } = harness(async () => jsonResponse({ message: "down" }, 503), {
      maxRetries: 1,
    })
    expect(await codeOf(client.listSettlements(WINDOW))).toBe("PROVIDER_UNAVAILABLE")
    expect(calls).toHaveLength(2)
  })

  it("rejects an unreadable amount instead of inventing one", async () => {
    const { client } = harness(async (url) =>
      url.includes("/transfer")
        ? jsonResponse(emptyTransfers())
        : jsonResponse(
            transactionPage([
              {
                reference: "DEP_1",
                amount: "not-a-number",
                currency: "NGN",
                status: "success",
              },
            ]),
          ),
    )
    expect(await codeOf(client.listSettlements(WINDOW))).toBe("PROVIDER_INVALID_PAYLOAD")
  })

  it("rejects an inverted window and an invalid currency before calling the provider", async () => {
    const { client, calls } = harness(async () => jsonResponse(emptyTransfers()))
    expect(
      await codeOf(client.listSettlements({ ...WINDOW, from: WINDOW.to, to: WINDOW.from })),
    ).toBe("PROVIDER_INVALID_PAYLOAD")
    expect(await codeOf(client.listSettlements({ ...WINDOW, currency: "ngn" }))).toBe(
      "PROVIDER_INVALID_PAYLOAD",
    )
    expect(calls).toHaveLength(0)
  })

  it("stops a provider that repeats a page forever", async () => {
    const full = Array.from({ length: 100 }, (_, index) => ({
      reference: `DEP_${index}`,
      amount: 100,
      currency: "NGN",
      status: "success",
    }))
    const { client } = harness(
      async (url) =>
        url.includes("/transfer")
          ? jsonResponse(emptyTransfers())
          : jsonResponse(transactionPage(full, 100)),
      { maxPages: 2 },
    )
    expect(await codeOf(client.listSettlements(WINDOW))).toBe("PROVIDER_INVALID_PAYLOAD")
  })
})
