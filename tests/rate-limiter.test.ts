import { afterEach, describe, expect, it, vi } from "vitest"

import {
  FixedWindowRateLimiter,
  setRateLimitStore,
  type RateLimitStore,
} from "../server/src/common/rate-limiter"

afterEach(() => {
  setRateLimitStore(null)
})

describe("fixed-window rate limiter", () => {
  it("allows up to the limit and denies the next attempt", async () => {
    const limiter = new FixedWindowRateLimiter("test")
    const options = { windowMs: 60_000, max: 3 }
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      expect((await limiter.check("key", options, 1_000)).allowed).toBe(true)
    }
    const denied = await limiter.check("key", options, 1_000)
    expect(denied.allowed).toBe(false)
    expect(denied.retryAfterSeconds).toBe(60)
  })

  it("starts a fresh window after expiry", async () => {
    const limiter = new FixedWindowRateLimiter("test")
    const options = { windowMs: 1_000, max: 1 }
    expect((await limiter.check("key", options, 0)).allowed).toBe(true)
    expect((await limiter.check("key", options, 500)).allowed).toBe(false)
    expect((await limiter.check("key", options, 1_001)).allowed).toBe(true)
  })

  it("keeps identifiers and IPs in separate buckets", async () => {
    const limiter = new FixedWindowRateLimiter("test")
    const options = { windowMs: 60_000, max: 1 }
    expect((await limiter.check("id:person@example.test", options, 0)).allowed).toBe(true)
    expect((await limiter.check("ip:203.0.113.1", options, 0)).allowed).toBe(true)
    expect((await limiter.check("id:person@example.test", options, 1)).allowed).toBe(false)
  })

  it("resets all buckets", async () => {
    const limiter = new FixedWindowRateLimiter("test")
    const options = { windowMs: 60_000, max: 1 }
    await limiter.check("key", options, 0)
    limiter.reset()
    expect((await limiter.check("key", options, 1)).allowed).toBe(true)
  })

  it("delegates every decision to the configured shared store with a scoped key", async () => {
    const consume = vi.fn(async () => ({ allowed: false, retryAfterSeconds: 17, remaining: 0 }))
    const store: RateLimitStore = { consume }
    setRateLimitStore(store)
    const first = new FixedWindowRateLimiter("market.orders")
    const second = new FixedWindowRateLimiter("market.orders")
    const options = { windowMs: 60_000, max: 2 }

    expect(await first.check("shared-key", options)).toEqual({
      allowed: false,
      retryAfterSeconds: 17,
      remaining: 0,
    })
    expect(await second.check("shared-key", options)).toEqual({
      allowed: false,
      retryAfterSeconds: 17,
      remaining: 0,
    })
    expect(consume).toHaveBeenCalledTimes(2)
    expect(consume).toHaveBeenNthCalledWith(1, "market.orders:shared-key", options)
    expect(consume).toHaveBeenNthCalledWith(2, "market.orders:shared-key", options)
  })

  it("isolates identical action keys across limiter scopes", async () => {
    const buckets = new Map<string, number>()
    const store: RateLimitStore = {
      async consume(key, options) {
        const count = (buckets.get(key) ?? 0) + 1
        buckets.set(key, count)
        return {
          allowed: count <= options.max,
          retryAfterSeconds: count <= options.max ? 0 : 60,
          remaining: Math.max(0, options.max - count),
        }
      },
    }
    setRateLimitStore(store)
    const orders = new FixedWindowRateLimiter("market.orders")
    const jobs = new FixedWindowRateLimiter("services.jobs")
    const options = { windowMs: 60_000, max: 1 }

    expect((await orders.check("user:read", options)).allowed).toBe(true)
    expect((await jobs.check("user:read", options)).allowed).toBe(true)
    expect((await orders.check("user:read", options)).allowed).toBe(false)
    expect((await jobs.check("user:read", options)).allowed).toBe(false)
  })

  it("prefers a constructor store over the active store and preserves allowed results", async () => {
    const activeConsume = vi.fn(async () => ({
      allowed: false,
      retryAfterSeconds: 9,
      remaining: 0,
    }))
    const localConsume = vi.fn(async () => ({
      allowed: true,
      retryAfterSeconds: 0,
      remaining: 4,
    }))
    setRateLimitStore({ consume: activeConsume })
    const limiter = new FixedWindowRateLimiter("local", 10, { consume: localConsume })

    expect(await limiter.check("key", { windowMs: 60_000, max: 5 })).toEqual({
      allowed: true,
      retryAfterSeconds: 0,
      remaining: 4,
    })
    expect(localConsume).toHaveBeenCalledWith("local:key", { windowMs: 60_000, max: 5 })
    expect(activeConsume).not.toHaveBeenCalled()
  })

  it("resets at the exact window boundary", async () => {
    const limiter = new FixedWindowRateLimiter("test")
    const options = { windowMs: 1_000, max: 1 }
    expect((await limiter.check("key", options, 0)).allowed).toBe(true)
    expect((await limiter.check("key", options, 1_000)).allowed).toBe(true)
  })

  it("fails closed when the shared store throws", async () => {
    setRateLimitStore({
      async consume() {
        throw new Error("shared store unavailable")
      },
    })
    const limiter = new FixedWindowRateLimiter("test")
    await expect(limiter.check("key", { windowMs: 60_000, max: 1 })).rejects.toThrow(
      "shared store unavailable",
    )
  })
})
