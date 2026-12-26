import { describe, expect, it } from "vitest"

import type { GeoService } from "../server/src/modules/platform"
import {
  minimalDeliveryGeocodingQuery,
  minimalPickupGeocodingQuery,
  normaliseStorePickupAddress,
} from "../server/src/modules/market/domain/orders"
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
    expect(empty.calls.filter((call) => call.method === "distance")).toHaveLength(0)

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

  it("rejects invalid pickup/delivery input and out-of-range provider distance fail closed", async () => {
    const { geo, calls } = geoFake()
    const provider = new GeoMarketDistanceProvider(geo)
    await expect(
      provider.resolveDistance({
        storeId: "01900000-0000-7000-8000-000000000101",
        pickupAddress: { ...pickupAddress, addressLine1: "x" },
        deliveryAddress,
      }),
    ).rejects.toMatchObject({ code: "GEO_PROVIDER_UNAVAILABLE", statusCode: 503 })
    expect(calls).toHaveLength(0)

    const invalidDistance = geoFake({
      async distance() {
        return { distanceMetres: -1 }
      },
    })
    await expect(
      new GeoMarketDistanceProvider(invalidDistance.geo).resolveDistance({
        storeId: "01900000-0000-7000-8000-000000000101",
        pickupAddress,
        deliveryAddress,
      }),
    ).rejects.toMatchObject({ code: "GEO_PROVIDER_UNAVAILABLE", statusCode: 503 })
  })

  it("normalises only strict minimal pickup addresses and excludes private line details from geocoding", () => {
    expect(normaliseStorePickupAddress(pickupAddress)).toEqual({
      addressLine1: "18 Admiralty Way",
      addressLine2: "Suite 4",
      city: "Lagos",
      state: "Lagos",
      country: "NG",
      postalCode: "106104",
    })
    expect(() => normaliseStorePickupAddress({ ...pickupAddress, country: "ng" })).toThrow()
    expect(() =>
      normaliseStorePickupAddress({ ...pickupAddress, recipientName: "Not Allowed" }),
    ).toThrow()
    expect(() =>
      normaliseStorePickupAddress({ ...pickupAddress, addressLine1: "a\u0000bcd" }),
    ).toThrow()
    expect(minimalPickupGeocodingQuery(pickupAddress)).toBe("18 Admiralty Way, Lagos, Lagos, NG")
    expect(minimalDeliveryGeocodingQuery(deliveryAddress)).toBe(
      "1 Synthetic Test Street, Lagos, Lagos, NG",
    )
  })
})
