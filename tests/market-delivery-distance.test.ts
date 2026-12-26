import { describe, expect, it } from "vitest"

import type { GeoService } from "../server/src/modules/platform"
import { GeoMarketDistanceProvider } from "../server/src/modules/market/delivery-distance"

const pickupAddress = {
  addressLine1: "18 Admiralty Way",
  addressLine2: "Suite 4",
  city: "Lagos",
  state: "Lagos",
  country: "NG",
  postalCode: "106104",
}

const deliveryAddress = {
  recipientName: "Synthetic Buyer",
  phone: "+2348000000000",
  addressLine1: "1 Synthetic Test Street",
  addressLine2: "Flat 2",
  city: "Lagos",
  state: "Lagos",
  country: "NG",
}

function geoFake(overrides: Partial<GeoService> = {}) {
  const calls: { method: string; input: unknown }[] = []
  const geo = {
    async geocode(input: { address: string }) {
      calls.push({ method: "geocode", input })
      return {
        results: [
          {
            formattedAddress: input.address,
            coordinate: input.address.startsWith("18 Admiralty Way")
              ? { latitude: 6.43, longitude: 3.42 }
              : { latitude: 6.45, longitude: 3.4 },
            placeId: null,
          },
        ],
      }
    },
    async distance(input: unknown) {
      calls.push({ method: "distance", input })
      return { distanceMetres: 5_200 }
    },
    ...overrides,
  } as unknown as GeoService
  return { geo, calls }
}

describe("GeoMarketDistanceProvider", () => {
  it("geocodes minimal pickup/delivery addresses and returns canonical kilometres", async () => {
    const { geo, calls } = geoFake()
    const provider = new GeoMarketDistanceProvider(geo)
    const result = await provider.resolveDistance({
      storeId: "01900000-0000-7000-8000-000000000101",
      pickupAddress,
      deliveryAddress,
    })
    expect(result).toEqual({ distanceKm: "5.200" })
    expect(calls).toEqual([
      { method: "geocode", input: { address: "18 Admiralty Way, Lagos, Lagos, NG" } },
      { method: "geocode", input: { address: "1 Synthetic Test Street, Lagos, Lagos, NG" } },
      {
        method: "distance",
        input: {
          from: { latitude: 6.43, longitude: 3.42 },
          to: { latitude: 6.45, longitude: 3.4 },
        },
      },
    ])
  })

  it("fails closed when the store pickup origin is missing", async () => {
    const { geo, calls } = geoFake()
    const provider = new GeoMarketDistanceProvider(geo)
    await expect(
      provider.resolveDistance({
        storeId: "01900000-0000-7000-8000-000000000101",
        deliveryAddress,
      }),
    ).rejects.toMatchObject({ code: "GEO_PROVIDER_UNAVAILABLE", statusCode: 503 })
    expect(calls).toHaveLength(0)
  })

  it("fails closed when geocoding returns no result or the provider throws", async () => {
    const empty = geoFake({
      async geocode() {
        return { results: [] }
      },
    })
    const emptyProvider = new GeoMarketDistanceProvider(empty.geo)
    await expect(
      emptyProvider.resolveDistance({
        storeId: "01900000-0000-7000-8000-000000000101",
        pickupAddress,
        deliveryAddress,
      }),
    ).rejects.toMatchObject({ code: "GEO_PROVIDER_UNAVAILABLE", statusCode: 503 })

    const failing = geoFake({
      async distance() {
        throw new Error("provider down")
      },
    })
    const failingProvider = new GeoMarketDistanceProvider(failing.geo)
    await expect(
      failingProvider.resolveDistance({
        storeId: "01900000-0000-7000-8000-000000000101",
        pickupAddress,
        deliveryAddress,
      }),
    ).rejects.toMatchObject({ code: "GEO_PROVIDER_UNAVAILABLE", statusCode: 503 })
  })
})
