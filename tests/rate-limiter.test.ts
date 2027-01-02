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
    const limiter = new FixedWindowRateLimiter()
    const options = { windowMs: 60_000, max: 3 }
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      expect((await limiter.check("key", options, 1_000)).allowed).toBe(true)
    }
    const denied = await limiter.check("key", options, 1_000)
    expect(denied.allowed).toBe(false)
    expect(denied.retryAfterSeconds).toBe(60)
  })

  it("starts a fresh window after expiry", async () => {
    const limiter = new FixedWindowRateLimiter()
    const options = { windowMs: 1_000, max: 1 }
    expect((await limiter.check("key", options, 0)).allowed).toBe(true)
    expect((await limiter.check("key", options, 500)).allowed).toBe(false)
    expect((await limiter.check("key", options, 1_001)).allowed).toBe(true)
  })

  it("keeps identifiers and IPs in separate buckets", async () => {
    const limiter = new FixedWindowRateLimiter()
    const options = { windowMs: 60_000, max: 1 }
    expect((await limiter.check("id:person@example.test", options, 0)).allowed).toBe(true)
    expect((await limiter.check("ip:203.0.113.1", options, 0)).allowed).toBe(true)
    expect((await limiter.check("id:person@example.test", options, 1)).allowed).toBe(false)
  })

  it("resets all buckets", async () => {
    const limiter = new FixedWindowRateLimiter()
    const options = { windowMs: 60_000, max: 1 }
    await limiter.check("key", options, 0)
    limiter.reset()
    expect((await limiter.check("key", options, 1)).allowed).toBe(true)
  })

  it("delegates every decision to the configured shared store", async () => {
    const consume = vi.fn(async () => ({ allowed: false, retryAfterSeconds: 17, remaining: 0 }))
    const store: RateLimitStore = { consume }
    setRateLimitStore(store)
    const first = new FixedWindowRateLimiter()
    const second = new FixedWindowRateLimiter()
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
    expect(consume).toHaveBeenNthCalledWith(1, "shared-key", options)
    expect(consume).toHaveBeenNthCalledWith(2, "shared-key", options)
  })

  it("fails closed when the shared store throws", async () => {
    setRateLimitStore({
      async consume() {
        throw new Error("shared store unavailable")
      },
    })
    const limiter = new FixedWindowRateLimiter()
    await expect(limiter.check("key", { windowMs: 60_000, max: 1 })).rejects.toThrow(
      "shared store unavailable",
    )
  })
})
