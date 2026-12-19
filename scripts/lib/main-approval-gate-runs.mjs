/**
 * Workflow-run lookup for the main-change approval recheck.
 *
 * `pull_request_target` runs report the pull request's head branch as
 * `head_branch`, not the base branch. Filtering the workflow runs by
 * `branch=main` therefore returned no runs for `staging` -> `main` pull
 * requests. Query by event only and select the run linked to the pull request.
 */

export const MAIN_CHANGE_GATE_RUNS_PAGE_SIZE = 100
export const MAIN_CHANGE_GATE_RUNS_MAX_PAGES = 10

/** API path for one page of `pull_request_target` gate runs. */
export function mainChangeGateRunsPath(page = 1) {
  const number = Number(page)
  if (!Number.isInteger(number) || number < 1) {
    throw new Error(`invalid page: ${page}`)
  }
  return `/actions/workflows/main-change-gate.yml/runs?event=pull_request_target&per_page=${MAIN_CHANGE_GATE_RUNS_PAGE_SIZE}&page=${number}`
}

/** Latest `pull_request_target` gate run linked to a pull request, or null. */
export function selectLatestGateRun(runs, prNumber) {
  const number = Number(prNumber)
  if (!Number.isInteger(number) || number <= 0) return null
  const matching = (Array.isArray(runs) ? runs : []).filter(
    (run) =>
      run?.event === "pull_request_target" &&
      Array.isArray(run?.pull_requests) &&
      run.pull_requests.some((pr) => Number(pr?.number) === number),
  )
  matching.sort((a, b) => {
    const delta = Date.parse(b?.created_at ?? "") - Date.parse(a?.created_at ?? "")
    if (Number.isFinite(delta) && delta !== 0) return delta
    return Number(b?.id ?? 0) - Number(a?.id ?? 0)
  })
  return matching[0] ?? null
}
