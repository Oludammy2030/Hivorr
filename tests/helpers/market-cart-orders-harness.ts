import type { DatabaseService } from "../../server/src/db/database.service"
import type { PostalAddress } from "@hivorr/shared"
import {
  MarketCartService,
  MarketCheckoutService,
  MarketOrdersService,
  type MarketDistanceProvider,
} from "../../server/src/modules/market"
import {
  NOW,
  OTHER_ACCOUNT_ID,
  LATER,
  PRODUCT_ID,
  PRODUCT_ID_2,
  STORE_ID,
} from "./market-catalogue-harness"

export const SECOND_STORE_ID = "01900000-0000-7000-8000-000000000103"
export const ORDER_PRODUCT_ID = PRODUCT_ID
export const ORDER_PRODUCT_ID_2 = PRODUCT_ID_2

export interface CartProductFixture {
  readonly id: string
  readonly storeId: string
  readonly sellerAccountId: string
  readonly title: string
  readonly priceAmount: string
  readonly currency: string
  readonly weightKg: string
  readonly sku: string | null
  readonly status: "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"
  readonly storeStatus: "ACTIVE" | "SUSPENDED" | "CLOSED"
  readonly availableQuantity: number
  readonly mediaKey: string | null
}

export function cartProduct(overrides: Partial<CartProductFixture> = {}): CartProductFixture {
  return {
    id: ORDER_PRODUCT_ID,
    storeId: STORE_ID,
    sellerAccountId: OTHER_ACCOUNT_ID,
    title: "Indigo Basket",
    priceAmount: "25000.0000",
    currency: "NGN",
    weightKg: "1.500",
    sku: "ZURI-001",
    status: "PUBLISHED",
    storeStatus: "ACTIVE",
    availableQuantity: 10,
    mediaKey: "public-media/products/01900000-0000-7000-8000-00000000a001.jpg",
    ...overrides,
  }
}

export interface FeeConfigRow {
  id: string
  currency: string
  base_fee: string
  included_km: string
  per_km_fee: string
  included_kg: string
  per_kg_fee: string
  rider_share_bps: number
  effective_from: Date | string
  effective_to: Date | string | null
  created_at: Date | string
}

export interface CommissionConfigRow {
  id: string
  seller_commission_bps: number
  currency: string
  effective_from: Date | string
  effective_to: Date | string | null
  created_at: Date | string
}

export function feeConfigurationRow(overrides: Partial<FeeConfigRow> = {}): FeeConfigRow {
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

export function commissionConfigurationRow(
  overrides: Partial<CommissionConfigRow> = {},
): CommissionConfigRow {
  return {
    id: "01900000-0000-7000-8000-000000000711",
    seller_commission_bps: 0,
    currency: "NGN",
    effective_from: "2026-01-01T00:00:00.000Z",
    effective_to: null,
    created_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  }
}

export const deliveryAddress: PostalAddress = {
  recipientName: "Amara Diallo",
  phone: "+2348000000000",
  addressLine1: "12 Marina Road",
  city: "Lagos",
  state: "Lagos",
  country: "NG",
}

export function fakeDistanceProvider(distanceKm = "5.000") {
  const calls: { storeId: string; deliveryAddress: PostalAddress }[] = []
  const provider: MarketDistanceProvider = {
    async resolveDistance(input) {
      calls.push(input)
      return { distanceKm }
    },
  }
  return { provider, calls }
}

interface ProductState {
  id: string
  store_id: string
  seller_account_id: string
  title: string
  price_amount: string
  currency: string
  weight_kg: string
  sku: string | null
  status: string
  available_quantity: number
  media_key: string | null
}

interface StoreState {
  id: string
  owner_account_id: string
  status: string
  name: string
}

interface CartState {
  id: string
  buyer_account_id: string
  store_id: string | null
  status: "ACTIVE" | "CHECKED_OUT" | "ABANDONED"
  created_at: Date
  updated_at: Date
}

interface CartItemState {
  id: string
  cart_id: string
  product_id: string
  store_id: string
  quantity: number
  created_at: Date
}

interface OrderState {
  id: string
  buyer_account_id: string
  seller_account_id: string
  store_id: string
  rider_account_id: string | null
  status: string
  item_subtotal: string
  delivery_fee: string
  buyer_payment: string
  currency: string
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
  currency: string
  created_at: Date
}

interface OrderEventState {
  id: string
  order_id: string
  status: string
  summary: string
  actor_account_id: string | null
  occurred_at: Date
}

export interface CartOrdersHarnessOptions {
  readonly activities?: readonly { activity_id: string; state: string }[]
  readonly kycTier?: string
  readonly products?: readonly CartProductFixture[]
  readonly feeConfigurations?: readonly FeeConfigRow[]
  readonly commissionConfigurations?: readonly CommissionConfigRow[]
  readonly distanceProvider?: MarketDistanceProvider
  readonly distanceKm?: string
  readonly pickupAddress?: {
    readonly address_line1: string
    readonly city: string
    readonly state: string
    readonly country: string
  }
  readonly now?: Date
}

export function createCartOrdersHarness(options: CartOrdersHarnessOptions = {}) {
  const audits: unknown[][] = []
  const outboxLog: {
    eventType: string
    aggregateType: string
    aggregateId: string
    payload: unknown
  }[] = []
  const queries: { text: string; values?: readonly unknown[] }[] = []
  const clientQueries: { text: string; values?: readonly unknown[] }[] = []
  const inserts: { text: string; values?: readonly unknown[] }[] = []
  const updates: { text: string; values?: readonly unknown[] }[] = []

  const now = options.now ?? new Date(NOW)
  const later = new Date(LATER)
  let sequence = 600
  const nextId = (): string => {
    sequence += 1
    return `01900000-0000-7000-8000-${String(sequence).padStart(12, "0")}`
  }
  const money = (value: string): string => {
    const [whole = "0", fraction = ""] = value.split(".")
    return `${whole}.${fraction.padEnd(4, "0").slice(0, 4)}`
  }
  const multiplyMoney = (amount: string, quantity: number): string => {
    const [whole = "0", fraction = ""] = amount.split(".")
    const minor = BigInt(whole) * 10000n + BigInt(fraction.padEnd(4, "0").slice(0, 4))
    const result = minor * BigInt(quantity)
    return `${result / 10000n}.${(result % 10000n).toString().padStart(4, "0")}`
  }

  const products = new Map<string, ProductState>()
  const stores = new Map<string, StoreState>()
  for (const product of options.products ?? [cartProduct()]) {
    products.set(product.id, {
      id: product.id,
      store_id: product.storeId,
      seller_account_id: product.sellerAccountId,
      title: product.title,
      price_amount: product.priceAmount,
      currency: product.currency,
      weight_kg: product.weightKg,
      sku: product.sku,
      status: product.status,
      available_quantity: product.availableQuantity,
      media_key: product.mediaKey,
    })
    if (!stores.has(product.storeId)) {
      stores.set(product.storeId, {
        id: product.storeId,
        owner_account_id: product.sellerAccountId,
        status: product.storeStatus,
        name: "Order Store",
      })
    }
  }

  const carts = new Map<string, CartState>()
  const cartItems = new Map<string, CartItemState>()
  const orders = new Map<string, OrderState>()
  const orderItems = new Map<string, OrderItemState>()
  const orderEvents = new Map<string, OrderEventState>()
  const idempotency = new Map<
    string,
    { requestHash: string; responseStatus: number | null; responseBody: unknown }
  >()

  const feeConfigurations = options.feeConfigurations ?? [feeConfigurationRow()]
  const commissionConfigurations = options.commissionConfigurations ?? [
    commissionConfigurationRow(),
  ]
  const distanceInfo = options.distanceProvider
    ? { provider: options.distanceProvider, calls: [] as unknown[] }
    : fakeDistanceProvider(options.distanceKm ?? "5.000")

  const cartRow = (cart: CartState) => ({ ...cart })
  const activeCartFor = (buyerAccountId: unknown): CartState | undefined =>
    [...carts.values()].find(
      (cart) => cart.buyer_account_id === buyerAccountId && cart.status === "ACTIVE",
    )
  const productRow = (product: ProductState) => {
    const store = stores.get(product.store_id)
    return {
      id: product.id,
      store_id: product.store_id,
      title: product.title,
      price_amount: product.price_amount,
      currency: product.currency,
      weight_kg: product.weight_kg,
      status: product.status,
      owner_account_id: store?.owner_account_id ?? "",
      store_status: store?.status ?? "CLOSED",
      available_quantity: product.available_quantity,
    }
  }
  const orderColumns = (order: OrderState) => ({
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
  })
  const placedAtKey = (date: Date): string => {
    const iso = date.toISOString()
    return `${iso.slice(0, 19)}.${String(date.getUTCMilliseconds()).padStart(3, "0")}000Z`
  }

  const client = {
    async query(text: string, values: readonly unknown[] = []) {
      clientQueries.push({ text, values })
      const normalized = text.replace(/\s+/g, " ").trim()
      if (normalized.includes("insert into platform.audit_log")) {
        audits.push([...values])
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
        return {
          rows: options.activities ?? [{ activity_id: "market.buy", state: "ACTIVE" }],
          rowCount: 1,
        }
      }
      if (normalized.includes("from profile.verification_cases")) {
        return { rows: [], rowCount: 0 }
      }
      if (normalized.includes("from identity.memberships")) {
        return { rows: [{ present: true }], rowCount: 1 }
      }
      if (normalized.includes("from identity.accounts")) {
        return { rows: [{ kyc_tier: options.kycTier ?? "tier_1" }], rowCount: 1 }
      }
      if (normalized.startsWith("insert into platform.idempotency_keys")) {
        const key = String(values[0])
        if (idempotency.has(key)) return { rows: [], rowCount: 0 }
        idempotency.set(key, {
          requestHash: String(values[2]),
          responseStatus: null,
          responseBody: null,
        })
        return { rows: [], rowCount: 1 }
      }
      if (normalized.includes("from platform.idempotency_keys")) {
        const key = String(values[0])
        const row = idempotency.get(key)
        if (!row) return { rows: [], rowCount: 0 }
        return {
          rows: [
            {
              request_hash: row.requestHash,
              response_status: row.responseStatus,
              response_body: row.responseBody,
            },
          ],
          rowCount: 1,
        }
      }
      if (normalized.startsWith("update platform.idempotency_keys")) {
        const key = String(values[0])
        const row = idempotency.get(key)
        if (row) {
          row.responseStatus = Number(values[1])
          row.responseBody = typeof values[2] === "string" ? JSON.parse(values[2]) : values[2]
        }
        return { rows: [], rowCount: 1 }
      }
      return { rows: [], rowCount: 0 }
    },
  }

  const transaction = {
    client,
    async query(text: string, values: readonly unknown[] = []) {
      queries.push({ text, values })
      const normalized = text.replace(/\s+/g, " ").trim()

      if (normalized.includes("pg_advisory_xact_lock")) {
        return { rows: [{ pg_advisory_xact_lock: null }], rowCount: 1 }
      }
      if (normalized === "select now() as at") {
        return { rows: [{ at: now }], rowCount: 1 }
      }
      if (normalized.includes("from market.delivery_fee_configurations")) {
        return { rows: [...feeConfigurations], rowCount: feeConfigurations.length }
      }
      if (normalized.includes("from market.seller_commission_configurations")) {
        return {
          rows: [...commissionConfigurations],
          rowCount: commissionConfigurations.length,
        }
      }
      if (normalized.includes("from market.product_media")) {
        const ids = (values[0] as readonly string[] | undefined) ?? []
        const rows = ids.flatMap((id) => {
          const product = products.get(id)
          return product?.media_key ? [{ product_id: id, media_key: product.media_key }] : []
        })
        return { rows, rowCount: rows.length }
      }
      if (
        normalized.startsWith(
          "select id, buyer_account_id, store_id, status, created_at, updated_at from market.carts",
        )
      ) {
        if (normalized.startsWith("insert")) return { rows: [], rowCount: 0 }
        const cart = activeCartFor(values[0])
        return { rows: cart ? [cartRow(cart)] : [], rowCount: cart ? 1 : 0 }
      }
      if (normalized.includes("from market.store_pickup_address($1)")) {
        const row =
          String(values[0]) === STORE_ID && options.pickupAddress ? options.pickupAddress : null
        return { rows: row ? [{ ...row }] : [], rowCount: row ? 1 : 0 }
      }
      if (normalized.startsWith("insert into market.carts")) {
        inserts.push({ text, values })
        const cart: CartState = {
          id: nextId(),
          buyer_account_id: String(values[0]),
          store_id: null,
          status: "ACTIVE",
          created_at: now,
          updated_at: now,
        }
        carts.set(cart.id, cart)
        return { rows: [cartRow(cart)], rowCount: 1 }
      }
      if (normalized.startsWith("update market.carts set store_id")) {
        updates.push({ text, values })
        const cart = carts.get(String(values[0]))
        if (!cart || cart.status !== "ACTIVE") return { rows: [], rowCount: 0 }
        cart.store_id = (values[1] as string | null) ?? null
        cart.updated_at = later
        return { rows: [], rowCount: 1 }
      }
      if (normalized.startsWith("update market.carts set status = 'CHECKED_OUT'")) {
        updates.push({ text, values })
        const cart = carts.get(String(values[0]))
        if (!cart || cart.buyer_account_id !== values[1] || cart.status !== "ACTIVE") {
          return { rows: [], rowCount: 0 }
        }
        cart.status = "CHECKED_OUT"
        cart.updated_at = later
        return { rows: [{ id: cart.id }], rowCount: 1 }
      }
      if (
        normalized.startsWith(
          "select name from market.stores where id = $1 and owner_account_id = $2",
        )
      ) {
        const store = stores.get(String(values[0]))
        const found = store && store.owner_account_id === String(values[1])
        return { rows: found ? [{ name: store.name }] : [], rowCount: found ? 1 : 0 }
      }
      if (
        normalized.includes("from market.products p") &&
        normalized.startsWith("select p.id, p.store_id, p.title")
      ) {
        if (normalized.includes("where p.id = any($1::uuid[])")) {
          const ids = (values[0] as readonly string[] | undefined) ?? []
          const rows = ids
            .map((id) => products.get(id))
            .filter(
              (product): product is ProductState =>
                product !== undefined &&
                product.status === "PUBLISHED" &&
                stores.get(product.store_id)?.status === "ACTIVE",
            )
            .map(productRow)
            .sort((left, right) => left.id.localeCompare(right.id))
          return { rows, rowCount: rows.length }
        }
        const product = products.get(String(values[0]))
        if (
          !product ||
          product.status !== "PUBLISHED" ||
          stores.get(product.store_id)?.status !== "ACTIVE"
        ) {
          return { rows: [], rowCount: 0 }
        }
        return { rows: [productRow(product)], rowCount: 1 }
      }
      if (
        normalized.startsWith("select id, cart_id, product_id, quantity from market.cart_items")
      ) {
        const item = [...cartItems.values()].find(
          (entry) => entry.cart_id === values[0] && entry.product_id === values[1],
        )
        return {
          rows: item
            ? [
                {
                  id: item.id,
                  cart_id: item.cart_id,
                  product_id: item.product_id,
                  quantity: item.quantity,
                },
              ]
            : [],
          rowCount: item ? 1 : 0,
        }
      }
      if (
        normalized.includes("from market.cart_items") &&
        normalized.includes("select count(*)::int as count")
      ) {
        const count = [...cartItems.values()].filter((item) => item.cart_id === values[0]).length
        return { rows: [{ count }], rowCount: 1 }
      }
      if (normalized.startsWith("insert into market.cart_items")) {
        inserts.push({ text, values })
        const product = products.get(String(values[1]))
        if (!product || product.status !== "PUBLISHED") {
          throw Object.assign(new Error("product_not_published"), { code: "23514" })
        }
        const item: CartItemState = {
          id: nextId(),
          cart_id: String(values[0]),
          product_id: String(values[1]),
          store_id: product.store_id,
          quantity: Number(values[2]),
          created_at: now,
        }
        cartItems.set(item.id, item)
        const cart = carts.get(item.cart_id)
        if (cart && cart.store_id === null) cart.store_id = item.store_id
        return { rows: [{ id: item.id }], rowCount: 1 }
      }
      if (normalized.startsWith("update market.cart_items set quantity")) {
        updates.push({ text, values })
        const item = cartItems.get(String(values[0]))
        if (!item) return { rows: [], rowCount: 0 }
        const product = products.get(item.product_id)
        if (
          !product ||
          product.status !== "PUBLISHED" ||
          stores.get(product.store_id)?.status !== "ACTIVE"
        ) {
          throw Object.assign(new Error("product_not_published"), { code: "23514" })
        }
        item.quantity = Number(values[1])
        return { rows: [{ id: item.id }], rowCount: 1 }
      }
      if (normalized.startsWith("delete from market.cart_items where id")) {
        updates.push({ text, values })
        const existed = cartItems.delete(String(values[0]))
        return { rows: [], rowCount: existed ? 1 : 0 }
      }
      if (
        normalized.includes("from market.cart_items ci") &&
        normalized.includes("join market.carts c") &&
        normalized.includes("for update of ci")
      ) {
        const item = cartItems.get(String(values[0]))
        if (!item) return { rows: [], rowCount: 0 }
        const cart = carts.get(item.cart_id)
        if (!cart || cart.buyer_account_id !== values[1] || cart.status !== "ACTIVE") {
          return { rows: [], rowCount: 0 }
        }
        return {
          rows: [
            {
              id: item.id,
              cart_id: item.cart_id,
              product_id: item.product_id,
              quantity: item.quantity,
              store_id: cart.store_id,
            },
          ],
          rowCount: 1,
        }
      }
      if (
        normalized.includes("from market.cart_items ci") &&
        normalized.includes("join market.products p") &&
        normalized.includes("where ci.cart_id = $1")
      ) {
        const rows = [...cartItems.values()]
          .filter((item) => item.cart_id === values[0])
          .flatMap((item) => {
            const product = products.get(item.product_id)
            if (!product || product.status !== "PUBLISHED") return []
            return [
              {
                id: item.id,
                cart_id: item.cart_id,
                product_id: item.product_id,
                store_id: item.store_id,
                quantity: item.quantity,
                product_title: product.title,
                price_amount: product.price_amount,
                currency: product.currency,
              },
            ]
          })
          .sort(
            (left, right) =>
              left.cart_id.localeCompare(right.cart_id) || left.id.localeCompare(right.id),
          )
        return { rows, rowCount: rows.length }
      }
      if (
        normalized.startsWith("select id, product_id, quantity, store_id from market.cart_items")
      ) {
        const rows = [...cartItems.values()]
          .filter((item) => item.cart_id === values[0])
          .sort(
            (left, right) =>
              left.created_at.getTime() - right.created_at.getTime() ||
              left.id.localeCompare(right.id),
          )
          .map((item) => ({
            id: item.id,
            product_id: item.product_id,
            quantity: item.quantity,
            store_id: item.store_id,
          }))
        return { rows, rowCount: rows.length }
      }
      if (normalized.startsWith("insert into market.orders")) {
        inserts.push({ text, values })
        const store = stores.get(String(values[1]))
        if (!store) throw Object.assign(new Error("store_not_found"), { code: "23503" })
        const order: OrderState = {
          id: nextId(),
          buyer_account_id: String(values[0]),
          seller_account_id: store.owner_account_id,
          store_id: store.id,
          rider_account_id: null,
          status: "PENDING_PAYMENT",
          item_subtotal: money(String(values[3])),
          delivery_fee: money(String(values[4])),
          buyer_payment: money(String(values[5])),
          currency: String(values[6]),
          invoice_reference: null,
          delivery_address: JSON.parse(String(values[7])) as PostalAddress,
          placed_at: now,
          paid_at: null,
          accepted_at: null,
          dispatched_at: null,
          delivered_at: null,
          completed_at: null,
          cancelled_at: null,
          created_at: now,
          updated_at: now,
        }
        orders.set(order.id, order)
        return { rows: [orderColumns(order)], rowCount: 1 }
      }
      if (normalized.startsWith("insert into market.order_items")) {
        inserts.push({ text, values })
        const order = orders.get(String(values[0]))
        const product = products.get(String(values[1]))
        if (!order || !product) {
          throw Object.assign(new Error("order_item_foreign"), { code: "23503" })
        }
        if (order.status !== "PENDING_PAYMENT") {
          throw Object.assign(new Error("order_items_locked"), { code: "23514" })
        }
        const quantity = Number(values[2])
        const item: OrderItemState = {
          id: nextId(),
          order_id: order.id,
          product_id: product.id,
          store_id: product.store_id,
          product_title: product.title,
          sku: product.sku,
          unit_price_amount: product.price_amount,
          quantity,
          line_subtotal: multiplyMoney(product.price_amount, quantity),
          currency: product.currency,
          created_at: now,
        }
        orderItems.set(item.id, item)
        return { rows: [{ ...item }], rowCount: 1 }
      }
      if (normalized.startsWith("insert into market.order_events")) {
        inserts.push({ text, values })
        const cancelled = normalized.includes("'CANCELLED'")
        const event: OrderEventState = {
          id: nextId(),
          order_id: String(values[0]),
          status: cancelled ? "CANCELLED" : "PENDING_PAYMENT",
          summary: cancelled ? "Order cancelled by buyer" : "Order placed",
          actor_account_id: values[1] === undefined ? null : String(values[1]),
          occurred_at: cancelled ? later : now,
        }
        orderEvents.set(event.id, event)
        return { rows: [{ id: event.id }], rowCount: 1 }
      }
      if (
        normalized.startsWith(
          "select id, order_id, status, summary, occurred_at from market.order_events",
        )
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
        normalized.startsWith(
          "select id, order_id, product_id, store_id, product_title, sku, unit_price_amount, quantity, line_subtotal, currency, created_at from market.order_items",
        )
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
        normalized.startsWith(
          "select id from market.orders where id = $1 and buyer_account_id = $2",
        )
      ) {
        const order = orders.get(String(values[0]))
        const found = order && order.buyer_account_id === values[1]
        return { rows: found ? [{ id: order.id }] : [], rowCount: found ? 1 : 0 }
      }
      if (normalized.startsWith("update market.orders set status = 'CANCELLED'")) {
        updates.push({ text, values })
        const order = orders.get(String(values[0]))
        if (!order || order.buyer_account_id !== values[1]) {
          return { rows: [], rowCount: 0 }
        }
        order.status = "CANCELLED"
        order.cancelled_at = later
        order.updated_at = later
        return { rows: [orderColumns(order)], rowCount: 1 }
      }
      if (
        normalized.includes("from market.orders") &&
        normalized.includes("where id = $1 and buyer_account_id = $2") &&
        !normalized.startsWith("update")
      ) {
        const order = orders.get(String(values[0]))
        if (!order || order.buyer_account_id !== values[1]) {
          return { rows: [], rowCount: 0 }
        }
        return {
          rows: [
            {
              ...orderColumns(order),
              delivery_address: order.delivery_address,
            },
          ],
          rowCount: 1,
        }
      }
      if (
        normalized.includes("from market.orders") &&
        normalized.includes("where buyer_account_id = $1")
      ) {
        const statusFilter = values[1] as string | null
        const cursorKey = values[2] as string | null
        const cursorId = values[3] as string | null
        const limit = Number(values[4])
        let rows = [...orders.values()].filter(
          (order) =>
            order.buyer_account_id === values[0] &&
            (statusFilter === null || order.status === statusFilter),
        )
        rows.sort(
          (left, right) =>
            right.placed_at.getTime() - left.placed_at.getTime() || right.id.localeCompare(left.id),
        )
        if (cursorKey && cursorId) {
          rows = rows.filter((order) => {
            const key = placedAtKey(order.placed_at)
            return key < cursorKey || (key === cursorKey && order.id < cursorId)
          })
        }
        rows = rows.slice(0, limit)
        return {
          rows: rows.map((order) => ({
            ...orderColumns(order),
            placed_at_key: placedAtKey(order.placed_at),
          })),
          rowCount: rows.length,
        }
      }
      return { rows: [], rowCount: 0 }
    },
  }

  const database = {
    withTransaction: async <T>(
      _options: unknown,
      work: (value: typeof transaction) => Promise<T>,
    ): Promise<T> => work(transaction),
  } as unknown as DatabaseService

  const cart = new MarketCartService(database)
  const checkout = new MarketCheckoutService(database, cart, distanceInfo.provider)
  const ordersService = new MarketOrdersService(database, checkout)

  return {
    cart,
    checkout,
    orders: ordersService,
    auditLog: audits,
    outboxLog,
    queries,
    clientQueries,
    inserts,
    updates,
    carts,
    cartItems,
    products,
    stores,
    orderRows: orders,
    orderItems,
    orderEvents,
    idempotency,
    distanceCalls: distanceInfo.calls,
    nextPlacedAtKey: placedAtKey,
    feeConfigurations,
  }
}
