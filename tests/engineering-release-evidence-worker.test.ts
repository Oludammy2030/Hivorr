import { describe, expect, it, vi } from "vitest"

import {
  GitHubError,
  type GitHubComment,
  type GitHubIssue,
  type GitHubReleaseClient,
  type GitHubWorkflowRun,
} from "../server/src/integrations/github"
import type {
  EngineeringReleaseEvidenceDraft,
  EngineeringReleaseEvidenceRepository,
} from "../server/src/worker/engineering-release-evidence-repository"
import {
  EngineeringReleaseEvidenceWorker,
  parseApprovalCommand,
  releaseEvidenceLeaseMs,
} from "../server/src/worker/engineering-release-evidence-worker"

const REPOSITORY = "Oludammy2030/Hivorr"
const SHA = "a".repeat(40)
const OTHER_SHA = "b".repeat(40)
const NOW = new Date("2026-12-29T00:00:00.000Z")

function logger() {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}

function run(overrides: Partial<GitHubWorkflowRun> = {}): GitHubWorkflowRun {
  return {
    id: "100",
    workflowName: "Staging deployment gate",
    runNumber: 7,
    status: "completed",
    conclusion: "success",
    htmlUrl: `https://github.com/${REPOSITORY}/actions/runs/100`,
    headSha: SHA,
    event: "push",
    headBranch: "staging",
    createdAt: "2026-12-28T00:00:00.000Z",
    updatedAt: "2026-12-28T00:05:00.000Z",
    ...overrides,
  }
}

function issue(overrides: Partial<GitHubIssue> = {}): GitHubIssue {
  return {
    number: 12,
    state: "open",
    title: `Release candidate ${SHA.slice(0, 7)}`,
    htmlUrl: `https://github.com/${REPOSITORY}/issues/12`,
    body: `Promote commit ${SHA}`,
    createdAt: "2026-12-28T01:00:00.000Z",
    updatedAt: "2026-12-28T01:05:00.000Z",
    pullRequest: false,
    ...overrides,
  }
}

function comment(overrides: Partial<GitHubComment> = {}): GitHubComment {
  return {
    id: "456",
    body: `/approve-release ${SHA}`,
    htmlUrl: `https://github.com/${REPOSITORY}/issues/12#issuecomment-456`,
    authorLogin: "oludammy2030",
    createdAt: "2026-12-28T02:00:00.000Z",
    updatedAt: "2026-12-28T02:00:00.000Z",
    ...overrides,
  }
}

function client(overrides: Partial<GitHubReleaseClient> = {}) {
  return {
    configured: true,
    listWorkflowRuns: vi.fn(async (workflow: string) =>
      workflow === "deploy-staging.yml"
        ? [run()]
        : [
            run({
              id: "200",
              workflowName: "Production deployment",
              conclusion: "success",
              headBranch: "staging",
            }),
          ],
    ),
    listReleaseCandidateIssues: vi.fn(async () => [issue()]),
    listIssueComments: vi.fn(async () => [comment()]),
    ...overrides,
  } as unknown as GitHubReleaseClient
}

function repository(
  overrides: Partial<Record<keyof EngineeringReleaseEvidenceRepository, unknown>> = {},
) {
  return {
    claimJob: vi.fn(async () => true),
    completeJob: vi.fn(async () => true),
    insertEvidence: vi.fn(
      async (drafts: readonly EngineeringReleaseEvidenceDraft[]) => drafts.length,
    ),
    ...overrides,
  } as unknown as EngineeringReleaseEvidenceRepository
}

function workerWith(
  repo: EngineeringReleaseEvidenceRepository,
  github: GitHubReleaseClient,
  overrides: Partial<ConstructorParameters<typeof EngineeringReleaseEvidenceWorker>[2]> = {},
) {
  const log = logger()
  const worker = new EngineeringReleaseEvidenceWorker(repo, github, {
    pollIntervalMs: 900_000,
    runsLimit: 20,
    repository: REPOSITORY,
    founderLogin: "Oludammy2030",
    logger: log,
    now: () => NOW,
    ...overrides,
  })
  return { worker, log }
}

function draftsOf(repo: EngineeringReleaseEvidenceRepository): EngineeringReleaseEvidenceDraft[] {
  return (repo.insertEvidence as ReturnType<typeof vi.fn>).mock.calls.flatMap(
    (call) => call[0] as EngineeringReleaseEvidenceDraft[],
  )
}

describe("parseApprovalCommand", () => {
  it("matches only the canonical first-line command", () => {
    expect(parseApprovalCommand(`/approve-release ${SHA}`)).toBe(SHA)
    expect(parseApprovalCommand(`  /approve-release ${SHA}  \nreason`)).toBe(SHA)
    expect(parseApprovalCommand(`Reason\n/approve-release ${SHA}`)).toBeNull()
    expect(parseApprovalCommand(`/approve-release ${SHA} extra`)).toBeNull()
    expect(parseApprovalCommand(`Do not ship yet: /approve-release ${SHA}`)).toBeNull()
    expect(parseApprovalCommand(`/approve-release ${SHA.toUpperCase()}`)).toBeNull()
    expect(parseApprovalCommand(`/approve-release ${SHA.slice(0, 39)}`)).toBeNull()
  })
})

describe("EngineeringReleaseEvidenceWorker", () => {
  it("does nothing when the GitHub client is not configured", async () => {
    const repo = repository()
    const github = { ...client(), configured: false } as GitHubReleaseClient
    const { worker, log } = workerWith(repo, github)

    await expect(worker.runOnce()).resolves.toEqual({ claimedJob: false, inserted: 0 })
    expect(repo.claimJob).not.toHaveBeenCalled()
    expect(github.listWorkflowRuns).not.toHaveBeenCalled()
    expect(log.info).not.toHaveBeenCalled()
  })

  it("skips when another worker holds the release-evidence lease", async () => {
    const repo = repository({ claimJob: vi.fn(async () => false) })
    const github = client()
    const { worker } = workerWith(repo, github)

    await expect(worker.runOnce()).resolves.toEqual({ claimedJob: false, inserted: 0 })
    expect(github.listWorkflowRuns).not.toHaveBeenCalled()
    expect(repo.completeJob).not.toHaveBeenCalled()
  })

  it("logs and stops when claiming the lease fails", async () => {
    const repo = repository({
      claimJob: vi.fn(async () => {
        throw new Error("database unavailable")
      }),
    })
    const github = client()
    const { worker, log } = workerWith(repo, github)

    await expect(worker.runOnce()).resolves.toEqual({ claimedJob: false, inserted: 0 })
    expect(github.listWorkflowRuns).not.toHaveBeenCalled()
    expect(log.error).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "engineering.release_evidence_claim_failed",
        errorCode: "engineering_release_evidence_claim_failed",
      }),
    )
  })

  it("captures read-only staging, release-candidate, approval and production evidence", async () => {
    const repo = repository()
    const github = client()
    const { worker, log } = workerWith(repo, github)

    const result = await worker.runOnce()
    expect(result).toEqual({ claimedJob: true, inserted: 4 })

    expect(github.listWorkflowRuns).toHaveBeenCalledWith("deploy-staging.yml", 20)
    expect(github.listWorkflowRuns).toHaveBeenCalledWith("deploy-production.yml", 20)
    expect(github.listReleaseCandidateIssues).toHaveBeenCalledWith(20)
    expect(github.listIssueComments).toHaveBeenCalledWith(12)

    const drafts = draftsOf(repo)
    expect(drafts.map((draft) => draft.evidenceType)).toEqual([
      "staging_verification",
      "production_deployment",
      "release_candidate",
      "founder_approval",
    ])
    expect(drafts.map((draft) => draft.environment)).toEqual([
      "staging",
      "production",
      "release",
      "release",
    ])
    expect(drafts.every((draft) => draft.repository === REPOSITORY)).toBe(true)
    expect(drafts.every((draft) => draft.releaseSha === SHA)).toBe(true)
    expect(drafts.every((draft) => /^[0-9a-f]{64}$/.test(draft.fingerprint))).toBe(true)
    expect(drafts[0]).toMatchObject({
      environment: "staging",
      sourceId: "run:100",
      status: "success",
      url: `https://github.com/${REPOSITORY}/actions/runs/100`,
    })
    expect(drafts[1]).toMatchObject({
      environment: "production",
      sourceId: "run:200",
      status: "success",
      title: "Production workflow run success on ref aaaaaaa",
    })
    expect(drafts[1].summary).toContain("does not expose the dispatched release_sha input")
    expect(drafts[1].payload).toMatchObject({
      shaBasis: "workflow_ref_head",
      releaseShaVerified: false,
    })
    expect(drafts[2]).toMatchObject({
      evidenceType: "release_candidate",
      environment: "release",
      sourceId: "issue:12",
      status: "open",
    })
    expect(drafts[3]).toMatchObject({
      evidenceType: "founder_approval",
      environment: "release",
      sourceId: "issue:12:comment:456",
      status: "approved",
      title: "Founder approval snapshot for aaaaaaa",
      occurredAt: "2026-12-28T02:00:00.000Z",
    })
    expect(drafts[3].payload).toMatchObject({ edited: false })
    expect(JSON.stringify(drafts)).not.toContain("authorization")
    expect(repo.completeJob).toHaveBeenCalledWith(
      "succeeded",
      new Date(NOW.getTime() + 900_000),
      null,
    )
    expect(log.info).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "engineering.release_evidence_processed",
        considered: 4,
        inserted: 4,
      }),
    )
  })

  it("ignores unsuccessful staging runs, non-founder approvals and unrelated SHAs", async () => {
    const repo = repository()
    const github = client({
      listWorkflowRuns: vi.fn(async (workflow: string) =>
        workflow === "deploy-staging.yml"
          ? [
              run({ conclusion: "failure" }),
              run({ id: "101", status: "in_progress", conclusion: null }),
            ]
          : [],
      ),
      listReleaseCandidateIssues: vi.fn(async () => [
        issue({ body: `Commit ${OTHER_SHA}` }),
        issue({ number: 13, title: "No sha here", body: "nothing to correlate" }),
      ]),
      listIssueComments: vi.fn(async () => [
        comment({ authorLogin: "someone-else" }),
        comment({ id: "457", body: `/approve-release ${SHA}` }),
      ]),
    })
    const { worker } = workerWith(repo, github)

    const result = await worker.runOnce()
    expect(result.inserted).toBe(1)
    const drafts = draftsOf(repo)
    expect(drafts.map((draft) => draft.evidenceType)).toEqual(["release_candidate"])
    expect(drafts[0].releaseSha).toBe(OTHER_SHA)
    expect(github.listIssueComments).toHaveBeenCalledTimes(1)
  })

  it("only captures the latest canonical founder approval and ignores title-only or loose commands", async () => {
    const repo = repository()
    const github = client({
      listReleaseCandidateIssues: vi.fn(async () => [
        issue({ body: `Release ${SHA} and earlier candidate ${OTHER_SHA}` }),
      ]),
      listIssueComments: vi.fn(async () => [
        comment({
          id: "1",
          body: `/approve-release ${SHA}`,
          createdAt: "2026-12-28T02:00:00.000Z",
        }),
        comment({
          id: "2",
          body: `Reason\n/approve-release ${SHA}`,
          createdAt: "2026-12-28T03:00:00.000Z",
        }),
        comment({
          id: "3",
          body: "Please wait: /approve-release " + SHA,
          createdAt: "2026-12-28T04:00:00.000Z",
        }),
        comment({
          id: "4",
          body: `/approve-release ${OTHER_SHA}`,
          createdAt: "2026-12-28T05:00:00.000Z",
        }),
      ]),
    })
    const { worker } = workerWith(repo, github)
    await worker.runOnce()
    const approvals = draftsOf(repo).filter((draft) => draft.evidenceType === "founder_approval")
    expect(approvals).toHaveLength(1)
    expect(approvals[0]).toMatchObject({
      sourceId: "issue:12:comment:4",
      releaseSha: OTHER_SHA,
    })

    const titleOnly = repository()
    const { worker: titleWorker } = workerWith(
      titleOnly,
      client({
        listWorkflowRuns: vi.fn(async () => []),
        listReleaseCandidateIssues: vi.fn(async () => [
          issue({ title: `Release ${SHA}`, body: "No commit reference in body" }),
        ]),
      }),
    )
    await titleWorker.runOnce()
    expect(draftsOf(titleOnly)).toEqual([])
  })

  it("marks edited founder approval snapshots and captures production failures and in-progress runs", async () => {
    const repo = repository()
    const github = client({
      listWorkflowRuns: vi.fn(async (workflow: string) =>
        workflow === "deploy-staging.yml"
          ? []
          : [
              run({ id: "300", workflowName: "Production deployment", conclusion: "failure" }),
              run({
                id: "301",
                workflowName: "Production deployment",
                status: "in_progress",
                conclusion: null,
              }),
            ],
      ),
      listIssueComments: vi.fn(async () => [
        comment({
          createdAt: "2026-12-28T02:00:00.000Z",
          updatedAt: "2026-12-28T02:05:00.000Z",
        }),
      ]),
    })
    const { worker } = workerWith(repo, github)
    await worker.runOnce()
    const drafts = draftsOf(repo)
    expect(drafts.map((draft) => `${draft.evidenceType}:${draft.status}`)).toEqual([
      "production_deployment:failure",
      "production_deployment:in_progress",
      "release_candidate:open",
      "founder_approval:approved",
    ])
    expect(drafts[3].payload).toMatchObject({ edited: true })
  })

  it("fingerprints evidence deterministically for the same GitHub observation", async () => {
    const first = repository()
    const second = repository()
    const { worker: workerA } = workerWith(first, client())
    const { worker: workerB } = workerWith(second, client())
    await workerA.runOnce()
    await workerB.runOnce()
    expect(draftsOf(first).map((draft) => draft.fingerprint)).toEqual(
      draftsOf(second).map((draft) => draft.fingerprint),
    )
  })

  it("sanitises long text and drops non-GitHub or overlong URLs", async () => {
    const repo = repository()
    const github = client({
      listWorkflowRuns: vi.fn(async (workflow: string) =>
        workflow === "deploy-staging.yml"
          ? [
              run({
                workflowName: "name ".repeat(100),
                htmlUrl: "https://evil.example/actions/runs/100",
                updatedAt: "2026-12-28T00:05:00.000Z",
              }),
              run({
                id: "102",
                htmlUrl: `https://github.com/${"u".repeat(500)}`,
                updatedAt: "2026-12-28T00:05:00.000Z",
              }),
            ]
          : [],
      ),
      listReleaseCandidateIssues: vi.fn(async () => []),
      listIssueComments: vi.fn(async () => []),
    })
    const { worker } = workerWith(repo, github)
    await worker.runOnce()
    const drafts = draftsOf(repo)
    expect(drafts).toHaveLength(2)
    expect(drafts[0].url).toBeNull()
    expect(drafts[1].url).toBeNull()
    expect(drafts[0].summary.length).toBeLessThanOrEqual(1000)
    expect((drafts[0].payload as { workflowName: string }).workflowName.length).toBeLessThanOrEqual(
      120,
    )
    expect(drafts[0].title.length).toBeLessThanOrEqual(200)
  })

  it("skips malformed records instead of failing the whole batch", async () => {
    const repo = repository()
    const github = client({
      listWorkflowRuns: vi.fn(async (workflow: string) =>
        workflow === "deploy-staging.yml"
          ? [
              run({ id: "x".repeat(201) }),
              run({ id: "103", updatedAt: "not-a-date" }),
              run({ id: "104" }),
            ]
          : [],
      ),
      listReleaseCandidateIssues: vi.fn(async () => [
        issue({ updatedAt: "not-a-date" }),
        issue({ number: 14, body: `Release ${OTHER_SHA}` }),
      ]),
      listIssueComments: vi.fn(async () => [
        comment({
          id: "y".repeat(201),
          body: `/approve-release ${OTHER_SHA}`,
          createdAt: "2026-12-28T02:00:00.000Z",
        }),
      ]),
    })
    const { worker } = workerWith(repo, github)
    const result = await worker.runOnce()
    const drafts = draftsOf(repo)
    expect(drafts.map((draft) => draft.sourceId)).toEqual(["run:104", "issue:14"])
    expect(result.inserted).toBe(2)
  })

  it("honours bounded GitHub rate-limit retry hints", async () => {
    const repo = repository()
    const github = client({
      listWorkflowRuns: vi.fn(async () => {
        throw new GitHubError("github_rate_limited", 1200)
      }),
    })
    const { worker } = workerWith(repo, github)

    await expect(worker.runOnce()).resolves.toEqual({ claimedJob: true, inserted: 0 })
    expect(repo.insertEvidence).not.toHaveBeenCalled()
    expect(repo.completeJob).toHaveBeenCalledWith(
      "failed",
      new Date(NOW.getTime() + 1_200_000),
      "github_rate_limited",
    )
  })

  it("marks the job failed with a stable code without leaking details when GitHub fails", async () => {
    const repo = repository()
    const github = client({
      listWorkflowRuns: vi.fn(async () => {
        throw Object.assign(new Error("GET https://api.github.com failed with token"), {
          code: "github_rate_limited",
        })
      }),
    })
    const { worker, log } = workerWith(repo, github)

    await expect(worker.runOnce()).resolves.toEqual({ claimedJob: true, inserted: 0 })
    expect(repo.insertEvidence).not.toHaveBeenCalled()
    expect(repo.completeJob).toHaveBeenCalledWith(
      "failed",
      new Date(NOW.getTime() + 900_000),
      "github_rate_limited",
    )
    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "engineering.release_evidence_failed",
        errorCode: "github_rate_limited",
      }),
    )
    expect(JSON.stringify(log.warn.mock.calls)).not.toContain("token")
  })

  it("uses a safe fallback error code for unexpected failures", async () => {
    const repo = repository()
    const github = client({
      listWorkflowRuns: vi.fn(async () => {
        throw new Error("unexpected with secret detail")
      }),
    })
    const { worker, log } = workerWith(repo, github)
    await worker.runOnce()
    expect(repo.completeJob).toHaveBeenCalledWith(
      "failed",
      new Date(NOW.getTime() + 900_000),
      "engineering_release_evidence_failed",
    )
    expect(JSON.stringify(log.warn.mock.calls)).not.toContain("secret detail")
  })

  it("logs lease loss when completion finds the lease was lost", async () => {
    const repo = repository({ completeJob: vi.fn(async () => false) })
    const { worker, log } = workerWith(repo, client())
    await worker.runOnce()
    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({ message: "engineering.lease_lost" }),
    )
  })
})

describe("releaseEvidenceLeaseMs", () => {
  it("sizes the lease from worst-case work budget and poll interval", () => {
    expect(
      releaseEvidenceLeaseMs({
        workerLeaseMs: 60_000,
        pollIntervalMs: 60_000,
        requestTimeoutMs: 30_000,
        runsLimit: 50,
      }),
    ).toBe(153 * 31_000 + 60_000)
    expect(
      releaseEvidenceLeaseMs({
        workerLeaseMs: 30 * 60_000,
        pollIntervalMs: 900_000,
        requestTimeoutMs: 10_000,
        runsLimit: 20,
      }),
    ).toBe(30 * 60_000)
  })
})
