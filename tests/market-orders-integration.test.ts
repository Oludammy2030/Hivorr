import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext, TransactionOptions } from "../server/src/db/transaction"
import {
  MarketCartService,
  MarketCheckoutService,
  MarketOrdersService,
  type MarketDistanceProvider,
} from "../server/src/modules/market"

/**
 * Cart, checkout and order workflow integration against PostgreSQL with every
 * migration applied (EP-04-012). Skipped when no test database is configured.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
const databaseName = `hivorr_market_orders_test_${Date.now()}`

const context = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-integration",
  correlationId: "corr-market-orders-integration",
}

const STORE_ID = "01900000-0000-7000-8000-00000000d001"
const PRODUCT_ID = "01900000-0000-7000-8000-00000000d002"
const CATEGORY_ID = "01900000-0000-7000-8000-00000000d003"

const deliveryAddress = {
  recipientName: "Amara Diallo",
  phone: "+2348000000000",
  addressLine1: "12 Marina Road",
  city: "Lagos",
  state: "Lagos",
  country: "NG",
}

interface Account {
  accountId: string
  userId: string
}

let admin: Client
let db: Client
let pool: Pool
let buyer: Account
let seller: Account

const distanceCalls: unknown[] = []
const distanceProvider: MarketDistanceProvider = {
  async resolveDistance(input) {
    distanceCalls.push(input)
    return { distanceKm: "5.000" }
  },
}

function adapterFor(pool: Pool, role: "hivorr_api" | "hivorr_worker") {
  return {
    withTransaction: async <T>(
      options: TransactionOptions,
      work: (transaction: TransactionContext) => Promise<T>,
    ): Promise<T> => {
      const connection = await pool.connect()
      try {
        await connection.query("begin")
        await connection.query(`set local role ${role}`)
        if (options.identity) {
          await connection.query("select platform.set_identity_context($1, $2)", [
            options.identity.accountId,
            options.identity.userId,
          ])
        }
        const transaction: TransactionContext = {
          client: connection,
          async query(text, values) {
            return connection.query(text, values as unknown[] | undefined)
          },
          async setIdentity(identity) {
            await connection.query("select platform.set_identity_context($1, $2)", [
              identity.accountId,
              identity.userId,
            ])
          },
        }
        const result = await work(transaction)
        await connection.query("commit")
        return result
      } catch (error) {
        await connection.query("rollback").catch(() => undefined)
        throw error
      } finally {
        connection.release()
      }
    },
  } as unknown as DatabaseService
}

function servicesFor() {
  const database = adapterFor(pool, "hivorr_api")
  const cart = new MarketCartService(database)
  const checkout = new MarketCheckoutService(database, cart, distanceProvider)
  const orders = new MarketOrdersService(database, checkout)
  return { cart, checkout, orders }
}

async function seedAccount(email: string): Promise<Account> {
  const account = await db.query<{ id: string }>(
    "insert into identity.accounts (legal_name, kyc_tier) values ($1, 'tier_1') returning id",
    [`Market Order ${email}`],
  )
  const accountId = account.rows[0]!.id
  const user = await db.query<{ id: string }>(
    "insert into identity.users (account_id, email) values ($1, $2) returning id",
    [accountId, email],
  )
  const userId = user.rows[0]!.id
  await db.query(
    `insert into identity.memberships (user_id, account_id, role) values ($1, $2, 'owner')`,
    [userId, accountId],
  )
  return { accountId, userId }
}

async function countAudits(action: string, targetId?: string): Promise<number> {
  const result = targetId
    ? await db.query<{ count: number }>(
        `select count(*)::int as count from platform.audit_log where action = $1 and target_id = $2`,
        [action, targetId],
      )
    : await db.query<{ count: number }>(
        `select count(*)::int as count from platform.audit_log where action = $1`,
        [action],
      )
  return result.rows[0]!.count
}

let firstOrderId = ""
let firstOrderUpdatedAt = ""
let secondOrderId = ""

beforeAll(async () => {
  admin = new Client({ connectionString: baseUrl })
  await admin.connect()
  await admin.query(`create database "${databaseName}"`)
  const url = new URL(baseUrl!)
  url.pathname = `/${databaseName}`
  db = new Client({ connectionString: url.toString() })
  await db.connect()

  const migrationsDirectory = path.join(process.cwd(), "supabase", "migrations")
  for (const file of readdirSync(migrationsDirectory)
    .filter((entry) => entry.endsWith(".sql"))
    .sort()) {
    await db.query(readFileSync(path.join(migrationsDirectory, file), "utf8"))
  }
  await db.query("grant hivorr_api to postgres with set true")

  buyer = await seedAccount(`market-order-buyer-${Date.now()}@example.test`)
  seller = await seedAccount(`market-order-seller-${Date.now()}@example.test`)

  await db.query(
    `insert into profile.activity_activations (account_id, activity_id, state)
     values ($1, 'market.buy', 'ACTIVE'),
            ($2, 'market.buy', 'ACTIVE'),
            ($2, 'market.sell', 'ACTIVE')`,
    [buyer.accountId, seller.accountId],
  )
  await db.query(
    `insert into profile.verification_cases (account_id, lane, state)
     values ($1, 'seller', 'APPROVED')`,
    [seller.accountId],
  )
  await db.query(
    `insert into market.stores (id, owner_account_id, name, description)
     values ($1, $2, 'Order Seller Store', 'Synthetic integration store')`,
    [STORE_ID, seller.accountId],
  )
  await db.query(
    `insert into market.products
       (id, store_id, seller_account_id, title, description, category_id,
        price_amount, currency, weight_kg, sku, status, published_at)
     values ($1, $2, $3, 'Indigo Basket', 'Handwoven storage basket', $4,
             25000.0000, 'NGN', 1.500, 'ZURI-ORD-001', 'PUBLISHED', now())`,
    [PRODUCT_ID, STORE_ID, seller.accountId, CATEGORY_ID],
  )
  await db.query(
    `insert into market.inventory (product_id, store_id, available_quantity)
     select id, store_id, 20 from market.products where id = $1`,
    [PRODUCT_ID],
  )

  pool = new Pool({ connectionString: url.toString(), max: 8 })
}, 120_000)

afterAll(async () => {
  if (pool) await pool.end()
  if (db) await db.end()
  if (admin) {
    await admin.query(`drop database if exists "${databaseName}" with (force)`)
    await admin.end()
  }
})

describeIntegration("market cart, checkout and order integration", () => {
  it("manages the cart, denies checkout without fee configuration and computes the summary once configured", async () => {
    const { cart, checkout } = servicesFor()
    await expect(
      cart.getCart({ accountId: buyer.accountId, userId: buyer.userId, context }),
    ).resolves.toBeNull()

    const added = await cart.addItem({
      accountId: buyer.accountId,
      userId: buyer.userId,
      context,
      productId: PRODUCT_ID,
      quantity: 1,
    })
    expect(added).toMatchObject({
      buyerAccountId: buyer.accountId,
      storeId: STORE_ID,
      status: "ACTIVE",
      itemSubtotal: "25000.0000",
      currency: "NGN",
    })
    expect(added.items[0]).toMatchObject({
      productId: PRODUCT_ID,
      productTitle: "Indigo Basket",
      unitPriceAmount: "25000.0000",
      lineSubtotalAmount: "25000.0000",
      currency: "NGN",
    })
    const itemId = added.items[0]!.id
    const updated = await cart.updateItem({
      accountId: buyer.accountId,
      userId: buyer.userId,
      context,
      itemId,
      quantity: 2,
    })
    expect(updated.itemSubtotal).toBe("50000.0000")
    expect(await countAudits("market.cart_item_added")).toBeGreaterThanOrEqual(1)
    expect(await countAudits("market.cart_item_updated")).toBe(1)

    await expect(
      checkout.getSummary({
        accountId: buyer.accountId,
        userId: buyer.userId,
        context,
        deliveryAddress,
      }),
    ).rejects.toMatchObject({ code: "CONFIGURATION_MISSING", statusCode: 409 })
    expect(
      (await cart.getCart({ accountId: buyer.accountId, userId: buyer.userId, context }))?.items,
    ).toHaveLength(1)

    // Synthetic effective-dated configuration rows for verification only (never seeded by migrations).
    await db.query(
      `insert into market.delivery_fee_configurations
         (id, currency, base_fee, included_km, per_km_fee, included_kg, per_kg_fee,
          rider_share_bps, effective_from)
       values ('01900000-0000-7000-8000-000000000f01', 'NGN', 500.0000, 3.000,
               100.0000, 5.000, 50.0000, 8000, '2026-01-01T00:00:00.000Z')`,
    )
    await db.query(
      `insert into market.seller_commission_configurations
         (id, seller_commission_bps, currency, effective_from)
       values ('01900000-0000-7000-8000-000000000f02', 0, 'NGN', '2026-01-01T00:00:00.000Z')`,
    )

    const summary = await checkout.getSummary({
      accountId: buyer.accountId,
      userId: buyer.userId,
      context,
      deliveryAddress,
    })
    expect(summary).toMatchObject({
      storeId: STORE_ID,
      itemSubtotal: "50000.0000",
      deliveryFee: "700.0000",
      buyerPayment: "50700.0000",
      currency: "NGN",
    })
    expect(distanceCalls.at(-1)).toMatchObject({ storeId: STORE_ID, deliveryAddress })
    expect(await countAudits("market.order_placed")).toBe(0)

    const sellerAdded = await cart
      .addItem({
        accountId: seller.accountId,
        userId: seller.userId,
        context,
        productId: PRODUCT_ID,
        quantity: 1,
      })
      .catch((error) => error)
    expect(sellerAdded).toMatchObject({ code: "SELF_DEALING_FORBIDDEN", statusCode: 403 })
  })

  it("places an idempotent order, snapshots items, emits events/audit and enforces buyer-only reads", async () => {
    const { orders } = servicesFor()
    const input = {
      accountId: buyer.accountId,
      userId: buyer.userId,
      context,
      deliveryAddress,
      idempotencyKey: "order-key-integration-0001",
      requestHash: "hash-integration-0001",
    }
    const order = await orders.placeOrder(input)
    firstOrderId = order.id
    firstOrderUpdatedAt = order.updatedAt
    expect(order).toMatchObject({
      buyerAccountId: buyer.accountId,
      sellerAccountId: seller.accountId,
      storeId: STORE_ID,
      riderAccountId: null,
      status: "PENDING_PAYMENT",
      itemSubtotal: "50000.0000",
      deliveryFee: "700.0000",
      buyerPayment: "50700.0000",
      currency: "NGN",
      deliveryAddress,
    })
    expect(order.items).toEqual([
      expect.objectContaining({
        productId: PRODUCT_ID,
        storeId: STORE_ID,
        productTitle: "Indigo Basket",
        sku: "ZURI-ORD-001",
        unitPriceAmount: "25000.0000",
        quantity: 2,
        lineSubtotalAmount: "50000.0000",
        currency: "NGN",
      }),
    ])
    expect(await countAudits("market.order_placed", order.id)).toBe(1)
    const auditCapability = await db.query<{ capability: string | null }>(
      `select capability from platform.audit_log where action = 'market.order_placed' and target_id = $1`,
      [order.id],
    )
    expect(auditCapability.rows[0]?.capability).toBe("market.order.place")
    const placedOutbox = await db.query<{
      event_type: string
      payload: Record<string, unknown>
    }>(
      `select event_type, payload from platform.outbox
        where event_type = 'market.order_placed' and aggregate_id = $1`,
      [order.id],
    )
    expect(placedOutbox.rows).toHaveLength(1)
    expect(placedOutbox.rows[0]!.payload).toMatchObject({
      orderId: order.id,
      buyerAccountId: buyer.accountId,
      sellerAccountId: seller.accountId,
      storeId: STORE_ID,
      status: "PENDING_PAYMENT",
    })
    expect(JSON.stringify(placedOutbox.rows[0])).not.toContain(deliveryAddress.addressLine1)
    expect(JSON.stringify(placedOutbox.rows[0])).not.toContain(deliveryAddress.phone)

    const replay = await orders.placeOrder(input)
    expect(replay).toEqual(order)
    const countOrders = await db.query<{ count: number }>(
      `select count(*)::int as count from market.orders where buyer_account_id = $1`,
      [buyer.accountId],
    )
    expect(countOrders.rows[0]?.count).toBe(1)
    expect(await countAudits("market.order_placed", order.id)).toBe(1)
    const replayedPlacedOutbox = await db.query<{ count: number }>(
      `select count(*)::int as count from platform.outbox
        where event_type = 'market.order_placed' and aggregate_id = $1`,
      [order.id],
    )
    expect(replayedPlacedOutbox.rows[0]?.count).toBe(1)
    await expect(
      orders.placeOrder({ ...input, requestHash: "different-hash" }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })

    const detail = await orders.getDetail({
      accountId: buyer.accountId,
      userId: buyer.userId,
      context,
      orderId: order.id,
    })
    expect(detail).toEqual(order)
    const events = await orders.listEvents({
      accountId: buyer.accountId,
      userId: buyer.userId,
      context,
      orderId: order.id,
    })
    expect(events).toMatchObject([{ orderId: order.id, status: "PENDING_PAYMENT" }])

    await expect(
      orders.getDetail({
        accountId: seller.accountId,
        userId: seller.userId,
        context,
        orderId: order.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      orders.listEvents({
        accountId: seller.accountId,
        userId: seller.userId,
        context,
        orderId: order.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("lists and paginates buyer orders and cancels a pre-dispatch order with event and audit", async () => {
    const { cart, orders } = servicesFor()
    await cart.addItem({
      accountId: buyer.accountId,
      userId: buyer.userId,
      context,
      productId: PRODUCT_ID,
      quantity: 1,
    })
    const second = await orders.placeOrder({
      accountId: buyer.accountId,
      userId: buyer.userId,
      context,
      deliveryAddress,
      idempotencyKey: "order-key-integration-0002",
      requestHash: "hash-integration-0002",
    })
    secondOrderId = second.id
    expect(second.buyerPayment).toBe("25700.0000")

    const firstPage = await orders.listMine({
      accountId: buyer.accountId,
      userId: buyer.userId,
      context,
      limit: 1,
    })
    expect(firstPage.data).toHaveLength(1)
    expect(firstPage.page.hasMore).toBe(true)
    expect(firstPage.page.nextCursor).toBeTruthy()
    expect(firstPage.data[0]?.id).toBe(second.id)
    expect("deliveryAddress" in firstPage.data[0]!).toBe(false)
    const secondPage = await orders.listMine({
      accountId: buyer.accountId,
      userId: buyer.userId,
      context,
      limit: 1,
      cursor: firstPage.page.nextCursor!,
    })
    expect(secondPage.data.map((order) => order.id)).toEqual([firstOrderId])
    expect(secondPage.page.hasMore).toBe(false)

    const cancelled = await orders.cancel({
      accountId: buyer.accountId,
      userId: buyer.userId,
      context,
      orderId: firstOrderId,
      reason: "Changed my mind",
      ifMatch: `"${firstOrderUpdatedAt}"`,
    })
    expect(cancelled.status).toBe("CANCELLED")
    expect(cancelled.cancelledAt).not.toBeNull()
    expect(await countAudits("market.order_cancelled", firstOrderId)).toBe(1)
    const events = await orders.listEvents({
      accountId: buyer.accountId,
      userId: buyer.userId,
      context,
      orderId: firstOrderId,
    })
    expect(events.map((event) => event.status)).toEqual(["PENDING_PAYMENT", "CANCELLED"])
    const again = await orders.cancel({
      accountId: buyer.accountId,
      userId: buyer.userId,
      context,
      orderId: firstOrderId,
      reason: "Changed my mind",
    })
    expect(again.status).toBe("CANCELLED")
    expect(await countAudits("market.order_cancelled", firstOrderId)).toBe(1)
    expect(secondOrderId).toBeTruthy()
  })
})
