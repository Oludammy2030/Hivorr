import { DISPATCH_SPEC_VERSION, type DispatchCandidateInput } from "@hivorr/shared"
import { describe, expect, it, vi } from "vitest"

import type { ApiConfig } from "../server/src/config"
import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext } from "../server/src/db/transaction"
import {
  GeoProviderError,
  GeoService,
  computeGeoDistance,
  computeGeoRadius,
  type GeoProvider,
} from "../server/src/modules/platform"
import {
  LogisticsDispatchService,
  type DispatchBroadcastResult,
} from "../server/src/modules/logistics"
import {
  evaluateDispatchCandidates,
  loadDispatchRequestContext,
} from "../server/src/modules/logistics/dispatch-evaluation"

const BUYER_ID = "01900000-0000-7000-8000-000000000001"
const SELLER_ID = "01900000-0000-7000-8000-000000000002"
const P_NEAR = "01900000-0000-7000-8000-000000000003"
const P_FAR = "01900000-0000-7000-8000-000000000004"
const P_BUSY = "01900000-0000-7000-8000-000000000005"
const P_PENDING = "01900000-0000-7000-8000-000000000006"
const P_TIER0 = "01900000-0000-7000-8000-000000000007"
const P_NO_PAYOUT = "01900000-0000-7000-8000-000000000008"
const P_OUT_OF_AREA = "01900000-0000-7000-8000-000000000009"
const P_INACTIVE_ACCOUNT = "01900000-0000-7000-8000-000000000010"
const P_ALREADY_ASSIGNED = "01900000-0000-7000-8000-000000000011"
const P_BAD_TRANSPORT = "01900000-0000-7000-8000-000000000012"

const BUYER_USER_ID = "01900000-0000-7000-8000-000000000101"
const OTHER_USER_ID = "01900000-0000-7000-8000-000000000102"

const ORDER_ID = "01900000-0000-7000-8000-000000000201"
const ERRAND_ID = "01900000-0000-7000-8000-000000000202"
const NOW = new Date("2026-12-23T00:00:00.000Z")

const context = {
  audience: "app" as const,
  environment: "staging" as const,
  ip: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "corr-dispatch-evaluation",
}

interface ProfileRow {
  account_id: string
  service_area_text: string
  transport_type: string
  availability: string
  active: boolean
}

interface AssignmentState {
  id: string
  context_type: string
  context_id: string
  provider_account_id: string
  requester_account_id: string
  seller_account_id: string | null
  status: string
  offered_at: string
  expires_at: string
}

interface Eligibility {
  logistics_active: boolean
  identity_approved: boolean
  logistics_approved: boolean
}

interface FakeDispatchState {
  order: {
    id: string
    buyer_account_id: string
    seller_account_id: string
    status: string
    rider_account_id: string | null
    pickup_area: string
    dropoff_area: string
    location_area: string
  } | null
  errand: {
    id: string
    requester_account_id: string
    status: string
    assigned_provider_account_id: string | null
    pickup_area: string
    dropoff_area: string
    location_area: string
  } | null
  profiles: ProfileRow[]
  activeAccounts: Set<string>
  kycTiers: Map<string, string>
  eligibility: Map<string, Eligibility>
  payouts: Set<string>
  activeAssignmentProviders: Set<string>
  assignments: AssignmentState[]
  audits: unknown[][]
  outbox: {
    eventType: string
    aggregateType: string
    aggregateId: string
    payload: Record<string, unknown>
    availableAt: string | null
  }[]
  now: Date
  sequence: number
}

function eligibleProfile(accountId: string, overrides: Partial<ProfileRow> = {}): ProfileRow {
  return {
    account_id: accountId,
    service_area_text: "Lagos Island",
    transport_type: "MOTORCYCLE",
    availability: "AVAILABLE",
    active: true,
    ...overrides,
  }
}

function fixtureState(): FakeDispatchState {
  const accounts = [
    BUYER_ID,
    SELLER_ID,
    P_NEAR,
    P_FAR,
    P_BUSY,
    P_PENDING,
    P_TIER0,
    P_NO_PAYOUT,
    P_OUT_OF_AREA,
    P_INACTIVE_ACCOUNT,
    P_ALREADY_ASSIGNED,
    P_BAD_TRANSPORT,
  ]
  return {
    order: {
      id: ORDER_ID,
      buyer_account_id: BUYER_ID,
      seller_account_id: SELLER_ID,
      status: "READY_FOR_DISPATCH",
      rider_account_id: null,
      pickup_area: "Lagos Storefront",
      dropoff_area: "Lagos, Lagos",
      location_area: "Lagos, Lagos",
    },
    errand: {
      id: ERRAND_ID,
      requester_account_id: BUYER_ID,
      status: "SUBMITTED",
      assigned_provider_account_id: null,
      pickup_area: "Lagos, Lagos",
      dropoff_area: "Abuja, FCT",
      location_area: "Lagos, Lagos",
    },
    profiles: [
      eligibleProfile(P_NEAR, { service_area_text: "Lagos Island" }),
      eligibleProfile(P_FAR, { service_area_text: "Lagos Mainland", transport_type: "CAR" }),
      eligibleProfile(P_BUSY, { availability: "BUSY" }),
      eligibleProfile(P_PENDING),
      eligibleProfile(P_TIER0),
      eligibleProfile(P_NO_PAYOUT),
      eligibleProfile(P_OUT_OF_AREA, { service_area_text: "Abuja" }),
      eligibleProfile(P_INACTIVE_ACCOUNT),
      eligibleProfile(P_ALREADY_ASSIGNED),
      eligibleProfile(P_BAD_TRANSPORT, { transport_type: "DRONE" }),
      eligibleProfile(BUYER_ID),
    ],
    activeAccounts: new Set(accounts.filter((id) => id !== P_INACTIVE_ACCOUNT)),
    kycTiers: new Map(accounts.map((id) => [id, id === P_TIER0 ? "tier_0" : "tier_1"])),
    eligibility: new Map(
      accounts.map((id) => [
        id,
        {
          logistics_active: true,
          identity_approved: true,
          logistics_approved: id !== P_PENDING,
        },
      ]),
    ),
    payouts: new Set(accounts.filter((id) => id !== P_NO_PAYOUT)),
    activeAssignmentProviders: new Set([P_ALREADY_ASSIGNED]),
    assignments: [],
    audits: [],
    outbox: [],
    now: NOW,
    sequence: 900,
  }
}

function createFakeDatabase(state: FakeDispatchState): DatabaseService {
  const query = async (text: string, values: readonly unknown[] = []) => {
    const q = text.replace(/\s+/g, " ").trim()
    if (q.includes("from market.order_dispatch_context")) {
      return { rows: state.order ? [state.order] : [], rowCount: state.order ? 1 : 0 }
    }
    if (q.includes("from errands.errand_dispatch_context")) {
      return { rows: state.errand ? [state.errand] : [], rowCount: state.errand ? 1 : 0 }
    }
    if (q.includes("from logistics.public_dispatch_provider_profiles()")) {
      return { rows: [...state.profiles], rowCount: state.profiles.length }
    }
    if (q.includes("from identity.public_active_account_ids")) {
      const ids = values[0] as string[]
      const rows = ids
        .filter((id) => state.activeAccounts.has(id))
        .map((account_id) => ({ account_id }))
      return { rows, rowCount: rows.length }
    }
    if (q.includes("identity.public_account_kyc_tier")) {
      const ids = values[0] as string[]
      const rows = ids.map((account_id) => ({
        account_id,
        kyc_tier: state.kycTiers.get(account_id) ?? "tier_1",
      }))
      return { rows, rowCount: rows.length }
    }
    if (q.includes("from profile.public_logistics_eligibility")) {
      const ids = values[0] as string[]
      const rows = ids.map((account_id) => ({
        account_id,
        ...(state.eligibility.get(account_id) ?? {
          logistics_active: true,
          identity_approved: true,
          logistics_approved: true,
        }),
      }))
      return { rows, rowCount: rows.length }
    }
    if (q.includes("from finance.public_verified_payout_account_ids")) {
      const ids = values[0] as string[]
      const rows = ids.filter((id) => state.payouts.has(id)).map((account_id) => ({ account_id }))
      return { rows, rowCount: rows.length }
    }
    if (q.includes("from logistics.public_active_assignment_provider_ids")) {
      const ids = values[0] as string[]
      const rows = ids
        .filter((id) => state.activeAssignmentProviders.has(id))
        .map((account_id) => ({ account_id }))
      return { rows, rowCount: rows.length }
    }
    if (q === "select now() as at") {
      return { rows: [{ at: state.now }], rowCount: 1 }
    }
    if (q.startsWith("insert into logistics.assignments")) {
      const contextType = String(values[0])
      const contextId = String(values[1])
      const providerId = String(values[2])
      const existing = state.assignments.some(
        (entry) =>
          entry.context_type === contextType &&
          entry.context_id === contextId &&
          entry.provider_account_id === providerId &&
          entry.status === "OFFERED",
      )
      if (existing) return { rows: [], rowCount: 0 }
      state.sequence += 1
      const id = `01900000-0000-7000-8000-${String(state.sequence).padStart(12, "0")}`
      state.assignments.push({
        id,
        context_type: contextType,
        context_id: contextId,
        provider_account_id: providerId,
        requester_account_id: String(values[3]),
        seller_account_id: values[4] === null ? null : String(values[4]),
        status: "OFFERED",
        offered_at: String(values[5]),
        expires_at: String(values[6]),
      })
      return { rows: [{ id }], rowCount: 1 }
    }
    if (q.startsWith("select max(expires_at) as expires_at from logistics.assignments")) {
      const contextType = String(values[0])
      const contextId = String(values[1])
      const timestamps = state.assignments
        .filter(
          (entry) =>
            entry.context_type === contextType &&
            entry.context_id === contextId &&
            entry.status === "OFFERED",
        )
        .map((entry) => Date.parse(entry.expires_at))
      const max = timestamps.length > 0 ? Math.max(...timestamps) : null
      return {
        rows: [{ expires_at: max === null ? null : new Date(max).toISOString() }],
        rowCount: 1,
      }
    }
    if (q.startsWith("insert into platform.audit_log")) {
      state.audits.push([...values])
      return { rows: [], rowCount: 1 }
    }
    if (q.startsWith("insert into platform.outbox")) {
      state.sequence += 1
      const payload =
        typeof values[3] === "string"
          ? (JSON.parse(values[3]) as Record<string, unknown>)
          : (values[3] as Record<string, unknown>)
      state.outbox.push({
        eventType: String(values[0]),
        aggregateType: String(values[1]),
        aggregateId: String(values[2]),
        payload,
        availableAt: values[4] === null || values[4] === undefined ? null : String(values[4]),
      })
      return {
        rows: [{ id: `01900000-0000-7000-8000-${String(state.sequence).padStart(12, "0")}` }],
        rowCount: 1,
      }
    }
    throw new Error(`unexpected fake dispatch query: ${q.slice(0, 160)}`)
  }

  const transaction = {
    client: { query } as unknown as TransactionContext["client"],
    query,
    setIdentity: async () => undefined,
  } as unknown as TransactionContext

  return {
    withTransaction: async (
      _options: unknown,
      work: (tx: TransactionContext) => Promise<unknown>,
    ) => work(transaction),
  } as unknown as DatabaseService
}

const coordinates: Record<string, { latitude: number; longitude: number }> = {
  "Lagos, Lagos": { latitude: 6.45, longitude: 3.39 },
  "Lagos Island": { latitude: 6.45, longitude: 3.4 },
  "Lagos Mainland": { latitude: 6.47, longitude: 3.39 },
  Abuja: { latitude: 9.0765, longitude: 7.3986 },
}

function createGeo(
  options: {
    readonly requestGeocodeEmpty?: boolean
    readonly providerGeocodeEmpty?: boolean
    readonly geocodeFails?: boolean
    readonly radiusFails?: boolean
  } = {},
) {
  const provider: GeoProvider = {
    provider: "fake",
    configured: true,
    geocode: vi.fn(async (input: { address: string }) => {
      if (options.geocodeFails) throw new GeoProviderError("UPSTREAM_UNAVAILABLE")
      if (options.requestGeocodeEmpty && input.address === "Lagos, Lagos") {
        return { results: [] }
      }
      if (options.providerGeocodeEmpty && input.address !== "Lagos, Lagos") {
        return { results: [] }
      }
      const coordinate = coordinates[input.address] ?? coordinates["Lagos, Lagos"]!
      return {
        results: [
          {
            formattedAddress: input.address,
            coordinate,
            placeId: null,
          },
        ],
      }
    }),
    distance: vi.fn(
      async (input: {
        from: { latitude: number; longitude: number }
        to: { latitude: number; longitude: number }
      }) => ({
        distanceMetres: computeGeoDistance(input).distanceMetres,
      }),
    ),
    radius: vi.fn(async (input: Parameters<typeof computeGeoRadius>[0]) => {
      if (options.radiusFails) throw new GeoProviderError("TIMEOUT")
      return computeGeoRadius(input)
    }),
    staticMap: vi.fn(async () => ({
      url: "https://geo.fake.invalid/static.png",
      expiresAt: null,
    })),
  }
  return { provider, service: new GeoService(provider) }
}

function config(overrides: { radiusMetres?: number; offerTtlSeconds?: number } = {}) {
  return {
    dispatch: {
      radiusMetres: overrides.radiusMetres ?? 5_000,
      offerTtlSeconds: overrides.offerTtlSeconds ?? 120,
    },
  } as unknown as ApiConfig
}

function actor(accountId = BUYER_ID, userId = BUYER_USER_ID) {
  return { accountId, userId, context }
}

describe("deterministic dispatch candidate evaluation", () => {
  it("loads the order context and ranks only eligible providers from authoritative inputs", async () => {
    const state = fixtureState()
    const database = createFakeDatabase(state)
    const geo = createGeo().service
    const request = await (database as unknown as DatabaseService).withTransaction({}, (tx) =>
      loadDispatchRequestContext(tx, "order", ORDER_ID),
    )
    expect(request).toMatchObject({
      contextType: "order",
      contextId: ORDER_ID,
      ownerAccountId: BUYER_ID,
      sellerAccountId: SELLER_ID,
      status: "READY_FOR_DISPATCH",
      locationArea: "Lagos, Lagos",
    })

    const evaluation = await (database as unknown as DatabaseService).withTransaction({}, (tx) =>
      evaluateDispatchCandidates(tx, geo, { radiusMetres: 5_000 }, request!),
    )
    expect(evaluation.result.dispatchVersion).toBe(DISPATCH_SPEC_VERSION)
    expect(evaluation.result.ranked.map((entry) => entry.providerAccountId)).toEqual([
      P_NEAR,
      P_FAR,
    ])
    expect(evaluation.result.ranked.map((entry) => entry.providerAccountId)).not.toContain(BUYER_ID)
    expect(evaluation.result.ranked[0]!.distanceMetres).toBeLessThan(
      evaluation.result.ranked[1]!.distanceMetres,
    )
    const exclusions = new Map(
      evaluation.result.excluded.map((entry) => [entry.providerAccountId, entry.exclusionReasons]),
    )
    expect(exclusions.get(P_BUSY)).toEqual(["PROVIDER_UNAVAILABLE"])
    expect(exclusions.get(P_PENDING)).toEqual(["LOGISTICS_NOT_APPROVED"])
    expect(exclusions.get(P_TIER0)).toEqual(["KYC_REQUIRED"])
    expect(exclusions.get(P_NO_PAYOUT)).toEqual(["PAYOUT_DESTINATION_REQUIRED"])
    expect(exclusions.get(P_OUT_OF_AREA)).toEqual(["SERVICE_AREA_MISMATCH", "OUT_OF_RADIUS"])
    expect(exclusions.get(P_INACTIVE_ACCOUNT)).toEqual(["ACCOUNT_INACTIVE"])
    expect(exclusions.get(P_ALREADY_ASSIGNED)).toEqual(["ALREADY_ASSIGNED"])
    expect(exclusions.get(P_BAD_TRANSPORT)).toEqual(["TRANSPORT_MISMATCH"])
    expect(exclusions.get(BUYER_ID)).toEqual(["SELF_REQUEST"])

    // Identical server inputs in a different database row order produce the
    // same deterministic result.
    state.profiles.reverse()
    const reordered = await (database as unknown as DatabaseService).withTransaction({}, (tx) =>
      evaluateDispatchCandidates(tx, geo, { radiusMetres: 5_000 }, request!),
    )
    expect(reordered.result).toEqual(evaluation.result)
    const candidates: DispatchCandidateInput[] = evaluation.candidates
    expect(new Set(candidates.map((candidate) => candidate.providerAccountId)).size).toBe(
      candidates.length,
    )
  })

  it("evaluates the errand context and marks a non-eligible request on every candidate", async () => {
    const state = fixtureState()
    const database = createFakeDatabase(state)
    const geo = createGeo().service
    const serviceDb = database as unknown as DatabaseService
    const request = await serviceDb.withTransaction({}, (tx) =>
      loadDispatchRequestContext(tx, "errand", ERRAND_ID),
    )
    expect(request).toMatchObject({
      contextType: "errand",
      ownerAccountId: BUYER_ID,
      sellerAccountId: null,
      status: "SUBMITTED",
    })
    const evaluation = await serviceDb.withTransaction({}, (tx) =>
      evaluateDispatchCandidates(tx, geo, { radiusMetres: 5_000 }, request!),
    )
    expect(evaluation.result.ranked.map((entry) => entry.providerAccountId)).toEqual([
      P_NEAR,
      P_FAR,
    ])

    state.errand!.status = "DRAFT"
    const notEligible = await serviceDb.withTransaction({}, (tx) =>
      evaluateDispatchCandidates(
        tx,
        geo,
        { radiusMetres: 5_000 },
        {
          contextType: "errand",
          contextId: ERRAND_ID,
          ownerAccountId: BUYER_ID,
          sellerAccountId: null,
          status: "DRAFT",
          assignedProviderAccountId: null,
          pickupArea: "Lagos, Lagos",
          dropoffArea: "Abuja, FCT",
          locationArea: "Lagos, Lagos",
        },
      ),
    )
    expect(notEligible.result.ranked).toEqual([])
    for (const decision of notEligible.result.excluded) {
      expect(decision.exclusionReasons).toContain("REQUEST_NOT_ELIGIBLE")
    }
  })

  it("fails closed on geo outage, empty request geocode and radius failure", async () => {
    const state = fixtureState()
    const database = createFakeDatabase(state) as unknown as DatabaseService
    const request = await database.withTransaction({}, (tx) =>
      loadDispatchRequestContext(tx, "order", ORDER_ID),
    )
    await expect(
      database.withTransaction({}, (tx) =>
        evaluateDispatchCandidates(
          tx,
          createGeo({ geocodeFails: true }).service,
          {
            radiusMetres: 5_000,
          },
          request!,
        ),
      ),
    ).rejects.toMatchObject({ code: "GEO_PROVIDER_UNAVAILABLE", statusCode: 503 })
    await expect(
      database.withTransaction({}, (tx) =>
        evaluateDispatchCandidates(
          tx,
          createGeo({ requestGeocodeEmpty: true }).service,
          {
            radiusMetres: 5_000,
          },
          request!,
        ),
      ),
    ).rejects.toMatchObject({ code: "GEO_PROVIDER_UNAVAILABLE", statusCode: 503 })
    await expect(
      database.withTransaction({}, (tx) =>
        evaluateDispatchCandidates(
          tx,
          createGeo({ radiusFails: true }).service,
          {
            radiusMetres: 5_000,
          },
          request!,
        ),
      ),
    ).rejects.toMatchObject({ code: "GEO_PROVIDER_UNAVAILABLE", statusCode: 503 })
  })

  it("treats an unresolved provider service area as outside the radius", async () => {
    const state = fixtureState()
    const database = createFakeDatabase(state) as unknown as DatabaseService
    const request = await database.withTransaction({}, (tx) =>
      loadDispatchRequestContext(tx, "order", ORDER_ID),
    )
    const evaluation = await database.withTransaction({}, (tx) =>
      evaluateDispatchCandidates(
        tx,
        createGeo({ providerGeocodeEmpty: true }).service,
        {
          radiusMetres: 5_000,
        },
        request!,
      ),
    )
    expect(evaluation.result.ranked).toEqual([])
    const near = evaluation.result.excluded.find((entry) => entry.providerAccountId === P_NEAR)
    expect(near?.exclusionReasons).toContain("OUT_OF_RADIUS")
  })
})

describe("LogisticsDispatchService broadcast", () => {
  it("broadcasts deterministic offers with audit, outbox and owner-safe summary", async () => {
    const state = fixtureState()
    const database = createFakeDatabase(state)
    const service = new LogisticsDispatchService(database, createGeo().service, config())

    const broadcast = (await service.broadcast({
      ...actor(),
      contextType: "order",
      contextId: ORDER_ID,
    })) as DispatchBroadcastResult
    expect(broadcast.summary).toEqual({
      dispatchVersion: "ep04-v1",
      contextType: "order",
      contextId: ORDER_ID,
      rankedCount: 2,
      excludedCount: 9,
      offeredCount: 2,
      offerExpiresAt: "2026-12-23T00:02:00.000Z",
    })
    expect(broadcast.result.ranked.map((entry) => entry.providerAccountId)).toEqual([P_NEAR, P_FAR])
    expect(state.assignments).toHaveLength(2)
    expect(state.assignments.map((entry) => entry.provider_account_id)).toEqual([P_NEAR, P_FAR])
    for (const offer of state.assignments) {
      expect(offer).toMatchObject({
        context_type: "order",
        context_id: ORDER_ID,
        requester_account_id: BUYER_ID,
        seller_account_id: SELLER_ID,
        status: "OFFERED",
        offered_at: "2026-12-23T00:00:00.000Z",
        expires_at: "2026-12-23T00:02:00.000Z",
      })
    }
    expect(state.audits).toHaveLength(1)
    expect(state.audits[0]![0]).toBe("user")
    expect(state.audits[0]![1]).toBe(BUYER_USER_ID)
    expect(state.audits[0]![4]).toBe("logistics.dispatch_offered")
    expect(state.audits[0]![5]).toBe("dispatch")
    expect(state.audits[0]![6]).toBe(ORDER_ID)
    expect(JSON.parse(String(state.audits[0]![8]))).toMatchObject({
      contextType: "order",
      rankedCount: 2,
      excludedCount: 9,
      offeredCount: 2,
      offerExpiresAt: "2026-12-23T00:02:00.000Z",
    })
    expect(JSON.stringify(state.audits)).not.toContain("Lagos Island")
    expect(JSON.stringify(state.audits)).not.toContain("Abuja")
    expect(JSON.stringify(state.audits)).not.toContain(P_NEAR)

    expect(state.outbox.map((entry) => entry.eventType)).toEqual([
      "logistics.dispatch_offered",
      "logistics.dispatch_timeout_scheduled",
    ])
    expect(state.outbox[0]).toMatchObject({
      aggregateType: "dispatch",
      aggregateId: ORDER_ID,
      payload: {
        contextType: "order",
        contextId: ORDER_ID,
        dispatchVersion: "ep04-v1",
        rankedProviderAccountIds: [P_NEAR, P_FAR],
        rankedCount: 2,
        excludedCount: 9,
        offeredCount: 2,
        offerExpiresAt: "2026-12-23T00:02:00.000Z",
      },
    })
    expect(state.outbox[1]).toMatchObject({
      payload: {
        contextType: "order",
        contextId: ORDER_ID,
        offerExpiresAt: "2026-12-23T00:02:00.000Z",
      },
      availableAt: "2026-12-23T00:02:00.000Z",
    })
  })

  it("returns the existing expiry and emits nothing on an idempotent replay", async () => {
    const state = fixtureState()
    const database = createFakeDatabase(state)
    const service = new LogisticsDispatchService(database, createGeo().service, config())
    await service.broadcast({ ...actor(), contextType: "order", contextId: ORDER_ID })
    state.now = new Date("2026-12-23T00:00:30.000Z")
    const replay = await service.broadcast({
      ...actor(),
      contextType: "order",
      contextId: ORDER_ID,
    })
    expect(replay.summary).toMatchObject({
      rankedCount: 2,
      excludedCount: 9,
      offeredCount: 0,
      offerExpiresAt: "2026-12-23T00:02:00.000Z",
    })
    expect(state.assignments).toHaveLength(2)
    expect(state.audits).toHaveLength(1)
    expect(state.outbox).toHaveLength(2)
  })

  it("denies non-owners, non-eligible states and unavailable capacity without side effects", async () => {
    const state = fixtureState()
    const database = createFakeDatabase(state)
    const service = new LogisticsDispatchService(database, createGeo().service, config())
    await expect(
      service.broadcast({
        ...actor(P_NEAR, OTHER_USER_ID),
        contextType: "order",
        contextId: ORDER_ID,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    state.order!.status = "PAID"
    await expect(
      service.broadcast({ ...actor(), contextType: "order", contextId: ORDER_ID }),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })
    state.order!.status = "READY_FOR_DISPATCH"
    state.profiles = []
    await expect(
      service.broadcast({ ...actor(), contextType: "order", contextId: ORDER_ID }),
    ).rejects.toMatchObject({ code: "DISPATCH_UNAVAILABLE", statusCode: 503 })
    state.profiles = fixtureState().profiles
    await expect(
      service.broadcast({
        ...actor(),
        contextType: "order",
        contextId: ORDER_ID,
      }),
    ).resolves.toBeDefined()
    expect(state.audits).toHaveLength(1)
    expect(state.outbox).toHaveLength(2)
    expect(state.assignments).toHaveLength(2)
  })

  it("fails closed without offers or events when the geo provider is down", async () => {
    const state = fixtureState()
    const database = createFakeDatabase(state)
    const service = new LogisticsDispatchService(
      database,
      createGeo({ geocodeFails: true }).service,
      config(),
    )
    await expect(
      service.broadcast({ ...actor(), contextType: "order", contextId: ORDER_ID }),
    ).rejects.toMatchObject({ code: "GEO_PROVIDER_UNAVAILABLE", statusCode: 503 })
    expect(state.assignments).toEqual([])
    expect(state.audits).toEqual([])
    expect(state.outbox).toEqual([])
  })

  it("broadcasts submitted errands with no seller snapshot", async () => {
    const state = fixtureState()
    const database = createFakeDatabase(state)
    const service = new LogisticsDispatchService(database, createGeo().service, config())
    const broadcast = await service.broadcast({
      ...actor(),
      contextType: "errand",
      contextId: ERRAND_ID,
    })
    expect(broadcast.summary).toMatchObject({
      contextType: "errand",
      contextId: ERRAND_ID,
      rankedCount: 2,
      offeredCount: 2,
    })
    expect(state.assignments.every((entry) => entry.seller_account_id === null)).toBe(true)
    expect(state.outbox[0]!.payload).toMatchObject({
      contextType: "errand",
      rankedProviderAccountIds: [P_NEAR, P_FAR],
    })
  })
})
