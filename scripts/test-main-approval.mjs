#!/usr/bin/env node
// Tests for the main-change founder-approval policy.
//
// Exercises the decision logic directly without touching GitHub: the exact
// command form, latest-command-wins ordering, head SHA invalidation, source
// branch restriction, label and marker checks, and fork refusal.

import {
  MAIN_CHANGE_LABEL,
  MAIN_CI_COMPLETE_CHECK_NAME,
  MAIN_MERGE_CHECK_NAME,
  MAIN_MERGE_METHOD,
  MAIN_REQUIRED_CHECK_NAMES,
  evaluateMainApproval,
  evaluateMainAutoMerge,
  evaluateMainMergeChecks,
  findLinkedMainChangeIssue,
  issueMarker,
  mainChangeIssueStateAction,
  parseIssueHeadSha,
  parseLinkedPrNumber,
  parseMainApprovalCommand,
  renderMainChangeIssueBody,
} from "./lib/main-approval.mjs"
import {
  MAIN_CHANGE_GATE_RUNS_PAGE_SIZE,
  mainChangeGateRunsPath,
  selectLatestGateRun,
} from "./lib/main-approval-gate-runs.mjs"

const SHA = "0123456789abcdef0123456789abcdef01234567"
const OTHER_SHA = "fedcba9876543210fedcba9876543210fedcba98"
const REPO = "Oludammy2030/Hivorr"
const failures = []

function check(name, condition, detail = "") {
  if (condition) {
    console.log(`PASS  ${name}`)
  } else {
    console.log(`FAIL  ${name}${detail ? `\n${detail}` : ""}`)
    failures.push(name)
  }
}

function founderComment(sha, id, created = "2026-12-16T10:00:00Z") {
  return {
    id,
    body: sha ? `/approve-main ${sha}` : "looks good",
    created_at: created,
    user: { login: "founder" },
  }
}

check("command parses the exact form", parseMainApprovalCommand(`/approve-main ${SHA}`) === SHA)
check(
  "command accepts surrounding blank lines",
  parseMainApprovalCommand(`\n/approve-main ${SHA}\n`) === SHA,
)
check(
  "command rejects extra words",
  parseMainApprovalCommand(`/approve-main ${SHA} please`) === null,
)
check("command rejects a short SHA", parseMainApprovalCommand("/approve-main 0123456") === null)
check(
  "command ignores later lines",
  parseMainApprovalCommand(`looks good\n/approve-main ${SHA}`) === null,
)
check(
  "command rejects an uppercase SHA",
  parseMainApprovalCommand(`/approve-main ${SHA.toUpperCase()}`) === null,
)

const rendered = renderMainChangeIssueBody({
  prNumber: 12,
  prTitle: 'Promote "release" <!-- fake -->',
  prUrl: "https://github.com/Oludammy2030/Hivorr/pull/12",
  headSha: SHA,
  headRef: "staging",
  baseRef: "main",
  author: "agent",
})

check("issue body carries the PR marker", rendered.includes(issueMarker(12)))
check("issue body records the head SHA", rendered.includes(SHA))
check("issue body shows the exact founder command", rendered.includes(`/approve-main ${SHA}`))
check(
  "issue body neutralises comment markers from the title",
  !rendered.includes("<!-- fake -->") && rendered.includes("&lt;!-- fake --&gt;"),
)
check(
  "issue body explains automatic merge after verified approval and required checks",
  rendered.includes("merges the pull request into `main` automatically") &&
    rendered.includes("required checks (`main-change-approval` and `ci-complete`) succeed") &&
    rendered.includes(
      "Production deployment remains a separate founder-approved `/approve-release` gate",
    ),
)
check("linked PR number is parsed from the marker", parseLinkedPrNumber({ body: rendered }) === 12)
check("issue head SHA is parsed from the body", parseIssueHeadSha(rendered) === SHA)

const issueFor = (overrides = {}) => ({
  number: 77,
  body: rendered,
  labels: [{ name: MAIN_CHANGE_LABEL }],
  ...overrides,
})

const baseInput = {
  issue: issueFor(),
  comments: [founderComment(SHA, 1)],
  founderLogin: "founder",
  prNumber: 12,
  headSha: SHA,
  headRef: "staging",
  baseRef: "main",
  repository: REPO,
  headRepo: REPO,
}

const approved = evaluateMainApproval(baseInput)
check("founder approval of the exact head is accepted", approved.ok, approved.issues.join("\n"))
check(
  "approval records the issue, PR and comment",
  approved.approval?.issueNumber === 77 &&
    approved.approval?.prNumber === 12 &&
    approved.approval?.sha === SHA &&
    approved.approval?.commentId === 1,
)

const notFounder = evaluateMainApproval({
  ...baseInput,
  comments: [
    {
      id: 2,
      body: `/approve-main ${SHA}`,
      created_at: "2026-12-16T10:00:00Z",
      user: { login: "someone-else" },
    },
  ],
})
check("approval from another account is refused", !notFounder.ok)

const wrongSha = evaluateMainApproval({
  ...baseInput,
  comments: [founderComment(OTHER_SHA, 3)],
})
check("approval of a different head SHA is refused", !wrongSha.ok)

const superseded = evaluateMainApproval({
  ...baseInput,
  comments: [
    founderComment(SHA, 4, "2026-12-16T10:00:00Z"),
    founderComment(OTHER_SHA, 5, "2026-12-16T11:00:00Z"),
  ],
})
check("a later founder approval for another SHA supersedes", !superseded.ok)

const plainAfter = evaluateMainApproval({
  ...baseInput,
  comments: [
    founderComment(SHA, 6, "2026-12-16T10:00:00Z"),
    founderComment(null, 7, "2026-12-16T11:00:00Z"),
  ],
})
check("a later plain founder comment does not revoke approval", plainAfter.ok)

const noCommand = evaluateMainApproval({
  ...baseInput,
  comments: [founderComment(null, 8)],
})
check("a plain approval comment is refused", !noCommand.ok)

const wrongLabel = evaluateMainApproval({
  ...baseInput,
  issue: issueFor({ labels: [{ name: "bug" }] }),
})
check("an unlabelled issue is refused", !wrongLabel.ok)

const staleHead = evaluateMainApproval({
  ...baseInput,
  issue: issueFor({
    body: renderMainChangeIssueBody({
      prNumber: 12,
      prTitle: "Promote",
      prUrl: "https://github.com/Oludammy2030/Hivorr/pull/12",
      headSha: OTHER_SHA,
      headRef: "staging",
      baseRef: "main",
      author: "agent",
    }),
  }),
  comments: [founderComment(OTHER_SHA, 9)],
})
check("approval for an old head does not authorise a new head", !staleHead.ok)

const wrongMarker = evaluateMainApproval({
  ...baseInput,
  issue: issueFor({
    body: renderMainChangeIssueBody({
      prNumber: 13,
      prTitle: "Other PR",
      prUrl: "https://github.com/Oludammy2030/Hivorr/pull/13",
      headSha: SHA,
      headRef: "staging",
      baseRef: "main",
      author: "agent",
    }),
  }),
})
check("an issue linked to another PR is refused", !wrongMarker.ok)

const wrongSource = evaluateMainApproval({ ...baseInput, headRef: "feature/my-change" })
check("a change from a feature branch is refused", !wrongSource.ok)

const wrongBase = evaluateMainApproval({ ...baseInput, baseRef: "staging" })
check("a PR that does not target main is refused", !wrongBase.ok)

const fork = evaluateMainApproval({ ...baseInput, headRepo: "someone/Hivorr" })
check("a pull request from a fork is refused", !fork.ok)

const missingRepo = evaluateMainApproval({ ...baseInput, headRepo: "" })
check("a pull request without a repository identity fails closed", !missingRepo.ok)

const noFounder = evaluateMainApproval({ ...baseInput, founderLogin: "" })
check("a missing founder login fails closed", !noFounder.ok)

const noIssue = evaluateMainApproval({ ...baseInput, issue: null })
check("a missing linked issue is refused", !noIssue.ok)

const prNotIssue = evaluateMainApproval({
  ...baseInput,
  issue: issueFor({ pull_request: { url: "x" } }),
})
check("a pull request cannot stand in for the approval issue", !prNotIssue.ok)

const issueList = [
  { number: 90, body: rendered, pull_request: { url: "x" } },
  issueFor({ number: 91 }),
]
check(
  "linked issue lookup ignores pull requests",
  findLinkedMainChangeIssue(issueList, 12)?.number === 91,
)
check(
  "linked issue lookup returns null when unlinked",
  findLinkedMainChangeIssue(issueList, 99) === null,
)
check(
  "an approved open issue is closed as completed",
  mainChangeIssueStateAction({ state: "open" }, approved) === "close",
)
check(
  "an approved closed issue stays closed",
  mainChangeIssueStateAction({ state: "closed" }, approved) === "none",
)
check(
  "a closed issue without a valid approval is reopened",
  mainChangeIssueStateAction({ state: "closed" }, staleHead) === "reopen",
)
check(
  "an open issue without a valid approval stays open",
  mainChangeIssueStateAction({ state: "open" }, notFounder) === "none",
)
check(
  "a missing issue has no state transition",
  mainChangeIssueStateAction(null, approved) === "none",
)

let markerThrew = false
try {
  issueMarker(0)
} catch {
  markerThrew = true
}
check("issueMarker rejects an invalid PR number", markerThrew)

const gatePath = mainChangeGateRunsPath(1)
check(
  "gate run lookup queries the event without filtering on head_branch",
  gatePath.includes("event=pull_request_target") &&
    gatePath.includes(`per_page=${MAIN_CHANGE_GATE_RUNS_PAGE_SIZE}`) &&
    gatePath.includes("page=1") &&
    !gatePath.includes("branch="),
  gatePath,
)
check("gate run lookup pages through later results", mainChangeGateRunsPath(2).endsWith("&page=2"))

const gateRuns = [
  {
    id: 10,
    event: "pull_request_target",
    created_at: "2026-12-19T07:06:26Z",
    head_branch: "staging",
    pull_requests: [{ number: 263 }],
  },
  {
    id: 11,
    event: "pull_request_target",
    created_at: "2026-12-19T07:10:00Z",
    head_branch: "staging",
    pull_requests: [{ number: 263 }],
  },
  {
    id: 12,
    event: "issue_comment",
    created_at: "2026-12-19T07:11:00Z",
    head_branch: "main",
    pull_requests: [],
  },
  {
    id: 13,
    event: "pull_request_target",
    created_at: "2026-12-19T07:12:00Z",
    head_branch: "staging",
    pull_requests: [{ number: 264 }],
  },
]
const latestGateRun = selectLatestGateRun(gateRuns, 263)
check(
  "latest gate run is selected by event and linked pull request regardless of its head branch",
  latestGateRun?.id === 11,
)
check(
  "a comment-triggered run cannot stand in for the pull request gate run",
  selectLatestGateRun([gateRuns[2]], 263) === null,
)
check(
  "gate run selection ignores another pull request",
  selectLatestGateRun([gateRuns[3]], 263) === null,
)
check(
  "gate run selection refuses an invalid pull request number",
  selectLatestGateRun(gateRuns, 0) === null,
)
check(
  "gate run selection rejects an invalid page",
  (() => {
    try {
      mainChangeGateRunsPath(0)
      return false
    } catch {
      return true
    }
  })(),
)

const checkRun = (name, conclusion, status = "completed") => ({ name, status, conclusion })
const greenChecks = [
  checkRun(MAIN_MERGE_CHECK_NAME, "success"),
  checkRun(MAIN_CI_COMPLETE_CHECK_NAME, "success"),
  checkRun("recheck main-change approval", "skipped"),
  checkRun("typecheck", "success"),
  checkRun("optional metadata", "neutral"),
]
const mergePullRequest = {
  number: 12,
  state: "open",
  merged: false,
  draft: false,
  mergeable: true,
  base: { ref: "main" },
  head: { ref: "staging", sha: SHA, repo: { full_name: REPO } },
}
const mergeBaseInput = {
  approvalResult: approved,
  gateRun: { status: "completed", conclusion: "success" },
  pullRequest: mergePullRequest,
  headSha: SHA,
  repository: REPO,
  checkRuns: greenChecks,
}

check(
  "automatic merge method is the merge commit used for main promotions",
  MAIN_MERGE_METHOD === "merge",
)
check(
  "required main checks are main-change-approval and ci-complete",
  MAIN_REQUIRED_CHECK_NAMES.join(",") === `${MAIN_MERGE_CHECK_NAME},${MAIN_CI_COMPLETE_CHECK_NAME}`,
)
check(
  "verified approval plus green checks allows automatic merge",
  evaluateMainAutoMerge(mergeBaseInput).ok,
  evaluateMainAutoMerge(mergeBaseInput).issues.join("\n"),
)
check(
  "missing founder approval refuses automatic merge",
  !evaluateMainAutoMerge({ ...mergeBaseInput, approvalResult: notFounder }).ok,
)
check(
  "stale approval head refuses automatic merge",
  !evaluateMainAutoMerge({
    ...mergeBaseInput,
    approvalResult: { ...approved, approval: { ...approved.approval, sha: OTHER_SHA } },
  }).ok,
)
check(
  "failed gate run refuses automatic merge",
  !evaluateMainAutoMerge({
    ...mergeBaseInput,
    gateRun: { status: "completed", conclusion: "failure" },
  }).ok,
)
check(
  "pending gate run refuses automatic merge",
  !evaluateMainAutoMerge({
    ...mergeBaseInput,
    gateRun: { status: "in_progress", conclusion: null },
  }).ok,
)
check(
  "missing gate run refuses automatic merge",
  !evaluateMainAutoMerge({ ...mergeBaseInput, gateRun: null }).ok,
)
check(
  "closed or merged pull request refuses automatic merge",
  !evaluateMainAutoMerge({
    ...mergeBaseInput,
    pullRequest: { ...mergePullRequest, state: "closed" },
  }).ok &&
    !evaluateMainAutoMerge({
      ...mergeBaseInput,
      pullRequest: { ...mergePullRequest, merged: true },
    }).ok,
)
check(
  "draft pull request refuses automatic merge",
  !evaluateMainAutoMerge({ ...mergeBaseInput, pullRequest: { ...mergePullRequest, draft: true } })
    .ok,
)
check(
  "wrong base branch refuses automatic merge",
  !evaluateMainAutoMerge({
    ...mergeBaseInput,
    pullRequest: { ...mergePullRequest, base: { ref: "staging" } },
  }).ok,
)
check(
  "wrong source branch refuses automatic merge",
  !evaluateMainAutoMerge({
    ...mergeBaseInput,
    pullRequest: { ...mergePullRequest, head: { ...mergePullRequest.head, ref: "feature/x" } },
  }).ok,
)
check(
  "changed pull request head SHA refuses automatic merge",
  !evaluateMainAutoMerge({
    ...mergeBaseInput,
    pullRequest: { ...mergePullRequest, head: { ...mergePullRequest.head, sha: OTHER_SHA } },
  }).ok,
)
check(
  "fork or missing repository identity refuses automatic merge",
  !evaluateMainAutoMerge({
    ...mergeBaseInput,
    pullRequest: {
      ...mergePullRequest,
      head: { ...mergePullRequest.head, repo: { full_name: "someone/Hivorr" } },
    },
  }).ok &&
    !evaluateMainAutoMerge({
      ...mergeBaseInput,
      pullRequest: { ...mergePullRequest, head: { ...mergePullRequest.head, repo: null } },
    }).ok,
)
check(
  "unmergeable pull request refuses automatic merge",
  !evaluateMainAutoMerge({
    ...mergeBaseInput,
    pullRequest: { ...mergePullRequest, mergeable: false },
  }).ok,
)
check(
  "approval for another pull request refuses automatic merge",
  !evaluateMainAutoMerge({
    ...mergeBaseInput,
    pullRequest: { ...mergePullRequest, number: 13 },
  }).ok,
)

const pendingChecks = evaluateMainMergeChecks([
  checkRun(MAIN_MERGE_CHECK_NAME, null, "in_progress"),
  checkRun(MAIN_CI_COMPLETE_CHECK_NAME, "success"),
])
check(
  "pending required check runs are reported as pending, not passed",
  !pendingChecks.ok && pendingChecks.pending,
)
check(
  "failed required check run refuses automatic merge immediately",
  (() => {
    const result = evaluateMainMergeChecks([
      checkRun(MAIN_MERGE_CHECK_NAME, "success"),
      checkRun(MAIN_CI_COMPLETE_CHECK_NAME, "failure"),
    ])
    return !result.ok && !result.pending
  })(),
)
check(
  "pending required check plus a failure is not treated as merely pending",
  (() => {
    const result = evaluateMainMergeChecks([
      checkRun(MAIN_MERGE_CHECK_NAME, "success"),
      checkRun(MAIN_CI_COMPLETE_CHECK_NAME, "failure"),
      checkRun(MAIN_MERGE_CHECK_NAME, null, "queued"),
    ])
    return !result.ok && !result.pending
  })(),
)
check(
  "empty check-run list refuses automatic merge",
  !evaluateMainMergeChecks([]).ok && !evaluateMainMergeChecks(undefined).pending,
)
check(
  "successful non-gate checks without main-change-approval success are refused",
  !evaluateMainMergeChecks([
    checkRun(MAIN_MERGE_CHECK_NAME, "skipped"),
    checkRun(MAIN_CI_COMPLETE_CHECK_NAME, "success"),
  ]).ok,
)
check(
  "missing ci-complete check refuses automatic merge",
  !evaluateMainMergeChecks([
    checkRun(MAIN_MERGE_CHECK_NAME, "success"),
    checkRun("typecheck", "success"),
  ]).ok,
)
check(
  "any failed required check run refuses even with a later success",
  !evaluateMainMergeChecks([
    checkRun(MAIN_MERGE_CHECK_NAME, "success"),
    checkRun(MAIN_CI_COMPLETE_CHECK_NAME, "failure"),
    checkRun(MAIN_CI_COMPLETE_CHECK_NAME, "success"),
  ]).ok,
)
check(
  "all-green required checks with a successful main-change-approval pass",
  evaluateMainMergeChecks(greenChecks).ok,
)
check(
  "unrelated failed staging deployment check does not block auto-merge",
  evaluateMainAutoMerge({
    ...mergeBaseInput,
    checkRuns: [
      ...greenChecks,
      checkRun("migrate, build once, deploy", "failure"),
      checkRun("deploy staging portals to Pages", "success"),
    ],
  }).ok,
)
check(
  "automatic merge refuses failed or pending required checks via the pure evaluator",
  !evaluateMainAutoMerge({
    ...mergeBaseInput,
    checkRuns: [
      checkRun(MAIN_MERGE_CHECK_NAME, "success"),
      checkRun(MAIN_CI_COMPLETE_CHECK_NAME, "failure"),
    ],
  }).ok &&
    evaluateMainMergeChecks([
      checkRun(MAIN_MERGE_CHECK_NAME, "success"),
      checkRun(MAIN_CI_COMPLETE_CHECK_NAME, null, "pending"),
    ]).pending,
)

if (failures.length) {
  console.error(`\n${failures.length} main-approval check(s) failed.`)
  process.exit(1)
}

console.log("\nAll main-approval checks passed.")
