import type {
  GeoDistanceQuery,
  GeoDistanceResult,
  GeoRadiusInput,
  GeoRadiusResult,
  GeocodingQuery,
  GeocodingResponse,
  StaticMapRequest,
  StaticMapResult,
} from "@hivorr/shared"

import {
  GeoProviderError,
  computeGeoDistance,
  computeGeoRadius,
  type GeoProvider,
} from "../../modules/platform"
import { MapboxClient, type MapboxClientDependencies, type MapboxClientOptions } from "./client"

export type MapboxGeoProviderOptions = MapboxClientOptions
export type MapboxGeoProviderDependencies = MapboxClientDependencies

/**
 * Mapbox implementation of the platform `GeoProvider` port (EP-04-013).
 *
 * Geocoding and static-map URL creation go through the bounded, redacted
 * `MapboxClient`. Distance and radius are pure geodesic helpers: they do not
 * contact Mapbox, route, optimise ETA or use fleet capacity. Every method
 * requires the token to be configured, so a missing credential fails closed
 * even for coordinate-only operations and never falls back to a cache or a
 * guessed coordinate.
 */
export class MapboxGeoProvider implements GeoProvider {
  readonly provider = "mapbox"
  readonly configured: boolean
  private readonly client: MapboxClient

  constructor(options: MapboxGeoProviderOptions, dependencies: MapboxGeoProviderDependencies = {}) {
    this.client = new MapboxClient(options, dependencies)
    this.configured = this.client.configured
  }

  geocode(query: GeocodingQuery): Promise<GeocodingResponse> {
    return this.client.geocode(query)
  }

  async distance(query: GeoDistanceQuery): Promise<GeoDistanceResult> {
    this.assertConfigured()
    return computeGeoDistance(query)
  }

  async radius(input: GeoRadiusInput): Promise<GeoRadiusResult> {
    this.assertConfigured()
    return computeGeoRadius(input)
  }

  staticMap(request: StaticMapRequest): Promise<StaticMapResult> {
    return this.client.staticMap(request)
  }

  private assertConfigured(): void {
    if (!this.configured) throw new GeoProviderError("NOT_CONFIGURED")
  }
}
