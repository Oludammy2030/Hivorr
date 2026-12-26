import {
  geocodingQuerySchema,
  geocodingResponseSchema,
  staticMapRequestSchema,
  staticMapResultSchema,
  type GeocodingQuery,
  type GeocodingResponse,
  type StaticMapRequest,
  type StaticMapResult,
} from "@hivorr/shared"

import type { Logger } from "../../common/logger"
import { GeoProviderError, isGeoProviderError } from "../../modules/platform"

export const MAPBOX_DEFAULT_BASE_URL = "https://api.mapbox.com"
export const MAPBOX_STATIC_STYLE = "mapbox/streets-v12"
export const MAPBOX_MAX_RETRIES = 3
export const MAPBOX_REQUEST_TIMEOUT_RANGE = { min: 500, max: 30_000 } as const

const RETRY_BASE_MS = 250
const MAXIMUM_RETRY_DELAY_MS = 2_000
const MAX_STATIC_MAP_URL_LENGTH = 2_048
const DEFAULT_STATIC_MAP_ZOOM = 12
const DEFAULT_STATIC_MAP_WIDTH = 600
const DEFAULT_STATIC_MAP_HEIGHT = 400

type MapboxOperation = "geocode" | "static_map"

/**
 * Mapbox HTTP client (EP-04-013, D-04-03).
 *
 * Only forward geocoding and static-map URL construction use Mapbox. Distance
 * and radius queries are deterministic geodesic computations in the platform
 * helper and never send coordinates to Mapbox. There is no Matrix, Directions,
 * routing optimisation, ETA optimisation, fleet planning or AI call.
 *
 * The access token is server-only. It is never logged, echoed in an error or
 * included in a log field; errors carry a fixed safe message. Requests are
 * bounded by a per-attempt timeout and a bounded retry count with exponential
 * backoff; exhausted retries, timeouts, 429, 5xx, network errors and malformed
 * responses fail closed with `GeoProviderError`.
 */
export interface MapboxClientOptions {
  readonly baseUrl: string
  readonly accessToken: string | undefined
  readonly requestTimeoutMs: number
  readonly maxRetries: number
}

export interface MapboxClientDependencies {
  readonly fetchImpl?: typeof fetch
  readonly sleep?: (milliseconds: number) => Promise<void>
  readonly logger?: Pick<Logger, "warn" | "error">
}

function defaultSleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function formatCoordinate(value: number): string {
  const normalized = Object.is(value, -0) ? 0 : value
  const text = String(normalized)
  return /e/i.test(text) ? normalized.toFixed(6) : text
}

function mapGeocodingPayload(payload: unknown): unknown {
  if (!isRecord(payload)) throw new GeoProviderError("INVALID_RESPONSE")
  const features = payload.features
  if (!Array.isArray(features) || features.length > 5) {
    throw new GeoProviderError("INVALID_RESPONSE")
  }
  const results = features.map((feature) => {
    if (!isRecord(feature)) throw new GeoProviderError("INVALID_RESPONSE")
    const placeName = feature.place_name
    const center = feature.center
    const id = feature.id
    if (typeof placeName !== "string" || placeName.trim().length === 0 || placeName.length > 400) {
      throw new GeoProviderError("INVALID_RESPONSE")
    }
    if (!Array.isArray(center) || center.length !== 2) {
      throw new GeoProviderError("INVALID_RESPONSE")
    }
    const [longitude, latitude] = center
    if (
      typeof longitude !== "number" ||
      typeof latitude !== "number" ||
      !Number.isFinite(longitude) ||
      !Number.isFinite(latitude)
    ) {
      throw new GeoProviderError("INVALID_RESPONSE")
    }
    if (id !== undefined && id !== null && typeof id !== "string") {
      throw new GeoProviderError("INVALID_RESPONSE")
    }
    if (typeof id === "string" && id.length > 200) {
      throw new GeoProviderError("INVALID_RESPONSE")
    }
    return {
      formattedAddress: placeName,
      coordinate: { latitude, longitude },
      placeId: typeof id === "string" && id.length > 0 ? id : null,
    }
  })
  return { results }
}

export class MapboxClient {
  readonly provider = "mapbox"
  readonly configured: boolean

  private readonly baseUrl: string
  private readonly accessToken: string | undefined
  private readonly fetchImpl: typeof fetch
  private readonly sleep: (milliseconds: number) => Promise<void>
  private readonly logger: Pick<Logger, "warn" | "error"> | undefined
  private readonly requestTimeoutMs: number
  private readonly maxRetries: number

  constructor(options: MapboxClientOptions, dependencies: MapboxClientDependencies = {}) {
    const token = options.accessToken?.trim()
    this.accessToken = token && token.length > 0 ? token : undefined
    this.configured = this.accessToken !== undefined
    this.baseUrl = options.baseUrl.trim().replace(/\/+$/, "")
    this.fetchImpl = dependencies.fetchImpl ?? fetch
    this.sleep = dependencies.sleep ?? defaultSleep
    this.logger = dependencies.logger
    const timeout =
      Number.isFinite(options.requestTimeoutMs) && options.requestTimeoutMs > 0
        ? Math.trunc(options.requestTimeoutMs)
        : 5_000
    this.requestTimeoutMs = Math.min(timeout, MAPBOX_REQUEST_TIMEOUT_RANGE.max)
    this.maxRetries = Number.isFinite(options.maxRetries)
      ? Math.min(Math.max(Math.trunc(options.maxRetries), 0), MAPBOX_MAX_RETRIES)
      : 0
  }

  async geocode(input: GeocodingQuery): Promise<GeocodingResponse> {
    const parsed = geocodingQuerySchema.safeParse(input)
    if (!parsed.success || parsed.data.address.trim().length < 3) {
      throw new GeoProviderError("INVALID_REQUEST")
    }
    const token = this.requireToken("geocode")
    const query = {
      address: parsed.data.address.trim(),
      ...(parsed.data.limit === undefined ? {} : { limit: parsed.data.limit }),
    }
    const url = this.geocodingUrl(query, token)
    const payload = await this.requestJson("geocode", url)
    let response: unknown
    try {
      response = mapGeocodingPayload(payload)
    } catch (error) {
      const failure = isGeoProviderError(error) ? error : new GeoProviderError("INVALID_RESPONSE")
      this.logFailure("geocode", 1, this.maxRetries + 1, failure)
      throw failure
    }
    const validated = geocodingResponseSchema.safeParse(response)
    if (!validated.success) {
      const failure = new GeoProviderError("INVALID_RESPONSE")
      this.logFailure("geocode", 1, this.maxRetries + 1, failure)
      throw failure
    }
    return validated.data
  }

  /**
   * Builds a Mapbox Static Images URL. The URL carries the server-only access
   * token and must stay server-side: never log it, return it in an error or
   * expose it to a client bundle. UI use requires a server-side proxy (a later
   * surface task owns that endpoint).
   */
  buildStaticMapUrl(request: StaticMapRequest): URL {
    const token = this.requireToken("static_map")
    const parsed = staticMapRequestSchema.safeParse(request)
    if (!parsed.success) throw new GeoProviderError("INVALID_REQUEST")
    const markers = parsed.data.markers ?? []
    const center = parsed.data.center ?? markers[0]
    if (!center) throw new GeoProviderError("INVALID_REQUEST")

    const zoom = parsed.data.zoom ?? DEFAULT_STATIC_MAP_ZOOM
    const width = parsed.data.width ?? DEFAULT_STATIC_MAP_WIDTH
    const height = parsed.data.height ?? DEFAULT_STATIC_MAP_HEIGHT
    const overlay =
      markers.length > 0
        ? markers
            .map(
              (marker) =>
                `pin-s(${formatCoordinate(marker.longitude)},${formatCoordinate(marker.latitude)})`,
            )
            .join(",")
        : ""
    const centerPath = `${formatCoordinate(center.longitude)},${formatCoordinate(center.latitude)},${zoom}`
    const sizePath = `${width}x${height}`
    const path = overlay
      ? `styles/v1/${MAPBOX_STATIC_STYLE}/static/${overlay}/${centerPath}/${sizePath}`
      : `styles/v1/${MAPBOX_STATIC_STYLE}/static/${centerPath}/${sizePath}`
    const url = this.endpoint(path)
    url.searchParams.set("access_token", token)
    if (url.toString().length > MAX_STATIC_MAP_URL_LENGTH) {
      throw new GeoProviderError("INVALID_REQUEST")
    }
    return url
  }

  async staticMap(request: StaticMapRequest): Promise<StaticMapResult> {
    const url = this.buildStaticMapUrl(request).toString()
    const parsed = staticMapResultSchema.safeParse({ url, expiresAt: null })
    if (!parsed.success) throw new GeoProviderError("INVALID_RESPONSE")
    return parsed.data
  }

  private requireToken(operation: MapboxOperation): string {
    if (!this.accessToken) {
      const failure = new GeoProviderError("NOT_CONFIGURED")
      this.logger?.error("mapbox.request_failed", {
        provider: this.provider,
        operation,
        attempt: 0,
        maxAttempts: this.maxRetries + 1,
        reason: failure.reason,
        retryable: failure.retryable,
        code: failure.code,
      })
      throw failure
    }
    return this.accessToken
  }

  private endpoint(path: string): URL {
    try {
      return new URL(path.replace(/^\/+/, ""), `${this.baseUrl}/`)
    } catch {
      throw new GeoProviderError("NOT_CONFIGURED")
    }
  }

  private geocodingUrl(query: GeocodingQuery, token: string): URL {
    const url = this.endpoint(
      `geocoding/v5/mapbox.places/${encodeURIComponent(query.address)}.json`,
    )
    url.searchParams.set("access_token", token)
    if (query.limit !== undefined) url.searchParams.set("limit", String(query.limit))
    return url
  }

  private async requestJson(operation: MapboxOperation, url: URL): Promise<unknown> {
    let lastError: GeoProviderError | null = null
    const maxAttempts = this.maxRetries + 1

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if (attempt > 1) {
        const delay = Math.min(RETRY_BASE_MS * 2 ** (attempt - 2), MAXIMUM_RETRY_DELAY_MS)
        await this.sleep(delay)
      }

      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), this.requestTimeoutMs)
      try {
        const response = await this.fetchImpl(url, {
          method: "GET",
          headers: { accept: "application/json" },
          signal: controller.signal,
        })

        if (response.status === 401 || response.status === 403) {
          throw new GeoProviderError("AUTH_FAILED", { retryable: false })
        }
        if (response.status === 429) {
          lastError = new GeoProviderError("RATE_LIMITED")
          if (attempt < maxAttempts) {
            this.logRetryable(operation, attempt, maxAttempts, lastError, response.status)
          }
          continue
        }
        if (response.status >= 500) {
          lastError = new GeoProviderError("UPSTREAM_UNAVAILABLE")
          if (attempt < maxAttempts) {
            this.logRetryable(operation, attempt, maxAttempts, lastError, response.status)
          }
          continue
        }
        if (!response.ok) {
          throw new GeoProviderError("UPSTREAM_UNAVAILABLE", { retryable: false })
        }

        return await response.json().catch(() => {
          if (controller.signal.aborted) throw new GeoProviderError("TIMEOUT")
          throw new GeoProviderError("INVALID_RESPONSE", { retryable: false })
        })
      } catch (error) {
        const failure = isGeoProviderError(error)
          ? error
          : controller.signal.aborted
            ? new GeoProviderError("TIMEOUT")
            : new GeoProviderError("UPSTREAM_UNAVAILABLE")
        if (!failure.retryable) {
          this.logFailure(operation, attempt, maxAttempts, failure)
          throw failure
        }
        lastError = failure
        if (attempt < maxAttempts) {
          this.logRetryable(operation, attempt, maxAttempts, failure)
        }
      } finally {
        clearTimeout(timer)
      }
    }

    const failure = lastError ?? new GeoProviderError("UPSTREAM_UNAVAILABLE")
    this.logFailure(operation, maxAttempts, maxAttempts, failure)
    throw failure
  }

  private logRetryable(
    operation: MapboxOperation,
    attempt: number,
    maxAttempts: number,
    failure: GeoProviderError,
    statusCode?: number,
  ): void {
    this.logger?.warn("mapbox.request_retryable", {
      provider: this.provider,
      operation,
      attempt,
      maxAttempts,
      reason: failure.reason,
      retryable: failure.retryable,
      ...(statusCode === undefined ? {} : { statusCode }),
    })
  }

  private logFailure(
    operation: MapboxOperation,
    attempt: number,
    maxAttempts: number,
    failure: GeoProviderError,
  ): void {
    this.logger?.error("mapbox.request_failed", {
      provider: this.provider,
      operation,
      attempt,
      maxAttempts,
      reason: failure.reason,
      retryable: failure.retryable,
      code: failure.code,
    })
  }
}
