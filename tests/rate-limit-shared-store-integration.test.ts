import { createHash } from "node:crypto"
import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import { PostgresRateLimitStore } from "../server/src/db/rate-limit-store"

/**
 * G4-009 EP-02 M-02 real-PostgreSQL integration: two API-style store instances
 * (independent pools) share one fixed-window counter atomically.
 * Skipped when no test database is configured.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
vi.setConfig({ testTimeout: 60_000 })

const databaseName = `hivorr_rate_limit_shared_test_${Date.now()}`

function bucketKey(key: string): string {
  return createHash("sha256").update(key).digest("hex")
}

let admin: Client
let db: Client
let poolA: Pool
let poolB: Pool
let storeA: PostgresRateLimitStore
let storeB: PostgresRateLimitStore

beforeAll(async () => {
  admin = new Client({ connectionString: baseUrl })
  await admin.connect()
  await admin.query(`create database "${databaseName}"`)
  const url = new URL(baseUrl!)
  url.pathname = `/${databaseName}`
  db = new Client({ connectionString: url.toString() })
  await db.connect()

  const migrationsDirectory = path.join(process.cwd(), "supabase", "migrations")
  for (const file of readdirSync(migrationsDirectory)
    .filter((entry) => entry.endsWith(".sql"))
    .sort()) {
    await db.query(readFileSync(path.join(migrationsDirectory, file), "utf8"))
  }

  poolA = new Pool({ connectionString: url.toString(), max: 4 })
  poolB = new Pool({ connectionString: url.toString(), max: 4 })
  storeA = new PostgresRateLimitStore(poolA)
  storeB = new PostgresRateLimitStore(poolB)
}, 120_000)

afterAll(async () => {
  if (poolA) await poolA.end()
  if (poolB) await poolB.end()
  if (db) await db.end()
  if (admin) {
    await admin.query(`drop database if exists "${databaseName}" with (force)`)
    await admin.end()
  }
})

describeIntegration("shared rate limit store integration (EP-02 M-02)", () => {
  it("shares one fixed window across independent store instances and resets after expiry", async () => {
    const options = { windowMs: 60_000, max: 2 }
    const key = `shared-window-${Date.now()}`
    expect(await storeA.consume(key, options)).toEqual({
      allowed: true,
      retryAfterSeconds: 0,
      remaining: 1,
    })
    expect(await storeB.consume(key, options)).toEqual({
      allowed: true,
      retryAfterSeconds: 0,
      remaining: 0,
    })
    const denied = await storeA.consume(key, options)
    expect(denied.allowed).toBe(false)
    expect(denied.remaining).toBe(0)
    expect(denied.retryAfterSeconds).toBeGreaterThanOrEqual(1)
    expect((await storeB.consume(key, options)).allowed).toBe(false)

    expect((await storeA.consume(`${key}-other`, options)).allowed).toBe(true)

    await db.query(
      `update platform.rate_limit_buckets
          set reset_at = now() - interval '1 second'
        where limit_key = $1`,
      [bucketKey(key)],
    )
    expect((await storeB.consume(key, options)).allowed).toBe(true)
  })

  it("atomically limits concurrent calls across two store instances", async () => {
    const options = { windowMs: 60_000, max: 3 }
    const key = `shared-concurrent-${Date.now()}`
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        (index % 2 === 0 ? storeA : storeB).consume(key, options),
      ),
    )
    expect(results.filter((result) => result.allowed)).toHaveLength(3)
    expect(results.filter((result) => !result.allowed)).toHaveLength(7)
    const row = await db.query<{ count: number }>(
      "select count from platform.rate_limit_buckets where limit_key = $1",
      [bucketKey(key)],
    )
    expect(row.rows[0]?.count).toBe(3)
  })
})
