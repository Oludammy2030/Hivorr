import { describe, expect, it } from "vitest"

import { ApiClientError, createHivorrClient } from "../packages/api-client/src/index"

interface CapturedCall {
  readonly url: string
  readonly init: RequestInit | undefined
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })
}

function harness(response: Response | (() => Response)) {
  const calls: CapturedCall[] = []
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init })
    return typeof response === "function" ? response() : response
  }) as typeof fetch
  const client = createHivorrClient({
    baseUrl: "https://api.test/",
    fetch: fetchImpl,
  })
  return { client, calls }
}

describe("generated API client", () => {
  it("calls the health endpoint with cookie credentials", async () => {
    const { client, calls } = harness(
      jsonResponse({
        status: "ok",
        service: "hivorr-api",
        version: "v1",
        environment: "staging",
        time: "2026-11-09T00:00:00.000Z",
      }),
    )

    const health = await client.health()
    expect(health.status).toBe("ok")
    expect(calls).toHaveLength(1)
    expect(calls[0]?.url).toBe("https://api.test/v1/health")
    expect(calls[0]?.init?.method).toBe("GET")
    expect(calls[0]?.init?.credentials).toBe("include")
  })

  it("sends a JSON body for a mutation", async () => {
    const { client, calls } = harness(
      jsonResponse({ accountId: "a", userId: "u", email: "a@b.test" }, 201),
    )

    await client.register({
      email: "a@b.test",
      password: "correct-horse-battery",
    })

    const init = calls[0]?.init
    expect(init?.method).toBe("POST")
    expect(init?.headers).toMatchObject({ "content-type": "application/json" })
    expect(JSON.parse(String(init?.body))).toEqual({
      email: "a@b.test",
      password: "correct-horse-battery",
    })
  })

  it("encodes a path parameter", async () => {
    const { client, calls } = harness(new Response(null, { status: 204 }))
    await client.revokeSession({ id: "a b/c" })
    expect(calls[0]?.url).toBe("https://api.test/v1/auth/sessions/a%20b%2Fc")
  })

  it("throws the stable error envelope as ApiClientError", async () => {
    const { client } = harness(
      jsonResponse(
        {
          error: {
            code: "FORBIDDEN",
            message: "Denied.",
            correlationId: "correlation-1",
          },
        },
        403,
      ),
    )

    let caught: unknown
    try {
      await client.listGrants()
    } catch (error) {
      caught = error
    }

    expect(caught).toBeInstanceOf(ApiClientError)
    expect(caught).toMatchObject({
      status: 403,
      code: "FORBIDDEN",
      correlationId: "correlation-1",
      message: "Denied.",
    })
  })

  it("returns an expected non-2xx readiness body instead of throwing", async () => {
    const { client } = harness(
      jsonResponse(
        {
          status: "not_ready",
          service: "hivorr-api",
          checks: {
            configuration: "ok",
            database: "not_implemented",
          },
        },
        503,
      ),
    )

    const readiness = await client.healthReady()
    expect(readiness.status).toBe("not_ready")
  })

  it("sends the required Idempotency-Key header on a verification submit", async () => {
    const { client, calls } = harness(jsonResponse({ lane: "identity" }))
    await client.submitVerificationLane({ lane: "identity" }, { "Idempotency-Key": "key-1" })

    expect(calls[0]?.url).toBe("https://api.test/v1/verification/identity/submit")
    expect(calls[0]?.init?.headers).toMatchObject({ "Idempotency-Key": "key-1" })
    expect(calls[0]?.init?.body).toBeUndefined()
  })

  it("opens and parses an SSE tracking stream with cursor and Last-Event-ID", async () => {
    const contextId = "01900000-0000-7000-8000-00000000d401"
    const firstEvent = {
      id: "01900000-0000-7000-8000-00000000f401",
      contextType: "order",
      contextId,
      deliveryId: "01900000-0000-7000-8000-00000000e401",
      sequence: 1,
      eventType: "DELIVERY_STATUS_CHANGED",
      deliveryStatus: "ASSIGNED",
      stopSequence: null,
      occurredAt: "2026-12-23T00:00:00.000Z",
    }
    const secondEvent = {
      ...firstEvent,
      id: "01900000-0000-7000-8000-00000000f402",
      sequence: 2,
      eventType: "DELIVERY_PROGRESS",
      deliveryStatus: "PICKED_UP",
      stopSequence: 1,
    }
    const encoder = new TextEncoder()
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            ": connected\n\n" +
              `id: ${firstEvent.id}\nevent: tracking\ndata: ${JSON.stringify(firstEvent)}\n\n` +
              ": heartbeat\n\n" +
              `id: ${secondEvent.id}\nevent: tracking\ndata: ${JSON.stringify(secondEvent)}\n\n`,
          ),
        )
        controller.close()
      },
    })
    const calls: CapturedCall[] = []
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init })
      return new Response(body, {
        status: 200,
        headers: { "content-type": "text/event-stream" },
      })
    }) as typeof fetch
    const client = createHivorrClient({ baseUrl: "https://api.test/", fetch: fetchImpl })

    const received: unknown[] = []
    for await (const event of client.openTrackingStream(
      { contextType: "order", contextId },
      { cursor: firstEvent.id },
      { "Last-Event-ID": firstEvent.id },
    )) {
      received.push(event)
    }

    expect(calls[0]?.url).toBe(
      `https://api.test/v1/logistics/tracking/stream/order/${contextId}?cursor=${firstEvent.id}`,
    )
    expect(calls[0]?.init?.method).toBe("GET")
    expect(calls[0]?.init?.credentials).toBe("include")
    expect(calls[0]?.init?.headers).toEqual({ "Last-Event-ID": firstEvent.id })
    expect(received).toEqual([firstEvent, secondEvent])
  })

  it("throws ApiClientError when an SSE tracking stream is refused before opening", async () => {
    const { client } = harness(
      jsonResponse(
        {
          error: {
            code: "NOT_FOUND",
            message: "The tracking stream was not found.",
            correlationId: "c-1",
          },
        },
        404,
      ),
    )
    const stream = client.openTrackingStream({
      contextType: "order",
      contextId: "01900000-0000-7000-8000-00000000d401",
    })
    const iterator = stream[Symbol.asyncIterator]()
    await expect(iterator.next()).rejects.toMatchObject({
      status: 404,
      code: "NOT_FOUND",
      correlationId: "c-1",
    })
  })

  it("merges the Idempotency-Key header with the JSON content type on a withdrawal", async () => {
    const { client, calls } = harness(jsonResponse({ id: "payout-1" }, 201))
    await client.requestWithdrawal(
      { payoutAccountId: "acct-1", amount: "100.0000", currency: "NGN" },
      { "Idempotency-Key": "key-2" },
    )

    expect(calls[0]?.url).toBe("https://api.test/v1/wallet/withdrawals")
    expect(calls[0]?.init?.headers).toMatchObject({
      "content-type": "application/json",
      "Idempotency-Key": "key-2",
    })
  })
})
