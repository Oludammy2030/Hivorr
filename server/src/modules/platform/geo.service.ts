import { Inject, Injectable } from "@nestjs/common"
import {
  geoDistanceQuerySchema,
  geoDistanceResultSchema,
  geoRadiusInputSchema,
  geoRadiusResultSchema,
  geocodingQuerySchema,
  geocodingResponseSchema,
  staticMapRequestSchema,
  staticMapResultSchema,
  type GeoDistanceQuery,
  type GeoDistanceResult,
  type GeoRadiusInput,
  type GeoRadiusResult,
  type GeocodingQuery,
  type GeocodingResponse,
  type StaticMapRequest,
  type StaticMapResult,
} from "@hivorr/shared"
import type { ZodType } from "zod"

import { ApiError } from "../../common/errors"
import { GEO_PROVIDER, GeoProviderError, isGeoProviderError, type GeoProvider } from "./geo"

function invalidGeoQuery(): ApiError {
  return new ApiError("VALIDATION_FAILED", "The geo query is invalid.", 400)
}

/**
 * Maps every provider failure to one stable fail-closed API error. Unknown
 * thrown values are never echoed so provider bodies, tokens, addresses and
 * coordinates cannot leak through an error payload.
 */
function failClosed(error: unknown): ApiError {
  if (isGeoProviderError(error)) {
    return new ApiError("GEO_PROVIDER_UNAVAILABLE", error.message, 503)
  }
  return new ApiError("GEO_PROVIDER_UNAVAILABLE", "The geo provider is unavailable.", 503)
}

/**
 * Public platform geo interface consumed by errands and logistics (EP-04-013).
 *
 * Feature modules inject this service, never the Mapbox adapter or token. Each
 * call validates its strict request schema before the provider is consulted,
 * then validates the provider result against the shared strict schema. Any
 * provider outage, timeout, invalid response or unknown failure denies with
 * `GEO_PROVIDER_UNAVAILABLE`; there is no fallback, cache or guessed value.
 */
@Injectable()
export class GeoService {
  constructor(@Inject(GEO_PROVIDER) private readonly provider: GeoProvider) {}

  async geocode(query: GeocodingQuery): Promise<GeocodingResponse> {
    const parsed = geocodingQuerySchema.safeParse(query)
    if (!parsed.success || parsed.data.address.trim().length < 3) throw invalidGeoQuery()
    const input = {
      ...parsed.data,
      address: parsed.data.address.trim(),
    }
    return this.call(() => this.provider.geocode(input), geocodingResponseSchema)
  }

  async distance(query: GeoDistanceQuery): Promise<GeoDistanceResult> {
    const parsed = geoDistanceQuerySchema.safeParse(query)
    if (!parsed.success) throw invalidGeoQuery()
    return this.call(() => this.provider.distance(parsed.data), geoDistanceResultSchema)
  }

  async radius(input: GeoRadiusInput): Promise<GeoRadiusResult> {
    const parsed = geoRadiusInputSchema.safeParse(input)
    if (!parsed.success) throw invalidGeoQuery()
    return this.call(() => this.provider.radius(parsed.data), geoRadiusResultSchema)
  }

  async staticMap(request: StaticMapRequest): Promise<StaticMapResult> {
    const parsed = staticMapRequestSchema.safeParse(request)
    if (
      !parsed.success ||
      (parsed.data.center === undefined &&
        (parsed.data.markers === undefined || parsed.data.markers.length === 0))
    ) {
      throw invalidGeoQuery()
    }
    return this.call(() => this.provider.staticMap(parsed.data), staticMapResultSchema)
  }

  private async call<T>(work: () => Promise<unknown>, schema: ZodType<T>): Promise<T> {
    let raw: unknown
    try {
      raw = await work()
    } catch (error) {
      throw failClosed(error)
    }
    const parsed = schema.safeParse(raw)
    if (!parsed.success) throw failClosed(new GeoProviderError("INVALID_RESPONSE"))
    return parsed.data
  }
}
