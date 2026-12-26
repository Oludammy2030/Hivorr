import type {
  KycTier,
  PostalAddress,
  ProviderAvailabilityState,
  ProviderTransportType,
  VerificationState,
} from "@hivorr/shared"

import type { DatabaseService } from "../../server/src/db/database.service"
import type { TransactionContext } from "../../server/src/db/transaction"
import {
  LogisticsProviderService,
  LogisticsRequestPoolService,
} from "../../server/src/modules/logistics"

export const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
export const USER_ID = "22222222-2222-4222-8222-222222222222"
export const OTHER_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
export const OTHER_USER_ID = "44444444-4444-4444-8444-444444444444"
export const BUYER_ACCOUNT_ID = "55555555-5555-4555-8555-555555555555"
export const SELLER_ACCOUNT_ID = "66666666-6666-4666-8666-666666666666"
export const BASE_NOW = "2026-12-23T00:00:00.000Z"
export const PROFILE_ID = "01900000-0000-7000-8000-00000000f001"
export const DELIVERY_ORDER_ID = "01900000-0000-7000-8000-00000000d101"
export const ERRAND_ID = "01900000-0000-7000-8000-00000000e101"

export const context = {
  audience: "app" as const,
  environment: "staging" as const,
  ip: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "corr-logistics",
}

export const actor = { accountId: ACCOUNT_ID, userId: USER_ID, context }
export const otherActor = {
  accountId: OTHER_ACCOUNT_ID,
  userId: OTHER_USER_ID,
  context,
}

export const deliveryAddress: PostalAddress = {
  recipientName: "Amara Diallo",
  phone: "+2348000000000",
  addressLine1: "12 Marina Road",
  city: "Lagos",
  state: "Lagos",
  country: "NG",
}

export const profileInput = {
  displayName: "Kemi Adisa",
  serviceAreaText: "Lagos Island",
  transportType: "MOTORCYCLE" as ProviderTransportType,
  availability: "AVAILABLE" as ProviderAvailabilityState,
}

export function profileRow(overrides: Partial<ProviderProfileRow> = {}): ProviderProfileRow {
  return {
    id: PROFILE_ID,
    account_id: ACCOUNT_ID,
    display_name: "Kemi Adisa",
    service_area_text: "Lagos Island",
    transport_type: "MOTORCYCLE",
    availability: "AVAILABLE",
    active: true,
    availability_changed_at: new Date(BASE_NOW),
    created_at: new Date(BASE_NOW),
    updated_at: new Date(BASE_NOW),
    ...overrides,
  }
}

export interface ProviderProfileRow {
  id: string
  account_id: string
  display_name: string
  service_area_text: string
  transport_type: ProviderTransportType
  availability: ProviderAvailabilityState
  active: boolean
  availability_changed_at: Date
  created_at: Date
  updated_at: Date
}

export interface AvailabilityEventRow {
  id: string
  provider_profile_id: string
  provider_account_id: string
  availability: ProviderAvailabilityState
  previous_availability: ProviderAvailabilityState | null
  actor_account_id: string
  occurred_at: Date
}

export interface DeliveryOrderState {
  id: string
  buyer_account_id: string
  seller_account_id: string
  rider_account_id: string | null
  status: string
  pickup_area: string | null
  delivery_address: unknown
  delivery_weight_kg: string | null
  delivery_distance_km: string | null
  delivery_fee: string
  quoted_rider_payout: string | null
  currency: string
  created_at: Date
  items: { productTitle: string; quantity: number }[]
}

export interface ErrandPoolState {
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
  currency: string
  status: string
  created_at: Date
}

export interface LogisticsAccessState {
  activities: { activity_id: string; state: string }[]
  verification: Partial<
    Record<"identity" | "logistics" | "kyc" | "seller" | "trade" | "business", VerificationState>
  >
  kycTier: KycTier
  member: boolean
  payoutBound: boolean
}

export interface LogisticsHarnessOptions {
  readonly activities?: readonly { readonly activity_id: string; readonly state: string }[]
  readonly verification?: LogisticsAccessState["verification"]
  readonly kycTier?: KycTier
  readonly payoutBound?: boolean
  readonly deliveryOrders?: readonly DeliveryOrderState[]
  readonly errandRequests?: readonly ErrandPoolState[]
}

function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim()
}

export function createLogisticsHarness(options: LogisticsHarnessOptions = {}) {
  const base = new Date(BASE_NOW)
  let tick = 0
  let sequence = 900
  const nextNow = (): Date => {
    tick += 1
    return new Date(base.getTime() + tick * 1_000)
  }
  const nextId = (): string => {
    sequence += 1
    return `01900000-0000-7000-8000-${String(sequence).padStart(12, "0")}`
  }

  const access: LogisticsAccessState = {
    activities: (options.activities ?? [{ activity_id: "logistics.provide", state: "ACTIVE" }]).map(
      (entry) => ({ ...entry }),
    ),
    verification: options.verification ?? { identity: "APPROVED", logistics: "APPROVED" },
    kycTier: options.kycTier ?? "tier_1",
    member: true,
    payoutBound: options.payoutBound ?? false,
  }
  const profiles = new Map<string, ProviderProfileRow>()
  const availabilityEvents: AvailabilityEventRow[] = []
  const deliveryOrders: DeliveryOrderState[] = [...(options.deliveryOrders ?? [])].map((order) => ({
    ...order,
    items: order.items.map((item) => ({ ...item })),
  }))
  const errandRequests: ErrandPoolState[] = [...(options.errandRequests ?? [])].map((entry) => ({
    ...entry,
  }))
  const audits: unknown[][] = []
  const queries: { text: string; values: readonly unknown[] }[] = []

  const rowForProfile = (row: ProviderProfileRow): ProviderProfileRow => ({ ...row })

  const query = async (text: string, values: readonly unknown[] = []) => {
    queries.push({ text, values })
    const normalized = normalize(text)

    if (normalized.includes("from identity.grants")) {
      return { rows: [], rowCount: 0 }
    }
    if (normalized.includes("from profile.activity_activations")) {
      const rows = access.activities.filter((entry) => entry.state !== "INACTIVE")
      return { rows, rowCount: rows.length }
    }
    if (normalized.includes("from profile.verification_cases")) {
      const rows = Object.entries(access.verification).map(([lane, state]) => ({ lane, state }))
      return { rows, rowCount: rows.length }
    }
    if (normalized.includes("from identity.memberships")) {
      return { rows: [{ present: access.member }], rowCount: 1 }
    }
    if (normalized.includes("from identity.accounts")) {
      return { rows: [{ kyc_tier: access.kycTier }], rowCount: 1 }
    }
    if (normalized.includes("from finance.payout_accounts")) {
      return { rows: [{ bound: access.payoutBound }], rowCount: 1 }
    }
    if (normalized.includes("insert into platform.audit_log")) {
      audits.push([...values])
      return { rows: [], rowCount: 1 }
    }

    if (normalized.includes("from market.delivery_request_pool_page(")) {
      const viewer = String(values[0])
      const afterAt =
        values[1] === null || values[1] === undefined ? null : Date.parse(String(values[1]))
      const afterId = values[2] === null || values[2] === undefined ? null : String(values[2])
      const limit = Number(values[3])
      const rows = deliveryOrders
        .filter(
          (order) =>
            order.status === "READY_FOR_DISPATCH" &&
            order.rider_account_id === null &&
            order.buyer_account_id !== viewer &&
            order.seller_account_id !== viewer &&
            order.delivery_distance_km !== null &&
            order.delivery_weight_kg !== null &&
            order.pickup_area !== null &&
            order.quoted_rider_payout !== null &&
            (afterAt === null ||
              order.created_at.getTime() > afterAt ||
              (order.created_at.getTime() === afterAt && afterId !== null && order.id > afterId)),
        )
        .sort(
          (left, right) =>
            left.created_at.getTime() - right.created_at.getTime() ||
            (left.id < right.id ? -1 : left.id > right.id ? 1 : 0),
        )
        .slice(0, limit)
        .map((order) => {
          const address = order.delivery_address as { city?: string; state?: string }
          return {
            id: order.id,
            pickup_area: order.pickup_area,
            dropoff_area: `${String(address?.city ?? "").trim()}, ${String(address?.state ?? "").trim()}`,
            item_summary: order.items
              .map((item) => `${item.quantity}x ${item.productTitle}`)
              .join(", "),
            weight_kg: order.delivery_weight_kg,
            distance_km: order.delivery_distance_km,
            quoted_delivery_fee: order.delivery_fee,
            quoted_rider_payout: order.quoted_rider_payout,
            currency: order.currency,
            created_at: order.created_at,
          }
        })
      return { rows, rowCount: rows.length }
    }
    if (normalized.includes("from errands.errand_requests where status = 'SUBMITTED'")) {
      const viewer = String(values[0])
      const afterAt =
        values[1] === null || values[1] === undefined ? null : Date.parse(String(values[1]))
      const afterId = values[2] === null || values[2] === undefined ? null : String(values[2])
      const limit = Number(values[3])
      const rows = errandRequests
        .filter(
          (errand) =>
            errand.status === "SUBMITTED" &&
            errand.assigned_provider_account_id === null &&
            errand.requester_account_id !== viewer &&
            errand.distance_km !== null &&
            errand.quoted_fee_amount !== null &&
            errand.quoted_rider_payout !== null &&
            (afterAt === null ||
              errand.created_at.getTime() > afterAt ||
              (errand.created_at.getTime() === afterAt && afterId !== null && errand.id > afterId)),
        )
        .sort(
          (left, right) =>
            left.created_at.getTime() - right.created_at.getTime() ||
            (left.id < right.id ? -1 : left.id > right.id ? 1 : 0),
        )
        .slice(0, limit)
      return { rows, rowCount: rows.length }
    }

    if (normalized.startsWith("select id from logistics.provider_profiles where account_id = $1")) {
      const profile = profiles.get(String(values[0]))
      return { rows: profile ? [{ id: profile.id }] : [], rowCount: profile ? 1 : 0 }
    }
    if (normalized.startsWith("insert into logistics.provider_profiles")) {
      const accountId = String(values[0])
      if (profiles.has(accountId)) {
        throw Object.assign(new Error("provider_profile_account_id_key"), { code: "23505" })
      }
      const now = nextNow()
      const row: ProviderProfileRow = {
        id: nextId(),
        account_id: accountId,
        display_name: String(values[1]).trim(),
        service_area_text: String(values[2]).trim(),
        transport_type: String(values[3]) as ProviderTransportType,
        availability: String(values[4]) as ProviderAvailabilityState,
        active: true,
        availability_changed_at: now,
        created_at: now,
        updated_at: now,
      }
      profiles.set(accountId, row)
      return { rows: [rowForProfile(row)], rowCount: 1 }
    }
    if (normalized.startsWith("insert into logistics.provider_availability_events")) {
      const event: AvailabilityEventRow = {
        id: nextId(),
        provider_profile_id: String(values[0]),
        provider_account_id: String(values[1]),
        availability: String(values[2]) as ProviderAvailabilityState,
        previous_availability:
          values[3] === undefined || values[3] === null
            ? null
            : (String(values[3]) as ProviderAvailabilityState),
        actor_account_id: String(values[1]),
        occurred_at: nextNow(),
      }
      availabilityEvents.push(event)
      return { rows: [], rowCount: 1 }
    }
    if (
      normalized.startsWith("update logistics.provider_profiles set display_name = $2") ||
      normalized.startsWith("update logistics.provider_profiles set availability = $2")
    ) {
      const isFullUpdate = normalized.includes("display_name = $2")
      const profileId = String(values[0])
      const accountId = String(isFullUpdate ? values[5] : values[2])
      const profile = profiles.get(accountId)
      if (!profile || profile.id !== profileId) return { rows: [], rowCount: 0 }
      const previousAvailability = profile.availability
      if (isFullUpdate) {
        profile.display_name = String(values[1]).trim()
        profile.service_area_text = String(values[2]).trim()
        profile.transport_type = String(values[3]) as ProviderTransportType
        profile.availability = String(values[4]) as ProviderAvailabilityState
      } else {
        profile.availability = String(values[1]) as ProviderAvailabilityState
      }
      const now = nextNow()
      if (profile.availability !== previousAvailability) {
        profile.availability_changed_at = now
      }
      profile.updated_at = now
      return { rows: [rowForProfile(profile)], rowCount: 1 }
    }
    if (
      normalized.startsWith("select id, account_id, display_name, service_area_text,") &&
      normalized.includes("from logistics.provider_profiles where account_id = $1")
    ) {
      const profile = profiles.get(String(values[0]))
      return { rows: profile ? [rowForProfile(profile)] : [], rowCount: profile ? 1 : 0 }
    }

    return { rows: [], rowCount: 0 }
  }

  const client = { query }
  const transaction = { client, query } as unknown as TransactionContext
  const database = {
    withTransaction: async <T>(
      _options: unknown,
      work: (value: TransactionContext) => Promise<T>,
    ): Promise<T> => work(transaction),
  } as unknown as DatabaseService

  return {
    provider: new LogisticsProviderService(database),
    pool: new LogisticsRequestPoolService(database),
    database,
    access,
    profiles,
    availabilityEvents,
    deliveryOrders,
    errandRequests,
    audits,
    queries,
    seedDeliveryOrder(overrides: Partial<DeliveryOrderState> = {}): DeliveryOrderState {
      const order: DeliveryOrderState = {
        id: DELIVERY_ORDER_ID,
        buyer_account_id: BUYER_ACCOUNT_ID,
        seller_account_id: SELLER_ACCOUNT_ID,
        rider_account_id: null,
        status: "READY_FOR_DISPATCH",
        pickup_area: "Lagos Storefront",
        delivery_address: deliveryAddress,
        delivery_weight_kg: "1.500",
        delivery_distance_km: "5.000",
        delivery_fee: "700.0000",
        quoted_rider_payout: "560.0000",
        currency: "NGN",
        created_at: new Date("2026-12-23T00:00:00.000Z"),
        items: [{ productTitle: "Indigo Basket", quantity: 1 }],
        ...overrides,
      }
      deliveryOrders.push(order)
      return order
    },
    seedErrand(overrides: Partial<ErrandPoolState> = {}): ErrandPoolState {
      const errand: ErrandPoolState = {
        id: ERRAND_ID,
        requester_account_id: BUYER_ACCOUNT_ID,
        assigned_provider_account_id: null,
        title: "Pick up sealed documents",
        pickup_area: "Lagos, Lagos",
        dropoff_area: "Abuja, FCT",
        weight_kg: "1.500",
        distance_km: "5.000",
        quoted_fee_amount: "700.0000",
        quoted_rider_payout: "560.0000",
        currency: "NGN",
        status: "SUBMITTED",
        created_at: new Date("2026-12-23T00:00:01.000Z"),
        ...overrides,
      }
      errandRequests.push(errand)
      return errand
    },
  }
}

export type LogisticsHarness = ReturnType<typeof createLogisticsHarness>
