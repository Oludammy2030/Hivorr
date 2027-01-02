import { createHash } from "node:crypto"

import { describe, expect, it, vi } from "vitest"

import { PostgresRateLimitStore } from "../server/src/db/rate-limit-store"

function expectedHash(key: string): string {
  return createHash("sha256").update(key).digest("hex")
}

describe("PostgresRateLimitStore", () => {
  it("hashes the scoped key and maps the consume function result", async () => {
    const query = vi.fn(async () => ({
      rows: [{ allowed: true, retry_after_seconds: 0, remaining: 2 }],
    }))
    const store = new PostgresRateLimitStore({ query } as never)
    const options = { windowMs: 60_000, max: 3 }

    await expect(store.consume("wallet:user:withdraw", options)).resolves.toEqual({
      allowed: true,
      retryAfterSeconds: 0,
      remaining: 2,
    })
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("platform.consume_rate_limit($1, $2, $3)"),
      [expectedHash("wallet:user:withdraw"), 60_000, 3],
    )
    const storedKey = (query.mock.calls[0]?.[1] as unknown[] | undefined)?.[0]
    expect(typeof storedKey).toBe("string")
    expect(storedKey).toHaveLength(64)
  })

  it("maps allowed false and numeric fields", async () => {
    const store = new PostgresRateLimitStore({
      query: async () => ({
        rows: [{ allowed: false, retry_after_seconds: "17", remaining: 0 }],
      }),
    } as never)
    await expect(store.consume("key", { windowMs: 60_000, max: 1 })).resolves.toEqual({
      allowed: false,
      retryAfterSeconds: 17,
      remaining: 0,
    })
  })

  it("fails closed with 503 when the function returns no row", async () => {
    const store = new PostgresRateLimitStore({
      query: async () => ({ rows: [] }),
    } as never)
    await expect(store.consume("key", { windowMs: 60_000, max: 1 })).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      statusCode: 503,
    })
  })

  it("fails closed with 503 when the pool query rejects", async () => {
    const store = new PostgresRateLimitStore({
      query: async () => {
        throw new Error("connection terminated")
      },
    } as never)
    await expect(store.consume("key", { windowMs: 60_000, max: 1 })).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      statusCode: 503,
    })
  })
})
