import { readFileSync } from "node:fs"
import path from "node:path"

import { describe, expect, it } from "vitest"

import { buildDocument } from "../server/src/openapi/build"
import { buildClient } from "../server/src/openapi/client"
import { API_OPERATIONS } from "../server/src/openapi/operations"
import { createHivorrClient } from "../packages/api-client/src/index"

const root = process.cwd()
const read = (relative: string) => readFileSync(path.join(root, relative), "utf8")
const normalize = (value: string) => value.replace(/\s+/g, "")

const document = buildDocument()
const committed = JSON.parse(read("openapi/openapi.json")) as ReturnType<typeof buildDocument>
const committedClient = read("packages/api-client/src/index.ts")

describe("OpenAPI 3.1 contract", () => {
  it("declares OpenAPI 3.1 and the platform servers", () => {
    expect(document.openapi).toBe("3.1.0")
    expect(document.info.title).toBe("Hivorr API")
    expect(document.servers?.map((server) => server.url)).toEqual([
      "https://staging.hivorr.com",
      "https://hivorr.com",
    ])
  })

  it("matches the committed document", () => {
    expect(committed).toEqual(JSON.parse(JSON.stringify(document)))
  })

  it("documents every registry operation exactly once", () => {
    const documented = Object.entries(document.paths).flatMap(([operationPath, pathItem]) =>
      Object.keys(pathItem).map((method) => `${method} ${operationPath}`),
    )

    expect(new Set(API_OPERATIONS.map((operation) => operation.id)).size).toBe(
      API_OPERATIONS.length,
    )
    expect(documented).toHaveLength(API_OPERATIONS.length)

    for (const operation of API_OPERATIONS) {
      const documentedOperation = document.paths[operation.path]?.[operation.method]
      expect(documentedOperation, `${operation.method} ${operation.path}`).toBeDefined()
      expect(documentedOperation?.operationId).toBe(operation.id)
      expect(documentedOperation?.["x-hivorr-audience"]).toEqual(operation.audience)
      expect(documentedOperation?.responses).toBeDefined()
    }
  })

  it("rejects unknown request fields in every request schema", () => {
    for (const operation of API_OPERATIONS) {
      if (!operation.request) continue
      const schema = document.paths[operation.path]?.[operation.method]?.requestBody?.content?.[
        "application/json"
      ]?.schema as Record<string, unknown> | undefined
      expect(schema, operation.id).toBeDefined()
      expect(schema?.additionalProperties, operation.id).toBe(false)
    }
  })

  it("uses the stable error envelope for client errors", () => {
    const response = document.paths["/v1/auth/register"]?.post?.responses["400"]
    const schema = response?.content?.["application/json"]?.schema as
      | {
          properties?: Record<string, unknown>
        }
      | undefined
    expect(Object.keys(schema?.properties ?? {})).toContain("error")
  })

  it("declares optional query parameters as not required", () => {
    const parameters = document.paths["/v1/wallet/statement"]?.get?.parameters ?? []
    const byName = new Map(parameters.map((parameter) => [parameter.name, parameter]))

    for (const name of ["currency", "activityId", "before", "beforeId", "limit"]) {
      const parameter = byName.get(name)
      expect(parameter, name).toBeDefined()
      expect(parameter?.in).toBe("query")
      expect(parameter?.required).toBe(false)
    }
  })

  it("keeps a genuinely required query parameter required", () => {
    const token = document.paths["/v1/auth/staff-invite"]?.get?.parameters?.find(
      (parameter) => parameter.name === "token",
    )
    expect(token?.in).toBe("query")
    expect(token?.required).toBe(true)
  })

  it("generates a client that sends the query it declares", () => {
    expect(committedClient).toContain("function queryString(")
    expect(committedClient).toContain(
      "getWalletStatement: (query?: { currency?: string; activityId?: string; before?: string; beforeId?: string; limit?: string }) =>",
    )
    expect(committedClient).toContain("staffInviteDetails: (query: { token: string }) =>")
  })

  it("declares the required Idempotency-Key header where the server enforces it", () => {
    for (const [operationPath, method, operationId] of [
      ["/v1/verification/{lane}/submit", "post", "submitVerificationLane"],
      ["/v1/wallet/withdrawals", "post", "requestWithdrawal"],
    ] as const) {
      const parameters = document.paths[operationPath]?.[method]?.parameters ?? []
      const header = parameters.find((parameter) => parameter.name === "Idempotency-Key")
      expect(header, operationId).toBeDefined()
      expect(header?.in, operationId).toBe("header")
      expect(header?.required, operationId).toBe(true)
    }
  })

  it("generates a client that sends the declared header", () => {
    expect(committedClient).toContain(
      'submitVerificationLane: (params: { lane: string }, headers: { "Idempotency-Key": string }) =>',
    )
    expect(committedClient).toContain(
      'requestWithdrawal: (input: RequestWithdrawalRequest, headers: { "Idempotency-Key": string }) =>',
    )
    expect(committedClient).toContain("headers?: Record<string, string | undefined>,")
  })

  it("documents the optional Last-Event-ID header on the SSE tracking stream", () => {
    const operation = document.paths["/v1/logistics/tracking/stream/{contextType}/{contextId}"]?.get
    expect(operation?.responses["200"]?.content?.["text/event-stream"]).toBeDefined()
    const header = operation?.parameters?.find((parameter) => parameter.name === "Last-Event-ID")
    expect(header?.in).toBe("header")
    expect(header?.required).toBe(false)
    const cursor = operation?.parameters?.find((parameter) => parameter.name === "cursor")
    expect(cursor?.in).toBe("query")
    expect(cursor?.required).toBe(false)
  })

  it("sends only the query values the caller provides", async () => {
    const requested: string[] = []
    const client = createHivorrClient({
      baseUrl: "https://api.test",
      fetch: (async (input: RequestInfo | URL) => {
        requested.push(String(input))
        return new Response("[]", {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      }) as unknown as typeof fetch,
    })

    await client.getWalletStatement({
      currency: "NGN",
      before: "2026-11-01T00:00:00.000Z",
      beforeId: "44444444-4444-4444-8444-444444444444",
      limit: "25",
    })
    await client.getWalletStatement()

    expect(requested[0]).toBe(
      "https://api.test/v1/wallet/statement?currency=NGN&before=2026-11-01T00%3A00%3A00.000Z&beforeId=44444444-4444-4444-8444-444444444444&limit=25",
    )
    expect(requested[1]).toBe("https://api.test/v1/wallet/statement")
  })

  it("documents the owner payout cancel operation and its expiry-aware response", () => {
    const operation = document.paths["/v1/wallet/payouts/{id}/cancel"]?.post
    expect(operation?.operationId).toBe("cancelPayout")
    expect(operation?.["x-hivorr-audience"]).toEqual(["app"])
    expect(Object.keys(operation?.responses ?? {})).toEqual(
      expect.arrayContaining(["200", "400", "404", "409"]),
    )
    const schema = operation?.responses["200"]?.content?.["application/json"]?.schema as
      | { properties?: Record<string, unknown> }
      | undefined
    expect(schema?.properties?.status).toBeDefined()
    expect(schema?.properties?.expiresAt).toBeDefined()
  })

  it("declares one host-only cookie scheme per portal", () => {
    const schemes = document.components?.securitySchemes as
      | Record<
          string,
          {
            name?: string
          }
        >
      | undefined
    expect(Object.keys(schemes ?? {}).sort()).toEqual([
      "appSession",
      "controlSession",
      "partnerSession",
      "staffSession",
    ])
    expect(schemes?.appSession?.name).toBe("__Host-hivorr_app_sid")
    expect(schemes?.controlSession?.name).toBe("__Host-hivorr_control_sid")
  })

  it("generates the committed client from the same document", () => {
    expect(normalize(buildClient(document))).toBe(normalize(committedClient))
  })
})
