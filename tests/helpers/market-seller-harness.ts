import type { OrderStatus, PostalAddress } from "@hivorr/shared"

import type { DatabaseService } from "../../server/src/db/database.service"
import type { TransactionContext } from "../../server/src/db/transaction"
import { MarketInvoicesService, MarketSellerOrdersService } from "../../server/src/modules/market"

export const SELLER_ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
export const SELLER_USER_ID = "22222222-2222-4222-8222-222222222222"
export const BUYER_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
export const BUYER_USER_ID = "44444444-4444-4444-8444-444444444444"
export const OTHER_SELLER_ACCOUNT_ID = "55555555-5555-4555-8555-555555555555"
export const OTHER_SELLER_USER_ID = "66666666-6666-4666-8666-666666666666"
export const STORE_ID = "01900000-0000-7000-8000-000000000101"
export const OTHER_STORE_ID = "01900000-0000-7000-8000-000000000102"
export const PRODUCT_ID = "01900000-0000-7000-8000-000000000201"
export const PRODUCT_ID_2 = "01900000-0000-7000-8000-000000000202"
export const ORDER_ID = "01900000-0000-7000-8000-000000000701"
export const ORDER_ID_2 = "01900000-0000-7000-8000-000000000702"
export const NOW = "2026-12-23T00:00:00.000Z"
export const LATER = "2026-12-23T01:00:00.000Z"

export const context = {
  audience: "app" as const,
  environment: "staging" as const,
  ip: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "corr-seller",
}

export const sellerActor = {
  accountId: SELLER_ACCOUNT_ID,
  userId: SELLER_USER_ID,
  context,
}
export const buyerActor = {
  accountId: BUYER_ACCOUNT_ID,
  userId: BUYER_USER_ID,
  context,
}
export const otherSellerActor = {
  accountId: OTHER_SELLER_ACCOUNT_ID,
  userId: OTHER_SELLER_USER_ID,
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

interface ProductState {
  id: string
  store_id: string
  seller_account_id: string
  title: string
  sku: string | null
  price_amount: string
  currency: string
  weight_kg: string
  status: string
}

interface StoreState {
  id: string
  owner_account_id: string
  name: string
  status: string
}

interface InventoryState {
  product_id: string
  store_id: string
  available_quantity: number
  reserved_quantity: number
  updated_at: Date
}

interface MovementState {
  id: string
  product_id: string
  store_id: string
  order_id: string | null
  movement_type: "RESERVATION" | "COMMIT" | "RELEASE"
  quantity: number
  available_delta: number
  reserved_delta: number
  actor_account_id: string | null
  created_at: Date
}

interface OrderState {
  id: string
  buyer_account_id: string
  seller_account_id: string
  store_id: string
  rider_account_id: string | null
  status: OrderStatus
  item_subtotal: string
  delivery_fee: string
  buyer_payment: string
  currency: "NGN"
  invoice_reference: string | null
  delivery_address: PostalAddress
  placed_at: Date
  paid_at: Date | null
  accepted_at: Date | null
  dispatched_at: Date | null
  delivered_at: Date | null
  completed_at: Date | null
  cancelled_at: Date | null
  created_at: Date
  updated_at: Date
}

interface OrderItemState {
  id: string
  order_id: string
  product_id: string
  store_id: string
  product_title: string
  sku: string | null
  unit_price_amount: string
  quantity: number
  line_subtotal: string
  currency: "NGN"
  created_at: Date
}

interface OrderEventState {
  id: string
  order_id: string
  status: OrderStatus
  summary: string
  actor_account_id: string | null
  occurred_at: Date
}

interface FulfilmentState {
  id: string
  order_id: string
  store_id: string
  status: string
  accepted_at: Date | null
  ready_for_dispatch_at: Date | null
  dispatched_at: Date | null
  delivered_at: Date | null
  cancelled_at: Date | null
  created_at: Date
  updated_at: Date
}

interface InvoiceState {
  id: string
  order_id: string
  store_id: string
  seller_account_id: string
  reference: string
  currency: "NGN"
  item_subtotal: string
  delivery_fee: string
  buyer_payment: string
  issued_at: Date
}

interface AccessProfile {
  activities: { activity_id: string; state: string }[]
  verification: Partial<Record<string, string>>
  kycTier: string
}

export interface SeedOrderOptions {
  readonly id?: string
  readonly buyerAccountId?: string
  readonly sellerAccountId?: string
  readonly storeId?: string
  readonly status?: OrderStatus
  readonly items?: readonly { readonly productId: string; readonly quantity: number }[]
  readonly deliveryFee?: string
  readonly placedAt?: Date
}

export interface SellerHarnessOptions {
  readonly seedDefaultOrder?: boolean
  readonly availableQuantity?: number
  readonly sellerVerification?: string
}

function addMoney(left: string, right: string): string {
  const toMinor = (value: string): bigint => {
    const [whole = "0", fraction = ""] = value.split(".")
    return BigInt(whole) * 10_000n + BigInt(fraction.padEnd(4, "0").slice(0, 4))
  }
  const total = toMinor(left) + toMinor(right)
  return `${total / 10_000n}.${(total % 10_000n).toString().padStart(4, "0")}`
}

function money(value: string): string {
  const [whole = "0", fraction = ""] = value.split(".")
  return `${whole}.${fraction.padEnd(4, "0").slice(0, 4)}`
}

export function createSellerHarness(options: SellerHarnessOptions = {}) {
  let tick = 0
  const base = new Date(NOW)
  const nextNow = (): Date => {
    tick += 1
    return new Date(base.getTime() + tick * 1_000)
  }
  let sequence = 700
  const nextId = (): string => {
    sequence += 1
    return `01900000-0000-7000-8000-${String(sequence).padStart(12, "0")}`
  }

  let currentAccountId: string | null = null
  const access = new Map<string, AccessProfile>([
    [
      SELLER_ACCOUNT_ID,
      {
        activities: [
          { activity_id: "market.sell", state: "ACTIVE" },
          { activity_id: "market.buy", state: "ACTIVE" },
        ],
        verification: { seller: options.sellerVerification ?? "APPROVED" },
        kycTier: "tier_1",
      },
    ],
    [
      BUYER_ACCOUNT_ID,
      {
        activities: [{ activity_id: "market.buy", state: "ACTIVE" }],
        verification: {},
        kycTier: "tier_1",
      },
    ],
    [
      OTHER_SELLER_ACCOUNT_ID,
      {
        activities: [{ activity_id: "market.sell", state: "ACTIVE" }],
        verification: { seller: "APPROVED" },
        kycTier: "tier_1",
      },
    ],
  ])

  const products = new Map<string, ProductState>([
    [
      PRODUCT_ID,
      {
        id: PRODUCT_ID,
        store_id: STORE_ID,
        seller_account_id: SELLER_ACCOUNT_ID,
        title: "Indigo Basket",
        sku: "ZURI-001",
        price_amount: "25000.0000",
        currency: "NGN",
        weight_kg: "1.500",
        status: "PUBLISHED",
      },
    ],
    [
      PRODUCT_ID_2,
      {
        id: PRODUCT_ID_2,
        store_id: STORE_ID,
        seller_account_id: SELLER_ACCOUNT_ID,
        title: "Ankara Set",
        sku: "ZURI-002",
        price_amount: "12500.5000",
        currency: "NGN",
        weight_kg: "0.500",
        status: "PUBLISHED",
      },
    ],
  ])
  const stores = new Map<string, StoreState>([
    [
      STORE_ID,
      {
        id: STORE_ID,
        owner_account_id: SELLER_ACCOUNT_ID,
        name: "Order Store",
        status: "ACTIVE",
      },
    ],
    [
      OTHER_STORE_ID,
      {
        id: OTHER_STORE_ID,
        owner_account_id: OTHER_SELLER_ACCOUNT_ID,
        name: "Other Store",
        status: "ACTIVE",
      },
    ],
  ])
  const inventory = new Map<string, InventoryState>()
  for (const product of products.values()) {
    inventory.set(product.id, {
      product_id: product.id,
      store_id: product.store_id,
      available_quantity: options.availableQuantity ?? 10,
      reserved_quantity: 0,
      updated_at: base,
    })
  }

  const orders = new Map<string, OrderState>()
  const orderItems = new Map<string, OrderItemState>()
  const orderEvents = new Map<string, OrderEventState>()
  const fulfilments = new Map<string, FulfilmentState>()
  const invoices = new Map<string, InvoiceState>()
  const movements: MovementState[] = []
  const auditLog: unknown[][] = []
  const outboxLog: {
    eventType: string
    aggregateType: string
    aggregateId: string
    payload: unknown
  }[] = []
  const queries: { text: string; values: readonly unknown[] }[] = []

  const orderColumns = (order: OrderState, includeAddress = false) => ({
    id: order.id,
    buyer_account_id: order.buyer_account_id,
    seller_account_id: order.seller_account_id,
    store_id: order.store_id,
    rider_account_id: order.rider_account_id,
    status: order.status,
    item_subtotal: order.item_subtotal,
    delivery_fee: order.delivery_fee,
    buyer_payment: order.buyer_payment,
    currency: order.currency,
    invoice_reference: order.invoice_reference,
    placed_at: order.placed_at,
    paid_at: order.paid_at,
    accepted_at: order.accepted_at,
    dispatched_at: order.dispatched_at,
    delivered_at: order.delivered_at,
    completed_at: order.completed_at,
    cancelled_at: order.cancelled_at,
    created_at: order.created_at,
    updated_at: order.updated_at,
    ...(includeAddress ? { delivery_address: order.delivery_address } : {}),
  })

  const seededItemIds = new Map<string, string[]>()
  const seedOrder = (seed: SeedOrderOptions = {}): string => {
    const id = seed.id ?? nextId()
    const storeId = seed.storeId ?? STORE_ID
    const store = stores.get(storeId)
    const sellerAccountId = seed.sellerAccountId ?? store?.owner_account_id ?? SELLER_ACCOUNT_ID
    const placedAt = seed.placedAt ?? nextNow()
    const items = seed.items ?? [{ productId: PRODUCT_ID, quantity: 2 }]
    let itemSubtotal = "0.0000"
    const createdIds: string[] = []
    for (const item of items) {
      const product = products.get(item.productId)
      if (!product) throw new Error("harness product missing")
      const unit = money(product.price_amount)
      const line = money(String(Number(unit) * item.quantity))
      itemSubtotal = addMoney(itemSubtotal, line)
      const itemId = nextId()
      createdIds.push(itemId)
      orderItems.set(itemId, {
        id: itemId,
        order_id: id,
        product_id: product.id,
        store_id: product.store_id,
        product_title: product.title,
        sku: product.sku,
        unit_price_amount: unit,
        quantity: item.quantity,
        line_subtotal: line,
        currency: "NGN",
        created_at: placedAt,
      })
    }
    const deliveryFee = money(seed.deliveryFee ?? "700.0000")
    const status = seed.status ?? "PAID"
    const order: OrderState = {
      id,
      buyer_account_id: seed.buyerAccountId ?? BUYER_ACCOUNT_ID,
      seller_account_id: sellerAccountId,
      store_id: storeId,
      rider_account_id: null,
      status,
      item_subtotal: itemSubtotal,
      delivery_fee: deliveryFee,
      buyer_payment: addMoney(itemSubtotal, deliveryFee),
      currency: "NGN",
      invoice_reference: null,
      delivery_address: deliveryAddress,
      placed_at: placedAt,
      paid_at: status === "PENDING_PAYMENT" ? null : placedAt,
      accepted_at: null,
      dispatched_at: null,
      delivered_at: null,
      completed_at: null,
      cancelled_at: null,
      created_at: placedAt,
      updated_at: placedAt,
    }
    orders.set(id, order)
    seededItemIds.set(id, createdIds)
    return id
  }

  if (options.seedDefaultOrder !== false) {
    seedOrder({ id: ORDER_ID })
  }

  const client = {
    async query(text: string, values: readonly unknown[] = []) {
      const normalized = text.replace(/\s+/g, " ").trim()
      if (normalized.includes("insert into platform.audit_log")) {
        auditLog.push([...values])
        return { rows: [], rowCount: 1 }
      }
      if (normalized.includes("insert into platform.outbox")) {
        outboxLog.push({
          eventType: String(values[0]),
          aggregateType: String(values[1]),
          aggregateId: String(values[2]),
          payload: typeof values[3] === "string" ? JSON.parse(values[3]) : values[3],
        })
        return { rows: [{ id: nextId() }], rowCount: 1 }
      }
      if (normalized.includes("from identity.grants")) return { rows: [], rowCount: 0 }
      if (normalized.includes("from profile.activity_activations")) {
        const accountId = String(values[0] ?? currentAccountId ?? "")
        const profile = access.get(accountId)
        const rows = (profile?.activities ?? [])
          .filter((entry) => entry.state !== "INACTIVE")
          .map((entry) => ({ activity_id: entry.activity_id, state: entry.state }))
        return { rows, rowCount: rows.length }
      }
      if (normalized.includes("from profile.verification_cases")) {
        const accountId = String(values[0] ?? currentAccountId ?? "")
        const profile = access.get(accountId)
        const rows = Object.entries(profile?.verification ?? {})
          .filter(([, state]) => state !== undefined)
          .map(([lane, state]) => ({ lane, state }))
        return { rows, rowCount: rows.length }
      }
      if (normalized.includes("from identity.memberships")) {
        return { rows: [{ present: true }], rowCount: 1 }
      }
      if (normalized.includes("from identity.accounts")) {
        const accountId = String(values[0] ?? currentAccountId ?? "")
        const profile = access.get(accountId)
        return { rows: [{ kyc_tier: profile?.kycTier ?? "tier_1" }], rowCount: 1 }
      }
      return { rows: [], rowCount: 0 }
    },
  }

  const findLatestFulfilment = (orderId: string, activeOnly = false): FulfilmentState | undefined =>
    [...fulfilments.values()]
      .filter(
        (row) =>
          row.order_id === orderId &&
          (!activeOnly ||
            ["PENDING", "ACCEPTED", "READY_FOR_DISPATCH", "DISPATCHED"].includes(row.status)),
      )
      .sort(
        (left, right) =>
          right.created_at.getTime() - left.created_at.getTime() || right.id.localeCompare(left.id),
      )[0]

  const movementSums = (orderId: string, productId: string) => {
    const rows = movements.filter(
      (movement) => movement.order_id === orderId && movement.product_id === productId,
    )
    return {
      availableOut: -rows.reduce((sum, row) => sum + row.available_delta, 0),
      reservedHeld: rows.reduce((sum, row) => sum + row.reserved_delta, 0),
    }
  }

  const insertMovement = (input: {
    productId: string
    orderId: string
    movementType: MovementState["movement_type"]
    quantity: number
    availableDelta: number
    reservedDelta: number
    actorAccountId: string | null
  }): MovementState => {
    const product = products.get(input.productId)
    const order = orders.get(input.orderId)
    if (!product || !order || order.store_id !== product.store_id) {
      throw Object.assign(new Error("order_store_mismatch"), { code: "23514" })
    }
    const valid =
      (input.movementType === "RESERVATION" &&
        input.availableDelta === -input.quantity &&
        input.reservedDelta === input.quantity) ||
      (input.movementType === "COMMIT" &&
        input.availableDelta === 0 &&
        input.reservedDelta === -input.quantity) ||
      (input.movementType === "RELEASE" &&
        input.availableDelta === input.quantity &&
        (input.reservedDelta === 0 || input.reservedDelta === -input.quantity))
    if (!valid) throw Object.assign(new Error("inventory_movement_invalid"), { code: "23514" })
    const movement: MovementState = {
      id: nextId(),
      product_id: input.productId,
      store_id: product.store_id,
      order_id: input.orderId,
      movement_type: input.movementType,
      quantity: input.quantity,
      available_delta: input.availableDelta,
      reserved_delta: input.reservedDelta,
      actor_account_id: input.actorAccountId,
      created_at: nextNow(),
    }
    movements.push(movement)
    return movement
  }

  const transaction = {
    client,
    async query(text: string, values: readonly unknown[] = []) {
      queries.push({ text, values })
      const normalized = text.replace(/\s+/g, " ").trim()

      if (
        normalized.includes(
          "select id, buyer_account_id, seller_account_id, store_id from market.orders where id = $1",
        )
      ) {
        const order = orders.get(String(values[0]))
        return {
          rows: order
            ? [
                {
                  id: order.id,
                  buyer_account_id: order.buyer_account_id,
                  seller_account_id: order.seller_account_id,
                  store_id: order.store_id,
                },
              ]
            : [],
          rowCount: order ? 1 : 0,
        }
      }

      if (
        normalized.startsWith(
          "select id from market.orders where id = $1 and seller_account_id = $2",
        )
      ) {
        const order = orders.get(String(values[0]))
        const found = order && order.seller_account_id === values[1]
        return { rows: found ? [{ id: order.id }] : [], rowCount: found ? 1 : 0 }
      }

      if (
        normalized.includes("from market.orders") &&
        normalized.includes("where id = $1 and seller_account_id = $2")
      ) {
        const order = orders.get(String(values[0]))
        const found = order && order.seller_account_id === values[1]
        if (!found) return { rows: [], rowCount: 0 }
        const includeAddress = normalized.includes("delivery_address")
        return { rows: [orderColumns(order, includeAddress)], rowCount: 1 }
      }

      if (
        normalized.startsWith("select") &&
        normalized.includes("from market.orders") &&
        normalized.includes("where seller_account_id = $1")
      ) {
        const accountId = String(values[0])
        const status = (values[1] as string | null) ?? null
        const cursorKey = (values[2] as string | null) ?? null
        const cursorId = (values[3] as string | null) ?? null
        const limit = Number(values[4])
        let rows = [...orders.values()].filter(
          (order) =>
            order.seller_account_id === accountId && (status === null || order.status === status),
        )
        rows.sort(
          (left, right) =>
            right.placed_at.getTime() - left.placed_at.getTime() || right.id.localeCompare(left.id),
        )
        if (cursorKey && cursorId) {
          rows = rows.filter((order) => {
            const key = `${order.placed_at.toISOString().slice(0, 19)}.${String(order.placed_at.getUTCMilliseconds()).padStart(3, "0")}000Z`
            return key < cursorKey || (key === cursorKey && order.id < cursorId)
          })
        }
        rows = rows.slice(0, limit)
        return {
          rows: rows.map((order) => ({
            ...orderColumns(order),
            placed_at_key: `${order.placed_at.toISOString().slice(0, 19)}.${String(order.placed_at.getUTCMilliseconds()).padStart(3, "0")}000Z`,
          })),
          rowCount: rows.length,
        }
      }

      if (
        normalized.startsWith(
          "select status from market.stores where id = $1 and owner_account_id = $2",
        )
      ) {
        const store = stores.get(String(values[0]))
        const found = store && store.owner_account_id === values[1]
        return { rows: found ? [{ status: store.status }] : [], rowCount: found ? 1 : 0 }
      }

      if (
        normalized.startsWith("select") &&
        normalized.includes("from market.order_items") &&
        normalized.includes("where order_id = $1")
      ) {
        const rows = [...orderItems.values()]
          .filter((item) => item.order_id === values[0])
          .sort(
            (left, right) =>
              left.created_at.getTime() - right.created_at.getTime() ||
              left.id.localeCompare(right.id),
          )
          .map((item) => ({ ...item }))
        return { rows, rowCount: rows.length }
      }

      if (
        normalized.startsWith("select") &&
        normalized.includes("from market.fulfilments") &&
        normalized.includes("where order_id = $1")
      ) {
        const activeOnly = normalized.includes("status in (")
        const row = findLatestFulfilment(String(values[0]), activeOnly)
        return { rows: row ? [{ ...row }] : [], rowCount: row ? 1 : 0 }
      }

      if (normalized.startsWith("insert into market.fulfilments (order_id)")) {
        const order = orders.get(String(values[0]))
        if (!order) throw Object.assign(new Error("order_not_found"), { code: "23503" })
        const now = nextNow()
        const row: FulfilmentState = {
          id: nextId(),
          order_id: order.id,
          store_id: order.store_id,
          status: "PENDING",
          accepted_at: null,
          ready_for_dispatch_at: null,
          dispatched_at: null,
          delivered_at: null,
          cancelled_at: null,
          created_at: now,
          updated_at: now,
        }
        fulfilments.set(row.id, row)
        return { rows: [{ ...row }], rowCount: 1 }
      }

      if (
        normalized.startsWith("update market.fulfilments set status = 'ACCEPTED'") ||
        normalized.startsWith("update market.fulfilments set status = 'READY_FOR_DISPATCH'") ||
        normalized.startsWith("update market.fulfilments set status = 'CANCELLED'") ||
        normalized.startsWith("update market.fulfilments set status = 'DISPATCHED'")
      ) {
        const status = normalized.includes("set status = 'ACCEPTED'")
          ? "ACCEPTED"
          : normalized.includes("set status = 'READY_FOR_DISPATCH'")
            ? "READY_FOR_DISPATCH"
            : normalized.includes("set status = 'CANCELLED'")
              ? "CANCELLED"
              : "DISPATCHED"
        if (normalized.includes("where order_id = $1")) {
          const row = findLatestFulfilment(String(values[0]), true)
          if (!row || row.status !== "READY_FOR_DISPATCH") {
            return { rows: [], rowCount: 0 }
          }
          row.status = status
          if (status === "DISPATCHED") row.dispatched_at = nextNow()
          row.updated_at = nextNow()
          return { rows: [{ ...row }], rowCount: 1 }
        }
        const row = fulfilments.get(String(values[0]))
        if (!row) return { rows: [], rowCount: 0 }
        if (status === "ACCEPTED" && row.status !== "PENDING") {
          return { rows: [], rowCount: 0 }
        }
        if (status === "READY_FOR_DISPATCH" && row.status !== "ACCEPTED") {
          return { rows: [], rowCount: 0 }
        }
        if (
          status === "CANCELLED" &&
          !["PENDING", "ACCEPTED", "READY_FOR_DISPATCH"].includes(row.status)
        ) {
          return { rows: [], rowCount: 0 }
        }
        row.status = status
        const now = nextNow()
        if (status === "ACCEPTED") row.accepted_at = now
        if (status === "READY_FOR_DISPATCH") row.ready_for_dispatch_at = now
        if (status === "CANCELLED") row.cancelled_at = now
        row.updated_at = now
        return { rows: [{ ...row }], rowCount: 1 }
      }

      if (
        normalized.startsWith(
          "update market.inventory set available_quantity = available_quantity - $3, reserved_quantity = reserved_quantity + $3",
        )
      ) {
        const row = inventory.get(String(values[0]))
        if (!row || row.store_id !== values[1] || row.available_quantity < Number(values[2])) {
          return { rows: [], rowCount: 0 }
        }
        const quantity = Number(values[2])
        row.available_quantity -= quantity
        row.reserved_quantity += quantity
        row.updated_at = nextNow()
        return {
          rows: [
            {
              product_id: row.product_id,
              available_quantity: row.available_quantity,
              reserved_quantity: row.reserved_quantity,
            },
          ],
          rowCount: 1,
        }
      }

      if (
        normalized.startsWith(
          "update market.inventory set reserved_quantity = reserved_quantity - $3",
        )
      ) {
        const row = inventory.get(String(values[0]))
        if (!row || row.store_id !== values[1] || row.reserved_quantity < Number(values[2])) {
          return { rows: [], rowCount: 0 }
        }
        row.reserved_quantity -= Number(values[2])
        row.updated_at = nextNow()
        return {
          rows: [
            {
              product_id: row.product_id,
              available_quantity: row.available_quantity,
              reserved_quantity: row.reserved_quantity,
            },
          ],
          rowCount: 1,
        }
      }

      if (normalized.startsWith("insert into market.inventory_movements")) {
        insertMovement({
          productId: String(values[0]),
          orderId: String(values[1]),
          movementType: values[2] as MovementState["movement_type"],
          quantity: Number(values[3]),
          availableDelta: Number(values[4]),
          reservedDelta: Number(values[5]),
          actorAccountId: values[6] === null ? null : String(values[6]),
        })
        return { rows: [], rowCount: 1 }
      }

      if (normalized.startsWith("select coalesce(sum(reserved_delta), 0)::int as reserved_held")) {
        const sums = movementSums(String(values[0]), String(values[1]))
        return {
          rows: [{ reserved_held: sums.reservedHeld, available_out: sums.availableOut }],
          rowCount: 1,
        }
      }

      if (normalized.includes("from market.release_order_inventory($1::uuid)")) {
        const orderId = String(values[0])
        const order = orders.get(orderId)
        if (
          !order ||
          !currentAccountId ||
          (order.buyer_account_id !== currentAccountId &&
            order.seller_account_id !== currentAccountId)
        ) {
          throw Object.assign(new Error("order_not_found"), { code: "P0002" })
        }
        if (order.status !== "CANCELLED") {
          throw Object.assign(new Error("order_release_invalid_state"), { code: "23514" })
        }
        let released = 0
        const items = [...orderItems.values()]
          .filter((item) => item.order_id === orderId)
          .sort((left, right) => left.product_id.localeCompare(right.product_id))
        for (const item of items) {
          const sums = movementSums(orderId, item.product_id)
          const out = Math.max(sums.availableOut, 0)
          if (out <= 0) continue
          const held = Math.min(Math.max(sums.reservedHeld, 0), out)
          if (held !== 0 && held !== out) {
            throw Object.assign(new Error("inventory_release_invalid"), { code: "23514" })
          }
          const inv = inventory.get(item.product_id)
          if (!inv || inv.reserved_quantity < held) {
            throw Object.assign(new Error("inventory_release_conflict"), { code: "23514" })
          }
          inv.available_quantity += out
          inv.reserved_quantity -= held
          inv.updated_at = nextNow()
          insertMovement({
            productId: item.product_id,
            orderId,
            movementType: "RELEASE",
            quantity: out,
            availableDelta: out,
            reservedDelta: held === 0 ? 0 : -held,
            actorAccountId: currentAccountId,
          })
          released += out
        }
        return {
          rows: [{ order_id: orderId, released_units: released }],
          rowCount: 1,
        }
      }

      if (
        normalized.startsWith("update market.orders set status = 'ACCEPTED'") ||
        normalized.startsWith("update market.orders set status = 'READY_FOR_DISPATCH'") ||
        normalized.startsWith("update market.orders set status = 'CANCELLED'")
      ) {
        const status = normalized.includes("set status = 'ACCEPTED'")
          ? "ACCEPTED"
          : normalized.includes("set status = 'READY_FOR_DISPATCH'")
            ? "READY_FOR_DISPATCH"
            : "CANCELLED"
        const order = orders.get(String(values[0]))
        const expected = status === "CANCELLED" ? String(values[2]) : "PAID"
        const sellerId = values[1]
        const fromStatus =
          status === "ACCEPTED" ? "PAID" : status === "READY_FOR_DISPATCH" ? "ACCEPTED" : expected
        if (!order || order.seller_account_id !== sellerId || order.status !== fromStatus) {
          return { rows: [], rowCount: 0 }
        }
        const now = nextNow()
        order.status = status
        if (status === "ACCEPTED") order.accepted_at = now
        if (status === "CANCELLED") order.cancelled_at = now
        order.updated_at = now
        const includeAddress = normalized.includes("delivery_address")
        return { rows: [orderColumns(order, includeAddress)], rowCount: 1 }
      }

      if (
        normalized.startsWith(
          "update market.orders set invoice_reference = $3 where id = $1 and seller_account_id = $2 and invoice_reference is null",
        )
      ) {
        const order = orders.get(String(values[0]))
        if (!order || order.seller_account_id !== values[1] || order.invoice_reference !== null) {
          return { rows: [], rowCount: 0 }
        }
        order.invoice_reference = String(values[2])
        order.updated_at = nextNow()
        return { rows: [{ id: order.id }], rowCount: 1 }
      }

      if (normalized.startsWith("insert into market.order_events")) {
        const orderId = String(values[0])
        const status = normalized.includes("'ACCEPTED'")
          ? "ACCEPTED"
          : normalized.includes("'READY_FOR_DISPATCH'")
            ? "READY_FOR_DISPATCH"
            : "CANCELLED"
        const summary = normalized.includes("'Order accepted by seller'")
          ? "Order accepted by seller"
          : normalized.includes("'Order ready for dispatch'")
            ? "Order ready for dispatch"
            : "Order cancelled by seller"
        const event: OrderEventState = {
          id: nextId(),
          order_id: orderId,
          status: status as OrderStatus,
          summary,
          actor_account_id: values[1] === undefined ? null : String(values[1]),
          occurred_at: nextNow(),
        }
        orderEvents.set(event.id, event)
        return { rows: [{ id: event.id }], rowCount: 1 }
      }

      if (
        normalized.startsWith("select") &&
        normalized.includes("from market.order_events") &&
        normalized.includes("where order_id = $1")
      ) {
        const rows = [...orderEvents.values()]
          .filter((event) => event.order_id === values[0])
          .sort(
            (left, right) =>
              left.occurred_at.getTime() - right.occurred_at.getTime() ||
              left.id.localeCompare(right.id),
          )
          .map((event) => ({ ...event }))
        return { rows, rowCount: rows.length }
      }

      if (
        normalized.startsWith("select") &&
        normalized.includes("from market.invoices") &&
        normalized.includes("where order_id = $1")
      ) {
        const row = [...invoices.values()].find((invoice) => invoice.order_id === values[0])
        return { rows: row ? [{ ...row }] : [], rowCount: row ? 1 : 0 }
      }

      if (normalized.startsWith("insert into market.invoices")) {
        const [
          orderId,
          storeId,
          sellerAccountId,
          reference,
          currency,
          itemSubtotal,
          deliveryFee,
          buyerPayment,
        ] = values
        const order = orders.get(String(orderId))
        if (!order) throw Object.assign(new Error("order_not_found"), { code: "23503" })
        if (
          order.store_id !== storeId ||
          order.seller_account_id !== sellerAccountId ||
          order.currency !== currency ||
          money(order.item_subtotal) !== money(String(itemSubtotal)) ||
          money(order.delivery_fee) !== money(String(deliveryFee)) ||
          money(order.buyer_payment) !== money(String(buyerPayment))
        ) {
          throw Object.assign(new Error("invoice_order_mismatch"), { code: "23514" })
        }
        if ([...invoices.values()].some((invoice) => invoice.order_id === order.id)) {
          throw Object.assign(new Error("invoice_unique"), { code: "23505" })
        }
        const row: InvoiceState = {
          id: nextId(),
          order_id: order.id,
          store_id: order.store_id,
          seller_account_id: order.seller_account_id,
          reference: String(reference),
          currency: "NGN",
          item_subtotal: money(String(itemSubtotal)),
          delivery_fee: money(String(deliveryFee)),
          buyer_payment: money(String(buyerPayment)),
          issued_at: nextNow(),
        }
        invoices.set(row.id, row)
        return { rows: [{ ...row }], rowCount: 1 }
      }

      return { rows: [], rowCount: 0 }
    },
  } as unknown as TransactionContext

  const database = {
    withTransaction: async <T>(
      transactionOptions: { readonly identity?: { readonly accountId?: string } } | undefined,
      work: (value: TransactionContext) => Promise<T>,
    ): Promise<T> => {
      const previous = currentAccountId
      currentAccountId = transactionOptions?.identity?.accountId ?? null
      try {
        return await work(transaction)
      } finally {
        currentAccountId = previous
      }
    },
  } as unknown as DatabaseService

  const sellerOrders = new MarketSellerOrdersService(database)
  const invoicesService = new MarketInvoicesService(database)

  return {
    sellerOrders,
    invoices: invoicesService,
    database,
    transaction,
    orders,
    orderItems,
    orderEvents,
    fulfilments,
    invoicesMap: invoices,
    inventory,
    movements,
    auditLog,
    outboxLog,
    queries,
    access,
    seedOrder,
    setInventory(productId: string, available: number, reserved: number) {
      const row = inventory.get(productId)
      if (!row) throw new Error("harness inventory missing")
      row.available_quantity = available
      row.reserved_quantity = reserved
      row.updated_at = nextNow()
    },
    setOrderStatus(
      orderId: string,
      status: OrderStatus,
      options?: { readonly invoiceReference?: string | null },
    ) {
      const order = orders.get(orderId)
      if (!order) throw new Error("harness order missing")
      order.status = status
      if (options?.invoiceReference !== undefined)
        order.invoice_reference = options.invoiceReference
      const now = nextNow()
      if (status === "ACCEPTED") order.accepted_at = now
      if (status === "CANCELLED") order.cancelled_at = now
      order.updated_at = now
    },
    setSellerActivity(state: "ACTIVE" | "INACTIVE") {
      const profile = access.get(SELLER_ACCOUNT_ID)!
      profile.activities = profile.activities.map((entry) =>
        entry.activity_id === "market.sell" ? { ...entry, state } : entry,
      )
    },
    setSellerVerification(state: string) {
      access.get(SELLER_ACCOUNT_ID)!.verification = { seller: state }
    },
    movementSums,
  }
}
