import { describe, expect, it, vi } from "vitest"

import {
  GeoProviderError,
  GeoService,
  GEO_EARTH_RADIUS_METRES,
  GEO_PROVIDER,
  GEO_RADIUS_ORDER,
  computeGeoDistance,
  computeGeoRadius,
  eligibleGeoRadiusCandidates,
  geoDistanceMetres,
  isGeoProviderError,
  type GeoProvider,
} from "../server/src/modules/platform"
import { DeterministicGeoProvider } from "../server/src/integrations/mapbox"

const ORIGIN = { latitude: 0, longitude: 0 }
const ONE_DEGREE_EAST = { latitude: 0, longitude: 1 }
const TWO_DEGREES_EAST = { latitude: 0, longitude: 2 }
const ADDRESS = "12 Marina Road, Lagos"
const FIXED_COORDINATE = { latitude: 6.45, longitude: 3.39 }

function errorOf(error: unknown): GeoProviderError {
  expect(isGeoProviderError(error)).toBe(true)
  return error as GeoProviderError
}

function stubProvider(overrides: Partial<GeoProvider> = {}): GeoProvider {
  return {
    provider: "stub",
    configured: true,
    geocode: vi.fn(async () => ({
      results: [
        {
          formattedAddress: "12 Marina Road, Lagos, Nigeria",
          coordinate: FIXED_COORDINATE,
          placeId: null,
        },
      ],
    })),
    distance: vi.fn(async () => ({ distanceMetres: 111_195 })),
    radius: vi.fn(async () => ({
      candidates: [{ id: "candidate-1", distanceMetres: 100, withinRadius: true }],
    })),
    staticMap: vi.fn(async () => ({
      url: "https://geo.fake.invalid/static-map?center=6.45,3.39",
      expiresAt: null,
    })),
    ...overrides,
  }
}

describe("platform geo pure helpers", () => {
  it("computes deterministic spherical distance in rounded metres", () => {
    expect(GEO_EARTH_RADIUS_METRES).toBe(6_371_000)
    expect(geoDistanceMetres(ORIGIN, ORIGIN)).toBe(0)
    expect(geoDistanceMetres(ORIGIN, ONE_DEGREE_EAST)).toBe(111_195)
    expect(geoDistanceMetres(ORIGIN, ONE_DEGREE_EAST)).toBe(
      geoDistanceMetres(ONE_DEGREE_EAST, ORIGIN),
    )
    expect(computeGeoDistance({ from: ORIGIN, to: ONE_DEGREE_EAST })).toEqual({
      distanceMetres: 111_195,
    })
  })

  it("rejects malformed coordinates and unknown fields fail closed", () => {
    for (const run of [
      () => computeGeoDistance({ from: { latitude: 91, longitude: 0 }, to: ORIGIN }),
      () => computeGeoDistance({ from: ORIGIN, to: { latitude: 0, longitude: 181 } }),
      () =>
        computeGeoDistance({
          from: ORIGIN,
          to: ONE_DEGREE_EAST,
          distanceMetres: 1,
        } as never),
    ]) {
      try {
        run()
        throw new Error("expected geo validation to fail")
      } catch (error) {
        const failure = errorOf(error)
        expect(failure.code).toBe("GEO_PROVIDER_UNAVAILABLE")
        expect(failure.reason).toBe("INVALID_REQUEST")
        expect(failure.retryable).toBe(false)
      }
    }
  })

  it("computes inclusive radius membership and deterministic candidate ordering", () => {
    const exactDistance = geoDistanceMetres(ORIGIN, ONE_DEGREE_EAST)
    const twoDegreeDistance = geoDistanceMetres(ORIGIN, TWO_DEGREES_EAST)
    const result = computeGeoRadius({
      origin: ORIGIN,
      radiusMetres: exactDistance,
      candidates: [
        { id: "outside", coordinate: TWO_DEGREES_EAST },
        { id: "b-boundary", coordinate: ONE_DEGREE_EAST },
        { id: "z-origin", coordinate: ORIGIN },
        { id: "a-boundary", coordinate: ONE_DEGREE_EAST },
      ],
    })

    expect(result.candidates).toEqual([
      { id: "outside", distanceMetres: twoDegreeDistance, withinRadius: false },
      { id: "b-boundary", distanceMetres: exactDistance, withinRadius: true },
      { id: "z-origin", distanceMetres: 0, withinRadius: true },
      { id: "a-boundary", distanceMetres: exactDistance, withinRadius: true },
    ])
    expect(eligibleGeoRadiusCandidates(result).map((entry) => entry.id)).toEqual([
      "z-origin",
      "a-boundary",
      "b-boundary",
    ])
    expect(GEO_RADIUS_ORDER).toEqual(["distanceMetres", "id"])

    const oneMetreTooSmall = computeGeoRadius({
      origin: ORIGIN,
      radiusMetres: exactDistance - 1,
      candidates: [{ id: "edge", coordinate: ONE_DEGREE_EAST }],
    })
    expect(oneMetreTooSmall.candidates[0]?.withinRadius).toBe(false)
  })

  it("rejects invalid radius queries and malformed result payloads", () => {
    for (const input of [
      { origin: ORIGIN, radiusMetres: 0, candidates: [] },
      { origin: ORIGIN, radiusMetres: 5000, candidates: [], score: 1 },
      {
        origin: ORIGIN,
        radiusMetres: 5000,
        candidates: [{ id: "x", coordinate: { latitude: 0, longitude: 0 }, weight: 1 }],
      },
    ]) {
      expect(() => computeGeoRadius(input as never)).toThrow(GeoProviderError)
    }
    try {
      computeGeoRadius({
        origin: ORIGIN,
        radiusMetres: 5000,
        candidates: [{ id: "x", coordinate: ORIGIN }],
        paidPlacement: true,
      } as never)
    } catch (error) {
      expect(errorOf(error).reason).toBe("INVALID_REQUEST")
    }
    expect(() =>
      eligibleGeoRadiusCandidates({ candidates: [{ id: "x", distanceMetres: 1 }] } as never),
    ).toThrow(GeoProviderError)
  })
})

describe("deterministic geo fake", () => {
  it("returns identical results without network calls and validates strict input", async () => {
    const fake = new DeterministicGeoProvider()
    expect(fake.provider).toBe("fake")
    expect(fake.configured).toBe(true)

    const fetchSpy = vi.spyOn(globalThis, "fetch")
    try {
      const first = await fake.geocode({ address: ADDRESS, limit: 2 })
      const second = await fake.geocode({ address: `  ${ADDRESS}  `, limit: 2 })
      expect(first).toEqual(second)
      expect(first.results).toHaveLength(1)
      expect(first.results[0]).toMatchObject({
        formattedAddress: ADDRESS,
        placeId: null,
      })
      expect(first.results[0]!.coordinate.latitude).toBeGreaterThanOrEqual(-90)
      expect(first.results[0]!.coordinate.latitude).toBeLessThanOrEqual(90)
      expect(first.results[0]!.coordinate.longitude).toBeGreaterThanOrEqual(-180)
      expect(first.results[0]!.coordinate.longitude).toBeLessThanOrEqual(180)
      expect(fetchSpy).not.toHaveBeenCalled()
    } finally {
      fetchSpy.mockRestore()
    }

    expect(await fake.distance({ from: ORIGIN, to: ONE_DEGREE_EAST })).toEqual({
      distanceMetres: 111_195,
    })
    expect(
      await fake.radius({
        origin: ORIGIN,
        radiusMetres: 111_195,
        candidates: [{ id: "edge", coordinate: ONE_DEGREE_EAST }],
      }),
    ).toEqual({
      candidates: [{ id: "edge", distanceMetres: 111_195, withinRadius: true }],
    })
    await expect(fake.geocode({ address: "   " } as never)).rejects.toMatchObject({
      reason: "INVALID_REQUEST",
    })
    await expect(
      fake.geocode({ address: ADDRESS, accessToken: "client-supplied" } as never),
    ).rejects.toMatchObject({ reason: "INVALID_REQUEST" })
  })

  it("produces deterministic token-free static map data and fails without a location", async () => {
    const fake = new DeterministicGeoProvider()
    const request = {
      center: { latitude: 6.4541, longitude: 3.3947 },
      markers: [{ latitude: 6.4541, longitude: 3.3947 }],
      zoom: 14,
      width: 640,
      height: 480,
    }
    const first = await fake.staticMap(request)
    const second = await fake.staticMap(request)
    expect(first).toEqual(second)
    expect(first.expiresAt).toBeNull()
    expect(first.url).toMatch(/^https:\/\/geo\.fake\.invalid\/static-map\?/)
    expect(first.url).toContain("center=6.4541%2C3.3947")
    expect(first.url).not.toContain("access_token")
    expect(first.url).not.toContain("token")

    await expect(fake.staticMap({})).rejects.toMatchObject({ reason: "INVALID_REQUEST" })
    await expect(
      fake.staticMap({ center: { latitude: 6.4541, longitude: 3.3947 }, score: 1 } as never),
    ).rejects.toMatchObject({ reason: "INVALID_REQUEST" })
  })
})

describe("platform GeoService consumer interface", () => {
  it("delegates validated queries and returns schema-validated results", async () => {
    const provider = stubProvider()
    const service = new GeoService(provider)

    expect(await service.geocode({ address: `  ${ADDRESS}  `, limit: 2 })).toEqual({
      results: [
        {
          formattedAddress: "12 Marina Road, Lagos, Nigeria",
          coordinate: FIXED_COORDINATE,
          placeId: null,
        },
      ],
    })
    expect(await service.distance({ from: ORIGIN, to: ONE_DEGREE_EAST })).toEqual({
      distanceMetres: 111_195,
    })
    expect(
      await service.radius({
        origin: ORIGIN,
        radiusMetres: 100,
        candidates: [{ id: "candidate-1", coordinate: ORIGIN }],
      }),
    ).toEqual({
      candidates: [{ id: "candidate-1", distanceMetres: 100, withinRadius: true }],
    })
    expect(
      await service.staticMap({
        center: FIXED_COORDINATE,
        width: 320,
        height: 320,
      }),
    ).toEqual({
      url: "https://geo.fake.invalid/static-map?center=6.45,3.39",
      expiresAt: null,
    })

    expect(provider.geocode).toHaveBeenCalledWith({ address: ADDRESS, limit: 2 })
    expect(provider.distance).toHaveBeenCalledWith({ from: ORIGIN, to: ONE_DEGREE_EAST })
  })

  it("rejects invalid or client-authority input before consulting the provider", async () => {
    const provider = stubProvider()
    const service = new GeoService(provider)

    for (const run of [
      () => service.geocode({ address: "   " }),
      () => service.geocode({ address: ADDRESS, accessToken: "hidden" } as never),
      () => service.distance({ from: ORIGIN, to: ONE_DEGREE_EAST, weight: 1 } as never),
      () =>
        service.radius({
          origin: ORIGIN,
          radiusMetres: 5000,
          candidates: [],
          score: 1,
        } as never),
      () => service.staticMap({}),
      () => service.staticMap({ markers: [], center: undefined } as never),
      () => service.staticMap({ center: FIXED_COORDINATE, zoom: 23 } as never),
      () =>
        service.staticMap({
          center: FIXED_COORDINATE,
          accessToken: "hidden",
        } as never),
    ]) {
      await expect(run()).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
        message: "The geo query is invalid.",
      })
    }
    expect(provider.geocode).not.toHaveBeenCalled()
    expect(provider.distance).not.toHaveBeenCalled()
    expect(provider.radius).not.toHaveBeenCalled()
    expect(provider.staticMap).not.toHaveBeenCalled()
  })

  it("maps every provider failure to one stable fail-closed error without leaking values", async () => {
    const leaked = `pk.launch-bad-token ${ADDRESS} ${JSON.stringify(FIXED_COORDINATE)}`
    for (const failure of [
      new GeoProviderError("NOT_CONFIGURED"),
      new GeoProviderError("TIMEOUT"),
      new GeoProviderError("RATE_LIMITED"),
      new GeoProviderError("UPSTREAM_UNAVAILABLE"),
      new GeoProviderError("AUTH_FAILED"),
      new Error(leaked),
    ]) {
      const service = new GeoService(
        stubProvider({
          geocode: vi.fn(async () => {
            throw failure
          }),
          distance: vi.fn(async () => {
            throw failure
          }),
          radius: vi.fn(async () => {
            throw failure
          }),
          staticMap: vi.fn(async () => {
            throw failure
          }),
        }),
      )
      for (const run of [
        () => service.geocode({ address: ADDRESS }),
        () => service.distance({ from: ORIGIN, to: ONE_DEGREE_EAST }),
        () =>
          service.radius({
            origin: ORIGIN,
            radiusMetres: 100,
            candidates: [],
          }),
        () => service.staticMap({ center: FIXED_COORDINATE }),
      ]) {
        try {
          await run()
          throw new Error("expected geo call to fail closed")
        } catch (error) {
          expect(error).toMatchObject({
            code: "GEO_PROVIDER_UNAVAILABLE",
            statusCode: 503,
          })
          expect(String(error)).not.toContain(leaked)
          expect(String(error)).not.toContain(ADDRESS)
          expect(String(error)).not.toContain("pk.launch-bad-token")
        }
      }
    }
  })

  it("rejects malformed provider results and does not return stale data after an outage", async () => {
    const invalidOutputs = [
      stubProvider({
        geocode: vi.fn(async () => ({
          results: [{ formattedAddress: ADDRESS, coordinate: FIXED_COORDINATE }],
          extra: true,
        })) as never,
      }),
      stubProvider({
        distance: vi.fn(async () => ({ distanceMetres: -1 })) as never,
      }),
      stubProvider({
        radius: vi.fn(async () => ({ candidates: [{ id: "x", distanceMetres: 1 }] })) as never,
      }),
      stubProvider({
        staticMap: vi.fn(async () => ({
          url: "https://geo.fake.invalid/static-map",
          expiresAt: "not-a-date",
        })) as never,
      }),
    ]
    const invalid = new GeoService(invalidOutputs[0]!)
    await expect(invalid.geocode({ address: ADDRESS })).rejects.toMatchObject({
      code: "GEO_PROVIDER_UNAVAILABLE",
      statusCode: 503,
      message: "The geo provider returned an invalid response.",
    })
    await expect(
      new GeoService(invalidOutputs[1]!).distance({ from: ORIGIN, to: ONE_DEGREE_EAST }),
    ).rejects.toMatchObject({ code: "GEO_PROVIDER_UNAVAILABLE", statusCode: 503 })
    await expect(
      new GeoService(invalidOutputs[2]!).radius({
        origin: ORIGIN,
        radiusMetres: 100,
        candidates: [{ id: "x", coordinate: ORIGIN }],
      }),
    ).rejects.toMatchObject({ code: "GEO_PROVIDER_UNAVAILABLE", statusCode: 503 })
    await expect(
      new GeoService(invalidOutputs[3]!).staticMap({ center: FIXED_COORDINATE }),
    ).rejects.toMatchObject({ code: "GEO_PROVIDER_UNAVAILABLE", statusCode: 503 })

    let available = true
    const flaky = new GeoService(
      stubProvider({
        geocode: vi.fn(async () => {
          if (!available) throw new GeoProviderError("UPSTREAM_UNAVAILABLE")
          return {
            results: [
              {
                formattedAddress: ADDRESS,
                coordinate: FIXED_COORDINATE,
                placeId: null,
              },
            ],
          }
        }),
      }),
    )
    await expect(flaky.geocode({ address: ADDRESS })).resolves.toMatchObject({
      results: [{ formattedAddress: ADDRESS }],
    })
    available = false
    await expect(flaky.geocode({ address: ADDRESS })).rejects.toMatchObject({
      code: "GEO_PROVIDER_UNAVAILABLE",
      statusCode: 503,
    })
  })

  it("exports the port token and service from the platform public interface", () => {
    expect(GEO_PROVIDER).toBe("HIVORR_GEO_PROVIDER")
    expect(typeof GeoService).toBe("function")
  })
})
