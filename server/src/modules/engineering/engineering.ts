export const ENGINEERING_CATEGORIES = [
  "runtime",
  "framework",
  "library",
  "database",
  "storage",
  "infrastructure",
  "security_tool",
  "observability",
  "testing",
  "external_service",
  "unknown",
] as const

export type EngineeringCategory = (typeof ENGINEERING_CATEGORIES)[number]

export const ENGINEERING_SEVERITIES = [
  "critical",
  "high",
  "medium",
  "low",
  "informational",
  "unknown",
] as const

export type EngineeringSeverity = (typeof ENGINEERING_SEVERITIES)[number]

export type EngineeringLifecycleStatus =
  | "unknown"
  | "supported"
  | "approaching_eol"
  | "end_of_life"
  | "unsupported"

export interface EngineeringComponentInstallationView {
  readonly componentId: string
  readonly componentKey: string
  readonly name: string
  readonly category: EngineeringCategory
  readonly ownerName: string
  readonly criticality: "unknown" | "low" | "medium" | "high" | "critical"
  readonly exposure: "unknown" | "internal" | "internet_facing"
  readonly lifecycleStatus: EngineeringLifecycleStatus
  readonly environment: string | null
  readonly ecosystem: string | null
  readonly installedVersion: string | null
  readonly latestVersion: string | null
  readonly updateAvailable: boolean | null
  readonly releaseUrl: string | null
  readonly notesUrl: string | null
  readonly advisoryCount: number
  readonly lastSeenAt: string | null
  readonly latestFetchedAt: string | null
}

export interface EngineeringAdvisoryView {
  readonly id: string
  readonly componentName: string
  readonly environment: string | null
  readonly installedVersion: string
  readonly advisoryId: string
  readonly summary: string
  readonly severity: EngineeringSeverity
  readonly matchStatus: "affected" | "withdrawn" | "unknown"
  readonly affectedRange: string | null
  readonly fixedVersion: string | null
  readonly withdrawnAt: string | null
  readonly references: readonly string[]
  readonly fetchedAt: string
  readonly lastSeenAt: string
}

export interface EngineeringSourceStateView {
  readonly source: string
  readonly status: "never_synced" | "healthy" | "degraded" | "failed"
  readonly lastAttemptAt: string | null
  readonly lastSuccessAt: string | null
  readonly lastErrorCode: string | null
  readonly consecutiveFailures: number
}

export interface EngineeringSourceRunView {
  readonly id: string
  readonly source: string
  readonly status: "running" | "succeeded" | "failed"
  readonly startedAt: string
  readonly finishedAt: string | null
  readonly recordsObserved: number
  readonly errorCode: string | null
}

export interface EngineeringJobLeaseView {
  readonly jobKey: string
  readonly nextRunAt: string
  readonly leaseOwner: string | null
  readonly leaseUntil: string | null
  readonly lastRunAt: string | null
  readonly lastStatus: "succeeded" | "failed" | null
  readonly lastErrorCode: string | null
}

export interface EngineeringOverviewSummary {
  readonly totalComponents: number
  readonly installedComponents: number
  readonly componentsWithUpdates: number
  readonly componentsWithUnknownUpdateState: number
  readonly componentsWithAdvisories: number
  readonly criticalOrHighAdvisories: number
  readonly unhealthySources: number
}

export interface EngineeringOverviewView {
  readonly generatedAt: string
  readonly summary: EngineeringOverviewSummary
  readonly advisoryTotal: number
  readonly components: readonly EngineeringComponentInstallationView[]
  readonly advisories: readonly EngineeringAdvisoryView[]
  readonly sources: readonly EngineeringSourceStateView[]
  readonly recentRuns: readonly EngineeringSourceRunView[]
  readonly leases: readonly EngineeringJobLeaseView[]
}

function numericParts(version: string): readonly number[] | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(version.trim())
  if (!match) return null
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

/**
 * True only when both versions are stable numeric semver and latest is newer.
 * Unknown version formats return null ("update state unknown"), never false.
 */
export function isUpdateAvailable(installed: string | null, latest: string | null): boolean | null {
  if (!installed || !latest) return null
  if (/[-+]/.test(installed.trim()) || /[-+]/.test(latest.trim())) return null
  const current = numericParts(installed)
  const candidate = numericParts(latest)
  if (!current || !candidate) return null
  for (let index = 0; index < 3; index += 1) {
    if (candidate[index] === current[index]) continue
    return candidate[index] > current[index]
  }
  return false
}

export function normalizeSeverity(value: unknown): EngineeringSeverity {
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

export function isEngineeringCategory(value: unknown): value is EngineeringCategory {
  return typeof value === "string" && (ENGINEERING_CATEGORIES as readonly string[]).includes(value)
}
