/**
 * Single-flight refresh with one coalesced follow-up.
 *
 * A screen that refreshes on mount, after every action and on a poll can have
 * several refreshes in flight at once. Applying whichever response lands last
 * lets a snapshot taken *before* an action overwrite the snapshot taken after
 * it, which makes a lane a user just started fall back to "not started".
 *
 * Serialising instead of racing removes that class of bug. A call made while a
 * load is running waits for it and then runs once more; every caller that
 * arrives during that window shares the same follow-up, so a slow API cannot
 * build a queue of stale reads.
 */
export function createRefreshLoop(load: () => Promise<void>): () => Promise<void> {
  let inFlight: Promise<void> | null = null
  let followUp: Promise<void> | null = null

  function start(): Promise<void> {
    let loading: Promise<void>
    try {
      loading = Promise.resolve(load())
    } catch (error) {
      loading = Promise.reject(error)
    }
    const run = loading.finally(() => {
      // Only the run that still owns the slot may clear it.
      if (inFlight === run) inFlight = null
    })
    inFlight = run
    return run
  }

  return function refresh(): Promise<void> {
    if (followUp !== null) return followUp
    if (!inFlight) return start()
    followUp ??= inFlight
      .catch(() => undefined)
      .then(() => {
        followUp = null
        return start()
      })
    return followUp
  }
}
