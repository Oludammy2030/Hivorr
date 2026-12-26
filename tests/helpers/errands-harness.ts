import type { ErrandStatus, PostalAddress } from "@hivorr/shared"
import { vi } from "vitest"

import type { DatabaseService } from "../../server/src/db/database.service"
import type { TransactionContext } from "../../server/src/db/transaction"
import { DeterministicGeoProvider } from "../../server/src/integrations/mapbox"
import { GeoService, computeGeoDistance, type GeoProvider } from "../../server/src/modules/platform"
import { ErrandsLifecycleService, ErrandsService } from "../../server/src/modules/errands"
import { canTransitionErrand } from "../../server/src/modules/errands"

export const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
export const USER_ID = "22222222-2222-4222-8222-222222222222"
export const OTHER_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
export const OTHER_USER_ID = "44444444-4444-4444-8444-444444444444"
export const PROVIDER_ACCOUNT_ID = "55555555-5555-4555-8555-555555555555"
export const PROVIDER_USER_ID = "66666666-6666-4666-8666-666666666666"
export const BASE_NOW = "2026-12-21T00:00:00.000Z"
export const LATER = "2026-12-21T01:00:00.000Z"
export const ERAND_ID = "01900000-0000-7000-8000-00000000e001"
export const PROVIDER_ID = "01900000-0000-7000-8000-00000000e002"

export const context = {
  audience: "app" as const,
  environment: "staging" as const,
  ip: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "corr-errands",
}

export const actor = { accountId: ACCOUNT_ID, userId: USER_ID, context }
export const otherActor = { accountId: OTHER_ACCOUNT_ID, userId: OTHER_USER_ID, context }
export const providerActor = {
  accountId: PROVIDER_ACCOUNT_ID,
  userId: PROVIDER_USER_ID,
  context,
}

export const pickupAddress: PostalAddress = {
  recipientName: "Amara Diallo",
  phone: "+2348000000000",
  addressLine1: "12 Marina Road",
  city: "Lagos",
  state: "Lagos",
  country: "NG",
}

export const dropoffAddress: PostalAddress = {
  recipientName: "Tunde Bakare",
  phone: "+2348000000001",
  addressLine1: "15 Adeola Odeku Street",
  city: "Lagos",
  state: "Lagos",
  country: "NG",
}

export const errandDraftInput = {
  title: "Pick up sealed documents",
  description: "Collect the sealed envelope from reception and deliver it.",
  pickupAddress,
  dropoffAddress,
  weightKg: "1.500",
}

export interface FeeConfigurationRow {
  id: string
  currency: string
  base_fee: string
  included_km: string
  per_km_fee: string
  included_kg: string
  per_kg_fee: string
  rider_share_bps: number
  effective_from: string | Date
  effective_to: string | Date | null
  created_at: string | Date
}

export function feeConfigurationRow(
  overrides: Partial<FeeConfigurationRow> = {},
): FeeConfigurationRow {
  return {
    id: "01900000-0000-7000-8000-000000000701",
    currency: "NGN",
    base_fee: "500.0000",
    included_km: "3.000",
    per_km_fee: "100.0000",
    included_kg: "5.000",
    per_kg_fee: "50.0000",
    rider_share_bps: 8000,
    effective_from: "2026-01-01T00:00:00.000Z",
    effective_to: null,
    created_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  }
}

export function staticGeo(distanceMetres = 5_000) {
  const geocoded: string[] = []
  const provider: GeoProvider = {
    provider: "fake",
    configured: true,
    geocode: vi.fn(async (query: { address: string }) => {
      geocoded.push(query.address)
      return {
        results: [
          {
            formattedAddress: query.address,
            coordinate: { latitude: 6.45, longitude: 3.39 },
            placeId: null,
          },
        ],
      }
    }),
    distance: vi.fn(
      async (query: {
        from: { latitude: number; longitude: number }
        to: { latitude: number; longitude: number }
      }) => {
        if (distanceMetres < 0) return { distanceMetres: 0 }
        return computeGeoDistance({
          from: query.from,
          to: query.to,
        }).distanceMetres === 0
          ? { distanceMetres: distanceMetres === 0 ? 0 : distanceMetres }
          : { distanceMetres }
      },
    ),
    radius: vi.fn(async () => ({ candidates: [] })),
    staticMap: vi.fn(async () => ({
      url: "https://geo.fake.invalid/static-map?center=6.45,3.39",
      expiresAt: null,
    })),
  }
  return { service: new GeoService(provider), provider, geocoded }
}

export function geoFromProvider(provider: GeoProvider): GeoService {
  return new GeoService(provider)
}

interface RequestState {
  id: string
  requester_account_id: string
  assigned_provider_account_id: string | null
  title: string
  pickup_area: string
  dropoff_area: string
  weight_kg: string
  distance_km: string | null
  quoted_fee_amount: string | null
  quoted_rider_payout: string | null
  currency: "NGN"
  status: ErrandStatus
  refund_route: "NOT_REQUIRED" | "FULL_REFUND" | "DISPUTE_ONLY" | null
  submitted_at: Date | null
  delivered_at: Date | null
  confirmed_at: Date | null
  completed_at: Date | null
  cancelled_at: Date | null
  created_at: Date
  updated_at: Date
}

interface DetailsState {
  errand_id: string
  requester_account_id: string
  description: string
  pickup_address: PostalAddress
  dropoff_address: PostalAddress
  cancellation_reason: string | null
  created_at: Date
  updated_at: Date
}

interface EventState {
  id: string
  errand_id: string
  status: ErrandStatus
  summary: string
  actor_account_id: string | null
  occurred_at: Date
}

export interface ErrandsHarnessOptions {
  readonly activities?: readonly { readonly activity_id: string; readonly state: string }[]
  readonly feeConfigurations?: readonly FeeConfigurationRow[]
  readonly distanceMetres?: number
  readonly geo?: GeoService
  readonly now?: Date
}

function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim()
}

function isoKey(date: Date): string {
  const iso = date.toISOString()
  return `${iso.slice(0, 19)}.${String(date.getUTCMilliseconds()).padStart(3, "0")}000Z`
}

function parseJson(value: unknown): unknown {
  return typeof value === "string" ? JSON.parse(value) : value
}

export function createErrandsHarness(options: ErrandsHarnessOptions = {}) {
  const base = options.now ?? new Date(BASE_NOW)
  let tick = 0
  const nextNow = (): Date => {
    tick += 1
    return new Date(base.getTime() + tick * 1_000)
  }
  let sequence = 700
  let currentAccountId: string | null = null
  const nextId = (): string => {
    sequence += 1
    return `01900000-0000-7000-8000-${String(sequence).padStart(12, "0")}`
  }

  const requests = new Map<string, RequestState>()
  const details = new Map<string, DetailsState>()
  const events = new Map<string, EventState>()
  const audits: unknown[][] = []
  const outbox: {
    eventType: string
    aggregateType: string
    aggregateId: string
    payload: unknown
  }[] = []
  const queries: { text: string; values: readonly unknown[] }[] = []
  const feeConfigurations = options.feeConfigurations ?? [feeConfigurationRow()]
  const activities = options.activities ?? [{ activity_id: "errands.request", state: "ACTIVE" }]
  const geo = options.geo ?? staticGeo(options.distanceMetres ?? 5_000).service

  const joinedRow = (request: RequestState) => {
    const detail = details.get(request.id)
    if (!detail) return null
    return {
      ...request,
      description: detail.description,
      pickup_address: detail.pickup_address,
      dropoff_address: detail.dropoff_address,
      cancellation_reason: detail.cancellation_reason,
    }
  }

  const query = async (text: string, values: readonly unknown[] = []) => {
    queries.push({ text, values })
    const normalized = normalize(text)

    // Access context queries (identity public interface).
    if (normalized.includes("from identity.grants")) return { rows: [], rowCount: 0 }
    if (normalized.includes("from profile.activity_activations")) {
      return { rows: [...activities], rowCount: activities.length }
    }
    if (normalized.includes("from profile.verification_cases")) {
      return { rows: [], rowCount: 0 }
    }
    if (normalized.includes("from identity.memberships")) {
      return { rows: [{ present: true }], rowCount: 1 }
    }
    if (normalized.includes("from identity.accounts")) {
      return { rows: [{ kyc_tier: "tier_0" }], rowCount: 1 }
    }
    if (normalized.includes("insert into platform.audit_log")) {
      audits.push([...values])
      return { rows: [], rowCount: 1 }
    }
    if (normalized.includes("insert into platform.outbox")) {
      const payload = parseJson(values[3])
      outbox.push({
        eventType: String(values[0]),
        aggregateType: String(values[1]),
        aggregateId: String(values[2]),
        payload,
      })
      return { rows: [{ id: nextId() }], rowCount: 1 }
    }
    if (normalized.includes("from market.delivery_fee_configurations")) {
      const currency = String(values[0])
      const rows = feeConfigurations.filter((entry) => entry.currency === currency)
      return { rows, rowCount: rows.length }
    }
    if (normalized === "select now() as at") {
      return { rows: [{ at: base }], rowCount: 1 }
    }
    if (normalized.includes("from errands.errand_dispatch_context($1::uuid)")) {
      const request = requests.get(String(values[0]))
      if (!request || !currentAccountId) return { rows: [], rowCount: 0 }
      return {
        rows: [
          {
            id: request.id,
            requester_account_id: request.requester_account_id,
            status: request.status,
            assigned_provider_account_id: request.assigned_provider_account_id,
            pickup_area: request.pickup_area,
            dropoff_area: request.dropoff_area,
            location_area: request.pickup_area,
          },
        ],
        rowCount: 1,
      }
    }
    if (normalized.includes("from errands.assign_errand_provider($1::uuid, $2::uuid)")) {
      const request = requests.get(String(values[0]))
      const providerId = String(values[1])
      if (
        !request ||
        !currentAccountId ||
        providerId !== currentAccountId ||
        request.status !== "SUBMITTED" ||
        request.assigned_provider_account_id !== null
      ) {
        throw Object.assign(new Error("errand_assignment_invalid"), { code: "23514" })
      }
      if (providerId === request.requester_account_id) {
        throw Object.assign(new Error("errand_self_assignment"), { code: "23514" })
      }
      request.status = "ASSIGNED"
      request.assigned_provider_account_id = providerId
      request.updated_at = nextNow()
      const event: EventState = {
        id: nextId(),
        errand_id: request.id,
        status: "ASSIGNED",
        summary: "Provider assigned",
        actor_account_id: providerId,
        occurred_at: nextNow(),
      }
      events.set(event.id, event)
      return {
        rows: [
          {
            id: request.id,
            status: request.status,
            assigned_provider_account_id: providerId,
            updated_at: request.updated_at,
          },
        ],
        rowCount: 1,
      }
    }
    if (normalized.includes("from errands.record_delivery_progress($1::uuid, $2::uuid)")) {
      const request = requests.get(String(values[0]))
      const providerId = String(values[1])
      if (!request || !currentAccountId || providerId !== currentAccountId) {
        throw Object.assign(new Error("errand_delivery_provider_mismatch"), { code: "42501" })
      }
      if (request.assigned_provider_account_id !== providerId) {
        throw Object.assign(new Error("errand_delivery_provider_mismatch"), { code: "42501" })
      }
      const previous = request.status
      if (previous === "IN_PROGRESS") {
        return {
          rows: [
            {
              id: request.id,
              requester_account_id: request.requester_account_id,
              status: request.status,
              previous_status: previous,
              transitioned: false,
              updated_at: request.updated_at,
            },
          ],
          rowCount: 1,
        }
      }
      if (previous !== "ASSIGNED") {
        throw Object.assign(new Error("errand_delivery_progress_invalid"), { code: "23514" })
      }
      request.status = "IN_PROGRESS"
      request.updated_at = nextNow()
      const event: EventState = {
        id: nextId(),
        errand_id: request.id,
        status: "IN_PROGRESS",
        summary: "Errand in progress",
        actor_account_id: providerId,
        occurred_at: nextNow(),
      }
      events.set(event.id, event)
      return {
        rows: [
          {
            id: request.id,
            requester_account_id: request.requester_account_id,
            status: request.status,
            previous_status: previous,
            transitioned: true,
            updated_at: request.updated_at,
          },
        ],
        rowCount: 1,
      }
    }
    if (normalized.includes("from errands.record_delivery_completion($1::uuid, $2::uuid)")) {
      const request = requests.get(String(values[0]))
      const providerId = String(values[1])
      if (!request || !currentAccountId || providerId !== currentAccountId) {
        throw Object.assign(new Error("errand_delivery_provider_mismatch"), { code: "42501" })
      }
      if (request.assigned_provider_account_id !== providerId) {
        throw Object.assign(new Error("errand_delivery_provider_mismatch"), { code: "42501" })
      }
      const previous = request.status
      if (previous === "DELIVERED") {
        return {
          rows: [
            {
              id: request.id,
              requester_account_id: request.requester_account_id,
              status: request.status,
              previous_status: previous,
              transitioned: false,
              delivered_at: request.delivered_at,
              updated_at: request.updated_at,
            },
          ],
          rowCount: 1,
        }
      }
      if (previous !== "IN_PROGRESS") {
        throw Object.assign(new Error("errand_delivery_completion_invalid"), { code: "23514" })
      }
      request.status = "DELIVERED"
      request.delivered_at = nextNow()
      request.updated_at = nextNow()
      const event: EventState = {
        id: nextId(),
        errand_id: request.id,
        status: "DELIVERED",
        summary: "Errand delivered",
        actor_account_id: providerId,
        occurred_at: nextNow(),
      }
      events.set(event.id, event)
      return {
        rows: [
          {
            id: request.id,
            requester_account_id: request.requester_account_id,
            status: request.status,
            previous_status: previous,
            transitioned: true,
            delivered_at: request.delivered_at,
            updated_at: request.updated_at,
          },
        ],
        rowCount: 1,
      }
    }
    if (normalized.includes("from errands.errand_participant_lifecycle($1::uuid)")) {
      const request = requests.get(String(values[0]))
      if (
        !request ||
        !currentAccountId ||
        (request.requester_account_id !== currentAccountId &&
          request.assigned_provider_account_id !== currentAccountId)
      ) {
        return { rows: [], rowCount: 0 }
      }
      return {
        rows: [
          {
            id: request.id,
            status: request.status,
            title: request.title,
            pickup_area: request.pickup_area,
            dropoff_area: request.dropoff_area,
            weight_kg: request.weight_kg,
            distance_km: request.distance_km,
            quoted_fee_amount: request.quoted_fee_amount,
            quoted_rider_payout: request.quoted_rider_payout,
            currency: request.currency,
            refund_route: request.refund_route,
            submitted_at: request.submitted_at,
            delivered_at: request.delivered_at,
            confirmed_at: request.confirmed_at,
            completed_at: request.completed_at,
            cancelled_at: request.cancelled_at,
            created_at: request.created_at,
            updated_at: request.updated_at,
          },
        ],
        rowCount: 1,
      }
    }
    if (normalized.includes("from errands.errand_participant_events($1::uuid)")) {
      const request = requests.get(String(values[0]))
      if (
        !request ||
        !currentAccountId ||
        (request.requester_account_id !== currentAccountId &&
          request.assigned_provider_account_id !== currentAccountId)
      ) {
        return { rows: [], rowCount: 0 }
      }
      const rows = [...events.values()]
        .filter((event) => event.errand_id === request.id)
        .sort(
          (left, right) =>
            left.occurred_at.getTime() - right.occurred_at.getTime() ||
            left.id.localeCompare(right.id),
        )
        .map((event) => ({
          id: event.id,
          errand_id: event.errand_id,
          status: event.status,
          summary: event.summary,
          occurred_at: event.occurred_at,
        }))
      return { rows, rowCount: rows.length }
    }

    if (normalized.startsWith("insert into errands.errand_requests")) {
      const now = nextNow()
      const request: RequestState = {
        id: nextId(),
        requester_account_id: String(values[0]),
        assigned_provider_account_id: null,
        title: String(values[1]),
        pickup_area: String(values[2]),
        dropoff_area: String(values[3]),
        weight_kg: String(values[4]),
        distance_km: null,
        quoted_fee_amount: null,
        quoted_rider_payout: null,
        currency: "NGN",
        status: "DRAFT",
        refund_route: null,
        submitted_at: null,
        delivered_at: null,
        confirmed_at: null,
        completed_at: null,
        cancelled_at: null,
        created_at: now,
        updated_at: now,
      }
      requests.set(request.id, request)
      return { rows: [{ id: request.id }], rowCount: 1 }
    }
    if (normalized.startsWith("insert into errands.errand_request_details")) {
      const now = nextNow()
      const errandId = String(values[0])
      const detail: DetailsState = {
        errand_id: errandId,
        requester_account_id: String(values[1]),
        description: String(values[2]),
        pickup_address: parseJson(values[3]) as PostalAddress,
        dropoff_address: parseJson(values[4]) as PostalAddress,
        cancellation_reason: null,
        created_at: now,
        updated_at: now,
      }
      details.set(errandId, detail)
      return { rows: [], rowCount: 1 }
    }
    if (normalized.startsWith("insert into errands.errand_events")) {
      const event: EventState = {
        id: nextId(),
        errand_id: String(values[0]),
        status: String(values[1]) as ErrandStatus,
        summary: String(values[2]),
        actor_account_id: values[3] === undefined ? null : String(values[3]),
        occurred_at: nextNow(),
      }
      const parent = requests.get(event.errand_id)
      if (!parent) throw Object.assign(new Error("errand_not_found"), { code: "23503" })
      if (parent.status !== event.status) {
        throw Object.assign(new Error("errand_event_status_mismatch"), { code: "23514" })
      }
      events.set(event.id, event)
      return { rows: [{ id: event.id }], rowCount: 1 }
    }

    if (
      normalized.includes("from errands.errand_requests r join errands.errand_request_details d")
    ) {
      const request = requests.get(String(values[0]))
      if (!request || request.requester_account_id !== String(values[1])) {
        return { rows: [], rowCount: 0 }
      }
      const row = joinedRow(request)
      return row ? { rows: [row], rowCount: 1 } : { rows: [], rowCount: 0 }
    }

    if (normalized.startsWith("update errands.errand_requests set updated_at = now()")) {
      const request = requests.get(String(values[0]))
      if (!request || request.requester_account_id !== String(values[1])) {
        return { rows: [], rowCount: 0 }
      }
      request.updated_at = nextNow()
      return { rows: [], rowCount: 1 }
    }

    if (normalized.startsWith("update errands.errand_requests set status = 'SUBMITTED'")) {
      const request = requests.get(String(values[0]))
      if (
        !request ||
        request.requester_account_id !== String(values[4]) ||
        request.status !== "DRAFT"
      ) {
        return { rows: [], rowCount: 0 }
      }
      if (!canTransitionErrand(request.status, "SUBMITTED")) {
        throw Object.assign(new Error("errand_transition_invalid"), { code: "23514" })
      }
      request.status = "SUBMITTED"
      request.distance_km = String(values[1])
      request.quoted_fee_amount = String(values[2])
      request.quoted_rider_payout = String(values[3])
      request.submitted_at = nextNow()
      request.updated_at = nextNow()
      return { rows: [{ id: request.id }], rowCount: 1 }
    }

    if (normalized.startsWith("update errands.errand_requests set status = 'CANCELLED'")) {
      const request = requests.get(String(values[0]))
      if (
        !request ||
        request.requester_account_id !== String(values[2]) ||
        request.status !== String(values[3])
      ) {
        return { rows: [], rowCount: 0 }
      }
      if (!canTransitionErrand(request.status, "CANCELLED")) {
        throw Object.assign(new Error("errand_transition_invalid"), { code: "23514" })
      }
      request.status = "CANCELLED"
      request.refund_route = String(values[1]) as RequestState["refund_route"]
      request.cancelled_at = nextNow()
      request.updated_at = nextNow()
      return { rows: [{ id: request.id }], rowCount: 1 }
    }

    if (normalized.startsWith("update errands.errand_requests set status = 'COMPLETED'")) {
      const request = requests.get(String(values[0]))
      if (
        !request ||
        request.requester_account_id !== String(values[1]) ||
        request.status !== "DELIVERED"
      ) {
        return { rows: [], rowCount: 0 }
      }
      if (!canTransitionErrand(request.status, "COMPLETED")) {
        throw Object.assign(new Error("errand_transition_invalid"), { code: "23514" })
      }
      request.status = "COMPLETED"
      request.completed_at = nextNow()
      request.confirmed_at = nextNow()
      request.updated_at = nextNow()
      return { rows: [{ id: request.id }], rowCount: 1 }
    }

    if (normalized.startsWith("update errands.errand_requests set ")) {
      const setMatch = normalized.match(/^update errands\.errand_requests set (.+?) where (.+)$/)
      if (!setMatch) return { rows: [], rowCount: 0 }
      const request = requests.get(String(values[0]))
      if (!request || request.requester_account_id !== String(values[1])) {
        return { rows: [], rowCount: 0 }
      }
      for (const assignment of setMatch[1]!.split(/,\s*/)) {
        const match = assignment.match(/^([a-z_]+)\s*=\s*\$(\d+)$/)
        if (!match) continue
        const column = match[1]!
        const value = values[Number(match[2]) - 1]
        ;(request as unknown as Record<string, unknown>)[column] = value
      }
      request.updated_at = nextNow()
      return { rows: [{ id: request.id }], rowCount: 1 }
    }

    if (normalized.startsWith("update errands.errand_request_details set cancellation_reason")) {
      const detail = details.get(String(values[0]))
      if (!detail || detail.requester_account_id !== String(values[2])) {
        return { rows: [], rowCount: 0 }
      }
      detail.cancellation_reason = String(values[1])
      detail.updated_at = nextNow()
      return { rows: [], rowCount: 1 }
    }

    if (normalized.startsWith("update errands.errand_request_details set ")) {
      const setMatch = normalized.match(
        /^update errands\.errand_request_details set (.+?) where (.+)$/,
      )
      if (!setMatch) return { rows: [], rowCount: 0 }
      const detail = details.get(String(values[0]))
      if (!detail || detail.requester_account_id !== String(values[1])) {
        return { rows: [], rowCount: 0 }
      }
      for (const assignment of setMatch[1]!.split(/,\s*/)) {
        const match = assignment.match(/^([a-z_]+)\s*=\s*\$(\d+)$/)
        if (!match) continue
        const column = match[1]!
        const value = values[Number(match[2]) - 1]
        if (column === "pickup_address" || column === "dropoff_address") {
          ;(detail as unknown as Record<string, unknown>)[column] = parseJson(value)
        } else {
          ;(detail as unknown as Record<string, unknown>)[column] = value
        }
      }
      detail.updated_at = nextNow()
      return { rows: [], rowCount: 1 }
    }

    if (normalized.startsWith("select id from errands.errand_requests where id = $1")) {
      const request = requests.get(String(values[0]))
      const found = request && request.requester_account_id === String(values[1])
      return { rows: found ? [{ id: request.id }] : [], rowCount: found ? 1 : 0 }
    }

    if (normalized.includes("from errands.errand_requests where requester_account_id = $1")) {
      const accountId = String(values[0])
      const statusFilter = values[1] as string | null
      const cursorKey = values[2] as string | null
      const cursorId = values[3] as string | null
      const limit = Number(values[4])
      let rows = [...requests.values()].filter(
        (request) =>
          request.requester_account_id === accountId &&
          (statusFilter === null || request.status === statusFilter),
      )
      rows.sort(
        (left, right) =>
          right.created_at.getTime() - left.created_at.getTime() || right.id.localeCompare(left.id),
      )
      if (cursorKey && cursorId) {
        rows = rows.filter((request) => {
          const key = isoKey(request.created_at)
          return key < cursorKey || (key === cursorKey && request.id < cursorId)
        })
      }
      rows = rows.slice(0, limit)
      return {
        rows: rows.map((request) => ({
          ...request,
          created_at_key: isoKey(request.created_at),
        })),
        rowCount: rows.length,
      }
    }

    if (
      normalized.startsWith(
        "select id, errand_id, status, summary, occurred_at from errands.errand_events",
      )
    ) {
      const rows = [...events.values()]
        .filter((event) => event.errand_id === String(values[0]))
        .sort(
          (left, right) =>
            left.occurred_at.getTime() - right.occurred_at.getTime() ||
            left.id.localeCompare(right.id),
        )
      return { rows, rowCount: rows.length }
    }

    if (
      normalized.startsWith("select id, pickup_area, dropoff_area, title, weight_kg, distance_km")
    ) {
      const viewer = String(values[0])
      const afterAt =
        values[1] === null || values[1] === undefined ? null : Date.parse(String(values[1]))
      const afterId = values[2] === null || values[2] === undefined ? null : String(values[2])
      const limit = Number(values[3])
      const rows = [...requests.values()]
        .filter(
          (request) =>
            request.status === "SUBMITTED" &&
            request.assigned_provider_account_id === null &&
            request.requester_account_id !== viewer &&
            request.distance_km !== null &&
            request.quoted_fee_amount !== null &&
            request.quoted_rider_payout !== null &&
            (afterAt === null ||
              request.created_at.getTime() > afterAt ||
              (request.created_at.getTime() === afterAt &&
                afterId !== null &&
                request.id > afterId)),
        )
        .sort(
          (left, right) =>
            left.created_at.getTime() - right.created_at.getTime() ||
            (left.id < right.id ? -1 : left.id > right.id ? 1 : 0),
        )
        .slice(0, limit)
        .map((request) => ({
          id: request.id,
          pickup_area: request.pickup_area,
          dropoff_area: request.dropoff_area,
          title: request.title,
          weight_kg: request.weight_kg,
          distance_km: request.distance_km,
          quoted_fee_amount: request.quoted_fee_amount,
          quoted_rider_payout: request.quoted_rider_payout,
          currency: request.currency,
          created_at: request.created_at,
        }))
      return { rows, rowCount: rows.length }
    }

    return { rows: [], rowCount: 0 }
  }

  const client = { query }
  const transaction = {
    client,
    query,
  } as unknown as TransactionContext
  const database = {
    withTransaction: async <T>(
      options: { readonly identity?: { readonly accountId?: string } } | undefined,
      work: (value: TransactionContext) => Promise<T>,
    ): Promise<T> => {
      const previous = currentAccountId
      currentAccountId = options?.identity?.accountId ?? null
      try {
        return await work(transaction)
      } finally {
        currentAccountId = previous
      }
    },
  } as unknown as DatabaseService

  const service = new ErrandsService(database, geo)
  const lifecycle = new ErrandsLifecycleService(database)

  return {
    service,
    lifecycle,
    geo,
    transaction,
    requests,
    details,
    events,
    audits,
    outbox,
    queries,
    database,
    setRequestStatus(
      errandId: string,
      status: ErrandStatus,
      providerAccountId: string | null = PROVIDER_ACCOUNT_ID,
    ) {
      const request = requests.get(errandId)
      if (!request) throw new Error("harness errand missing")
      request.status = status
      if (providerAccountId !== null) request.assigned_provider_account_id = providerAccountId
      if (status === "DELIVERED") request.delivered_at = nextNow()
      request.updated_at = nextNow()
    },
  }
}

export { DeterministicGeoProvider }
