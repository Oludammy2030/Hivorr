/**
 * Official engineering update sources for Phase 1.
 *
 * Only fixed, allow-listed HTTPS origins are contacted. Responses are read
 * incrementally and capped before parsing; error messages are stable codes and
 * never include bodies, headers or credentials. No source result can approve
 * or perform an update.
 */

export const OSV_API_ORIGIN = "https://api.osv.dev"
export const NPM_REGISTRY_ORIGIN = "https://registry.npmjs.org"
export const MAX_SOURCE_RESPONSE_BYTES = 2_000_000
export const MAX_OSV_BATCH_TARGETS = 100

export interface OsvWatchTarget {
  readonly componentId: string
  readonly name: string
  readonly version: string
}

export interface OsvAdvisoryRecord {
  readonly advisoryId: string
  readonly summary: string
  readonly severity: "critical" | "high" | "medium" | "low" | "informational" | "unknown"
  readonly publishedAt: string | null
  readonly modifiedAt: string | null
  readonly withdrawnAt: string | null
  readonly references: readonly string[]
  readonly raw: Record<string, unknown>
}

export interface OsvMatchRecord {
  readonly target: OsvWatchTarget
  readonly advisory: OsvAdvisoryRecord
  readonly matchStatus: "affected" | "withdrawn"
  readonly affectedRange: string | null
  readonly fixedVersion: string | null
}

export interface OsvFetchFailure {
  readonly code: string
  readonly targetKeys: readonly string[]
  readonly advisoryId: string | null
}

export interface OsvFetchResult {
  readonly matches: readonly OsvMatchRecord[]
  readonly failures: readonly OsvFetchFailure[]
  readonly attemptedTargetKeys: readonly string[]
  readonly failedTargetKeys: readonly string[]
  readonly completedTargetKeys: readonly string[]
}

export interface NpmWatchTarget {
  readonly componentId: string
  readonly name: string
}

export interface NpmLatestRelease {
  readonly target: NpmWatchTarget
  readonly version: string
  readonly channel: "stable" | "prerelease"
  readonly releaseUrl: string
  readonly notesUrl: string | null
}

export interface NpmReleaseFailure {
  readonly name: string
  readonly code: string
}

export interface NpmReleaseFetchResult {
  readonly releases: readonly NpmLatestRelease[]
  readonly failures: readonly NpmReleaseFailure[]
  readonly attemptedNames: readonly string[]
}

export interface SourceFetchOptions {
  readonly deadlineAt?: number
}

export class EngineeringSourceError extends Error {
  constructor(
    readonly code: string,
    message = "The engineering source request failed.",
    readonly recordsObserved = 0,
  ) {
    super(message)
    this.name = "EngineeringSourceError"
  }
}

/** Stable cursor key shared with `EngineeringMonitorRepository.listTargets`. */
export function targetKeyOf(target: OsvWatchTarget): string {
  return `${target.name}|${target.version}|${target.componentId}`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function optionalIso(value: unknown): string | null {
  if (typeof value !== "string") return null
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString()
}

function normalizeSeverity(value: unknown): OsvAdvisoryRecord["severity"] {
  if (typeof value !== "string") return "unknown"
  switch (value.trim().toLowerCase()) {
    case "critical":
      return "critical"
    case "high":
      return "high"
    case "moderate":
    case "medium":
      return "medium"
    case "low":
      return "low"
    case "informational":
    case "info":
      return "informational"
    default:
      return "unknown"
  }
}

function trimmed(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : ""
}

function advisorySeverity(raw: Record<string, unknown>): OsvAdvisoryRecord["severity"] {
  const databaseSpecific = isRecord(raw.database_specific) ? raw.database_specific : {}
  return normalizeSeverity(databaseSpecific.severity)
}

function advisorySummary(raw: Record<string, unknown>): string {
  const summary = trimmed(raw.summary, 2000)
  if (summary) return summary
  const details = trimmed(raw.details, 2000)
  return details || trimmed(raw.id, 2000) || "Advisory without summary"
}

function referencesOf(raw: Record<string, unknown>): readonly string[] {
  if (!Array.isArray(raw.references)) return []
  return raw.references
    .map((entry) => (isRecord(entry) ? trimmed(entry.url, 1000) : ""))
    .filter((url) => url.startsWith("https://"))
    .slice(0, 50)
}

function affectedDetails(
  raw: Record<string, unknown>,
  name: string,
): { readonly affectedRange: string | null; readonly fixedVersion: string | null } {
  if (!Array.isArray(raw.affected)) return { affectedRange: null, fixedVersion: null }
  for (const entry of raw.affected) {
    if (!isRecord(entry) || !isRecord(entry.package)) continue
    if (entry.package.ecosystem !== "npm" || entry.package.name !== name) continue
    if (!Array.isArray(entry.ranges)) continue
    let affectedRange: string | null = null
    let fixedVersion: string | null = null
    for (const range of entry.ranges) {
      if (!isRecord(range) || range.type !== "SEMVER" || !Array.isArray(range.events)) continue
      const parts: string[] = []
      for (const event of range.events) {
        if (!isRecord(event)) continue
        for (const key of ["introduced", "last_affected", "fixed", "limit"]) {
          const value = event[key]
          if (typeof value === "string") {
            parts.push(`${key} ${value}`)
            if (key === "fixed") fixedVersion = value.slice(0, 200)
          }
        }
      }
      if (parts.length > 0) affectedRange = parts.join(", ").slice(0, 500)
    }
    return { affectedRange, fixedVersion }
  }
  return { affectedRange: null, fixedVersion: null }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function retryAfterMs(value: string | null): number {
  if (!value) return 0
  const seconds = Number(value)
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(2_000, seconds * 1000)
  const date = Date.parse(value)
  if (!Number.isNaN(date)) return Math.min(2_000, Math.max(0, date - Date.now()))
  return 0
}

async function readBodyCapped(response: Response, failureCode: string): Promise<Uint8Array> {
  const declared = Number(response.headers.get("content-length"))
  if (Number.isFinite(declared) && declared > MAX_SOURCE_RESPONSE_BYTES) {
    await response.body?.cancel().catch(() => undefined)
    throw new EngineeringSourceError(failureCode)
  }
  if (!response.body) {
    let bytes: Uint8Array
    try {
      bytes = new Uint8Array(await response.arrayBuffer())
    } catch {
      throw new EngineeringSourceError(failureCode)
    }
    if (bytes.byteLength > MAX_SOURCE_RESPONSE_BYTES) {
      throw new EngineeringSourceError(failureCode)
    }
    return bytes
  }

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value || value.byteLength === 0) continue
      total += value.byteLength
      if (total > MAX_SOURCE_RESPONSE_BYTES) {
        await reader.cancel().catch(() => undefined)
        throw new EngineeringSourceError(failureCode)
      }
      chunks.push(value)
    }
  } catch (error) {
    if (error instanceof EngineeringSourceError) throw error
    throw new EngineeringSourceError(failureCode)
  }
  const combined = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    combined.set(chunk, offset)
    offset += chunk.byteLength
  }
  return combined
}

async function requestJson(
  url: string,
  init: RequestInit,
  failureCode: string,
  fetchImpl: typeof fetch,
  options: SourceFetchOptions = {},
): Promise<unknown> {
  let response: Response | undefined
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (options.deadlineAt !== undefined && Date.now() >= options.deadlineAt) {
      throw new EngineeringSourceError("source_deadline_exceeded")
    }
    try {
      response = await fetchImpl(url, {
        ...init,
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
        headers: {
          accept: "application/json",
          "user-agent": "hivorr-engineering-monitor/1",
          ...(init.headers ?? {}),
        },
      })
    } catch {
      throw new EngineeringSourceError(failureCode)
    }
    if (response.status === 429 && attempt === 0) {
      const wait = retryAfterMs(response.headers.get("retry-after"))
      await response.body?.cancel().catch(() => undefined)
      if (options.deadlineAt !== undefined && Date.now() + wait >= options.deadlineAt) {
        throw new EngineeringSourceError("source_deadline_exceeded")
      }
      await delay(wait)
      continue
    }
    break
  }
  if (!response || !response.ok) throw new EngineeringSourceError(failureCode)
  const bytes = await readBodyCapped(response, failureCode)
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown
  } catch {
    throw new EngineeringSourceError(failureCode)
  }
}

export async function fetchOsvMatches(
  targets: readonly OsvWatchTarget[],
  fetchImpl: typeof fetch = fetch,
  options: SourceFetchOptions = {},
): Promise<OsvFetchResult> {
  const uniqueTargets = new Map<string, OsvWatchTarget>()
  for (const target of targets) {
    uniqueTargets.set(`${target.componentId}:${target.version}`, target)
  }
  const ordered = [...uniqueTargets.values()]
  const matches: OsvMatchRecord[] = []
  const failures: OsvFetchFailure[] = []
  const attemptedTargetKeys: string[] = []
  const failedTargetKeys: string[] = []
  const completedTargetKeys: string[] = []
  if (ordered.length === 0) {
    return { matches, failures, attemptedTargetKeys, failedTargetKeys, completedTargetKeys }
  }

  const advisoryCache = new Map<string, OsvAdvisoryRecord>()
  const advisoryFailures = new Map<string, string>()

  async function loadAdvisory(id: string): Promise<OsvAdvisoryRecord> {
    const cached = advisoryCache.get(id)
    if (cached) return cached
    const prior = advisoryFailures.get(id)
    if (prior) throw new EngineeringSourceError(prior)
    try {
      const raw = await requestJson(
        `${OSV_API_ORIGIN}/v1/vulns/${encodeURIComponent(id)}`,
        { method: "GET" },
        "osv_detail_failed",
        fetchImpl,
        options,
      )
      if (!isRecord(raw) || raw.id !== id) {
        throw new EngineeringSourceError("osv_detail_failed")
      }
      const advisory: OsvAdvisoryRecord = {
        advisoryId: id.slice(0, 200),
        summary: advisorySummary(raw),
        severity: advisorySeverity(raw),
        publishedAt: optionalIso(raw.published),
        modifiedAt: optionalIso(raw.modified),
        withdrawnAt: optionalIso(raw.withdrawn),
        references: referencesOf(raw),
        raw,
      }
      advisoryCache.set(id, advisory)
      return advisory
    } catch (error) {
      const code = error instanceof EngineeringSourceError ? error.code : "osv_detail_failed"
      advisoryFailures.set(id, code)
      throw new EngineeringSourceError(code)
    }
  }

  for (let start = 0; start < ordered.length; start += MAX_OSV_BATCH_TARGETS) {
    const chunk = ordered.slice(start, start + MAX_OSV_BATCH_TARGETS)
    const chunkKeys = chunk.map(targetKeyOf)
    if (options.deadlineAt !== undefined && Date.now() >= options.deadlineAt) {
      failures.push({
        code: "source_deadline_exceeded",
        targetKeys: chunkKeys,
        advisoryId: null,
      })
      break
    }

    let batch: unknown
    try {
      batch = await requestJson(
        `${OSV_API_ORIGIN}/v1/querybatch`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            queries: chunk.map((target) => ({
              package: { ecosystem: "npm", name: target.name },
              version: target.version,
            })),
          }),
        },
        "osv_query_failed",
        fetchImpl,
        options,
      )
    } catch (error) {
      const code = error instanceof EngineeringSourceError ? error.code : "osv_query_failed"
      if (code === "source_deadline_exceeded") {
        failures.push({ code, targetKeys: chunkKeys, advisoryId: null })
        break
      }
      attemptedTargetKeys.push(...chunkKeys)
      failedTargetKeys.push(...chunkKeys)
      failures.push({ code, targetKeys: chunkKeys, advisoryId: null })
      continue
    }

    if (!isRecord(batch) || !Array.isArray(batch.results)) {
      attemptedTargetKeys.push(...chunkKeys)
      failedTargetKeys.push(...chunkKeys)
      failures.push({ code: "osv_query_failed", targetKeys: chunkKeys, advisoryId: null })
      continue
    }
    if (batch.results.length !== chunk.length) {
      attemptedTargetKeys.push(...chunkKeys)
      failedTargetKeys.push(...chunkKeys)
      failures.push({ code: "osv_query_failed", targetKeys: chunkKeys, advisoryId: null })
      continue
    }

    let deadlineHit = false
    for (let index = 0; index < chunk.length; index += 1) {
      const target = chunk[index]
      const key = targetKeyOf(target)
      const result = batch.results[index]
      attemptedTargetKeys.push(key)
      if (!isRecord(result)) {
        failedTargetKeys.push(key)
        failures.push({ code: "osv_query_failed", targetKeys: [key], advisoryId: null })
        continue
      }
      if (result.vulns === undefined) {
        completedTargetKeys.push(key)
        continue
      }
      if (!Array.isArray(result.vulns)) {
        failedTargetKeys.push(key)
        failures.push({ code: "osv_query_failed", targetKeys: [key], advisoryId: null })
        continue
      }
      let targetFailed = false
      for (const entry of result.vulns) {
        if (!isRecord(entry) || typeof entry.id !== "string") {
          targetFailed = true
          failures.push({ code: "osv_query_failed", targetKeys: [key], advisoryId: null })
          break
        }
        try {
          const advisory = await loadAdvisory(entry.id)
          const details = affectedDetails(advisory.raw, target.name)
          matches.push({
            target,
            advisory,
            matchStatus: advisory.withdrawnAt ? "withdrawn" : "affected",
            ...details,
          })
        } catch (error) {
          const code = error instanceof EngineeringSourceError ? error.code : "osv_detail_failed"
          targetFailed = true
          failures.push({
            code,
            targetKeys: [key],
            advisoryId: entry.id.slice(0, 200),
          })
          if (code === "source_deadline_exceeded") {
            deadlineHit = true
          }
          break
        }
      }
      if (targetFailed) {
        failedTargetKeys.push(key)
        if (deadlineHit) break
      } else {
        completedTargetKeys.push(key)
      }
    }
    if (deadlineHit) break
  }

  return { matches, failures, attemptedTargetKeys, failedTargetKeys, completedTargetKeys }
}

export async function fetchNpmLatestReleases(
  targets: readonly NpmWatchTarget[],
  fetchImpl: typeof fetch = fetch,
  options: SourceFetchOptions = {},
): Promise<NpmReleaseFetchResult> {
  const byName = new Map<string, NpmWatchTarget[]>()
  for (const target of targets) {
    const current = byName.get(target.name) ?? []
    current.push(target)
    byName.set(target.name, current)
  }
  const releases: NpmLatestRelease[] = []
  const failures: NpmReleaseFailure[] = []
  const attemptedNames: string[] = []
  for (const [name, nameTargets] of byName) {
    if (options.deadlineAt !== undefined && Date.now() >= options.deadlineAt) {
      failures.push({ name, code: "source_deadline_exceeded" })
      break
    }
    let version: string
    try {
      const raw = await requestJson(
        `${NPM_REGISTRY_ORIGIN}/${encodeURIComponent(name)}/latest`,
        { method: "GET" },
        "npm_registry_failed",
        fetchImpl,
        options,
      )
      if (!isRecord(raw) || typeof raw.version !== "string" || raw.version.length > 200) {
        throw new EngineeringSourceError("npm_registry_invalid")
      }
      version = raw.version.trim()
      if (!version) throw new EngineeringSourceError("npm_registry_invalid")
    } catch (error) {
      const code = error instanceof EngineeringSourceError ? error.code : "npm_registry_failed"
      failures.push({ name, code })
      if (code === "source_deadline_exceeded") break
      attemptedNames.push(name)
      continue
    }
    attemptedNames.push(name)
    for (const target of nameTargets) {
      releases.push({
        target,
        version,
        channel: version.includes("-") ? "prerelease" : "stable",
        releaseUrl: `https://www.npmjs.com/package/${encodeURIComponent(name)}/v/${encodeURIComponent(version)}`,
        notesUrl: null,
      })
    }
  }
  return { releases, failures, attemptedNames }
}
