import type { FastifyReply, FastifyRequest } from "fastify"
import { describe, expect, it } from "vitest"
import { TRACKING_STREAM_MAX_FRAME_BYTES } from "@hivorr/shared"

import {
  LogisticsTrackingStreamController,
  TRACKING_STREAM_ERROR_FRAME,
  formatTrackingStreamItem,
} from "../server/src/api/logistics-tracking-stream.controller"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import type {
  LogisticsTrackingStreamService,
  TrackingStreamItem,
} from "../server/src/modules/logistics"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const ORDER_CONTEXT_ID = "01900000-0000-7000-8000-00000000d401"
const DELIVERY_ID = "01900000-0000-7000-8000-00000000e401"
const EVENT_ID = "01900000-0000-7000-8000-00000000f401"
const AT = "2026-12-23T00:00:00.000Z"

const event = {
  id: EVENT_ID,
  contextType: "order" as const,
  contextId: ORDER_CONTEXT_ID,
  deliveryId: DELIVERY_ID,
  sequence: 1,
  eventType: "DELIVERY_STATUS_CHANGED" as const,
  deliveryStatus: "ASSIGNED" as const,
  stopSequence: null,
  occurredAt: AT,
}

function request(
  overrides: {
    readonly query?: Record<string, unknown>
    readonly headers?: Record<string, string | string[]>
    readonly cookies?: Record<string, string>
  } = {},
): FastifyRequest {
  return {
    audience: "app",
    headers: { "user-agent": "vitest", ...(overrides.headers ?? {}) },
    cookies: overrides.cookies ?? { "__Host-hivorr_app_sid": "session-token" },
    query: overrides.query ?? {},
    id: "request-1",
    correlationId: "request-12345678",
    ip: "127.0.0.1",
    url: `/v1/logistics/tracking/stream/order/${ORDER_CONTEXT_ID}`,
    method: "GET",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as FastifyRequest
}

function createReply() {
  const chunks: string[] = []
  const state = {
    hijacked: false,
    statusCode: 0,
    headers: {} as Record<string, string>,
  }
  const listeners = new Map<string, Set<() => void>>()
  const emit = (name: string) => {
    for (const listener of [...(listeners.get(name) ?? [])]) listener()
  }
  const raw = {
    destroyed: false,
    writableEnded: false,
    writeHead(code: number, headers: Record<string, string>) {
      state.statusCode = code
      state.headers = { ...headers }
      return raw
    },
    flushHeaders() {
      return undefined
    },
    write(chunk: string | Uint8Array) {
      if (raw.destroyed || raw.writableEnded) return false
      chunks.push(typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8"))
      return true
    },
    end() {
      if (raw.writableEnded) return raw
      raw.writableEnded = true
      emit("close")
      return raw
    },
    on(name: string, listener: () => void) {
      const set = listeners.get(name) ?? new Set<() => void>()
      set.add(listener)
      listeners.set(name, set)
      return raw
    },
    off(name: string, listener: () => void) {
      listeners.get(name)?.delete(listener)
      return raw
    },
    destroy() {
      raw.destroyed = true
      emit("close")
      return raw
    },
  }
  const reply = {
    hijack() {
      state.hijacked = true
    },
    raw,
  } as unknown as FastifyReply
  return { reply, raw, chunks, state }
}

function harness(
  createItems: (signal?: AbortSignal) => AsyncGenerator<TrackingStreamItem, void, void>,
  openError?: unknown,
) {
  const calls: unknown[] = []
  let closed = 0
  const streamSession = {
    scope: {
      scopeKind: "context" as const,
      contextType: "order" as const,
      contextId: ORDER_CONTEXT_ID,
      deliveryId: null,
    },
    items: createItems,
    close() {
      closed += 1
    },
  }
  const service = {
    async open(input: unknown) {
      calls.push(input)
      if (openError) throw openError
      return streamSession
    },
  } as unknown as LogisticsTrackingStreamService
  const identitySession = {
    accountId: ACCOUNT_ID,
    userId: USER_ID,
    kycTier: "tier_1",
    email: "requester@example.test",
    account: { displayName: "Requester" },
  }
  const identity = { getSession: async () => identitySession } as unknown as IdentityService
  const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig
  return {
    controller: new LogisticsTrackingStreamController(identity, service, config),
    calls,
    session: identitySession,
    getClosed: () => closed,
  }
}

async function* fromItems(items: readonly TrackingStreamItem[]) {
  for (const item of items) yield item
}

async function waitFor(check: () => boolean, timeoutMs = 500): Promise<void> {
  const started = Date.now()
  while (!check()) {
    if (Date.now() - started > timeoutMs) throw new Error("condition timed out")
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}

describe("logistics tracking stream controller — SSE framing and access", () => {
  it("opens an SSE stream after participant authorisation and writes strict frames and heartbeats", async () => {
    const h = harness(() => fromItems([{ kind: "event", event }, { kind: "heartbeat" }]))
    const { reply, raw, chunks, state } = createReply()
    await h.controller.stream(
      "order",
      ORDER_CONTEXT_ID,
      request({
        query: { cursor: EVENT_ID },
        headers: { "last-event-id": EVENT_ID },
      }),
      reply,
    )

    expect(state.hijacked).toBe(true)
    expect(state.statusCode).toBe(200)
    expect(state.headers).toMatchObject({
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
      "x-content-type-options": "nosniff",
      "x-correlation-id": "request-12345678",
    })
    expect(raw.writableEnded).toBe(true)
    expect(h.getClosed()).toBe(1)
    expect(chunks).toEqual([
      ": connected\n\n",
      `id: ${EVENT_ID}\nevent: tracking\ndata: ${JSON.stringify(event)}\n\n`,
      ": heartbeat\n\n",
    ])
    expect(Buffer.byteLength(chunks[1]!, "utf8")).toBeLessThanOrEqual(
      TRACKING_STREAM_MAX_FRAME_BYTES,
    )
    const dataLine = chunks[1]!.split("\n").find((line) => line.startsWith("data: "))!
    expect(JSON.parse(dataLine.slice("data: ".length))).toEqual(event)
    expect(Object.keys(JSON.parse(dataLine.slice("data: ".length)))).toEqual(Object.keys(event))
    expect(chunks.join("")).not.toContain("Private Way")
    expect(chunks.join("")).not.toContain("Shop Label")
    expect(h.calls[0]).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      contextType: "order",
      contextId: ORDER_CONTEXT_ID,
      cursor: EVENT_ID,
      lastEventId: EVENT_ID,
      context: {
        audience: "app",
        environment: "staging",
        ip: "127.0.0.1",
      },
    })
  })

  it("accepts the Last-Event-ID header array form and omits absent optional cursor values", async () => {
    const h = harness(() => fromItems([]))
    const { reply, state } = createReply()
    await h.controller.stream(
      "delivery",
      DELIVERY_ID,
      request({ headers: { "last-event-id": [EVENT_ID, "ignored-extra"] } }),
      reply,
    )
    expect(state.hijacked).toBe(true)
    expect(h.calls[0]).toMatchObject({
      contextType: "delivery",
      contextId: DELIVERY_ID,
      cursor: undefined,
      lastEventId: EVENT_ID,
    })
  })

  it("rejects malformed query/context input and service denials before hijacking the response", async () => {
    const h = harness(() => fromItems([]))
    const replyOne = createReply()
    await expect(
      h.controller.stream("seller", ORDER_CONTEXT_ID, request(), replyOne.reply),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(replyOne.state.hijacked).toBe(false)
    expect(replyOne.chunks).toEqual([])

    const replyTwo = createReply()
    await expect(
      h.controller.stream(
        "order",
        ORDER_CONTEXT_ID,
        request({ query: { cursor: EVENT_ID, offset: "1" } }),
        replyTwo.reply,
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(replyTwo.state.hijacked).toBe(false)

    const replyThree = createReply()
    await expect(
      h.controller.stream(
        "order",
        ORDER_CONTEXT_ID,
        request({ query: { cursor: "" } }),
        replyThree.reply,
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(replyThree.state.hijacked).toBe(false)
    expect(h.calls).toHaveLength(0)

    const denied = harness(
      () => fromItems([]),
      Object.assign(new Error("not found"), { code: "NOT_FOUND", statusCode: 404 }),
    )
    const replyFour = createReply()
    await expect(
      denied.controller.stream("order", ORDER_CONTEXT_ID, request(), replyFour.reply),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    expect(denied.calls).toHaveLength(1)
    expect(replyFour.state.hijacked).toBe(false)
    expect(replyFour.chunks).toEqual([])
  })

  it("cleans up on client disconnect and hides internal errors behind a generic SSE error frame", async () => {
    let abortObserved = false
    const h = harness(async function* (signal?: AbortSignal) {
      await new Promise<void>((resolve) => {
        if (signal?.aborted) resolve()
        else {
          signal?.addEventListener(
            "abort",
            () => {
              abortObserved = true
              resolve()
            },
            { once: true },
          )
        }
      })
      yield { kind: "heartbeat" }
    })
    const disconnect = createReply()
    const streaming = h.controller.stream("order", ORDER_CONTEXT_ID, request(), disconnect.reply)
    await waitFor(() => disconnect.state.statusCode === 200)
    disconnect.raw.destroy()
    await streaming
    expect(abortObserved).toBe(true)
    expect(h.getClosed()).toBe(1)
    expect(disconnect.chunks).toEqual([": connected\n\n"])

    async function* failing(): AsyncGenerator<TrackingStreamItem, void, void> {
      yield { kind: "event", event }
      throw new Error("private address 1 Secret Way; internal detail")
    }
    const broken = harness(failing)
    const errorReply = createReply()
    await broken.controller.stream("order", ORDER_CONTEXT_ID, request(), errorReply.reply)
    expect(errorReply.raw.writableEnded).toBe(true)
    expect(broken.getClosed()).toBe(1)
    const output = errorReply.chunks.join("")
    expect(output).toContain(TRACKING_STREAM_ERROR_FRAME)
    expect(output).toContain("event: error")
    expect(output).not.toContain("Secret Way")
    expect(output).not.toContain("internal detail")
  })

  it("formats heartbeat and strict event frames with a bounded size", () => {
    expect(formatTrackingStreamItem({ kind: "heartbeat" })).toBe(": heartbeat\n\n")
    const frame = formatTrackingStreamItem({ kind: "event", event })
    expect(frame).toBe(`id: ${EVENT_ID}\nevent: tracking\ndata: ${JSON.stringify(event)}\n\n`)
    expect(Buffer.byteLength(frame, "utf8")).toBeLessThanOrEqual(TRACKING_STREAM_MAX_FRAME_BYTES)
  })
})
