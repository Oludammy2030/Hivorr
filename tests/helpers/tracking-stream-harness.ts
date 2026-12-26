import type { AssignmentContextType, DeliveryStatus, TrackingEventType } from "@hivorr/shared"

import type { DatabaseService } from "../../server/src/db/database.service"
import type {
  LogisticsTrackingStreamService,
  TrackingStreamOptions,
} from "../../server/src/modules/logistics"
import { LogisticsTrackingStreamService as StreamService } from "../../server/src/modules/logistics"

export const REQUESTER_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
export const REQUESTER_USER_ID = "44444444-4444-4444-8444-444444444444"
export const PROVIDER_ACCOUNT_ID = "55555555-5555-4555-8555-555555555555"
export const PROVIDER_USER_ID = "66666666-6666-4666-8666-666666666666"
export const SELLER_ACCOUNT_ID = "77777777-7777-4777-8777-777777777777"
export const OUTSIDER_ACCOUNT_ID = "88888888-8888-4888-8888-888888888888"
export const OUTSIDER_USER_ID = "99999999-9999-4999-8999-999999999999"

export const ORDER_CONTEXT_ID = "01900000-0000-7000-8000-00000000d401"
export const ERRAND_CONTEXT_ID = "01900000-0000-7000-8000-00000000d402"
export const DELIVERY_ID = "01900000-0000-7000-8000-00000000e401"
export const SECOND_DELIVERY_ID = "01900000-0000-7000-8000-00000000e402"

export const context = {
  audience: "app" as const,
  environment: "staging" as const,
  ip: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "corr-tracking-stream",
}

export const requesterActor = {
  accountId: REQUESTER_ACCOUNT_ID,
  userId: REQUESTER_USER_ID,
  context,
}

export const riderActor = {
  accountId: PROVIDER_ACCOUNT_ID,
  userId: PROVIDER_USER_ID,
  context,
}

export const sellerActor = {
  accountId: SELLER_ACCOUNT_ID,
  userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  context,
}

export const outsiderActor = {
  accountId: OUTSIDER_ACCOUNT_ID,
  userId: OUTSIDER_USER_ID,
  context,
}

interface OrderState {
  id: string
  ownerAccountId: string
  sellerAccountId: string
  assignedProviderAccountId: string | null
}

interface ErrandState {
  id: string
  ownerAccountId: string
  assignedProviderAccountId: string | null
}

interface DeliveryState {
  id: string
  context_type: AssignmentContextType
  context_id: string
  requester_account_id: string
  provider_account_id: string
}

export interface EventState {
  id: string
  delivery_id: string
  context_type: AssignmentContextType
  context_id: string
  sequence: number
  event_type: TrackingEventType
  delivery_status: DeliveryStatus
  stop_sequence: number | null
  occurred_at: Date
}

function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim()
}

function tupleCompare(left: EventState, right: EventState): number {
  return (
    left.occurred_at.getTime() - right.occurred_at.getTime() ||
    left.delivery_id.localeCompare(right.delivery_id) ||
    left.sequence - right.sequence
  )
}

function eventRow(event: EventState): Record<string, unknown> {
  return {
    id: event.id,
    delivery_id: event.delivery_id,
    context_type: event.context_type,
    context_id: event.context_id,
    sequence: event.sequence,
    event_type: event.event_type,
    delivery_status: event.delivery_status,
    stop_sequence: event.stop_sequence,
    occurred_at: event.occurred_at,
    // Extra row fields are deliberately present to prove the service maps only
    // the strict allowlisted tracking-event fields and never spreads a row.
    delivery_address: "1 Private Way, Lagos",
    stop_label: "Private Shop Label",
  }
}

export interface TrackingStreamHarnessOptions {
  readonly options?: Partial<TrackingStreamOptions>
}

export function createTrackingStreamHarness(options: TrackingStreamHarnessOptions = {}) {
  const state = {
    orders: new Map<string, OrderState>(),
    errands: new Map<string, ErrandState>(),
    deliveries: new Map<string, DeliveryState>(),
    events: [] as EventState[],
  }
  const audits: unknown[][] = []
  let sequence = 500
  let occurredTick = 0
  const base = Date.parse("2026-12-23T00:00:00.000Z")

  function seedOrder(input: Partial<OrderState> & { readonly id?: string } = {}): string {
    const id = input.id ?? ORDER_CONTEXT_ID
    state.orders.set(id, {
      id,
      ownerAccountId: input.ownerAccountId ?? REQUESTER_ACCOUNT_ID,
      sellerAccountId: input.sellerAccountId ?? SELLER_ACCOUNT_ID,
      assignedProviderAccountId:
        input.assignedProviderAccountId === undefined
          ? PROVIDER_ACCOUNT_ID
          : input.assignedProviderAccountId,
    })
    return id
  }

  function seedErrand(input: Partial<ErrandState> & { readonly id?: string } = {}): string {
    const id = input.id ?? ERRAND_CONTEXT_ID
    state.errands.set(id, {
      id,
      ownerAccountId: input.ownerAccountId ?? REQUESTER_ACCOUNT_ID,
      assignedProviderAccountId:
        input.assignedProviderAccountId === undefined
          ? PROVIDER_ACCOUNT_ID
          : input.assignedProviderAccountId,
    })
    return id
  }

  function seedDelivery(input: Partial<DeliveryState> & { readonly id?: string } = {}): string {
    const id = input.id ?? DELIVERY_ID
    state.deliveries.set(id, {
      id,
      context_type: input.context_type ?? "order",
      context_id: input.context_id ?? ORDER_CONTEXT_ID,
      requester_account_id: input.requester_account_id ?? REQUESTER_ACCOUNT_ID,
      provider_account_id: input.provider_account_id ?? PROVIDER_ACCOUNT_ID,
    })
    return id
  }

  function addEvent(input: {
    readonly id?: string
    readonly deliveryId?: string
    readonly contextType?: AssignmentContextType
    readonly contextId?: string
    readonly sequence: number
    readonly eventType?: TrackingEventType
    readonly deliveryStatus?: DeliveryStatus
    readonly stopSequence?: number | null
    readonly occurredAt?: Date
  }): EventState {
    const deliveryId = input.deliveryId ?? DELIVERY_ID
    const delivery = state.deliveries.get(deliveryId)
    sequence += 1
    occurredTick += 1
    const event: EventState = {
      id: input.id ?? `01900000-0000-7000-8000-${String(sequence).padStart(12, "0")}`,
      delivery_id: deliveryId,
      context_type: input.contextType ?? delivery?.context_type ?? "order",
      context_id: input.contextId ?? delivery?.context_id ?? ORDER_CONTEXT_ID,
      sequence: input.sequence,
      event_type: input.eventType ?? "DELIVERY_PROGRESS",
      delivery_status: input.deliveryStatus ?? "IN_TRANSIT",
      stop_sequence: input.stopSequence ?? null,
      occurred_at: input.occurredAt ?? new Date(base + occurredTick * 1_000),
    }
    state.events.push(event)
    return event
  }

  const findScopedEvent = (
    eventId: string,
    scope:
      | { readonly kind: "context"; readonly contextType: string; readonly contextId: string }
      | { readonly kind: "delivery"; readonly deliveryId: string | null },
  ): EventState | undefined => {
    if (scope.kind === "delivery") {
      return state.events.find(
        (event) => event.id === eventId && event.delivery_id === scope.deliveryId,
      )
    }
    return state.events.find(
      (event) =>
        event.id === eventId &&
        event.context_type === scope.contextType &&
        event.context_id === scope.contextId,
    )
  }

  const query = async (text: string, values: readonly unknown[] = []) => {
    const q = normalize(text)

    if (q.includes("insert into platform.audit_log")) {
      audits.push([...values])
      return { rows: [], rowCount: 1 }
    }
    if (q.includes("from market.order_dispatch_context")) {
      const order = state.orders.get(String(values[0]))
      if (!order) return { rows: [], rowCount: 0 }
      return {
        rows: [
          {
            id: order.id,
            buyer_account_id: order.ownerAccountId,
            seller_account_id: order.sellerAccountId,
            status: "DISPATCHED",
            rider_account_id: order.assignedProviderAccountId,
            pickup_area: "Lagos Storefront",
            dropoff_area: "Lagos, Lagos",
            location_area: "Lagos, Lagos",
          },
        ],
        rowCount: 1,
      }
    }
    if (q.includes("from errands.errand_dispatch_context")) {
      const errand = state.errands.get(String(values[0]))
      if (!errand) return { rows: [], rowCount: 0 }
      return {
        rows: [
          {
            id: errand.id,
            requester_account_id: errand.ownerAccountId,
            status: "ASSIGNED",
            assigned_provider_account_id: errand.assignedProviderAccountId,
            pickup_area: "Lagos, Lagos",
            dropoff_area: "Abuja, FCT",
            location_area: "Lagos, Lagos",
          },
        ],
        rowCount: 1,
      }
    }
    if (q.startsWith("select id, context_type, context_id from logistics.deliveries")) {
      const deliveryId = String(values[0])
      const accountId = String(values[1])
      const delivery = state.deliveries.get(deliveryId)
      if (
        !delivery ||
        (delivery.requester_account_id !== accountId && delivery.provider_account_id !== accountId)
      ) {
        return { rows: [], rowCount: 0 }
      }
      return {
        rows: [
          {
            id: delivery.id,
            context_type: delivery.context_type,
            context_id: delivery.context_id,
          },
        ],
        rowCount: 1,
      }
    }
    if (
      q.includes(
        "select 1 as present from logistics.delivery_events where id = $1 and context_type = $2 and context_id = $3",
      )
    ) {
      const event = findScopedEvent(String(values[0]), {
        kind: "context",
        contextType: String(values[1]),
        contextId: String(values[2]),
      })
      return event ? { rows: [{ present: 1 }], rowCount: 1 } : { rows: [], rowCount: 0 }
    }
    if (
      q.includes(
        "select 1 as present from logistics.delivery_events where id = $1 and delivery_id = $2",
      )
    ) {
      const event = findScopedEvent(String(values[0]), {
        kind: "delivery",
        deliveryId: String(values[1]),
      })
      return event ? { rows: [{ present: 1 }], rowCount: 1 } : { rows: [], rowCount: 0 }
    }
    if (
      q.includes("from logistics.delivery_events e where e.context_type = $1 and e.context_id = $2")
    ) {
      const contextType = String(values[0])
      const contextId = String(values[1])
      const cursorId = values[2] === null || values[2] === undefined ? null : String(values[2])
      const limit = Number(values[3])
      const scoped = state.events.filter(
        (event) => event.context_type === contextType && event.context_id === contextId,
      )
      let after = scoped
      if (cursorId !== null) {
        const cursor = findScopedEvent(cursorId, {
          kind: "context",
          contextType,
          contextId,
        })
        if (!cursor) return { rows: [], rowCount: 0 }
        after = scoped.filter((event) => tupleCompare(event, cursor) > 0)
      }
      const rows = [...after].sort(tupleCompare).slice(0, limit).map(eventRow)
      return { rows, rowCount: rows.length }
    }
    if (q.includes("from logistics.delivery_events e where e.delivery_id = $1")) {
      const deliveryId = String(values[0])
      const cursorId = values[1] === null || values[1] === undefined ? null : String(values[1])
      const limit = Number(values[2])
      const scoped = state.events.filter((event) => event.delivery_id === deliveryId)
      let after = scoped
      if (cursorId !== null) {
        const cursor = findScopedEvent(cursorId, { kind: "delivery", deliveryId })
        if (!cursor) return { rows: [], rowCount: 0 }
        after = scoped.filter((event) => tupleCompare(event, cursor) > 0)
      }
      const rows = [...after].sort(tupleCompare).slice(0, limit).map(eventRow)
      return { rows, rowCount: rows.length }
    }

    throw new Error(`unexpected tracking stream fake query: ${q.slice(0, 240)}`)
  }

  const client = { query } as unknown as Parameters<
    ConstructorParameters<typeof StreamService>[0]["withTransaction"]
  >[0]
  const transaction = {
    client,
    query,
    setIdentity: async () => undefined,
  }
  const database = {
    withTransaction: async <T>(
      _options: unknown,
      work: (value: typeof transaction) => Promise<T>,
    ): Promise<T> => work(transaction),
  } as unknown as DatabaseService

  const service: LogisticsTrackingStreamService = new StreamService(database, options.options ?? {})

  return {
    service,
    state,
    audits,
    seedOrder,
    seedErrand,
    seedDelivery,
    addEvent,
    appendEvent(input: Parameters<typeof addEvent>[0]) {
      const event = addEvent(input)
      service.notify(event.context_type, event.context_id)
      return event
    },
  }
}
