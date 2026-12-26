import {
  geoDistanceQuerySchema,
  geoDistanceResultSchema,
  geoRadiusInputSchema,
  geoRadiusResultSchema,
  type GeoCoordinate,
  type GeoDistanceQuery,
  type GeoDistanceResult,
  type GeoRadiusCandidateResult,
  type GeoRadiusInput,
  type GeoRadiusResult,
  type GeocodingQuery,
  type GeocodingResponse,
  type StaticMapRequest,
  type StaticMapResult,
} from "@hivorr/shared"

/**
 * Platform geo capability (EP-04-013, D-04-03).
 *
 * Geo is a platform capability behind a provider port. Feature modules consume
 * `GeoService` and the pure helpers below from the platform public interface;
 * they never import the Mapbox adapter or an SDK. The adapter is wired only by
 * the application composition root and selected from deployment configuration.
 *
 * No routing optimisation, ETA optimisation, fleet planning, provider
 * incentive or AI logic lives here. Distance and radius queries are deterministic
 * geodesic computations over validated coordinates; geocoding and static maps
 * are the only Mapbox HTTP operations.
 */
export const GEO_PROVIDER = "HIVORR_GEO_PROVIDER" as const

/** Mean Earth radius in metres used by the deterministic geodesic helper. */
export const GEO_EARTH_RADIUS_METRES = 6_371_000

export const GEO_PROVIDER_FAILURE_REASONS = [
  "NOT_CONFIGURED",
  "TIMEOUT",
  "RATE_LIMITED",
  "UPSTREAM_UNAVAILABLE",
  "AUTH_FAILED",
  "INVALID_REQUEST",
  "INVALID_RESPONSE",
] as const

export type GeoProviderFailureReason = (typeof GEO_PROVIDER_FAILURE_REASONS)[number]

const FAILURE_MESSAGES: Readonly<Record<GeoProviderFailureReason, string>> = {
  NOT_CONFIGURED: "The geo provider is not configured.",
  TIMEOUT: "The geo provider did not answer in time.",
  RATE_LIMITED: "The geo provider is rate limited.",
  UPSTREAM_UNAVAILABLE: "The geo provider is unavailable.",
  AUTH_FAILED: "The geo provider is unavailable.",
  INVALID_REQUEST: "The geo query is invalid.",
  INVALID_RESPONSE: "The geo provider returned an invalid response.",
}

const RETRYABLE_REASONS: ReadonlySet<GeoProviderFailureReason> = new Set([
  "TIMEOUT",
  "RATE_LIMITED",
  "UPSTREAM_UNAVAILABLE",
])

/**
 * Stable fail-closed geo error. The public code is always
 * `GEO_PROVIDER_UNAVAILABLE`; `reason` and `retryable` are for safe internal
 * routing/log justification. The message is chosen from a fixed table and can
 * never contain an address, coordinate, token, URL or provider body.
 */
export class GeoProviderError extends Error {
  readonly code = "GEO_PROVIDER_UNAVAILABLE" as const
  readonly reason: GeoProviderFailureReason
  readonly retryable: boolean

  constructor(reason: GeoProviderFailureReason, options: { readonly retryable?: boolean } = {}) {
    super(FAILURE_MESSAGES[reason])
    this.name = "GeoProviderError"
    this.reason = reason
    this.retryable = options.retryable ?? RETRYABLE_REASONS.has(reason)
  }
}

export function isGeoProviderError(value: unknown): value is GeoProviderError {
  return value instanceof GeoProviderError
}

/**
 * Geo provider port. Implementations validate their inputs defensively,
 * validate provider output against the shared strict schemas and fail closed
 * with `GeoProviderError`. They never return cached, stale or guessed data.
 */
export interface GeoProvider {
  /** Stable adapter key, for example `mapbox` or `fake`. */
  readonly provider: string
  readonly configured: boolean
  geocode(query: GeocodingQuery): Promise<GeocodingResponse>
  distance(query: GeoDistanceQuery): Promise<GeoDistanceResult>
  radius(input: GeoRadiusInput): Promise<GeoRadiusResult>
  staticMap(request: StaticMapRequest): Promise<StaticMapResult>
}

function invalidQuery(): GeoProviderError {
  return new GeoProviderError("INVALID_REQUEST")
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180
}

function metresBetweenValidated(from: GeoCoordinate, to: GeoCoordinate): number {
  const lat1 = toRadians(from.latitude)
  const lat2 = toRadians(to.latitude)
  const deltaLat = toRadians(to.latitude - from.latitude)
  const deltaLon = toRadians(to.longitude - from.longitude)
  const sinLat = Math.sin(deltaLat / 2)
  const sinLon = Math.sin(deltaLon / 2)
  const a = Math.min(
    1,
    Math.max(0, sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon),
  )
  const centralAngle = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return Math.max(0, Math.round(GEO_EARTH_RADIUS_METRES * centralAngle))
}

/**
 * Deterministic spherical (haversine) distance in rounded whole metres.
 * Inputs are validated strictly; malformed coordinates fail closed.
 */
export function geoDistanceMetres(from: GeoCoordinate, to: GeoCoordinate): number {
  const parsed = geoDistanceQuerySchema.safeParse({ from, to })
  if (!parsed.success) throw invalidQuery()
  return metresBetweenValidated(parsed.data.from, parsed.data.to)
}

export function computeGeoDistance(input: GeoDistanceQuery): GeoDistanceResult {
  const parsed = geoDistanceQuerySchema.safeParse(input)
  if (!parsed.success) throw invalidQuery()
  const result = geoDistanceResultSchema.safeParse({
    distanceMetres: metresBetweenValidated(parsed.data.from, parsed.data.to),
  })
  if (!result.success) throw new GeoProviderError("INVALID_RESPONSE")
  return result.data
}

/**
 * Computes deterministic distance and inclusive radius membership for every
 * candidate in input order. The boundary is inclusive: a candidate exactly at
 * `radiusMetres` is inside the radius.
 */
export function computeGeoRadius(input: GeoRadiusInput): GeoRadiusResult {
  const parsed = geoRadiusInputSchema.safeParse(input)
  if (!parsed.success) throw invalidQuery()
  const candidates = parsed.data.candidates.map((candidate) => {
    const distanceMetres = metresBetweenValidated(parsed.data.origin, candidate.coordinate)
    return {
      id: candidate.id,
      distanceMetres,
      withinRadius: distanceMetres <= parsed.data.radiusMetres,
    }
  })
  const result = geoRadiusResultSchema.safeParse({ candidates })
  if (!result.success) throw new GeoProviderError("INVALID_RESPONSE")
  return result.data
}

export const GEO_RADIUS_ORDER = ["distanceMetres", "id"] as const

/**
 * Filters to candidates inside the radius and orders them deterministically by
 * distance ascending, then candidate id ascending as the stable tie-breaker.
 * The input result is not mutated.
 */
export function eligibleGeoRadiusCandidates(
  input: GeoRadiusResult,
): readonly GeoRadiusCandidateResult[] {
  const parsed = geoRadiusResultSchema.safeParse(input)
  if (!parsed.success) throw new GeoProviderError("INVALID_RESPONSE")
  return [...parsed.data.candidates]
    .filter((candidate) => candidate.withinRadius)
    .sort((left, right) => {
      if (left.distanceMetres !== right.distanceMetres) {
        return left.distanceMetres - right.distanceMetres
      }
      return left.id < right.id ? -1 : left.id > right.id ? 1 : 0
    })
}
