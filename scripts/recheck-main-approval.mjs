#!/usr/bin/env node
// Re-run the main-change PR gate and auto-merge after the founder approves.
//
// Triggered by `issue_comment` on the trusted base branch. It ignores every
// comment that is not a founder `/approve-main` command on a `main-change`
// issue, re-evaluates the policy against the linked open pull request, and only
// when the policy is satisfied:
//   1. re-runs the latest `pull_request_target` gate run for that PR and waits
//      for the rerun to complete successfully;
//   2. waits for the required check runs (`main-change-approval` and
//      `ci-complete`) on the exact approved head SHA to complete with
//      `conclusion: success`; unrelated workflow checks (for example staging
//      deployment jobs) do not block a main promotion;
//   3. re-checks the open pull request and merges it via the GitHub API with
//      the approved `sha` as a guard;
//   4. closes the approval issue as completed only after the merge succeeds.
// A non-founder comment, stale approval, failed or pending check, changed head
// or merge refusal leaves the pull request unmerged and the approval issue
// open. Production deployment is not triggered here; it remains the separate
// founder-approved `/approve-release` release gate.
//
// Required environment:
//   GITHUB_TOKEN, GITHUB_REPOSITORY, FOUNDER_GITHUB_LOGIN, ISSUE_NUMBER,
//   COMMENT_BODY, COMMENT_AUTHOR

import {
  MAIN_CHANGE_LABEL,
  MAIN_MERGE_METHOD,
  evaluateMainApproval,
  evaluateMainAutoMerge,
  evaluateMainMergeChecks,
  mainChangeIssueStateAction,
  parseLinkedPrNumber,
  parseMainApprovalCommand,
} from "./lib/main-approval.mjs"
import {
  MAIN_CHANGE_GATE_RUNS_MAX_PAGES,
  MAIN_CHANGE_GATE_RUNS_PAGE_SIZE,
  mainChangeGateRunsPath,
  selectLatestGateRun,
} from "./lib/main-approval-gate-runs.mjs"

const RECHECK_POLL_INTERVAL_MS = 5000
const PRE_RERUN_TIMEOUT_MS = 2 * 60 * 1000
const RERUN_TIMEOUT_MS = 5 * 60 * 1000
const CHECKS_TIMEOUT_MS = 5 * 60 * 1000

const token = process.env.GITHUB_TOKEN
const repository = process.env.GITHUB_REPOSITORY
const founderLogin = process.env.FOUNDER_GITHUB_LOGIN
const issueNumberRaw = process.env.ISSUE_NUMBER
const commentBody = process.env.COMMENT_BODY
const commentAuthor = process.env.COMMENT_AUTHOR

if (
  !token ||
  !repository ||
  !founderLogin ||
  !issueNumberRaw ||
  commentBody === undefined ||
  !commentAuthor
) {
  console.error(
    "recheck-main-approval: missing GITHUB_TOKEN, GITHUB_REPOSITORY, FOUNDER_GITHUB_LOGIN, ISSUE_NUMBER, COMMENT_BODY or COMMENT_AUTHOR",
  )
  process.exit(2)
}

if (String(commentAuthor).toLowerCase() !== String(founderLogin).toLowerCase()) {
  console.log("recheck-main-approval: ignored - comment author is not the founder")
  process.exit(0)
}

if (parseMainApprovalCommand(commentBody) === null) {
  console.log("recheck-main-approval: ignored - not an /approve-main command")
  process.exit(0)
}

const issueNumber = Number(issueNumberRaw)
if (!Number.isInteger(issueNumber) || issueNumber <= 0) {
  console.error(`recheck-main-approval: ISSUE_NUMBER is not a positive integer: ${issueNumberRaw}`)
  process.exit(2)
}

const api = `https://api.github.com/repos/${repository}`

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function request(method, path, body) {
  const response = await fetch(`${api}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "hivorr-main-change-gate",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) {
    throw new Error(`${method} ${path}: HTTP ${response.status} ${await response.text()}`)
  }
  if (response.status === 204) return null
  const text = await response.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

async function listComments(number) {
  const comments = []
  for (let page = 1; page <= 10; page += 1) {
    const batch = await request("GET", `/issues/${number}/comments?per_page=100&page=${page}`)
    if (!Array.isArray(batch) || batch.length === 0) break
    comments.push(...batch)
    if (batch.length < 100) break
  }
  return comments
}

function labelNames(issue) {
  return (issue?.labels ?? []).map((label) =>
    (typeof label === "string" ? label : (label?.name ?? "")).toLowerCase(),
  )
}

async function findLatestGateRun(prNumber) {
  for (let page = 1; page <= MAIN_CHANGE_GATE_RUNS_MAX_PAGES; page += 1) {
    const data = await request("GET", mainChangeGateRunsPath(page))
    const runs = Array.isArray(data?.workflow_runs) ? data.workflow_runs : []
    const run = selectLatestGateRun(runs, prNumber)
    if (run) return run
    if (runs.length < MAIN_CHANGE_GATE_RUNS_PAGE_SIZE) break
  }
  return null
}

async function waitForRun(runId, predicate, timeoutMs, message) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const run = await request("GET", `/actions/runs/${runId}`)
    if (predicate(run)) return run
    if (Date.now() >= deadline) throw new Error(message)
    await sleep(RECHECK_POLL_INTERVAL_MS)
  }
}

async function listCheckRuns(headSha) {
  const runs = []
  for (let page = 1; page <= 10; page += 1) {
    const data = await request("GET", `/commits/${headSha}/check-runs?per_page=100&page=${page}`)
    const batch = Array.isArray(data?.check_runs) ? data.check_runs : []
    if (batch.length === 0) break
    runs.push(...batch)
    if (batch.length < 100) break
  }
  return runs
}

async function waitForChecksGreen(headSha) {
  const deadline = Date.now() + CHECKS_TIMEOUT_MS
  for (;;) {
    const evaluation = evaluateMainMergeChecks(await listCheckRuns(headSha))
    if (evaluation.ok) return evaluation
    if (!evaluation.pending) {
      throw new Error(`automatic merge refused: ${evaluation.issues.join("; ")}`)
    }
    if (Date.now() >= deadline) {
      throw new Error(
        `automatic merge refused: checks still pending after timeout (${evaluation.issues.join("; ")})`,
      )
    }
    await sleep(RECHECK_POLL_INTERVAL_MS)
  }
}

try {
  const issue = await request("GET", `/issues/${issueNumber}`)
  if (issue?.pull_request) {
    console.log("recheck-main-approval: ignored - comment is on a pull request, not an issue")
    process.exit(0)
  }
  if (!labelNames(issue).includes(MAIN_CHANGE_LABEL)) {
    console.log(
      `recheck-main-approval: ignored - issue #${issueNumber} is not labelled ${MAIN_CHANGE_LABEL}`,
    )
    process.exit(0)
  }
  const prNumber = parseLinkedPrNumber(issue)
  if (!prNumber) {
    console.log("recheck-main-approval: ignored - issue has no linked pull request marker")
    process.exit(0)
  }

  const pr = await request("GET", `/pulls/${prNumber}`)
  if (!pr || pr.state !== "open" || pr.merged) {
    console.log(`recheck-main-approval: ignored - PR #${prNumber} is not open`)
    process.exit(0)
  }

  const comments = await listComments(issue.number)
  const result = evaluateMainApproval({
    issue,
    comments,
    founderLogin,
    prNumber,
    headSha: pr.head?.sha,
    headRef: pr.head?.ref,
    baseRef: pr.base?.ref,
    repository,
    headRepo: pr.head?.repo?.full_name,
  })

  if (!result.ok) {
    console.log("recheck-main-approval: approval is not satisfied yet; not re-running the gate")
    for (const item of result.issues) console.log(`- ${item}`)
    process.exit(0)
  }

  let run = await findLatestGateRun(prNumber)
  if (!run) {
    console.error(
      `recheck-main-approval: ERROR - no pull_request_target gate run found for PR #${prNumber}`,
    )
    process.exit(1)
  }

  if (run.status !== "completed") {
    run = await waitForRun(
      run.id,
      (candidate) => candidate.status === "completed",
      PRE_RERUN_TIMEOUT_MS,
      `latest gate run ${run.id} for PR #${prNumber} is still ${run.status}; cannot re-run yet`,
    )
  }

  const previousAttempt = Number(run.run_attempt ?? 1)
  await request("POST", `/actions/runs/${run.id}/rerun`, {})
  const completedRun = await waitForRun(
    run.id,
    (candidate) =>
      Number(candidate.run_attempt ?? 1) > previousAttempt && candidate.status === "completed",
    RERUN_TIMEOUT_MS,
    `re-run gate run ${run.id} for PR #${prNumber} did not complete within the timeout`,
  )
  if (completedRun.conclusion !== "success") {
    throw new Error(
      `re-run gate run ${run.id} for PR #${prNumber} concluded ${
        completedRun.conclusion ?? "unknown"
      }, not success; PR left unmerged`,
    )
  }

  await waitForChecksGreen(pr.head.sha)

  const freshPr = await request("GET", `/pulls/${prNumber}`)
  const checkRuns = await listCheckRuns(pr.head.sha)
  const decision = evaluateMainAutoMerge({
    approvalResult: result,
    gateRun: completedRun,
    pullRequest: freshPr,
    headSha: pr.head.sha,
    repository,
    checkRuns,
  })
  if (!decision.ok) {
    throw new Error(`automatic merge refused: ${decision.issues.join("; ")}`)
  }

  const merge = await request("PUT", `/pulls/${prNumber}/merge`, {
    sha: pr.head.sha,
    merge_method: MAIN_MERGE_METHOD,
  })
  if (!merge?.merged) {
    throw new Error(`GitHub did not confirm the automatic merge of PR #${prNumber}`)
  }

  const issueAction = mainChangeIssueStateAction(issue, result)
  if (issueAction === "close" || issueAction === "reopen") {
    await request("PATCH", `/issues/${issue.number}`, {
      state: issueAction === "close" ? "closed" : "open",
      state_reason: issueAction === "close" ? "completed" : "reopened",
    })
    console.log(
      `recheck-main-approval: ${issueAction === "close" ? "closed" : "reopened"} approval issue #${issue.number}`,
    )
  }

  console.log(
    `recheck-main-approval: OK - re-ran gate run ${run.id}, auto-merged PR #${prNumber} at approved head ${pr.head.sha} as ${merge.sha}, issue #${issue.number}`,
  )
} catch (error) {
  console.error(
    `recheck-main-approval: ERROR - ${error instanceof Error ? error.message : String(error)}`,
  )
  process.exit(2)
}
