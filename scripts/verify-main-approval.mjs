#!/usr/bin/env node
// Verify founder acceptance for a change to `main`.
//
// Default mode (pull request check): reads the PR details from the environment,
// finds the linked `main-change` issue by its hidden marker, and requires a
// founder comment whose first line is exactly `/approve-main <head-sha>`.
//
// Push mode (`--push`): finds the merged pull request into `main` associated
// with PUSH_SHA, then applies the same policy to that pull request's head.
// Used by the protected-branch guard on main pushes and by the production
// deployment gate for a release commit.
//
// PR mode environment:
//   GITHUB_TOKEN, GITHUB_REPOSITORY, FOUNDER_GITHUB_LOGIN, PR_NUMBER,
//   PR_HEAD_SHA, PR_HEAD_REF, PR_BASE_REF, PR_HEAD_REPO
//
// Push mode environment:
//   GITHUB_TOKEN, GITHUB_REPOSITORY, FOUNDER_GITHUB_LOGIN, PUSH_SHA,
//   GITHUB_REF_NAME (must be `main`)

import {
  MAIN_BRANCH,
  evaluateMainApproval,
  findLinkedMainChangeIssue,
} from "./lib/main-approval.mjs"

const pushMode = process.argv.includes("--push")
const token = process.env.GITHUB_TOKEN
const repository = process.env.GITHUB_REPOSITORY
const founderLogin = process.env.FOUNDER_GITHUB_LOGIN

function failMissing(message) {
  console.error(`verify-main-approval: missing ${message}`)
  process.exit(2)
}

if (!token || !repository || !founderLogin) {
  failMissing("GITHUB_TOKEN, GITHUB_REPOSITORY or FOUNDER_GITHUB_LOGIN")
}

const api = `https://api.github.com/repos/${repository}`

async function getJson(path) {
  const response = await fetch(`${api}${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "hivorr-main-change-gate",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  })
  if (!response.ok) {
    throw new Error(`${path}: HTTP ${response.status} ${await response.text()}`)
  }
  return response.json()
}

async function listAllIssues() {
  const issues = []
  for (let page = 1; page <= 20; page += 1) {
    const batch = await getJson(`/issues?state=all&per_page=100&page=${page}`)
    if (!Array.isArray(batch) || batch.length === 0) break
    issues.push(...batch)
    if (batch.length < 100) break
  }
  return issues
}

async function listComments(issueNumber) {
  const comments = []
  for (let page = 1; page <= 10; page += 1) {
    const batch = await getJson(`/issues/${issueNumber}/comments?per_page=100&page=${page}`)
    if (!Array.isArray(batch) || batch.length === 0) break
    comments.push(...batch)
    if (batch.length < 100) break
  }
  return comments
}

async function resolvePushTarget() {
  const sha = process.env.PUSH_SHA
  const branch = process.env.GITHUB_REF_NAME
  if (!sha || !/^[0-9a-f]{40}$/.test(sha)) {
    failMissing("PUSH_SHA (40-character lowercase hex)")
  }
  if (branch !== MAIN_BRANCH) {
    throw new Error(`push verification only applies to ${MAIN_BRANCH}, not ${branch}`)
  }

  const pulls = await getJson(`/commits/${sha}/pulls`)
  const merged = (pulls ?? []).filter(
    (pr) => Boolean(pr?.merged_at) && pr?.base?.ref === MAIN_BRANCH,
  )
  const chosen = merged.find((pr) => pr.merge_commit_sha === sha) ?? merged[0]
  if (!chosen) {
    return {
      missingPr: `no merged pull request into ${MAIN_BRANCH} is associated with ${sha}`,
      sha,
    }
  }
  return {
    prNumber: chosen.number,
    headSha: chosen.head?.sha,
    headRef: chosen.head?.ref,
    baseRef: chosen.base?.ref,
    headRepo: chosen.head?.repo?.full_name,
    mergeSha: sha,
  }
}

function resolvePullRequestTarget() {
  const prNumber = process.env.PR_NUMBER
  const headSha = process.env.PR_HEAD_SHA
  const headRef = process.env.PR_HEAD_REF
  const baseRef = process.env.PR_BASE_REF
  const headRepo = process.env.PR_HEAD_REPO
  if (!prNumber || !headSha || !headRef || !baseRef || !headRepo) {
    failMissing(
      "PR_NUMBER, PR_HEAD_SHA, PR_HEAD_REF, PR_BASE_REF or PR_HEAD_REPO in pull request mode",
    )
  }
  return { prNumber: Number(prNumber), headSha, headRef, baseRef, headRepo }
}

try {
  const target = pushMode ? await resolvePushTarget() : resolvePullRequestTarget()
  if (target.missingPr) {
    console.error("verify-main-approval: BLOCKED")
    console.error(`- ${target.missingPr}`)
    process.exit(1)
  }

  const issues = await listAllIssues()
  const issue = findLinkedMainChangeIssue(issues, target.prNumber)
  const comments = issue ? await listComments(issue.number) : []

  const result = evaluateMainApproval({
    issue,
    comments,
    founderLogin,
    prNumber: target.prNumber,
    headSha: target.headSha,
    headRef: target.headRef,
    baseRef: target.baseRef,
    repository,
    headRepo: target.headRepo,
  })

  if (!result.ok) {
    console.error("verify-main-approval: REFUSED")
    for (const issue of result.issues) console.error(`- ${issue}`)
    const linked = findLinkedMainChangeIssue(issues, target.prNumber)
    if (linked) {
      console.error(
        `verify-main-approval: linked issue #${linked.number} requires /approve-main ${target.headSha}`,
      )
    } else {
      console.error(
        "verify-main-approval: the main-change issue has not been created yet; the gate creates it when a pull request targets main",
      )
    }
    process.exit(1)
  }

  console.log(
    `verify-main-approval: OK — PR #${result.approval.prNumber}, issue #${result.approval.issueNumber}, founder ${result.approval.login}, head ${target.headSha}`,
  )
  console.log(
    `verify-main-approval: comment ${result.approval.commentId} at ${result.approval.createdAt}`,
  )
  if (pushMode) {
    console.log(`verify-main-approval: merged main commit ${target.mergeSha}`)
  }
} catch (error) {
  console.error(
    `verify-main-approval: ERROR — ${error instanceof Error ? error.message : String(error)}`,
  )
  process.exit(2)
}
