import { createHash } from "node:crypto"

import { type MalwareScanner, TerminalScanError } from "../integrations/scanner"
import type { ObjectStorage } from "../integrations/storage"
import { isAllowedEvidenceContentType } from "../modules/profile/domain/evidence"
import { isAllowedSecurityEvidenceContentType } from "../modules/security/security"
import type { EvidenceScanRepository, EvidenceScanSource } from "./evidence-scan-repository"
import type { OutboxLogger } from "./outbox"

/**
 * Evidence scanning loop (EP-02-012).
 *
 * One file at a time per worker process, oldest first. The scan is deliberately
 * not part of the API: the bytes never pass through a request, and a slow engine
 * never holds a user's request open.
 *
 * The distinction that matters is transient versus terminal. A scanner that is
 * restarting, an R2 blip, or a file the client has not uploaded yet must all
 * leave the reference `PENDING` and retryable — a customer must not lose an
 * identity document because of a thirty-second outage. Only a real verdict, or a
 * fault in the file itself, decides the reference, and every decision is
 * terminal.
 */
const OBJECT_GRACE_MS = 15 * 60 * 1_000

/**
 * The budget only exists for a file that keeps killing the worker. An outage is
 * not a poison file, so exhaustion quarantines a reference instead of failing it:
 * it is skipped without being scanned until this window closes, and only then is
 * it recorded `FAILED`. A two-hour scanner outage must not cost anyone their
 * identity document.
 */
const QUARANTINE_MS = 24 * 60 * 60 * 1_000

export interface EvidenceScanWorkerOptions {
  readonly batchSize: number
  readonly pollIntervalMs: number
  readonly maxAttempts: number
  readonly logger: OutboxLogger
  readonly now?: () => Date
}

export interface EvidenceScanRunResult {
  readonly claimed: number
  readonly clean: number
  readonly infected: number
  readonly failed: number
  readonly released: number
}

type Outcome = "clean" | "infected" | "failed" | "released"

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "unknown scan failure"
}

function bareType(value: string): string {
  return value.split(";")[0]?.trim().toLowerCase() ?? ""
}

export class EvidenceScanWorker {
  private readonly abort = new AbortController()
  private readonly now: () => Date
  private timer: NodeJS.Timeout | undefined
  private inFlight: Promise<EvidenceScanRunResult> | undefined
  private stopping = false

  constructor(
    private readonly repository: EvidenceScanRepository,
    private readonly storage: ObjectStorage,
    private readonly scanner: MalwareScanner,
    private readonly options: EvidenceScanWorkerOptions,
  ) {
    this.now = options.now ?? (() => new Date())
  }

  async runOnce(): Promise<EvidenceScanRunResult> {
    const rows = await this.repository.claim(this.options.batchSize)
    const counts: Record<Outcome, number> = {
      clean: 0,
      infected: 0,
      failed: 0,
      released: 0,
    }

    for (const row of rows) {
      if (this.abort.signal.aborted) break
      try {
        const outcome = await this.processOne(
          row.id,
          row.objectKey,
          row.contentType,
          {
            sizeBytes: row.sizeBytes,
            uploadedAt: row.uploadedAt,
            attempts: row.attempts,
            sha256: row.sha256,
          },
          row.source ?? "profile",
        )
        counts[outcome] += 1
      } catch (error) {
        counts.released += 1
        this.options.logger.error({
          message: "evidence scan failed unexpectedly",
          evidenceId: row.id,
          error: messageOf(error),
        })
      }
    }

    return {
      claimed: rows.length,
      clean: counts.clean,
      infected: counts.infected,
      failed: counts.failed,
      released: counts.released,
    }
  }

  private async processOne(
    id: string,
    objectKey: string,
    contentType: string,
    declared: { sizeBytes: number; uploadedAt: string; attempts: number; sha256: string },
    source: EvidenceScanSource,
  ): Promise<Outcome> {
    const contentTypeAllowed =
      source === "security"
        ? isAllowedSecurityEvidenceContentType(contentType)
        : isAllowedEvidenceContentType(contentType)
    if (!contentTypeAllowed) {
      return this.decide(id, "FAILED", `unsupported content type: ${bareType(contentType)}`, source)
    }

    // The claim already counted this attempt. Past the budget, stop feeding this
    // file to the worker: a poison object would otherwise kill every process that
    // picks it up. It is only abandoned once the retry window has closed, so a
    // sustained outage cannot destroy a submission.
    if (declared.attempts > this.options.maxAttempts) {
      const age = this.now().getTime() - Date.parse(declared.uploadedAt)
      const windowClosed = Number.isFinite(age) && age >= QUARANTINE_MS
      return windowClosed
        ? this.decide(
            id,
            "FAILED",
            `abandoned after ${this.options.maxAttempts} attempts in 24 hours`,
            source,
          )
        : this.release(id, "quarantined until the retry window closes", source)
    }

    let head
    try {
      head = await this.storage.head(objectKey)
    } catch (error) {
      return this.release(id, `storage head failed: ${messageOf(error)}`, source)
    }

    if (!head.exists) {
      const age = this.now().getTime() - Date.parse(declared.uploadedAt)
      // A reference is created before the client PUTs, so a missing object is
      // normal for a while. An unparseable or future timestamp is treated the
      // same way: retry rather than fail on a clock we do not trust.
      const stillWithinGrace = !Number.isFinite(age) || age < OBJECT_GRACE_MS
      return stillWithinGrace
        ? this.release(id, "object not uploaded yet", source)
        : this.decide(id, "FAILED", "object was never uploaded", source)
    }

    if (head.sizeBytes !== undefined && head.sizeBytes !== declared.sizeBytes) {
      return this.decide(
        id,
        "FAILED",
        `object is ${head.sizeBytes} bytes, declared ${declared.sizeBytes}`,
        source,
      )
    }
    if (head.contentType && bareType(head.contentType) !== bareType(contentType)) {
      return this.decide(
        id,
        "FAILED",
        `object is ${bareType(head.contentType)}, declared ${bareType(contentType)}`,
        source,
      )
    }

    let read
    try {
      read = await this.storage.openRead(objectKey, { maxBytes: declared.sizeBytes })
    } catch (error) {
      return this.release(id, `storage read failed: ${messageOf(error)}`, source)
    }
    if (!read.found) {
      return this.release(id, "object disappeared before it could be read", source)
    }

    const digest = createHash("sha256")
    let hashedBytes = 0
    let streamCompleted = false
    const hashingStream = (async function* () {
      for await (const chunk of read.stream) {
        digest.update(chunk)
        hashedBytes += chunk.byteLength
        yield chunk
      }
      streamCompleted = true
    })()

    try {
      const outcome = await this.scanner.scan({
        stream: hashingStream,
        maxBytes: declared.sizeBytes,
      })
      if (outcome.kind === "clean") {
        if (source === "security") {
          if (!streamCompleted) {
            return this.decide(id, "FAILED", "sha256 digest could not be verified", source)
          }
          if (hashedBytes !== declared.sizeBytes) {
            return this.decide(
              id,
              "FAILED",
              `sha256 object size mismatch: read ${hashedBytes} bytes, declared ${declared.sizeBytes}`,
              source,
            )
          }
          if (digest.digest("hex") !== declared.sha256) {
            return this.decide(id, "FAILED", "sha256 digest mismatch", source)
          }
        }
        return this.decide(id, "CLEAN", outcome.detail, source)
      }
      if (outcome.kind === "infected") return this.decide(id, "INFECTED", outcome.detail, source)
      return this.decide(id, "FAILED", `scanner error: ${outcome.detail}`, source)
    } catch (error) {
      if (error instanceof TerminalScanError) {
        return this.decide(id, "FAILED", error.message, source)
      }
      return this.release(id, `scanner unavailable: ${messageOf(error)}`, source)
    }
  }

  private async decide(
    id: string,
    state: "CLEAN" | "INFECTED" | "FAILED",
    detail: string,
    source: EvidenceScanSource,
  ): Promise<Outcome> {
    await this.repository.record(id, state, detail, source)
    if (state === "CLEAN") {
      this.options.logger.info({ message: "evidence scanned clean", evidenceId: id })
      return "clean"
    }
    if (state === "INFECTED") {
      this.options.logger.warn({
        message: "evidence is infected",
        evidenceId: id,
        detail,
      })
      return "infected"
    }
    this.options.logger.warn({ message: "evidence scan failed", evidenceId: id, detail })
    return "failed"
  }

  private async release(id: string, detail: string, source: EvidenceScanSource): Promise<Outcome> {
    await this.repository.release(id, detail, source)
    this.options.logger.warn({
      message: "evidence scan deferred",
      evidenceId: id,
      detail,
    })
    return "released"
  }

  start(): void {
    if (this.timer || this.inFlight) return
    this.stopping = false
    this.schedule(0)
  }

  private schedule(delayMs: number): void {
    this.timer = setTimeout(() => {
      this.timer = undefined
      void this.tick()
    }, delayMs)
  }

  private async tick(): Promise<void> {
    if (this.stopping) return
    this.inFlight = this.runOnce()
    let claimed = 0
    try {
      const result = await this.inFlight
      claimed = result.claimed
    } catch (error) {
      this.options.logger.error({
        message: "evidence scan poll failed",
        error: messageOf(error),
      })
    } finally {
      this.inFlight = undefined
    }
    if (this.stopping) return
    this.schedule(claimed === 0 ? this.options.pollIntervalMs : 0)
  }

  async stop(): Promise<void> {
    this.stopping = true
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = undefined
    }
    this.abort.abort()
    if (this.inFlight) await this.inFlight.catch(() => undefined)
  }
}
