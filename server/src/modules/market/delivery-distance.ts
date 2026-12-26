import type { PostalAddress, StorePickupAddress } from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import {
  distanceKmFromMetres,
  minimalDeliveryGeocodingQuery,
  minimalPickupGeocodingQuery,
  normaliseDeliveryAddress,
  normaliseStorePickupAddress,
} from "./domain/orders"
import { MarketValidationError } from "./domain/catalogue"
import type { GeoService } from "../platform"

/**
 * Server-owned delivery distance seam for checkout/order pricing (EP-04-012).
 *
 * Checkout never accepts a client distance. The production provider resolves
 * the seller-owned store pickup origin and the buyer delivery address through
 * the platform `GeoService` (never Mapbox directly) and computes the geodesic
 * distance. Missing pickup origin or any provider failure fails closed with
 * `GEO_PROVIDER_UNAVAILABLE`; no stale, cached or guessed distance is used.
 */
export const MARKET_DISTANCE_PROVIDER = "HIVORR_MARKET_DISTANCE_PROVIDER" as const

export interface MarketDistanceInput {
  readonly storeId: string
  readonly deliveryAddress: PostalAddress
  /** Seller-owned pickup origin loaded server-side for the cart's store. */
  readonly pickupAddress?: StorePickupAddress | undefined
}

export interface MarketDistanceResult {
  readonly distanceKm: string
}

export interface MarketDistanceProvider {
  resolveDistance(input: MarketDistanceInput): Promise<MarketDistanceResult>
}

export class UnavailableMarketDistanceProvider implements MarketDistanceProvider {
  async resolveDistance(): Promise<never> {
    throw new ApiError(
      "GEO_PROVIDER_UNAVAILABLE",
      "Delivery distance is unavailable until the platform geo provider is configured.",
      503,
    )
  }
}

function distanceUnavailable(): ApiError {
  return new ApiError("GEO_PROVIDER_UNAVAILABLE", "Delivery distance could not be resolved.", 503)
}

export class GeoMarketDistanceProvider implements MarketDistanceProvider {
  constructor(private readonly geo: Pick<GeoService, "geocode" | "distance">) {}

  async resolveDistance(input: MarketDistanceInput): Promise<MarketDistanceResult> {
    if (!input.pickupAddress) {
      throw new ApiError(
        "GEO_PROVIDER_UNAVAILABLE",
        "The store pickup address is not configured.",
        503,
      )
    }
    let originQuery: string
    let destinationQuery: string
    try {
      originQuery = minimalPickupGeocodingQuery(normaliseStorePickupAddress(input.pickupAddress))
      destinationQuery = minimalDeliveryGeocodingQuery(
        normaliseDeliveryAddress(input.deliveryAddress),
      )
    } catch (error) {
      if (error instanceof MarketValidationError) throw distanceUnavailable()
      throw error
    }
    try {
      const origin = await this.geo.geocode({ address: originQuery })
      const destination = await this.geo.geocode({ address: destinationQuery })
      const originCoordinate = origin.results[0]?.coordinate
      const destinationCoordinate = destination.results[0]?.coordinate
      if (!originCoordinate || !destinationCoordinate) throw distanceUnavailable()
      const distance = await this.geo.distance({
        from: originCoordinate,
        to: destinationCoordinate,
      })
      return { distanceKm: distanceKmFromMetres(distance.distanceMetres) }
    } catch (error) {
      if (error instanceof ApiError && error.code === "GEO_PROVIDER_UNAVAILABLE") throw error
      if (error instanceof MarketValidationError) throw distanceUnavailable()
      throw distanceUnavailable()
    }
  }
}
