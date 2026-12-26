import type { PostalAddress } from "@hivorr/shared"

import { ApiError } from "../../common/errors"

/**
 * Server-owned delivery distance seam for checkout/order pricing (EP-04-012).
 *
 * Checkout never accepts a client distance. A configured server provider
 * resolves the store-to-delivery-address distance; the default provider fails
 * closed with `GEO_PROVIDER_UNAVAILABLE`. EP-04-013/EP-04-020 replace this
 * implementation with the platform `GeoProvider` distance lookup.
 */
export const MARKET_DISTANCE_PROVIDER = "HIVORR_MARKET_DISTANCE_PROVIDER" as const

export interface MarketDistanceInput {
  readonly storeId: string
  readonly deliveryAddress: PostalAddress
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
