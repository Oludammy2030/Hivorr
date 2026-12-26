import {
  geoCoordinateSchema,
  geocodingQuerySchema,
  geocodingResponseSchema,
  staticMapRequestSchema,
  staticMapResultSchema,
  type GeoCoordinate,
  type GeoDistanceQuery,
  type GeoDistanceResult,
  type GeoRadiusInput,
  type GeoRadiusResult,
  type GeocodingQuery,
  type GeocodingResponse,
  type StaticMapRequest,
  type StaticMapResult,
} from "@hivorr/shared"

import {
  GeoProviderError,
  computeGeoDistance,
  computeGeoRadius,
  type GeoProvider,
} from "../../modules/platform"

function hash32(text: string, seed: number): number {
  let hash = (0x811c9dc5 ^ seed) >>> 0
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash >>> 0
}

function syntheticCoordinate(address: string): GeoCoordinate {
  const latitude = Number((6 + (hash32(address, 0) % 4_000_000) / 1_000_000).toFixed(6))
  const longitude = Number((3 + (hash32(address, 0x9e3779b9) % 6_000_000) / 1_000_000).toFixed(6))
  return geoCoordinateSchema.parse({ latitude, longitude })
}

function formatCoordinate(value: number): string {
  const normalized = Object.is(value, -0) ? 0 : value
  const text = String(normalized)
  return /e/i.test(text) ? normalized.toFixed(6) : text
}

/**
 * Deterministic fake `GeoProvider` for CI and unit/integration tests
 * (EP-04-013). It performs no network call, reads no clock, random value,
 * environment variable or token, and returns the same result for the same
 * strict input every time. It is never wired in staging or production.
 */
export class DeterministicGeoProvider implements GeoProvider {
  readonly provider = "fake"
  readonly configured = true

  async geocode(query: GeocodingQuery): Promise<GeocodingResponse> {
    const parsed = geocodingQuerySchema.safeParse(query)
    if (!parsed.success || parsed.data.address.trim().length < 3) {
      throw new GeoProviderError("INVALID_REQUEST")
    }
    const address = parsed.data.address.trim()
    const result = geocodingResponseSchema.safeParse({
      results: [
        {
          formattedAddress: address,
          coordinate: syntheticCoordinate(address),
          placeId: null,
        },
      ],
    })
    if (!result.success) throw new GeoProviderError("INVALID_RESPONSE")
    return result.data
  }

  async distance(query: GeoDistanceQuery): Promise<GeoDistanceResult> {
    return computeGeoDistance(query)
  }

  async radius(input: GeoRadiusInput): Promise<GeoRadiusResult> {
    return computeGeoRadius(input)
  }

  async staticMap(request: StaticMapRequest): Promise<StaticMapResult> {
    const parsed = staticMapRequestSchema.safeParse(request)
    if (!parsed.success) throw new GeoProviderError("INVALID_REQUEST")
    const markers = parsed.data.markers ?? []
    const center = parsed.data.center ?? markers[0]
    if (!center) throw new GeoProviderError("INVALID_REQUEST")

    const params = new URLSearchParams()
    params.set(
      "center",
      `${formatCoordinate(center.latitude)},${formatCoordinate(center.longitude)}`,
    )
    if (markers.length > 0) {
      params.set(
        "markers",
        markers
          .map(
            (marker) =>
              `${formatCoordinate(marker.latitude)},${formatCoordinate(marker.longitude)}`,
          )
          .join(";"),
      )
    }
    if (parsed.data.zoom !== undefined) params.set("zoom", String(parsed.data.zoom))
    if (parsed.data.width !== undefined) params.set("width", String(parsed.data.width))
    if (parsed.data.height !== undefined) {
      params.set("height", String(parsed.data.height))
    }
    const result = staticMapResultSchema.safeParse({
      url: `https://geo.fake.invalid/static-map?${params.toString()}`,
      expiresAt: null,
    })
    if (!result.success) throw new GeoProviderError("INVALID_RESPONSE")
    return result.data
  }
}
