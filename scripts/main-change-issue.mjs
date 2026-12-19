#!/usr/bin/env node
// Create or update the founder-approval issue for a pull request targeting main.
//
// One issue per pull request, linked by a hidden marker in the issue body. The
// issue carries the current head SHA and the exact founder command. When a new
// commit changes the head SHA, the body is updated and a comment records that
// the earlier approval is void. The issue closes as completed once the founder
// approval policy is satisfied and reopens if the head changes or a closed
// issue has no valid approval.
//
// This script never checks out or executes pull request code; it only runs from
// the trusted base branch. Pull request text is passed through environment
// variables, never interpolated into a shell.
//
// Required environment:
//   GITHUB_TOKEN, GITHUB_REPOSITORY, FOUNDER_GITHUB_LOGIN, PR_NUMBER, PR_TITLE,
//   PR_URL, PR_HEAD_SHA, PR_HEAD_REF, PR_BASE_REF, PR_HEAD_REPO, PR_AUTHOR

import { appendFileSync } from "node:fs"

import {
  MAIN_CHANGE_LABEL,
  evaluateMainApproval,
  findLinkedMainChangeIssue,
  mainChangeIssueStateAction,
  parseIssueHeadSha,
  renderMainChangeIssueBody,
} from "./lib/main-approval.mjs"

const token = process.env.GITHUB_TOKEN
const repository = process.env.GITHUB_REPOSITORY
const founderLogin = process.env.FOUNDER_GITHUB_LOGIN
const prNumberRaw = process.env.PR_NUMBER
const prTitle = process.env.PR_TITLE
const prUrl = process.env.PR_URL
const headSha = process.env.PR_HEAD_SHA
const headRef = process.env.PR_HEAD_REF
const baseRef = process.env.PR_BASE_REF
const headRepo = process.env.PR_HEAD_REPO
const author = process.env.PR_AUTHOR

if (
  !token ||
  !repository ||
  !founderLogin ||
  !prNumberRaw ||
  prTitle === undefined ||
  !prUrl ||
  !headSha ||
  !headRef ||
  !baseRef ||
  !headRepo ||
  !author
) {
  console.error(
    "main-change-issue: missing GITHUB_TOKEN, GITHUB_REPOSITORY, FOUNDER_GITHUB_LOGIN, PR_NUMBER, PR_TITLE, PR_URL, PR_HEAD_SHA, PR_HEAD_REF, PR_BASE_REF, PR_HEAD_REPO or PR_AUTHOR",
  )
  process.exit(2)
}

if (!/^[1-9]\d*$/.test(prNumberRaw)) {
  console.error(`main-change-issue: PR_NUMBER is not a positive integer: ${prNumberRaw}`)
  process.exit(2)
}

if (baseRef !== "main") {
  console.log(`main-change-issue: PR #${prNumberRaw} targets ${baseRef}, not main; nothing to do`)
  process.exit(0)
}

const prNumber = Number(prNumberRaw)
const api = `https://api.github.com/repos/${repository}`

async function request(method, path, body, { allowStatuses = [] } = {}) {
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
  if (allowStatuses.includes(response.status)) {
    return null
  }
  if (!response.ok) {
    throw new Error(`${method} ${path}: HTTP ${response.status} ${await response.text()}`)
  }
  if (response.status === 204) return null
  const text = await response.text()
  if (!text) return null
  return JSON.parse(text)
}

async function listAllIssues() {
  const issues = []
  for (let page = 1; page <= 20; page += 1) {
    const batch = await request("GET", `/issues?state=all&per_page=100&page=${page}`)
    if (!Array.isArray(batch) || batch.length === 0) break
    issues.push(...batch)
    if (batch.length < 100) break
  }
  return issues
}

async function listComments(issueNumber) {
  const comments = []
  for (let page = 1; page <= 10; page += 1) {
    const batch = await request("GET", `/issues/${issueNumber}/comments?per_page=100&page=${page}`)
    if (!Array.isArray(batch) || batch.length === 0) break
    comments.push(...batch)
    if (batch.length < 100) break
  }
  return comments
}

async function ensureLabel() {
  const existing = await request(
    "GET",
    `/labels/${encodeURIComponent(MAIN_CHANGE_LABEL)}`,
    undefined,
    {
      allowStatuses: [404],
    },
  )
  if (existing) return
  await request(
    "POST",
    "/labels",
    {
      name: MAIN_CHANGE_LABEL,
      color: "b60205",
      description: "Founder approval required before a pull request may touch main",
    },
    { allowStatuses: [422] },
  )
}

function labelNames(issue) {
  return (issue?.labels ?? []).map((label) =>
    (typeof label === "string" ? label : (label?.name ?? "")).toLowerCase(),
  )
}

try {
  await ensureLabel()

  const title = `Main change approval: PR #${prNumber}`
  const body = renderMainChangeIssueBody({
    prNumber,
    prTitle,
    prUrl,
    headSha,
    headRef,
    baseRef,
    author,
  })

  const existing = findLinkedMainChangeIssue(await listAllIssues(), prNumber)
  let issue
  if (!existing) {
    issue = await request("POST", "/issues", {
      title,
      body,
      labels: [MAIN_CHANGE_LABEL],
    })
    console.log(
      `main-change-issue: created issue #${issue.number} for PR #${prNumber} at head ${headSha}`,
    )
  } else {
    const previousSha = parseIssueHeadSha(existing.body)
    const needsLabel = !labelNames(existing).includes(MAIN_CHANGE_LABEL)
    const needsUpdate = String(existing.body ?? "") !== body || existing.title !== title

    issue = existing
    if (needsUpdate) {
      issue = await request("PATCH", `/issues/${existing.number}`, { title, body })
    }
    if (needsLabel) {
      await request("POST", `/issues/${existing.number}/labels`, {
        labels: [MAIN_CHANGE_LABEL],
      })
      issue = {
        ...issue,
        labels: [...(issue.labels ?? []), { name: MAIN_CHANGE_LABEL }],
      }
      console.log(
        `main-change-issue: restored ${MAIN_CHANGE_LABEL} label on issue #${existing.number}`,
      )
    }

    if (previousSha && previousSha !== headSha) {
      await request("POST", `/issues/${existing.number}/comments`, {
        body: [
          `Pull request #${prNumber} now has head \`${headSha}\` (was \`${previousSha}\`).`,
          "",
          `Any earlier approval is void. The founder must comment \`/approve-main ${headSha}\` on this issue before merge.`,
        ].join("\n"),
      })
      console.log(
        `main-change-issue: head moved ${previousSha.slice(0, 7)} -> ${headSha.slice(0, 7)} on issue #${existing.number}; approval reset`,
      )
    } else if (needsUpdate || needsLabel) {
      console.log(`main-change-issue: updated issue #${existing.number} for PR #${prNumber}`)
    } else {
      console.log(
        `main-change-issue: issue #${existing.number} already up to date for PR #${prNumber}`,
      )
    }
  }

  const approvalResult = evaluateMainApproval({
    issue,
    comments: await listComments(issue.number),
    founderLogin,
    prNumber,
    headSha,
    headRef,
    baseRef,
    repository,
    headRepo,
  })
  const issueAction = mainChangeIssueStateAction(issue, approvalResult)
  if (issueAction !== "none") {
    const nextState =
      issueAction === "close"
        ? { state: "closed", state_reason: "completed" }
        : { state: "open", state_reason: "reopened" }
    issue = await request("PATCH", `/issues/${issue.number}`, nextState)
    console.log(
      `main-change-issue: ${issueAction === "close" ? "closed" : "reopened"} issue #${issue.number} (${approvalResult.ok ? "founder approval verified" : "founder approval required"} for head ${headSha})`,
    )
  }

  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `issue_number=${issue.number}\n`)
  }
  console.log(`main-change-issue: ${issue.html_url ?? `issue #${issue.number}`}`)
} catch (error) {
  console.error(
    `main-change-issue: ERROR - ${error instanceof Error ? error.message : String(error)}`,
  )
  process.exit(2)
}
