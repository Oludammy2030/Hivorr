/**
 * Founder approval policy for changes reaching `main`.
 *
 * Every pull request targeting `main` gets a linked issue labelled
 * `main-change`. The founder accepts that exact change by commenting, on the
 * issue, a first line that is exactly `/approve-main <40-hex-head-sha>`.
 * Another author, a different SHA, an unlabelled issue, a stale head SHA, or a
 * source branch other than `staging` is a refusal. The issue stays open while
 * approval is outstanding and closes as completed once the policy is
 * satisfied; a new head SHA reopens it for a fresh approval.
 *
 * Kept free of network and process access so the decision logic can be tested.
 */

export const MAIN_CHANGE_LABEL = "main-change"
export const MAIN_APPROVAL_COMMAND = "/approve-main"
export const MAIN_BRANCH = "main"
export const MAIN_SOURCE_BRANCH = "staging"
export const MAIN_MERGE_CHECK_NAME = "main-change-approval"
export const MAIN_CI_COMPLETE_CHECK_NAME = "ci-complete"
export const MAIN_REQUIRED_CHECK_NAMES = Object.freeze([
  MAIN_MERGE_CHECK_NAME,
  MAIN_CI_COMPLETE_CHECK_NAME,
])
export const MAIN_MERGE_METHOD = "merge"

const APPROVAL_PATTERN = /^\/approve-main\s+([0-9a-f]{40})$/
const SHA_PATTERN = /^[0-9a-f]{40}$/
const MARKER_PATTERN = /<!--\s*main-change-pr:(\d+)\s*-->/
const HEAD_SHA_PATTERN = /\*\*Head SHA:\*\*\s*`([0-9a-f]{40})`/

/** The approved head SHA from a comment body, or null when it is not the command. */
export function parseMainApprovalCommand(body) {
  if (typeof body !== "string") return null
  const firstLine = body.trim().split(/\r?\n/, 1)[0].trim()
  const match = APPROVAL_PATTERN.exec(firstLine)
  return match ? match[1] : null
}

/** Hidden marker that links one approval issue to one pull request. */
export function issueMarker(prNumber) {
  const number = Number(prNumber)
  if (!Number.isInteger(number) || number <= 0) {
    throw new Error(`invalid pull request number: ${prNumber}`)
  }
  return `<!-- main-change-pr:${number} -->`
}

/** Pull request number from an issue body marker, or null. */
export function parseLinkedPrNumber(issue) {
  const match = MARKER_PATTERN.exec(String(issue?.body ?? ""))
  return match ? Number(match[1]) : null
}

/** Head SHA recorded in an issue body, or null. */
export function parseIssueHeadSha(body) {
  const match = HEAD_SHA_PATTERN.exec(String(body ?? ""))
  return match ? match[1] : null
}

function sanitizeInline(value) {
  return String(value ?? "")
    .replace(/\r?\n/g, " ")
    .replace(/<!--/g, "&lt;!--")
    .replace(/-->/g, "--&gt;")
    .trim()
}

/** Render the approval issue body for one pull request. */
export function renderMainChangeIssueBody(input) {
  const { prNumber, prTitle, prUrl, headSha, headRef, baseRef, author } = input ?? {}
  const marker = issueMarker(prNumber)
  const title = sanitizeInline(prTitle) || "(untitled pull request)"
  return [
    marker,
    "",
    "## Main change approval required",
    "",
    `Pull request: #${Number(prNumber)} — ${title}`,
    `URL: ${sanitizeInline(prUrl)}`,
    `Source: \`${sanitizeInline(headRef)}\` → Target: \`${sanitizeInline(baseRef)}\``,
    `Opened by: \`${sanitizeInline(author)}\``,
    "",
    `**Head SHA:** \`${headSha}\``,
    "",
    "`main` is protected. The founder must accept this change on this issue before the pull request may be merged.",
    "",
    "Founder command (first line, exact):",
    "",
    "```text",
    `/approve-main ${headSha}`,
    "```",
    "",
    "The latest founder command on this issue wins. Any new commit on the pull request changes the head SHA and voids an earlier approval.",
    "Only pull requests from `staging` can be approved for `main`.",
    "",
    "After a founder approval is verified, the workflow re-runs the approval gate and merges the pull request into `main` automatically only when the exact approved head SHA is unchanged and the required checks (`main-change-approval` and `ci-complete`) succeed on it. A failed or pending required check leaves the pull request unmerged. Production deployment remains a separate founder-approved `/approve-release` gate.",
    "",
  ].join("\n")
}

/** The linked approval issue for a pull request, ignoring pull requests themselves. */
export function findLinkedMainChangeIssue(issues, prNumber) {
  const number = Number(prNumber)
  if (!Number.isInteger(number) || number <= 0) return null
  const marker = issueMarker(number)
  return (
    (issues ?? []).find(
      (issue) => !issue?.pull_request && String(issue?.body ?? "").includes(marker),
    ) ?? null
  )
}

function labelNames(issue) {
  return (issue?.labels ?? []).map((label) =>
    (typeof label === "string" ? label : (label?.name ?? "")).toLowerCase(),
  )
}

function commentTime(comment) {
  const time = Date.parse(comment?.created_at ?? "")
  return Number.isFinite(time) ? time : 0
}

/**
 * Decide whether a linked issue and its comments authorise this exact change
 * to `main`.
 *
 * The latest founder approval command wins. A founder commenting a new SHA
 * supersedes an earlier approval, and a new pull request head SHA voids an
 * approval for the old head.
 *
 * @returns {{ ok: boolean, issues: string[], approval: object | null }}
 */
export function evaluateMainApproval(input) {
  const {
    issue,
    comments,
    founderLogin,
    prNumber,
    headSha,
    headRef,
    baseRef,
    repository,
    headRepo,
  } = input ?? {}
  const issues = []
  const number = Number(prNumber)

  if (!Number.isInteger(number) || number <= 0) {
    issues.push("prNumber must be a positive integer")
  }
  if (!SHA_PATTERN.test(headSha ?? "")) {
    issues.push("headSha must be a 40-character lowercase hex commit SHA")
  }
  if (!founderLogin) {
    issues.push("the founder GitHub login is not configured")
  }
  if (baseRef !== MAIN_BRANCH) {
    issues.push(`the pull request must target ${MAIN_BRANCH}`)
  }
  if (headRef !== MAIN_SOURCE_BRANCH) {
    issues.push(`main changes must come from ${MAIN_SOURCE_BRANCH}, not ${headRef ?? "(unknown)"}`)
  }
  if (repository && String(headRepo ?? "").toLowerCase() !== String(repository).toLowerCase()) {
    issues.push(`the pull request head must be a branch in ${repository}, not a fork`)
  }
  if (!issue) {
    issues.push(`no ${MAIN_CHANGE_LABEL} issue was found for pull request #${number}`)
    return { ok: false, issues, approval: null }
  }
  if (issue.pull_request) {
    issues.push("the linked item is a pull request, not an approval issue")
  }

  const labels = labelNames(issue)
  if (!labels.includes(MAIN_CHANGE_LABEL)) {
    issues.push(`the issue does not carry the ${MAIN_CHANGE_LABEL} label`)
  }
  if (
    Number.isInteger(number) &&
    number > 0 &&
    !String(issue.body ?? "").includes(issueMarker(number))
  ) {
    issues.push(`the issue is not linked to pull request #${number}`)
  }
  if (!String(issue.body ?? "").includes(headSha ?? "")) {
    issues.push("the issue body does not reference the current pull request head SHA")
  }

  const founder = String(founderLogin ?? "").toLowerCase()
  const founderComments = (comments ?? [])
    .filter((comment) => String(comment?.user?.login ?? "").toLowerCase() === founder)
    .sort((a, b) => {
      const delta = commentTime(a) - commentTime(b)
      if (delta !== 0) return delta
      return Number(a?.id ?? 0) - Number(b?.id ?? 0)
    })

  const commands = founderComments
    .map((comment) => ({
      comment,
      sha: parseMainApprovalCommand(comment.body),
    }))
    .filter((entry) => entry.sha !== null)

  const latest = commands.at(-1)
  if (!latest) {
    issues.push(`the founder has not commented ${MAIN_APPROVAL_COMMAND} <head-sha> on this issue`)
    return { ok: false, issues, approval: null }
  }

  const approval = {
    issueNumber: issue.number,
    commentId: latest.comment.id,
    login: latest.comment.user?.login ?? null,
    sha: latest.sha,
    prNumber: number,
    createdAt: latest.comment.created_at ?? null,
  }

  if (latest.sha !== headSha) {
    issues.push(
      `the latest founder approval is for ${latest.sha}, not the current pull request head ${headSha}`,
    )
  }

  return { ok: issues.length === 0, issues, approval }
}

/**
 * GitHub issue state transition for a linked approval issue.
 *
 * The issue is open while approval is outstanding and closed as completed once
 * the approval policy is satisfied. An issue closed without a valid approval
 * (or closed for an earlier head SHA) is reopened.
 *
 * @returns {"close" | "reopen" | "none"}
 */
export function mainChangeIssueStateAction(issue, approvalResult) {
  if (!issue) return "none"
  const closed = String(issue.state ?? "").toLowerCase() === "closed"
  if (approvalResult?.ok) return closed ? "none" : "close"
  return closed ? "reopen" : "none"
}

/**
 * Decide whether the required check runs on the approved head allow an
 * automatic merge. Required checks are the rerun `main-change-approval` gate
 * check and CI's `ci-complete` aggregate; unrelated workflow checks (for
 * example staging deployment jobs) do not block a main promotion.
 *
 * `pending` is true only while a required check is still running and no
 * required check has failed. Any completed required check without `success`
 * refuses; every required check must have at least one successful run.
 *
 * @returns {{ ok: boolean, pending: boolean, issues: string[] }}
 */
export function evaluateMainMergeChecks(checkRuns) {
  const runs = Array.isArray(checkRuns) ? checkRuns.filter(Boolean) : []
  if (runs.length === 0) {
    return {
      ok: false,
      pending: false,
      issues: ["no check runs were found for the approved head SHA"],
    }
  }

  const pendingIssues = []
  const failureIssues = []
  const passed = new Set()

  for (const run of runs) {
    const name = String(run?.name ?? "")
    if (!MAIN_REQUIRED_CHECK_NAMES.includes(name)) continue
    const status = String(run?.status ?? "")
    const conclusion = String(run?.conclusion ?? "")

    if (status !== "completed") {
      pendingIssues.push(`required check ${name} is ${status || "not completed"}`)
      continue
    }
    if (conclusion !== "success") {
      failureIssues.push(`required check ${name} concluded ${conclusion || "without success"}`)
      continue
    }
    passed.add(name)
  }

  if (failureIssues.length > 0) {
    return {
      ok: false,
      pending: false,
      issues: [...failureIssues, ...pendingIssues],
    }
  }
  if (pendingIssues.length > 0) {
    return { ok: false, pending: true, issues: pendingIssues }
  }
  const missing = MAIN_REQUIRED_CHECK_NAMES.filter((name) => !passed.has(name))
  if (missing.length > 0) {
    return {
      ok: false,
      pending: false,
      issues: missing.map(
        (name) => `no successful ${name} check run was found for the approved head SHA`,
      ),
    }
  }
  return { ok: true, pending: false, issues: [] }
}

/**
 * Decide whether the verified founder approval may be auto-merged now.
 *
 * @returns {{ ok: boolean, issues: string[] }}
 */
export function evaluateMainAutoMerge(input) {
  const { approvalResult, gateRun, pullRequest, headSha, repository, checkRuns } = input ?? {}
  const issues = []

  if (!approvalResult?.ok || approvalResult.approval?.sha !== headSha) {
    issues.push("the founder approval policy is not satisfied for the current head SHA")
  }
  if (!SHA_PATTERN.test(headSha ?? "")) {
    issues.push("the approved head SHA is missing or invalid")
  }
  if (!gateRun) {
    issues.push("the main-change gate run is missing")
  } else if (gateRun.status !== "completed" || gateRun.conclusion !== "success") {
    issues.push(
      `the main-change gate run is ${gateRun.status ?? "unknown"} / ${
        gateRun.conclusion ?? "unknown"
      }, not completed successfully`,
    )
  }
  if (!pullRequest) {
    issues.push("the pull request is missing")
  } else {
    if (pullRequest.state !== "open") {
      issues.push("the pull request is not open")
    }
    if (pullRequest.merged === true || pullRequest.merged_at) {
      issues.push("the pull request is already merged")
    }
    if (pullRequest.draft === true) {
      issues.push("the pull request is a draft")
    }
    if (pullRequest.base?.ref !== MAIN_BRANCH) {
      issues.push(`the pull request base is not ${MAIN_BRANCH}`)
    }
    if (pullRequest.head?.ref !== MAIN_SOURCE_BRANCH) {
      issues.push(`the pull request head is not ${MAIN_SOURCE_BRANCH}`)
    }
    if (pullRequest.head?.sha !== headSha) {
      issues.push("the pull request head SHA no longer matches the approved head")
    }
    if (
      repository &&
      String(pullRequest.head?.repo?.full_name ?? "").toLowerCase() !==
        String(repository).toLowerCase()
    ) {
      issues.push(`the pull request head must be in ${repository}, not a fork`)
    }
    if (pullRequest.mergeable === false) {
      issues.push("the pull request is not mergeable (conflict or blocked state)")
    }
    if (
      approvalResult?.approval?.prNumber !== undefined &&
      pullRequest.number !== undefined &&
      Number(approvalResult.approval.prNumber) !== Number(pullRequest.number)
    ) {
      issues.push("the founder approval is for a different pull request")
    }
  }

  const checks = evaluateMainMergeChecks(checkRuns)
  if (!checks.ok) issues.push(...checks.issues)

  return { ok: issues.length === 0, issues }
}
