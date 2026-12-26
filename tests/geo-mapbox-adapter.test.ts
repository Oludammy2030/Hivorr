import { describe, expect, it, vi } from "vitest"

import { createLogger, type Logger } from "../server/src/common/logger"
import {
  DeterministicGeoProvider,
  MapboxClient,
  MapboxGeoProvider,
  type MapboxClientDependencies,
  type MapboxClientOptions,
} from "../server/src/integrations/mapbox"
import { GeoProviderError, geoDistanceMetres } from "../server/src/modules/platform"

const SECRET = "mapbox-fake-token-for-tests-0001"
const ADDRESS = "12 Marina Road, Lagos"
const CENTER = { latitude: 6.4541, longitude: 3.3947 }
const ORIGIN = { latitude: 0, longitude: 0 }
const ONE_DEGREE_EAST = { latitude: 0, longitude: 1 }

interface FetchCall {
  readonly url: string
  readonly init?: RequestInit
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })
}

function options(overrides: Partial<MapboxClientOptions> = {}): MapboxClientOptions {
  return {
    baseUrl: "https://api.mapbox.test",
    accessToken: SECRET,
    requestTimeoutMs: 1_000,
    maxRetries: 0,
    ...overrides,
  }
}

function loggerWithSink(level: "debug" | "error" = "debug") {
  const lines: string[] = []
  const logger: Logger = createLogger({
    service: "hivorr-api",
    environment: "test",
    level,
    sink: (line) => lines.push(line),
  })
  return { logger, lines }
}

function harness(
  handler: (url: string, init?: RequestInit) => Promise<Response>,
  overrides: Partial<MapboxClientOptions> = {},
  dependencies: Partial<MapboxClientDependencies> = {},
) {
  const calls: FetchCall[] = []
  const sleeps: number[] = []
  const { logger, lines } = loggerWithSink()
  const client = new MapboxClient(options(overrides), {
    fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init })
      return handler(String(url), init)
    }) as typeof fetch,
    sleep: async (milliseconds) => {
      sleeps.push(milliseconds)
    },
    logger: dependencies.logger ?? logger,
    ...dependencies,
  })
  return { client, calls, sleeps, lines }
}

function abortingFetch(calls: FetchCall[]): typeof fetch {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init })
    return await new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener(
        "abort",
        () => reject(new DOMException("aborted", "AbortError")),
        { once: true },
      )
    })
  }) as typeof fetch
}

async function expectFailure(run: Promise<unknown>): Promise<GeoProviderError> {
  try {
    await run
  } catch (error) {
    expect(error).toBeInstanceOf(GeoProviderError)
    return error as GeoProviderError
  }
  throw new Error("expected geo provider call to reject")
}

function assertNoLeakedValues(text: string, extra: readonly string[] = []): void {
  for (const value of [SECRET, ADDRESS, ...extra]) {
    expect(text).not.toContain(value)
  }
}

describe("Mapbox geo adapter", () => {
  it("geocodes through Mapbox with a strict URL and maps features to the platform shape", async () => {
    const { client, calls, lines } = harness(async () =>
      jsonResponse({
        type: "FeatureCollection",
        features: [
          {
            id: "place.123",
            place_name: "12 Marina Road, Lagos, Nigeria",
            center: [3.3947, 6.4541],
          },
        ],
      }),
    )

    const result = await client.geocode({ address: ADDRESS, limit: 3 })
    expect(result).toEqual({
      results: [
        {
          formattedAddress: "12 Marina Road, Lagos, Nigeria",
          coordinate: { latitude: 6.4541, longitude: 3.3947 },
          placeId: "place.123",
        },
      ],
    })
    expect(calls).toHaveLength(1)
    const url = new URL(calls[0]!.url)
    expect(url.origin).toBe("https://api.mapbox.test")
    expect(decodeURIComponent(url.pathname)).toBe(`/geocoding/v5/mapbox.places/${ADDRESS}.json`)
    expect(url.searchParams.get("access_token")).toBe(SECRET)
    expect(url.searchParams.get("limit")).toBe("3")
    expect(calls[0]!.init?.method).toBe("GET")
    expect(calls[0]!.init?.headers).toEqual({ accept: "application/json" })
    expect(lines).toEqual([])
  })

  it("trims the query, omits an unset limit and returns empty results without guessing", async () => {
    const { client, calls } = harness(async () => jsonResponse({ features: [] }))
    await expect(client.geocode({ address: `  ${ADDRESS}  ` })).resolves.toEqual({ results: [] })
    const url = new URL(calls[0]!.url)
    expect(decodeURIComponent(url.pathname)).toBe(`/geocoding/v5/mapbox.places/${ADDRESS}.json`)
    expect(url.searchParams.get("limit")).toBeNull()
  })

  it("normalises a custom base URL path without changing the API contract", async () => {
    const { client, calls } = harness(async () => jsonResponse({ features: [] }), {
      baseUrl: "https://geo.example.test/mapbox/",
    })
    await client.geocode({ address: ADDRESS })
    expect(new URL(calls[0]!.url).pathname).toMatch(
      /^\/mapbox\/geocoding\/v5\/mapbox\.places\/.+\.json$/,
    )
  })

  it("rejects malformed input before any provider call", async () => {
    const { client, calls } = harness(async () => jsonResponse({ features: [] }))
    for (const bad of [
      { address: "   " },
      { address: ADDRESS, accessToken: "client-supplied" },
      { address: ADDRESS, limit: 6 },
      { address: ADDRESS, distanceMetres: 1 },
    ]) {
      const failure = await expectFailure(client.geocode(bad as never))
      expect(failure.reason).toBe("INVALID_REQUEST")
      expect(failure.code).toBe("GEO_PROVIDER_UNAVAILABLE")
    }
    expect(calls).toHaveLength(0)
  })

  it("maps 401/403 to a non-retryable auth failure with no body, token or address leak", async () => {
    const { client, calls, lines } = harness(async () =>
      jsonResponse(
        {
          message: `bad token ${SECRET} while geocoding ${ADDRESS} at ${JSON.stringify(CENTER)}`,
        },
        401,
      ),
    )
    const failure = await expectFailure(client.geocode({ address: ADDRESS }))
    expect(failure).toMatchObject({
      code: "GEO_PROVIDER_UNAVAILABLE",
      reason: "AUTH_FAILED",
      retryable: false,
    })
    expect(calls).toHaveLength(1)
    expect(String(failure)).not.toContain(SECRET)
    expect(String(failure)).not.toContain(ADDRESS)
    assertNoLeakedValues(lines.join("\n"), [JSON.stringify(CENTER), "bad token"])
    expect(lines.join("\n")).toContain("mapbox.request_failed")
  })

  it("retries 429 and 5xx with bounded exponential backoff and succeeds without logging payloads", async () => {
    let attempt = 0
    const { client, calls, sleeps, lines } = harness(
      async () => {
        attempt += 1
        if (attempt === 1) {
          return new Response(`rate limited ${SECRET} ${ADDRESS}`, { status: 429 })
        }
        if (attempt === 2) {
          return new Response(`unavailable ${SECRET} ${ADDRESS}`, { status: 503 })
        }
        return jsonResponse({
          features: [
            {
              id: "place.1",
              place_name: "12 Marina Road, Lagos, Nigeria",
              center: [3.3947, 6.4541],
            },
          ],
        })
      },
      { maxRetries: 2 },
    )

    await expect(client.geocode({ address: ADDRESS })).resolves.toMatchObject({
      results: [{ placeId: "place.1" }],
    })
    expect(calls).toHaveLength(3)
    expect(sleeps).toEqual([250, 500])
    assertNoLeakedValues(lines.join("\n"), [JSON.stringify(CENTER)])
    expect(lines.join("\n")).toContain("mapbox.request_retryable")
  })

  it("exhausts bounded retries and never caps above three retries", async () => {
    const { client, calls, sleeps, lines } = harness(
      async () => new Response(`down ${SECRET} ${ADDRESS}`, { status: 503 }),
      { maxRetries: 99 },
    )
    const failure = await expectFailure(client.geocode({ address: ADDRESS }))
    expect(failure).toMatchObject({
      code: "GEO_PROVIDER_UNAVAILABLE",
      reason: "UPSTREAM_UNAVAILABLE",
      retryable: true,
    })
    expect(calls).toHaveLength(4)
    expect(sleeps).toEqual([250, 500, 1_000])
    assertNoLeakedValues(lines.join("\n"))
    expect(String(failure)).not.toContain(SECRET)
    expect(String(failure)).not.toContain(ADDRESS)
  })

  it("maps network failure, malformed payloads and timeouts to stable fail-closed errors", async () => {
    const network = harness(
      async () => {
        throw new Error(`socket failed ${SECRET} ${ADDRESS}`)
      },
      { maxRetries: 0 },
    )
    const networkFailure = await expectFailure(network.client.geocode({ address: ADDRESS }))
    expect(networkFailure).toMatchObject({
      code: "GEO_PROVIDER_UNAVAILABLE",
      reason: "UPSTREAM_UNAVAILABLE",
    })
    expect(String(networkFailure)).not.toContain(SECRET)
    assertNoLeakedValues(network.lines.join("\n"))

    const malformed = harness(
      async () => jsonResponse({ features: [{ place_name: ADDRESS, center: [999, 3] }] }),
      { maxRetries: 2 },
    )
    const malformedFailure = await expectFailure(malformed.client.geocode({ address: ADDRESS }))
    expect(malformedFailure).toMatchObject({
      code: "GEO_PROVIDER_UNAVAILABLE",
      reason: "INVALID_RESPONSE",
      retryable: false,
    })
    expect(malformed.calls).toHaveLength(1)
    assertNoLeakedValues(malformed.lines.join("\n"), ["999"])

    const nonJson = harness(async () => new Response(`not json ${ADDRESS}`, { status: 200 }))
    const nonJsonFailure = await expectFailure(nonJson.client.geocode({ address: ADDRESS }))
    expect(nonJsonFailure).toMatchObject({
      reason: "INVALID_RESPONSE",
      retryable: false,
    })
    expect(nonJson.calls).toHaveLength(1)
    assertNoLeakedValues(nonJson.lines.join("\n"))

    const timeoutCalls: FetchCall[] = []
    const timeoutSleeps: number[] = []
    const timeout = harness(
      async () => jsonResponse({ features: [] }),
      { maxRetries: 1, requestTimeoutMs: 10 },
      {
        fetchImpl: abortingFetch(timeoutCalls),
        sleep: async (milliseconds) => {
          timeoutSleeps.push(milliseconds)
        },
      },
    )
    const timeoutFailure = await expectFailure(timeout.client.geocode({ address: ADDRESS }))
    expect(timeoutFailure).toMatchObject({
      code: "GEO_PROVIDER_UNAVAILABLE",
      reason: "TIMEOUT",
      retryable: true,
    })
    expect(timeoutCalls).toHaveLength(2)
    expect(timeoutSleeps).toEqual([250])
    expect(String(timeoutFailure)).not.toContain(SECRET)
    assertNoLeakedValues(timeout.lines.join("\n"))
  })

  it("builds server-side static map URLs and fails closed on missing location fields", async () => {
    const { client, calls, lines } = harness(async () => jsonResponse({ features: [] }))
    const request = {
      center: CENTER,
      markers: [CENTER, { latitude: 6.46, longitude: 3.4 }],
      zoom: 14,
      width: 640,
      height: 480,
    }
    const result = await client.staticMap(request)
    expect(result.expiresAt).toBeNull()
    const url = new URL(result.url)
    expect(url.origin).toBe("https://api.mapbox.test")
    expect(url.searchParams.get("access_token")).toBe(SECRET)
    const pathname = decodeURIComponent(url.pathname)
    expect(pathname).toContain("/styles/v1/mapbox/streets-v12/static/")
    expect(pathname).toContain("pin-s(3.3947,6.4541)")
    expect(pathname).toContain("pin-s(3.4,6.46)")
    expect(pathname).toContain("/3.3947,6.4541,14/640x480")
    expect(await client.staticMap(request)).toEqual(result)
    expect(calls).toHaveLength(0)
    expect(lines).toEqual([])

    for (const bad of [
      {},
      { markers: [] },
      { center: CENTER, width: 63 },
      { center: CENTER, extra: true },
    ]) {
      const failure = await expectFailure(client.staticMap(bad as never))
      expect(failure.reason).toBe("INVALID_REQUEST")
      expect(failure.code).toBe("GEO_PROVIDER_UNAVAILABLE")
      expect(String(failure)).not.toContain(SECRET)
    }
  })

  it("requires configuration for every operation and never contacts the network without a token", async () => {
    for (const accessToken of [undefined, "", "   "]) {
      const fetchImpl = vi.fn(async () => jsonResponse({ features: [] }))
      const { logger, lines } = loggerWithSink()
      const provider = new MapboxGeoProvider(options({ accessToken }), {
        fetchImpl: fetchImpl as unknown as typeof fetch,
        logger,
      })
      expect(provider.provider).toBe("mapbox")
      expect(provider.configured).toBe(false)

      for (const run of [
        () => provider.geocode({ address: ADDRESS }),
        () => provider.distance({ from: ORIGIN, to: ONE_DEGREE_EAST }),
        () =>
          provider.radius({
            origin: ORIGIN,
            radiusMetres: 100,
            candidates: [{ id: "x", coordinate: ORIGIN }],
          }),
        () => provider.staticMap({ center: CENTER }),
      ]) {
        const failure = await expectFailure(run())
        expect(failure).toMatchObject({
          code: "GEO_PROVIDER_UNAVAILABLE",
          reason: "NOT_CONFIGURED",
          retryable: false,
        })
        expect(String(failure)).not.toContain(ADDRESS)
      }
      expect(fetchImpl).not.toHaveBeenCalled()
      assertNoLeakedValues(lines.join("\n"))
    }
  })

  it("computes deterministic distance and inclusive radius on the adapter without a provider call", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("Mapbox must not be called for geodesic queries")
    })
    const provider = new MapboxGeoProvider(options(), {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    expect(provider.configured).toBe(true)
    expect(provider.provider).toBe("mapbox")

    const distance = await provider.distance({ from: ORIGIN, to: ONE_DEGREE_EAST })
    expect(distance).toEqual({
      distanceMetres: geoDistanceMetres(ORIGIN, ONE_DEGREE_EAST),
    })
    expect(distance.distanceMetres).toBe(111_195)
    expect(
      await provider.radius({
        origin: ORIGIN,
        radiusMetres: distance.distanceMetres,
        candidates: [
          { id: "edge", coordinate: ONE_DEGREE_EAST },
          { id: "outside", coordinate: { latitude: 0, longitude: 2 } },
        ],
      }),
    ).toEqual({
      candidates: [
        { id: "edge", distanceMetres: 111_195, withinRadius: true },
        { id: "outside", distanceMetres: 222_390, withinRadius: false },
      ],
    })
    await expect(
      provider.distance({
        from: ORIGIN,
        to: { latitude: 91, longitude: 0 },
      }),
    ).rejects.toMatchObject({ reason: "INVALID_REQUEST" })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it("keeps the deterministic fake and adapter distinct for CI wiring", () => {
    const fake = new DeterministicGeoProvider()
    const adapter = new MapboxGeoProvider(options())
    expect(fake.provider).toBe("fake")
    expect(adapter.provider).toBe("mapbox")
    expect(fake.configured).toBe(true)
  })
})
