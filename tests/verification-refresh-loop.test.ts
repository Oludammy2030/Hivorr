import { describe, expect, it } from "vitest"

import { createRefreshLoop } from "../src/features/profile/verification/refresh-loop"

/**
 * A refresh that races itself loses writes.
 *
 * The verification screen refreshes on mount, after every action and on a poll.
 * When two refreshes overlap, the one that started *before* an action can
 * resolve *after* the one that started after it and write the older snapshot
 * last — the lane a user just started flips back to "not started".
 */
function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

describe("createRefreshLoop", () => {
  it("does not start a second load while one is running", async () => {
    const first = deferred()
    let loads = 0
    const refresh = createRefreshLoop(async () => {
      loads += 1
      if (loads === 1) await first.promise
    })

    const a = refresh()
    const b = refresh()
    await flush()
    expect(loads).toBe(1)

    first.resolve()
    await Promise.all([a, b])
    expect(loads).toBe(2)
  })

  it("coalesces every caller during a run into one follow-up", async () => {
    const first = deferred()
    let loads = 0
    const refresh = createRefreshLoop(async () => {
      loads += 1
      if (loads === 1) await first.promise
    })

    const initial = refresh()
    const during = [refresh(), refresh(), refresh(), refresh()]
    await flush()
    expect(loads).toBe(1)

    first.resolve()
    await Promise.all([initial, ...during])
    expect(loads).toBe(2)
  })

  it("applies the newest load, never a snapshot taken before an action", async () => {
    // Each load reads a version that the test advances between calls, the way
    // a start request commits between two refreshes.
    let version = 0
    let applied = -1
    const slow = deferred()
    let loads = 0
    const refresh = createRefreshLoop(async () => {
      loads += 1
      const seen = version
      if (loads === 1) await slow.promise
      applied = seen
    })

    const mount = refresh()
    version = 1 // the start request commits while the mount load is in flight
    const afterAction = refresh()

    slow.resolve()
    await Promise.all([mount, afterAction])

    expect(loads).toBe(2)
    expect(applied).toBe(1)
  })

  it("runs a new follow-up when a call arrives during the follow-up", async () => {
    const first = deferred()
    const second = deferred()
    let loads = 0
    const refresh = createRefreshLoop(async () => {
      loads += 1
      if (loads === 1) await first.promise
      if (loads === 2) await second.promise
    })

    const a = refresh()
    const b = refresh()
    await flush()
    expect(loads).toBe(1)

    first.resolve()
    await flush()
    expect(loads).toBe(2)

    const c = refresh()
    second.resolve()
    await Promise.all([a, b, c])
    expect(loads).toBe(3)
  })

  it("surfaces a failure to its caller without wedging the loop", async () => {
    let loads = 0
    const refresh = createRefreshLoop(async () => {
      loads += 1
      if (loads === 1) throw new Error("lane read failed")
    })

    await expect(refresh()).rejects.toThrow("lane read failed")
    await expect(refresh()).resolves.toBeUndefined()
    expect(loads).toBe(2)
  })

  it("does not turn a failed in-flight load into a lost follow-up", async () => {
    const first = deferred()
    let loads = 0
    const refresh = createRefreshLoop(async () => {
      loads += 1
      if (loads === 1) await first.promise
    })

    const a = refresh()
    const b = refresh()
    await flush()

    first.reject(new Error("network"))
    await expect(a).rejects.toThrow("network")
    await expect(b).resolves.toBeUndefined()
    expect(loads).toBe(2)
  })

  it("does not start a duplicate load when a reaction refreshes before the follow-up is queued", async () => {
    const first = deferred()
    const second = deferred()
    let loads = 0
    let active = 0
    let maxActive = 0
    const refresh = createRefreshLoop(async () => {
      loads += 1
      active += 1
      maxActive = Math.max(maxActive, active)
      try {
        if (loads === 1) await first.promise
        if (loads === 2) await second.promise
      } finally {
        active -= 1
      }
    })

    const initial = refresh()
    const raced = initial.then(() => refresh())
    const followUp = refresh()
    await flush()
    expect(loads).toBe(1)

    first.resolve()
    await flush()
    expect(loads).toBe(2)
    expect(maxActive).toBe(1)

    second.resolve()
    await Promise.all([initial, raced, followUp])
    expect(loads).toBe(2)
    expect(maxActive).toBe(1)
  })

  it("does not start a duplicate load when a reaction refreshes after the follow-up is queued", async () => {
    const first = deferred()
    const second = deferred()
    let loads = 0
    let active = 0
    let maxActive = 0
    const refresh = createRefreshLoop(async () => {
      loads += 1
      active += 1
      maxActive = Math.max(maxActive, active)
      try {
        if (loads === 1) await first.promise
        if (loads === 2) await second.promise
      } finally {
        active -= 1
      }
    })

    const initial = refresh()
    const followUp = refresh()
    const raced = initial.then(() => refresh())
    await flush()
    expect(loads).toBe(1)

    first.resolve()
    await flush()
    expect(loads).toBe(2)
    expect(maxActive).toBe(1)

    second.resolve()
    await Promise.all([initial, raced, followUp])
    expect(loads).toBe(2)
    expect(maxActive).toBe(1)
  })

  it("turns a synchronous loader throw into a rejected promise and recovers", async () => {
    let loads = 0
    const refresh = createRefreshLoop((): Promise<void> => {
      loads += 1
      if (loads === 1) throw new Error("sync lane read failed")
      return Promise.resolve()
    })

    await expect(refresh()).rejects.toThrow("sync lane read failed")
    await expect(refresh()).resolves.toBeUndefined()
    expect(loads).toBe(2)
  })

  it("invokes a synchronous-throwing loader eagerly before returning a rejected promise", async () => {
    let loads = 0
    const refresh = createRefreshLoop((): Promise<void> => {
      loads += 1
      throw new Error("sync lane read failed")
    })

    const pending = refresh()
    expect(loads).toBe(1)
    expect(pending).toBeInstanceOf(Promise)
    await expect(pending).rejects.toThrow("sync lane read failed")
  })
})
