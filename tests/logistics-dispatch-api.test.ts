import type { FastifyRequest } from "fastify"
import { describe, expect, it } from "vitest"

import { LogisticsDispatchController } from "../server/src/api/logistics-dispatch.controller"
import { LogisticsAssignmentsController } from "../server/src/api/logistics-assignments.controller"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import type {
  LogisticsAssignmentService,
  LogisticsDispatchService,
} from "../server/src/modules/logistics"

const NOW = "2026-12-23T00:00:00.000Z"
const LATER = "2026-12-23T00:02:00.000Z"
const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const ORDER_ID = "01900000-0000-7000-8000-00000000d101"
const ERRAND_ID = "01900000-0000-7000-8000-00000000e101"
const ASSIGNMENT_ID = "01900000-0000-7000-8000-00000000a101"
const PROVIDER_ID = "01900000-0000-7000-8000-00000000b101"

const broadcastSummary = {
  dispatchVersion: "ep04-v1" as const,
  contextType: "order" as const,
  contextId: ORDER_ID,
  rankedCount: 2,
  excludedCount: 3,
  offeredCount: 2,
  offerExpiresAt: LATER,
}

const assignment = {
  id: ASSIGNMENT_ID,
  contextType: "order" as const,
  contextId: ORDER_ID,
  providerAccountId: PROVIDER_ID,
  status: "OFFERED" as const,
  offeredAt: NOW,
  acceptedAt: null,
  startedAt: null,
  completedAt: null,
  cancelledAt: null,
  expiresAt: LATER,
  createdAt: NOW,
  updatedAt: NOW,
}

function request(
  overrides: {
    headers?: Record<string, string>
    query?: Record<string, unknown>
    url?: string
    method?: string
    cookies?: Record<string, string>
  } = {},
): FastifyRequest {
  return {
    audience: "app",
    headers: overrides.headers ?? {},
    cookies: overrides.cookies ?? { "__Host-hivorr_app_sid": "session-token" },
    query: overrides.query ?? {},
    id: "request-1",
    correlationId: "request-1",
    ip: "127.0.0.1",
    url: overrides.url ?? "/v1/logistics",
    method: overrides.method ?? "GET",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as FastifyRequest
}

const session = {
  accountId: ACCOUNT_ID,
  userId: USER_ID,
  kycTier: "tier_2",
  email: "buyer@example.test",
  account: { displayName: "Buyer" },
}
const identity = { getSession: async () => session } as unknown as IdentityService
const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig

function dispatchHarness() {
  const calls: { method: string; input: Record<string, unknown> }[] = []
  const dispatch = {
    broadcast: async (input: Record<string, unknown>) => {
      calls.push({ method: "broadcast", input })
      return {
        summary: broadcastSummary,
        result: {
          dispatchVersion: "ep04-v1",
          ranked: [],
          excluded: [],
        },
      }
    },
  } as unknown as LogisticsDispatchService
  return {
    controller: new LogisticsDispatchController(identity, dispatch, config),
    calls,
  }
}

function assignmentsHarness() {
  const calls: { method: string; input: Record<string, unknown> }[] = []
  const assignments = {
    listMine: async (input: Record<string, unknown>) => {
      calls.push({ method: "listMine", input })
      return [assignment]
    },
    getAssignment: async (input: Record<string, unknown>) => {
      calls.push({ method: "getAssignment", input })
      return assignment
    },
    accept: async (input: Record<string, unknown>) => {
      calls.push({ method: "accept", input })
      return { ...assignment, status: "ACCEPTED", acceptedAt: NOW }
    },
  } as unknown as LogisticsAssignmentService
  return {
    controller: new LogisticsAssignmentsController(identity, assignments, config),
    calls,
  }
}

describe("logistics dispatch and assignment API", () => {
  it("broadcasts for the owned request using session identity and a strict body", async () => {
    const h = dispatchHarness()
    await expect(
      h.controller.broadcast({ contextType: "order", contextId: ORDER_ID }, request()),
    ).resolves.toEqual(broadcastSummary)
    expect(h.calls).toHaveLength(1)
    expect(h.calls[0]).toMatchObject({
      method: "broadcast",
      input: {
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        context: { audience: "app" },
        contextType: "order",
        contextId: ORDER_ID,
      },
    })

    const errand = await h.controller.broadcast(
      { contextType: "errand", contextId: ERRAND_ID },
      request(),
    )
    expect(errand).toEqual(broadcastSummary)
    expect(h.calls).toHaveLength(2)
    expect(h.calls[1]!.input).toMatchObject({ contextType: "errand", contextId: ERRAND_ID })

    for (const bad of [
      undefined,
      {},
      { contextType: "order" },
      { contextId: ORDER_ID },
      { contextType: "delivery", contextId: ORDER_ID },
      { contextType: "order", contextId: "not-a-uuid" },
      { contextType: "order", contextId: ORDER_ID, radiusMetres: 10_000 },
      { contextType: "order", contextId: ORDER_ID, providerAccountIds: [PROVIDER_ID] },
      { contextType: "order", contextId: ORDER_ID, score: 99 },
      { contextType: "order", contextId: ORDER_ID, weight: 10 },
      { contextType: "order", contextId: ORDER_ID, distanceMetres: 10 },
      { contextType: "order", contextId: ORDER_ID, fee: "0.0000" },
      { contextType: "order", contextId: ORDER_ID, priority: "PAID" },
      { contextType: "order", contextId: ORDER_ID, eligibility: true },
    ]) {
      await expect(h.controller.broadcast(bad, request())).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    expect(h.calls).toHaveLength(2)
  })

  it("lists, reads and accepts only provider-scoped assignments with strict client input", async () => {
    const h = assignmentsHarness()
    await expect(
      h.controller.listMine(
        request({ query: { status: "OFFERED", limit: "5", cursor: ASSIGNMENT_ID } }),
      ),
    ).resolves.toEqual([assignment])
    expect(h.calls[0]).toMatchObject({
      method: "listMine",
      input: {
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        context: { audience: "app" },
        status: "OFFERED",
        limit: 5,
        cursor: ASSIGNMENT_ID,
      },
    })
    for (const query of [
      { status: "PENDING" },
      { status: "ACCEPTED", limit: "0" },
      { limit: "101" },
      { limit: "abc" },
      { cursor: "" },
      { cursor: "x".repeat(129) },
      { providerAccountId: PROVIDER_ID },
      { orderBy: "distance" },
    ]) {
      await expect(h.controller.listMine(request({ query }))).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    expect(h.calls).toHaveLength(1)

    await expect(h.controller.getAssignment(ASSIGNMENT_ID, request())).resolves.toEqual(assignment)
    expect(h.calls[1]).toMatchObject({
      method: "getAssignment",
      input: { accountId: ACCOUNT_ID, userId: USER_ID, assignmentId: ASSIGNMENT_ID },
    })

    const acceptHeaders = { "idempotency-key": "assignment-idempotency-key-0001" }
    const accepted = await h.controller.accept(
      ASSIGNMENT_ID,
      {},
      request({ headers: acceptHeaders }),
    )
    expect(accepted).toMatchObject({ id: ASSIGNMENT_ID, status: "ACCEPTED", acceptedAt: NOW })
    await expect(
      h.controller.accept(ASSIGNMENT_ID, undefined, request({ headers: acceptHeaders })),
    ).resolves.toMatchObject({
      status: "ACCEPTED",
    })
    expect(h.calls[2]).toMatchObject({
      method: "accept",
      input: {
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        assignmentId: ASSIGNMENT_ID,
        idempotencyKey: "assignment-idempotency-key-0001",
        requestHash: expect.any(String),
      },
    })
    expect(h.calls[3]).toMatchObject({ method: "accept" })
    await expect(h.controller.accept(ASSIGNMENT_ID, {}, request())).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      statusCode: 400,
    })

    for (const body of [
      { status: "ACCEPTED" },
      { providerAccountId: PROVIDER_ID },
      { acceptedAt: NOW },
      { accept: true },
      { force: true },
    ]) {
      await expect(
        h.controller.accept(ASSIGNMENT_ID, body, request({ headers: acceptHeaders })),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    expect(h.calls).toHaveLength(4)
  })
})
