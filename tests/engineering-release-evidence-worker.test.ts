import { describe, expect, it, vi } from "vitest"

import type {
  GitHubComment,
  GitHubIssue,
  GitHubReleaseClient,
  GitHubWorkflowRun,
} from "../server/src/integrations/github"
import type {
  EngineeringReleaseEvidenceDraft,
  EngineeringReleaseEvidenceRepository,
} from "../server/src/worker/engineering-release-evidence-repository"
import { EngineeringReleaseEvidenceWorker } from "../server/src/worker/engineering-release-evidence-worker"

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
    batchSize: 100,
    runsLimit: 20,
    repository: REPOSITORY,
    founderLogin: "Oludammy2030",
    logger: log,
    now: () => NOW,
    ...overrides,
  })
  return { worker, log }
}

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

    const drafts = (repo.insertEvidence as ReturnType<typeof vi.fn>).mock
      .calls[0][0] as EngineeringReleaseEvidenceDraft[]
    expect(drafts.map((draft) => draft.evidenceType)).toEqual([
      "staging_verification",
      "production_deployment",
      "release_candidate",
      "founder_approval",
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
    })
    expect(drafts[2]).toMatchObject({
      evidenceType: "release_candidate",
      sourceId: "issue:12",
      status: "open",
    })
    expect(drafts[3]).toMatchObject({
      evidenceType: "founder_approval",
      sourceId: "issue:12:comment:456",
      status: "approved",
      occurredAt: "2026-12-28T02:00:00.000Z",
    })
    expect(JSON.stringify(drafts)).not.toContain("github_pat")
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
    const drafts = (repo.insertEvidence as ReturnType<typeof vi.fn>).mock
      .calls[0][0] as EngineeringReleaseEvidenceDraft[]
    expect(drafts.map((draft) => draft.evidenceType)).toEqual(["release_candidate"])
    expect(drafts[0].releaseSha).toBe(OTHER_SHA)
    expect(github.listIssueComments).toHaveBeenCalledTimes(1)
  })

  it("fingerprints evidence deterministically for the same GitHub observation", async () => {
    const first = repository()
    const second = repository()
    const { worker: workerA } = workerWith(first, client())
    const { worker: workerB } = workerWith(second, client())
    await workerA.runOnce()
    await workerB.runOnce()
    const draftsA = (first.insertEvidence as ReturnType<typeof vi.fn>).mock.calls[0][0]
    const draftsB = (second.insertEvidence as ReturnType<typeof vi.fn>).mock.calls[0][0]
    expect(draftsA.map((draft: EngineeringReleaseEvidenceDraft) => draft.fingerprint)).toEqual(
      draftsB.map((draft: EngineeringReleaseEvidenceDraft) => draft.fingerprint),
    )
  })

  it("sanitises long text and rejects non-GitHub URLs before persistence", async () => {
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
            ]
          : [],
      ),
      listReleaseCandidateIssues: vi.fn(async () => []),
      listIssueComments: vi.fn(async () => []),
    })
    const { worker } = workerWith(repo, github)
    await worker.runOnce()
    const drafts = (repo.insertEvidence as ReturnType<typeof vi.fn>).mock
      .calls[0][0] as EngineeringReleaseEvidenceDraft[]
    expect(drafts).toHaveLength(1)
    expect(drafts[0].url).toBeNull()
    expect(drafts[0].summary.length).toBeLessThanOrEqual(1000)
    expect((drafts[0].payload as { workflowName: string }).workflowName.length).toBeLessThanOrEqual(
      120,
    )
    expect(drafts[0].title.length).toBeLessThanOrEqual(200)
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
})
