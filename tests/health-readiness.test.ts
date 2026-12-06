import { describe, expect, it } from "vitest"

import type { ApiConfig } from "../server/src/config"
import type { DatabaseService } from "../server/src/db/database.service"
import { HealthController } from "../server/src/health/health.controller"

/**
 * Readiness must be earned, not assumed.
 *
 * The old endpoint answered 503 unconditionally with `database: not_implemented`,
 * which looked like a health signal and was really a note to the future. These
 * cases pin the behaviour that replaced it: ready only when the pool answers and
 * the application schemas hold tables.
 */
const config = {
  environment: "production",
  releaseSha: "a".repeat(40),
  releaseDigest: null,
} as unknown as ApiConfig

function controller(query: () => Promise<unknown>): HealthController {
  const database = { pool: { query } } as unknown as DatabaseService
  return new HealthController(config, database)
}

interface HttpFailure {
  getResponse(): unknown
}

async function rejection(promise: Promise<unknown>): Promise<HttpFailure> {
  try {
    await promise
  } catch (error) {
    return error as HttpFailure
  }
  throw new Error("expected readiness to be refused")
}

describe("readiness", () => {
  it("is ready when the application schemas hold tables", async () => {
    const health = controller(async () => ({ rows: [{ tables: 76 }] }))

    const result = await health.readiness()

    expect(result).toMatchObject({
      status: "ready",
      service: "hivorr-api",
      environment: "production",
      checks: { configuration: "ok", database: "ok" },
    })
  })

  it("is not ready when the schema has never been applied", async () => {
    const health = controller(async () => ({ rows: [{ tables: 0 }] }))

    const error = await rejection(health.readiness())

    expect(error.getResponse()).toMatchObject({
      status: "not_ready",
      checks: { configuration: "ok", database: "unavailable" },
    })
  })

  it("is not ready when the database refuses the query", async () => {
    const health = controller(async () => {
      throw new Error("password authentication failed")
    })

    const error = await rejection(health.readiness())

    // The cause is not leaked to an unauthenticated caller.
    expect(error.getResponse()).toMatchObject({
      status: "not_ready",
      checks: { configuration: "ok", database: "unavailable" },
    })
    expect(JSON.stringify(error.getResponse())).not.toContain("password")
  })

  it("reports liveness without touching the database", async () => {
    let queried = false
    const health = controller(async () => {
      queried = true
      return { rows: [] }
    })

    expect(health.live()).toMatchObject({ status: "ok", environment: "production" })
    expect(queried).toBe(false)
  })
})
