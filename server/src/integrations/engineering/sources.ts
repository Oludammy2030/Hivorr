/**
 * Official engineering update sources for Phase 1.
 *
 * Only fixed, allow-listed HTTPS origins are contacted. Responses are parsed
 * defensively; error messages are stable codes and never include bodies,
 * headers or credentials. No source result can approve or perform an update.
 */

export const OSV_API_ORIGIN = "https://api.osv.dev"
export const NPM_REGISTRY_ORIGIN = "https://registry.npmjs.org"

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
}

export interface SourceFetchOptions {
  readonly deadlineAt?: number
}

export const MAX_SOURCE_RESPONSE_BYTES = 2_000_000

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

async function requestJson(
  url: string,
  init: RequestInit,
  failureCode: string,
  fetchImpl: typeof fetch,
  options: SourceFetchOptions = {},
): Promise<unknown> {
  if (options.deadlineAt !== undefined && Date.now() >= options.deadlineAt) {
    throw new EngineeringSourceError("source_deadline_exceeded")
  }
  let response: Response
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
  if (!response.ok) throw new EngineeringSourceError(failureCode)
  const declared = Number(response.headers.get("content-length"))
  if (Number.isFinite(declared) && declared > MAX_SOURCE_RESPONSE_BYTES) {
    throw new EngineeringSourceError(failureCode)
  }
  let bytes: ArrayBuffer
  try {
    bytes = await response.arrayBuffer()
  } catch {
    throw new EngineeringSourceError(failureCode)
  }
  if (bytes.byteLength > MAX_SOURCE_RESPONSE_BYTES) {
    throw new EngineeringSourceError(failureCode)
  }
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
): Promise<readonly OsvMatchRecord[]> {
  const uniqueTargets = new Map<string, OsvWatchTarget>()
  for (const target of targets) {
    uniqueTargets.set(`${target.componentId}:${target.version}`, target)
  }
  const ordered = [...uniqueTargets.values()]
  if (ordered.length === 0) return []

  const body = JSON.stringify({
    queries: ordered.map((target) => ({
      package: { ecosystem: "npm", name: target.name },
      version: target.version,
    })),
  })
  const batch = await requestJson(
    `${OSV_API_ORIGIN}/v1/querybatch`,
    { method: "POST", headers: { "content-type": "application/json" }, body },
    "osv_query_failed",
    fetchImpl,
    options,
  )
  if (!isRecord(batch) || !Array.isArray(batch.results)) {
    throw new EngineeringSourceError("osv_query_failed")
  }
  if (batch.results.length !== ordered.length) {
    throw new EngineeringSourceError("osv_query_failed")
  }

  const advisoryCache = new Map<string, OsvAdvisoryRecord>()
  const matches: OsvMatchRecord[] = []

  async function loadAdvisory(id: string): Promise<OsvAdvisoryRecord> {
    const cached = advisoryCache.get(id)
    if (cached) return cached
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
  }

  for (let index = 0; index < ordered.length; index += 1) {
    const target = ordered[index]
    const result = batch.results[index]
    if (!isRecord(result)) throw new EngineeringSourceError("osv_query_failed")
    if (result.vulns === undefined) continue
    if (!Array.isArray(result.vulns)) throw new EngineeringSourceError("osv_query_failed")
    for (const entry of result.vulns) {
      if (!isRecord(entry) || typeof entry.id !== "string") {
        throw new EngineeringSourceError("osv_query_failed")
      }
      const advisory = await loadAdvisory(entry.id)
      const details = affectedDetails(advisory.raw, target.name)
      matches.push({
        target,
        advisory,
        matchStatus: advisory.withdrawnAt ? "withdrawn" : "affected",
        ...details,
      })
    }
  }
  return matches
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
  for (const [name, nameTargets] of byName) {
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
      continue
    }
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
  return { releases, failures }
}
