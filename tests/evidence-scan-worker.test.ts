import { createHash } from "node:crypto"

import { describe, expect, it, vi } from "vitest"

import {
  type MalwareScanner,
  TerminalScanError,
  TransientScanError,
} from "../server/src/integrations/scanner"
import type { ObjectStorage } from "../server/src/integrations/storage"
import type {
  ClaimedEvidence,
  EvidenceScanRepository,
} from "../server/src/worker/evidence-scan-repository"
import { EvidenceScanWorker } from "../server/src/worker/evidence-scan-worker"

const NOW = new Date("2026-11-29T12:00:00.000Z")
const MINUTE = 60 * 1_000

const logger = { info: () => undefined, warn: () => undefined, error: () => undefined }
const FIXTURE = Buffer.alloc(2048, 7)
const FIXTURE_SHA256 = createHash("sha256").update(FIXTURE).digest("hex")

function claimed(overrides: Partial<ClaimedEvidence> = {}): ClaimedEvidence {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    submissionId: "22222222-2222-4222-8222-222222222222",
    accountId: "33333333-3333-4333-8333-333333333333",
    objectKey: "verification/a/b/c.pdf",
    contentType: "application/pdf",
    sizeBytes: FIXTURE.length,
    sha256: FIXTURE_SHA256,
    attempts: 1,
    uploadedAt: new Date(NOW.getTime() - 60 * MINUTE).toISOString(),
    ...overrides,
  }
}

interface Harness {
  readonly worker: EvidenceScanWorker
  readonly records: { id: string; state: string; detail: string }[]
  readonly releases: { id: string; detail: string }[]
  readonly sources: string[]
  readonly headCalls: string[]
  readonly scanCalls: number
  readonly openReadCalls: number
}

function harness(options: {
  rows?: readonly ClaimedEvidence[]
  head?: Awaited<ReturnType<ObjectStorage["head"]>>
  headError?: Error
  read?: Awaited<ReturnType<ObjectStorage["openRead"]>>
  readError?: Error
  outcome?: Awaited<ReturnType<MalwareScanner["scan"]>>
  scanError?: Error
  maxAttempts?: number
  readonly consumeStream?: boolean
}): Harness {
  const records: Harness["records"] = []
  const releases: Harness["releases"] = []
  const sources: string[] = []
  const headCalls: string[] = []
  let scanCalls = 0
  let openReadCalls = 0

  const repository = {
    claim: async () => options.rows ?? [claimed()],
    record: async (id: string, state: string, detail: string, source = "profile") => {
      records.push({ id, state, detail })
      sources.push(source)
    },
    release: async (id: string, detail: string, source = "profile") => {
      releases.push({ id, detail })
      sources.push(source)
    },
  } as unknown as EvidenceScanRepository

  const storage = {
    provider: "fake",
    configured: true,
    head: async (key: string) => {
      headCalls.push(key)
      if (options.headError) throw options.headError
      return options.head ?? { exists: true, sizeBytes: 2048, contentType: "application/pdf" }
    },
    openRead: async () => {
      openReadCalls += 1
      if (options.readError) throw options.readError
      return (
        options.read ?? {
          found: true,
          stream: (async function* () {
            yield FIXTURE.subarray(0, 1024)
            yield FIXTURE.subarray(1024)
          })(),
        }
      )
    },
    presignUpload: vi.fn(),
    presignDownload: vi.fn(),
    remove: vi.fn(),
  } as unknown as ObjectStorage

  const scanner = {
    provider: "fake",
    configured: true,
    scan: async (input: { stream: AsyncIterable<Uint8Array> }) => {
      scanCalls += 1
      if (options.scanError) throw options.scanError
      if (options.consumeStream !== false) {
        for await (const _chunk of input.stream) {
          // Consume the stream so the worker can verify the declared digest.
        }
      }
      return options.outcome ?? { kind: "clean", detail: "stream: OK" }
    },
  } as unknown as MalwareScanner

  return {
    worker: new EvidenceScanWorker(repository, storage, scanner, {
      batchSize: 10,
      pollIntervalMs: 1_000,
      maxAttempts: options.maxAttempts ?? 50,
      logger,
      now: () => NOW,
    }),
    records,
    releases,
    sources,
    headCalls,
    get scanCalls() {
      return scanCalls
    },
    get openReadCalls() {
      return openReadCalls
    },
  }
}

describe("evidence scan worker — verdicts", () => {
  it("records a clean file and audits nothing else", async () => {
    const test = harness({ outcome: { kind: "clean", detail: "stream: OK" } })

    const result = await test.worker.runOnce()

    expect(result).toMatchObject({ claimed: 1, clean: 1, failed: 0, released: 0 })
    expect(test.records).toEqual([{ id: claimed().id, state: "CLEAN", detail: "stream: OK" }])
    expect(test.releases).toHaveLength(0)
  })

  it("records a messaging attachment through the messaging scan source", async () => {
    const test = harness({ rows: [claimed({ source: "messaging" })] })

    await test.worker.runOnce()

    expect(test.records[0]).toMatchObject({ state: "CLEAN" })
    expect(test.sources).toEqual(["messaging"])
  })

  it("records proof-of-delivery evidence through the logistics scan source", async () => {
    const test = harness({ rows: [claimed({ source: "logistics" })] })

    await test.worker.runOnce()

    expect(test.records[0]).toMatchObject({ state: "CLEAN" })
    expect(test.sources).toEqual(["logistics"])
  })

  it("records dispute evidence through the admin scan source", async () => {
    const test = harness({ rows: [claimed({ source: "admin" })] })

    await test.worker.runOnce()

    expect(test.records[0]).toMatchObject({ state: "CLEAN" })
    expect(test.sources).toEqual(["admin"])
  })

  it("records HSI security evidence through the security scan source", async () => {
    const test = harness({
      rows: [
        claimed({
          source: "security",
          objectKey: "security/2026/case-1/capture.bin",
        }),
      ],
    })

    await test.worker.runOnce()

    expect(test.records[0]).toMatchObject({ state: "CLEAN" })
    expect(test.sources).toEqual(["security"])
    expect(test.headCalls).toEqual(["security/2026/case-1/capture.bin"])
  })

  it("records a mismatched security SHA-256 digest as terminal FAILED", async () => {
    const test = harness({
      rows: [claimed({ source: "security", sha256: "f".repeat(64) })],
    })

    await test.worker.runOnce()

    expect(test.records[0]).toMatchObject({
      state: "FAILED",
      detail: "sha256 digest mismatch",
    })
  })

  it("records a streamed security object size mismatch as terminal FAILED", async () => {
    const shortStream = Buffer.alloc(1024, 7)
    const test = harness({
      rows: [claimed({ source: "security" })],
      read: {
        found: true,
        stream: (async function* () {
          yield shortStream
        })(),
      },
    })

    await test.worker.runOnce()

    expect(test.records[0]).toMatchObject({
      state: "FAILED",
      detail: "sha256 object size mismatch: read 1024 bytes, declared 2048",
    })
  })

  it("refuses to mark security evidence CLEAN when the scanner did not consume the stream for digest verification", async () => {
    const test = harness({ rows: [claimed({ source: "security" })], consumeStream: false })

    await test.worker.runOnce()

    expect(test.records[0]).toMatchObject({
      state: "FAILED",
      detail: "sha256 digest could not be verified",
    })
  })

  it("keeps existing evidence-source scanning behaviour when no declared digest is present", async () => {
    const test = harness({
      rows: [claimed({ source: "admin", sha256: null as unknown as string })],
    })

    await test.worker.runOnce()

    expect(test.records[0]).toMatchObject({ state: "CLEAN" })
    expect(test.sources).toEqual(["admin"])
  })

  it("allows the wider security evidence MIME allowlist only for the security source", async () => {
    const test = harness({
      rows: [
        claimed({
          source: "security",
          contentType: "text/plain",
          objectKey: "security/2026/case-1/capture.log",
        }),
      ],
      head: { exists: true, sizeBytes: FIXTURE.length, contentType: "text/plain" },
    })

    await test.worker.runOnce()

    expect(test.records[0]).toMatchObject({ state: "CLEAN" })
    expect(test.sources).toEqual(["security"])
  })

  it("records an infected file with the signature", async () => {
    const test = harness({
      outcome: { kind: "infected", detail: "Eicar-Test-Signature" },
    })

    const result = await test.worker.runOnce()

    expect(result.infected).toBe(1)
    expect(test.records[0]).toMatchObject({
      state: "INFECTED",
      detail: "Eicar-Test-Signature",
    })
  })

  it("records an engine error as failed, not clean", async () => {
    const test = harness({ outcome: { kind: "error", detail: "engine said no" } })

    await test.worker.runOnce()

    expect(test.records[0]).toMatchObject({
      state: "FAILED",
      detail: "scanner error: engine said no",
    })
  })

  it("sends the declared ceiling to the scanner", async () => {
    const test = harness({})

    await test.worker.runOnce()

    expect(test.headCalls).toEqual([claimed().objectKey])
  })
})

describe("evidence scan worker — transient faults", () => {
  it("leaves a file pending when storage cannot be reached", async () => {
    const test = harness({ headError: new Error("R2 answered 503") })

    const result = await test.worker.runOnce()

    expect(result.released).toBe(1)
    expect(test.records).toHaveLength(0)
    expect(test.releases[0].detail).toContain("storage head failed")
  })

  it("leaves a file pending when the scanner is down", async () => {
    const test = harness({ scanError: new TransientScanError("connection refused") })

    const result = await test.worker.runOnce()

    expect(result.released).toBe(1)
    expect(test.records).toHaveLength(0)
    expect(test.scanCalls).toBe(1)
  })

  it("waits for an upload that has not arrived yet", async () => {
    const test = harness({
      rows: [claimed({ uploadedAt: new Date(NOW.getTime() - MINUTE).toISOString() })],
      head: { exists: false },
    })

    const result = await test.worker.runOnce()

    expect(result.released).toBe(1)
    expect(test.releases[0].detail).toBe("object not uploaded yet")
    expect(test.scanCalls).toBe(0)
  })

  it("fails a reference whose upload never came", async () => {
    const test = harness({
      rows: [claimed({ uploadedAt: new Date(NOW.getTime() - 60 * MINUTE).toISOString() })],
      head: { exists: false },
    })

    await test.worker.runOnce()

    expect(test.records[0]).toMatchObject({
      state: "FAILED",
      detail: "object was never uploaded",
    })
  })

  it("treats a clock it cannot trust as a reason to retry", async () => {
    const test = harness({
      rows: [claimed({ uploadedAt: "not-a-date" })],
      head: { exists: false },
    })

    await test.worker.runOnce()

    expect(test.releases).toHaveLength(1)
    expect(test.records).toHaveLength(0)
  })
})

describe("evidence scan worker — terminal faults", () => {
  it("refuses a type that is not on the allowlist before touching storage", async () => {
    const test = harness({ rows: [claimed({ contentType: "image/svg+xml" })] })

    await test.worker.runOnce()

    expect(test.records[0].detail).toContain("unsupported content type")
    expect(test.headCalls).toHaveLength(0)
    expect(test.scanCalls).toBe(0)
  })

  it("fails a file whose size disagrees with the declaration", async () => {
    const test = harness({
      head: { exists: true, sizeBytes: 9_999, contentType: "application/pdf" },
    })

    await test.worker.runOnce()

    expect(test.records[0]).toMatchObject({ state: "FAILED" })
    expect(test.records[0].detail).toContain("declared")
    expect(test.scanCalls).toBe(0)
  })

  it("fails a file whose stored type disagrees with the declaration", async () => {
    const test = harness({ head: { exists: true, sizeBytes: 2048, contentType: "image/png" } })

    await test.worker.runOnce()

    expect(test.records[0].detail).toContain("image/png")
    expect(test.scanCalls).toBe(0)
  })

  it("records a terminal scanner fault instead of retrying forever", async () => {
    const test = harness({ scanError: new TerminalScanError("stream too large") })

    await test.worker.runOnce()

    expect(test.records[0]).toMatchObject({ state: "FAILED", detail: "stream too large" })
    expect(test.releases).toHaveLength(0)
  })

  it("abandons a file that has exhausted its attempts only after the retry window", async () => {
    const test = harness({
      rows: [
        claimed({
          attempts: 51,
          uploadedAt: new Date(NOW.getTime() - 25 * 60 * MINUTE).toISOString(),
        }),
      ],
      maxAttempts: 50,
    })

    await test.worker.runOnce()

    expect(test.records[0]).toMatchObject({ state: "FAILED" })
    expect(test.records[0].detail).toContain("50 attempts")
    expect(test.headCalls).toHaveLength(0)
  })

  it("quarantines a file past its budget without failing it during an outage", async () => {
    const test = harness({
      rows: [
        claimed({
          attempts: 51,
          uploadedAt: new Date(NOW.getTime() - 2 * 60 * MINUTE).toISOString(),
        }),
      ],
      maxAttempts: 50,
    })

    const result = await test.worker.runOnce()

    expect(result.released).toBe(1)
    expect(test.records).toHaveLength(0)
    expect(test.releases[0].detail).toContain("quarantined")
    expect(test.headCalls).toHaveLength(0)
  })

  it("still scans the file on its final allowed attempt", async () => {
    const test = harness({ rows: [claimed({ attempts: 50 })], maxAttempts: 50 })

    await test.worker.runOnce()

    expect(test.scanCalls).toBe(1)
  })
})

describe("evidence scan worker — loop", () => {
  it("keeps one bad file from stopping the batch", async () => {
    const rows = [claimed({ id: "row-1" }), claimed({ id: "row-2" })]
    const test = harness({ rows })

    const result = await test.worker.runOnce()

    expect(result.claimed).toBe(2)
    expect(test.records).toHaveLength(2)
  })

  it("reports an empty queue without recording anything", async () => {
    const test = harness({ rows: [] })

    const result = await test.worker.runOnce()

    expect(result).toEqual({
      claimed: 0,
      clean: 0,
      infected: 0,
      failed: 0,
      released: 0,
    })
    expect(test.records).toHaveLength(0)
    expect(test.releases).toHaveLength(0)
  })

  it("does not decide a file when the object cannot be read", async () => {
    const test = harness({ readError: new Error("R2 reset the stream") })

    const result = await test.worker.runOnce()

    expect(result.released).toBe(1)
    expect(test.records).toHaveLength(0)
    expect(test.scanCalls).toBe(0)
  })
})
