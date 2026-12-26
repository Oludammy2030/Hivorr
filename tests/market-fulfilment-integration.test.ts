import { createHash } from "node:crypto"
import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import type { ApiConfig } from "../server/src/config"
import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext, TransactionOptions } from "../server/src/db/transaction"
import {
  GeoProviderError,
  GeoService,
  computeGeoDistance,
  computeGeoRadius,
  type GeoProvider,
} from "../server/src/modules/platform"
import {
  LogisticsAssignmentService,
  LogisticsDispatchService,
} from "../server/src/modules/logistics"
import {
  MarketInvoicesService,
  MarketOrdersService,
  MarketSellerOrdersService,
  type MarketCheckoutService,
} from "../server/src/modules/market"

/**
 * Seller order fulfilment integration against PostgreSQL 17 with every
 * migration applied (EP-04-024). Skipped when no test database is configured.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
const databaseName = `hivorr_market_fulfilment_test_${Date.now()}`
const RUN = Date.now()

const context = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-market-fulfilment-integration",
  correlationId: "corr-market-fulfilment-integration",
}

interface Account {
  accountId: string
  userId: string
}

let admin: Client
let db: Client
let pool: Pool

function adapterFor(role: "hivorr_api" | "hivorr_worker") {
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

const GEO_COORDINATES: Record<string, { latitude: number; longitude: number }> = {
  "Lagos, Lagos": { latitude: 6.45, longitude: 3.39 },
  "Lagos Island": { latitude: 6.45, longitude: 3.4 },
  "Abuja, FCT": { latitude: 9.0765, longitude: 7.3986 },
}

const geoProvider: GeoProvider = {
  provider: "fake",
  configured: true,
  async geocode(query: { address: string }) {
    const coordinate = GEO_COORDINATES[query.address]
    if (!coordinate) throw new GeoProviderError("INVALID_RESPONSE")
    return {
      results: [{ formattedAddress: query.address, coordinate, placeId: null }],
    }
  },
  async distance(query: {
    from: { latitude: number; longitude: number }
    to: { latitude: number; longitude: number }
  }) {
    return { distanceMetres: computeGeoDistance(query).distanceMetres }
  },
  async radius(input: Parameters<typeof computeGeoRadius>[0]) {
    return computeGeoRadius(input)
  },
  async staticMap() {
    return { url: "https://geo.fake.invalid/market-fulfilment.png", expiresAt: null }
  },
}
const geoService = new GeoService(geoProvider)

const POD_CONFIRMATION_KEY = "DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD="

function apiConfig(): ApiConfig {
  return {
    dispatch: { radiusMetres: 5_000, offerTtlSeconds: 120 },
    podConfirmation: { key: POD_CONFIRMATION_KEY, keyId: "v1" },
  } as unknown as ApiConfig
}

function sellerOrdersService() {
  return new MarketSellerOrdersService(adapterFor("hivorr_api"))
}

function invoicesService() {
  return new MarketInvoicesService(adapterFor("hivorr_api"))
}

function buyerOrdersService() {
  return new MarketOrdersService(adapterFor("hivorr_api"), {} as unknown as MarketCheckoutService)
}

function dispatchService() {
  return new LogisticsDispatchService(adapterFor("hivorr_api"), geoService, apiConfig())
}

function assignmentService() {
  return new LogisticsAssignmentService(adapterFor("hivorr_api"), geoService, apiConfig())
}

function actorFor(account: Account) {
  return { accountId: account.accountId, userId: account.userId, context }
}

function expectFailure(promise: Promise<unknown>, code: string, statusCode: number) {
  return expect(promise).rejects.toMatchObject({ code, statusCode })
}

async function seedAccount(label: string): Promise<Account> {
  const account = await db.query<{ id: string }>(
    "insert into identity.accounts (legal_name, kyc_tier, status) values ($1, 'tier_1', 'active') returning id",
    [`Market Fulfilment ${label}`],
  )
  const accountId = account.rows[0]!.id
  const user = await db.query<{ id: string }>(
    "insert into identity.users (account_id, email) values ($1, $2) returning id",
    [accountId, `market-fulfilment-${label}-${RUN}@example.test`],
  )
  const userId = user.rows[0]!.id
  await db.query(
    "insert into identity.memberships (user_id, account_id, role) values ($1, $2, 'owner')",
    [userId, accountId],
  )
  return { accountId, userId }
}

async function activateActivity(account: Account, activity: string) {
  await db.query(
    `insert into profile.activity_activations (account_id, activity_id, state)
     values ($1, $2, 'ACTIVE')`,
    [account.accountId, activity],
  )
}

async function seedSeller(label: string): Promise<{ account: Account; storeId: string }> {
  const account = await seedAccount(`seller-${label}`)
  await activateActivity(account, "market.sell")
  await db.query(
    `insert into profile.verification_cases (account_id, lane, state)
     values ($1, 'seller', 'APPROVED')`,
    [account.accountId],
  )
  const store = await db.query<{ id: string }>(
    `insert into market.stores (owner_account_id, name, description)
     values ($1, $2, 'Synthetic fulfilment store') returning id`,
    [account.accountId, `Lagos Storefront ${label}`],
  )
  return { account, storeId: store.rows[0]!.id }
}

async function seedBuyer(label: string): Promise<Account> {
  const account = await seedAccount(`buyer-${label}`)
  await activateActivity(account, "market.buy")
  return account
}

async function seedProvider(label: string): Promise<Account> {
  const account = await seedAccount(`provider-${label}`)
  await activateActivity(account, "logistics.provide")
  for (const lane of ["identity", "logistics"]) {
    await db.query(
      `insert into profile.verification_cases (account_id, lane, state)
       values ($1, $2, 'APPROVED')`,
      [account.accountId, lane],
    )
  }
  const fingerprint = createHash("sha256")
    .update(`market-fulfilment-payout-${label}-${account.accountId}-${RUN}`)
    .digest("hex")
  await db.query(
    `insert into finance.payout_accounts
       (account_id, bank_code, bank_name, account_name, account_name_normalized,
        account_number_ciphertext, encryption_key_id, account_number_last4,
        account_number_fingerprint, status, verified_at)
     values ($1, '044', 'Access Bank', 'Market Fulfilment Provider', 'market fulfilment provider',
             decode(repeat('ab', 32), 'hex'), 'test-key', '1234', $2, 'verified', now())`,
    [account.accountId, fingerprint],
  )
  await db.query(
    `insert into logistics.provider_profiles
       (account_id, display_name, service_area_text, transport_type, availability)
     values ($1, $2, 'Lagos Island', 'MOTORCYCLE', 'AVAILABLE')`,
    [account.accountId, `Market Rider ${label}`],
  )
  return account
}

async function seedProduct(
  storeId: string,
  label: string,
  options: { readonly stock: number; readonly price?: string },
): Promise<string> {
  const product = await db.query<{ id: string }>(
    `insert into market.products
       (store_id, title, description, category_id, price_amount, currency, weight_kg,
        sku, status, published_at)
     values ($1, $2, 'Synthetic fulfilment product', '01900000-0000-7000-8000-00000000c001',
             $3, 'NGN', 1.500, $4, 'PUBLISHED', now())
     returning id`,
    [storeId, `Indigo Basket ${label}`, options.price ?? "25000.0000", `SKU-${label}-${RUN}`],
  )
  const productId = product.rows[0]!.id
  await db.query(
    `insert into market.inventory (product_id, available_quantity)
     values ($1, $2)`,
    [productId, options.stock],
  )
  return productId
}

async function seedOrder(input: {
  readonly buyerAccountId: string
  readonly storeId: string
  readonly items: readonly { readonly productId: string; readonly quantity: number }[]
  readonly status?: "PAID" | "PENDING_PAYMENT"
}): Promise<string> {
  let itemSubtotalMinor = 0n
  const lines: {
    productId: string
    quantity: number
    unitPrice: string
    lineSubtotal: string
  }[] = []
  for (const item of input.items) {
    const product = await db.query<{ price_amount: string }>(
      "select price_amount::text as price_amount from market.products where id = $1",
      [item.productId],
    )
    const unitPrice = product.rows[0]!.price_amount
    const [whole = "0", fraction = ""] = unitPrice.split(".")
    const unitMinor = BigInt(whole) * 10_000n + BigInt(fraction.padEnd(4, "0").slice(0, 4))
    const lineMinor = unitMinor * BigInt(item.quantity)
    itemSubtotalMinor += lineMinor
    lines.push({
      productId: item.productId,
      quantity: item.quantity,
      unitPrice,
      lineSubtotal: `${lineMinor / 10_000n}.${(lineMinor % 10_000n).toString().padStart(4, "0")}`,
    })
  }
  const itemSubtotal = `${itemSubtotalMinor / 10_000n}.${(itemSubtotalMinor % 10_000n).toString().padStart(4, "0")}`
  const deliveryFee = "700.0000"
  const buyerPaymentMinor = itemSubtotalMinor + 7_000_000n
  const buyerPayment = `${buyerPaymentMinor / 10_000n}.${(buyerPaymentMinor % 10_000n).toString().padStart(4, "0")}`
  const address = JSON.stringify({
    recipientName: "Amara Diallo",
    phone: "+2348000000000",
    addressLine1: "12 Marina Road",
    city: "Lagos",
    state: "Lagos",
    country: "NG",
  })
  await db.query("begin")
  let orderId = ""
  try {
    const order = await db.query<{ id: string }>(
      `insert into market.orders
         (buyer_account_id, store_id, item_subtotal, delivery_fee, buyer_payment,
          currency, delivery_address, delivery_distance_km, delivery_weight_kg,
          pickup_area, quoted_rider_payout)
       values ($1, $2, $3, $4, $5, 'NGN', $6::jsonb, 5.000, 1.500, 'Lagos Storefront', 560.0000)
       returning id`,
      [input.buyerAccountId, input.storeId, itemSubtotal, deliveryFee, buyerPayment, address],
    )
    orderId = order.rows[0]!.id
    for (const line of lines) {
      await db.query(
        `insert into market.order_items (order_id, product_id, quantity)
         values ($1, $2, $3)`,
        [orderId, line.productId, line.quantity],
      )
    }
    if ((input.status ?? "PAID") === "PAID") {
      await db.query("update market.orders set status = 'PAID' where id = $1", [orderId])
    }
    await db.query("commit")
  } catch (error) {
    await db.query("rollback").catch(() => undefined)
    throw error
  }
  return orderId
}

async function auditCount(action: string, targetId: string): Promise<number> {
  const result = await db.query<{ count: number }>(
    `select count(*)::int as count from platform.audit_log
      where action = $1 and target_id = $2`,
    [action, targetId],
  )
  return result.rows[0]!.count
}

async function orderOutbox(orderId: string) {
  const result = await db.query<{
    event_type: string
    aggregate_type: string
    aggregate_id: string
    payload: Record<string, unknown>
  }>(
    `select event_type, aggregate_type, aggregate_id, payload
       from platform.outbox
      where aggregate_type = 'market_order' and aggregate_id = $1
      order by occurred_at asc, id asc`,
    [orderId],
  )
  return result.rows
}

async function withApiRole<T>(
  account: Account,
  work: (connection: import("pg").PoolClient) => Promise<T>,
): Promise<T> {
  const connection = await pool.connect()
  try {
    await connection.query("begin")
    await connection.query("set local role hivorr_api")
    await connection.query("select platform.set_identity_context($1, $2)", [
      account.accountId,
      account.userId,
    ])
    const result = await work(connection)
    await connection.query("rollback")
    return result
  } catch (error) {
    await connection.query("rollback").catch(() => undefined)
    throw error
  } finally {
    connection.release()
  }
}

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
  await db.query("grant hivorr_worker to postgres with set true")
  pool = new Pool({ connectionString: url.toString(), max: 16 })
}, 180_000)

afterAll(async () => {
  if (pool) await pool.end()
  if (db) await db.end()
  if (admin) {
    await admin.query(`drop database if exists "${databaseName}" with (force)`)
    await admin.end()
  }
}, 30_000)

describeIntegration("commerce fulfilment and seller order operations integration", () => {
  it("runs concurrent last-unit acceptance, dispatch readiness/rider assignment, immutable invoice issuance and RLS/audit checks", async () => {
    const seller = await seedSeller("flow")
    const buyer = await seedBuyer("flow")
    const outsider = await seedAccount("flow-outsider")
    const provider = await seedProvider("flow")
    const sellerActor = actorFor(seller.account)
    const buyerActor = actorFor(buyer)
    const productId = await seedProduct(seller.storeId, "flow", { stock: 1 })
    const orderOne = await seedOrder({
      buyerAccountId: buyer.accountId,
      storeId: seller.storeId,
      items: [{ productId, quantity: 1 }],
    })
    const orderTwo = await seedOrder({
      buyerAccountId: buyer.accountId,
      storeId: seller.storeId,
      items: [{ productId, quantity: 1 }],
    })
    const sellerOrders = sellerOrdersService()
    const invoices = invoicesService()

    const settled = await Promise.allSettled([
      sellerOrders.accept({ ...sellerActor, orderId: orderOne }),
      sellerOrders.accept({ ...sellerActor, orderId: orderTwo }),
    ])
    const fulfilled = settled.filter(
      (entry): entry is PromiseFulfilledResult<Awaited<ReturnType<typeof sellerOrders.accept>>> =>
        entry.status === "fulfilled",
    )
    const rejected = settled.filter(
      (entry): entry is PromiseRejectedResult => entry.status === "rejected",
    )
    expect(fulfilled).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    expect(rejected[0]!.reason).toMatchObject({ code: "CONFLICT", statusCode: 409 })
    const winnerOrderId = fulfilled[0]!.value.id
    const loserOrderId = winnerOrderId === orderOne ? orderTwo : orderOne
    const accepted = fulfilled[0]!.value
    expect(accepted).toMatchObject({
      status: "ACCEPTED",
      fulfilment: { status: "ACCEPTED" },
      invoice: null,
    })

    const inventoryAfterAccept = await db.query<{
      available_quantity: number
      reserved_quantity: number
    }>(`select available_quantity, reserved_quantity from market.inventory where product_id = $1`, [
      productId,
    ])
    expect(inventoryAfterAccept.rows[0]).toEqual({
      available_quantity: 0,
      reserved_quantity: 1,
    })
    const loser = await db.query<{ status: string }>(
      "select status from market.orders where id = $1",
      [loserOrderId],
    )
    expect(loser.rows[0]?.status).toBe("PAID")
    const loserFulfilments = await db.query<{ count: number }>(
      "select count(*)::int as count from market.fulfilments where order_id = $1",
      [loserOrderId],
    )
    expect(loserFulfilments.rows[0]?.count).toBe(0)
    const movements = await db.query<{
      movement_type: string
      quantity: number
      available_delta: number
      reserved_delta: number
      actor_account_id: string
    }>(
      `select movement_type, quantity, available_delta, reserved_delta, actor_account_id
         from market.inventory_movements
        where order_id = $1`,
      [winnerOrderId],
    )
    expect(movements.rows).toEqual([
      {
        movement_type: "RESERVATION",
        quantity: 1,
        available_delta: -1,
        reserved_delta: 1,
        actor_account_id: seller.account.accountId,
      },
    ])
    expect(await auditCount("market.order_accepted", winnerOrderId)).toBe(1)
    expect(await auditCount("market.order_accepted", loserOrderId)).toBe(0)

    const acceptedAudit = await db.query<{
      capability: string | null
      after_summary: Record<string, unknown>
    }>(
      `select capability, after_summary from platform.audit_log
        where action = 'market.order_accepted' and target_id = $1`,
      [winnerOrderId],
    )
    expect(acceptedAudit.rows[0]).toMatchObject({
      capability: "market.order.fulfil",
      after_summary: {
        status: "ACCEPTED",
        fulfilmentStatus: "ACCEPTED",
        reservedUnits: 1,
        storeId: seller.storeId,
      },
    })
    const acceptedOutbox = await orderOutbox(winnerOrderId)
    expect(acceptedOutbox.map((event) => event.event_type)).toEqual(["market.order_accepted"])
    expect(JSON.stringify(acceptedAudit.rows)).not.toContain("12 Marina Road")
    expect(JSON.stringify(acceptedAudit.rows)).not.toContain("+2348000000000")
    expect(JSON.stringify(acceptedOutbox)).not.toContain("12 Marina Road")
    expect(JSON.stringify(acceptedOutbox)).not.toContain("+2348000000000")

    const ready = await sellerOrders.markReady({
      ...sellerActor,
      orderId: winnerOrderId,
    })
    expect(ready).toMatchObject({
      status: "READY_FOR_DISPATCH",
      fulfilment: { status: "READY_FOR_DISPATCH" },
    })
    const inventoryAfterReady = await db.query<{
      available_quantity: number
      reserved_quantity: number
    }>(`select available_quantity, reserved_quantity from market.inventory where product_id = $1`, [
      productId,
    ])
    expect(inventoryAfterReady.rows[0]).toEqual({
      available_quantity: 0,
      reserved_quantity: 0,
    })
    const readyOutbox = (await orderOutbox(winnerOrderId)).find(
      (event) => event.event_type === "market.order_ready_for_dispatch",
    )
    expect(readyOutbox?.payload).toMatchObject({
      orderId: winnerOrderId,
      status: "READY_FOR_DISPATCH",
      fulfilmentStatus: "READY_FOR_DISPATCH",
      committedUnits: 1,
      dispatchReady: true,
    })
    expect(await auditCount("market.order_ready_for_dispatch", winnerOrderId)).toBe(1)

    const broadcast = await dispatchService().broadcast({
      ...buyerActor,
      contextType: "order",
      contextId: winnerOrderId,
    })
    expect(broadcast.summary).toMatchObject({
      contextType: "order",
      contextId: winnerOrderId,
    })
    expect(broadcast.summary.offeredCount).toBeGreaterThanOrEqual(1)
    const offers = await db.query<{ id: string; provider_account_id: string }>(
      `select id, provider_account_id from logistics.assignments
        where context_type = 'order' and context_id = $1`,
      [winnerOrderId],
    )
    const providerOffer = offers.rows.find(
      (offer) => offer.provider_account_id === provider.accountId,
    )
    expect(providerOffer).toBeDefined()
    const acceptedAssignment = await assignmentService().accept({
      ...actorFor(provider),
      assignmentId: providerOffer!.id,
    })
    expect(acceptedAssignment.status).toBe("ACCEPTED")
    const dispatchedOrder = await db.query<{
      status: string
      rider_account_id: string
      dispatched_at: Date | null
    }>("select status, rider_account_id, dispatched_at from market.orders where id = $1", [
      winnerOrderId,
    ])
    expect(dispatchedOrder.rows[0]).toMatchObject({
      status: "DISPATCHED",
      rider_account_id: provider.accountId,
    })
    expect(dispatchedOrder.rows[0]?.dispatched_at).not.toBeNull()
    const dispatchedFulfilment = await db.query<{
      status: string
      dispatched_at: Date | null
    }>("select status, dispatched_at from market.fulfilments where order_id = $1", [winnerOrderId])
    expect(dispatchedFulfilment.rows[0]).toMatchObject({ status: "DISPATCHED" })
    expect(dispatchedFulfilment.rows[0]?.dispatched_at).not.toBeNull()
    expect(await auditCount("market.order_dispatched", winnerOrderId)).toBe(1)
    const dispatchOutbox = (await orderOutbox(winnerOrderId)).find(
      (event) => event.event_type === "market.order_dispatched",
    )
    expect(dispatchOutbox?.payload).toMatchObject({
      orderId: winnerOrderId,
      buyerAccountId: buyer.accountId,
      sellerAccountId: seller.account.accountId,
      storeId: seller.storeId,
      riderAccountId: provider.accountId,
      status: "DISPATCHED",
    })
    expect(await auditCount("logistics.assignment_accepted", providerOffer!.id)).toBe(1)

    const journalBefore = await db.query<{ count: number }>(
      "select count(*)::int as count from finance.journal_entries",
    )
    const issued = await invoices.issue({ ...sellerActor, orderId: winnerOrderId })
    expect(issued).toMatchObject({
      orderId: winnerOrderId,
      storeId: seller.storeId,
      sellerAccountId: seller.account.accountId,
      currency: "NGN",
      itemSubtotal: "25000.0000",
      deliveryFee: "700.0000",
      buyerPayment: "25700.0000",
    })
    expect(issued.reference).toBe(`INV-${winnerOrderId.replace(/-/g, "").toUpperCase()}`)
    const orderWithReference = await db.query<{ invoice_reference: string | null }>(
      "select invoice_reference from market.orders where id = $1",
      [winnerOrderId],
    )
    expect(orderWithReference.rows[0]?.invoice_reference).toBe(issued.reference)
    expect(await auditCount("market.invoice_issued", issued.id)).toBe(1)
    const invoiceAudit = await db.query<{
      capability: string | null
      after_summary: Record<string, unknown>
    }>(
      `select capability, after_summary from platform.audit_log
        where action = 'market.invoice_issued' and target_id = $1`,
      [issued.id],
    )
    expect(invoiceAudit.rows[0]).toMatchObject({
      capability: "market.invoice.issue",
      after_summary: {
        orderId: winnerOrderId,
        storeId: seller.storeId,
        reference: issued.reference,
        currency: "NGN",
        itemSubtotal: "25000.0000",
        deliveryFee: "700.0000",
        buyerPayment: "25700.0000",
      },
    })
    const invoiceOutbox = await db.query<{ payload: Record<string, unknown> }>(
      `select payload from platform.outbox
        where aggregate_type = 'market_invoice' and aggregate_id = $1`,
      [issued.id],
    )
    expect(invoiceOutbox.rows[0]?.payload).toMatchObject({
      invoiceId: issued.id,
      orderId: winnerOrderId,
      reference: issued.reference,
      sellerAccountId: seller.account.accountId,
      buyerAccountId: buyer.accountId,
      itemSubtotal: "25000.0000",
      deliveryFee: "700.0000",
      buyerPayment: "25700.0000",
    })
    expect(JSON.stringify(invoiceAudit.rows)).not.toContain("12 Marina Road")
    expect(JSON.stringify(invoiceOutbox.rows)).not.toContain("+2348000000000")

    const invoiceAuditCount = await auditCount("market.invoice_issued", issued.id)
    const replayInvoice = await invoices.issue({ ...sellerActor, orderId: winnerOrderId })
    expect(replayInvoice).toEqual(issued)
    expect(await auditCount("market.invoice_issued", issued.id)).toBe(invoiceAuditCount)

    const buyerDetail = await buyerOrdersService().getDetail({
      ...buyerActor,
      orderId: winnerOrderId,
    })
    expect(buyerDetail.invoiceReference).toBe(issued.reference)

    await expect(
      db.query("update market.invoices set reference = 'INV-CHANGED' where id = $1", [issued.id]),
    ).rejects.toMatchObject({ code: "42501" })
    await expect(
      db.query("update market.orders set invoice_reference = 'INV-CHANGED' where id = $1", [
        winnerOrderId,
      ]),
    ).rejects.toMatchObject({ code: "23514" })
    const unchanged = await db.query<{ reference: string }>(
      "select reference from market.invoices where id = $1",
      [issued.id],
    )
    expect(unchanged.rows[0]?.reference).toBe(issued.reference)

    // Seller reads are owner-scoped; buyers/outsiders/other sellers get not-found.
    await expectFailure(
      sellerOrders.getOrder({ ...actorFor(buyer), orderId: winnerOrderId }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      sellerOrders.getOrder({ ...actorFor(outsider), orderId: winnerOrderId }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      invoices.getInvoice({ ...actorFor(buyer), orderId: winnerOrderId }),
      "NOT_FOUND",
      404,
    )
    const sellerDetail = await sellerOrders.getOrder({
      ...sellerActor,
      orderId: winnerOrderId,
    })
    expect(sellerDetail).toMatchObject({
      id: winnerOrderId,
      status: "DISPATCHED",
      invoiceReference: issued.reference,
      invoice: issued,
      fulfilment: { status: "DISPATCHED" },
    })
    expect(sellerDetail.deliveryAddress.addressLine1).toBe("12 Marina Road")
    const sellerList = await sellerOrders.listMine({ ...sellerActor, limit: 10 })
    expect(sellerList.data.map((order) => order.id)).toContain(winnerOrderId)
    expect(JSON.stringify(sellerList)).not.toContain("12 Marina Road")
    expect(JSON.stringify(sellerList)).not.toContain("+2348000000000")
    const sellerEvents = await sellerOrders.listEvents({
      ...sellerActor,
      orderId: winnerOrderId,
    })
    expect(sellerEvents.map((event) => event.status)).toEqual([
      "ACCEPTED",
      "READY_FOR_DISPATCH",
      "DISPATCHED",
    ])

    const outsiderOrders = await withApiRole(outsider, (connection) =>
      connection.query<{ count: number }>(
        "select count(*)::int as count from market.orders where id = $1",
        [winnerOrderId],
      ),
    )
    expect(outsiderOrders.rows[0]?.count).toBe(0)
    const outsiderMovements = await withApiRole(outsider, (connection) =>
      connection.query<{ count: number }>(
        "select count(*)::int as count from market.inventory_movements",
      ),
    )
    expect(outsiderMovements.rows[0]?.count).toBe(0)
    const sellerMovements = await withApiRole(seller.account, (connection) =>
      connection.query<{ count: number }>(
        "select count(*)::int as count from market.inventory_movements where order_id = $1",
        [winnerOrderId],
      ),
    )
    expect(sellerMovements.rows[0]?.count).toBe(2)
    const buyerMovements = await withApiRole(buyer, (connection) =>
      connection.query<{ count: number }>(
        "select count(*)::int as count from market.inventory_movements",
      ),
    )
    expect(buyerMovements.rows[0]?.count).toBe(0)

    const journalAfter = await db.query<{ count: number }>(
      "select count(*)::int as count from finance.journal_entries",
    )
    expect(journalAfter.rows[0]?.count).toBe(journalBefore.rows[0]?.count)
  })

  it("releases reserved/committed stock on pre-dispatch buyer and seller cancellation and refuses post-dispatch cancellation", async () => {
    const seller = await seedSeller("cancel")
    const buyer = await seedBuyer("cancel")
    const sellerActor = actorFor(seller.account)
    const buyerActor = actorFor(buyer)
    const productId = await seedProduct(seller.storeId, "cancel", { stock: 5 })
    const sellerOrders = sellerOrdersService()
    const buyerOrders = buyerOrdersService()
    const journalBefore = await db.query<{ count: number }>(
      "select count(*)::int as count from finance.journal_entries",
    )

    const buyCancelOrder = await seedOrder({
      buyerAccountId: buyer.accountId,
      storeId: seller.storeId,
      items: [{ productId, quantity: 2 }],
    })
    await sellerOrders.accept({ ...sellerActor, orderId: buyCancelOrder })
    expect(
      (
        await db.query<{ available_quantity: number; reserved_quantity: number }>(
          "select available_quantity, reserved_quantity from market.inventory where product_id = $1",
          [productId],
        )
      ).rows[0],
    ).toEqual({ available_quantity: 3, reserved_quantity: 2 })
    const buyerCancelled = await buyerOrders.cancel({
      ...buyerActor,
      orderId: buyCancelOrder,
      reason: "Changed my mind before dispatch",
    })
    expect(buyerCancelled.status).toBe("CANCELLED")
    expect(buyerCancelled.cancelledAt).not.toBeNull()
    expect(
      (
        await db.query<{ available_quantity: number; reserved_quantity: number }>(
          "select available_quantity, reserved_quantity from market.inventory where product_id = $1",
          [productId],
        )
      ).rows[0],
    ).toEqual({ available_quantity: 5, reserved_quantity: 0 })
    const buyerCancelAudit = await db.query<{
      after_summary: Record<string, unknown>
    }>(
      `select after_summary from platform.audit_log
        where action = 'market.order_cancelled' and target_id = $1`,
      [buyCancelOrder],
    )
    expect(buyerCancelAudit.rows[0]?.after_summary).toMatchObject({
      cancelledBy: "buyer",
      beforeDispatch: true,
      refundRoute: "FULL_REFUND",
      stockReleasedUnits: 2,
    })
    const buyerCancelOutbox = (await orderOutbox(buyCancelOrder)).find(
      (event) => event.event_type === "market.order_cancelled",
    )
    expect(buyerCancelOutbox?.payload).toMatchObject({
      orderId: buyCancelOrder,
      cancelledBy: "buyer",
      refundRoute: "FULL_REFUND",
      stockReleasedUnits: 2,
    })

    const sellerCancelOrder = await seedOrder({
      buyerAccountId: buyer.accountId,
      storeId: seller.storeId,
      items: [{ productId, quantity: 2 }],
    })
    await sellerOrders.accept({ ...sellerActor, orderId: sellerCancelOrder })
    await sellerOrders.markReady({ ...sellerActor, orderId: sellerCancelOrder })
    expect(
      (
        await db.query<{ available_quantity: number; reserved_quantity: number }>(
          "select available_quantity, reserved_quantity from market.inventory where product_id = $1",
          [productId],
        )
      ).rows[0],
    ).toEqual({ available_quantity: 3, reserved_quantity: 0 })
    const sellerCancelled = await sellerOrders.cancel({
      ...sellerActor,
      orderId: sellerCancelOrder,
      reason: "Cannot pack in time",
    })
    expect(sellerCancelled).toMatchObject({
      status: "CANCELLED",
      fulfilment: { status: "CANCELLED" },
    })
    expect(
      (
        await db.query<{ available_quantity: number; reserved_quantity: number }>(
          "select available_quantity, reserved_quantity from market.inventory where product_id = $1",
          [productId],
        )
      ).rows[0],
    ).toEqual({ available_quantity: 5, reserved_quantity: 0 })
    const sellerMovements = await db.query<{
      movement_type: string
      available_delta: number
      reserved_delta: number
    }>(
      `select movement_type, available_delta, reserved_delta
         from market.inventory_movements
        where order_id = $1 order by created_at asc, id asc`,
      [sellerCancelOrder],
    )
    expect(sellerMovements.rows).toEqual([
      { movement_type: "RESERVATION", available_delta: -2, reserved_delta: 2 },
      { movement_type: "COMMIT", available_delta: 0, reserved_delta: -2 },
      { movement_type: "RELEASE", available_delta: 2, reserved_delta: 0 },
    ])
    expect(await auditCount("market.order_cancelled", sellerCancelOrder)).toBe(1)

    const dispatchedSeller = await seedSeller("cancel-dispatched")
    const provider = await seedProvider("cancel-dispatched")
    const dispatchedProduct = await seedProduct(dispatchedSeller.storeId, "cancel-dispatched", {
      stock: 2,
    })
    const dispatchedOrder = await seedOrder({
      buyerAccountId: buyer.accountId,
      storeId: dispatchedSeller.storeId,
      items: [{ productId: dispatchedProduct, quantity: 1 }],
    })
    const dispatchedSellerActor = actorFor(dispatchedSeller.account)
    await sellerOrders.accept({ ...dispatchedSellerActor, orderId: dispatchedOrder })
    await sellerOrders.markReady({ ...dispatchedSellerActor, orderId: dispatchedOrder })
    const broadcast = await dispatchService().broadcast({
      ...buyerActor,
      contextType: "order",
      contextId: dispatchedOrder,
    })
    expect(broadcast.summary.offeredCount).toBeGreaterThanOrEqual(1)
    const offers = await db.query<{ id: string; provider_account_id: string }>(
      `select id, provider_account_id from logistics.assignments
        where context_type = 'order' and context_id = $1`,
      [dispatchedOrder],
    )
    const providerOffer = offers.rows.find(
      (offer) => offer.provider_account_id === provider.accountId,
    )
    expect(providerOffer).toBeDefined()
    await assignmentService().accept({
      ...actorFor(provider),
      assignmentId: providerOffer!.id,
    })
    const cancelledBefore = await auditCount("market.order_cancelled", dispatchedOrder)
    await expectFailure(
      sellerOrders.cancel({
        ...dispatchedSellerActor,
        orderId: dispatchedOrder,
        reason: "Too late",
      }),
      "CANCELLATION_NOT_PERMITTED",
      409,
    )
    await expectFailure(
      buyerOrders.cancel({
        ...buyerActor,
        orderId: dispatchedOrder,
        reason: "Too late",
      }),
      "CANCELLATION_NOT_PERMITTED",
      409,
    )
    expect(await auditCount("market.order_cancelled", dispatchedOrder)).toBe(cancelledBefore)
    expect(
      (
        await db.query<{ status: string }>("select status from market.orders where id = $1", [
          dispatchedOrder,
        ])
      ).rows[0]?.status,
    ).toBe("DISPATCHED")

    const journalAfter = await db.query<{ count: number }>(
      "select count(*)::int as count from finance.journal_entries",
    )
    expect(journalAfter.rows[0]?.count).toBe(journalBefore.rows[0]?.count)
  })

  it("keeps open orders completable after Sell deactivation while blocking new work and lane-revoked writes", async () => {
    const seller = await seedSeller("g0-09")
    const buyer = await seedBuyer("g0-09")
    const sellerActor = actorFor(seller.account)
    const productId = await seedProduct(seller.storeId, "g0-09", { stock: 10 })
    const sellerOrders = sellerOrdersService()
    const invoices = invoicesService()

    const openOrder = await seedOrder({
      buyerAccountId: buyer.accountId,
      storeId: seller.storeId,
      items: [{ productId, quantity: 1 }],
    })
    const blockedNewOrder = await seedOrder({
      buyerAccountId: buyer.accountId,
      storeId: seller.storeId,
      items: [{ productId, quantity: 1 }],
    })
    await sellerOrders.accept({ ...sellerActor, orderId: openOrder })

    await db.query(
      `update profile.activity_activations
          set state = 'INACTIVE', state_changed_at = now()
        where account_id = $1 and activity_id = 'market.sell'`,
      [seller.account.accountId],
    )
    try {
      await expectFailure(
        sellerOrders.accept({ ...sellerActor, orderId: blockedNewOrder }),
        "ACTIVITY_INACTIVE",
        403,
      )
      const blockedState = await db.query<{ status: string }>(
        "select status from market.orders where id = $1",
        [blockedNewOrder],
      )
      expect(blockedState.rows[0]?.status).toBe("PAID")
      const readable = await sellerOrders.getOrder({ ...sellerActor, orderId: openOrder })
      expect(readable.status).toBe("ACCEPTED")
      expect(
        (await sellerOrders.listMine({ ...sellerActor, limit: 10 })).data.map((o) => o.id),
      ).toContain(openOrder)
      const ready = await sellerOrders.markReady({ ...sellerActor, orderId: openOrder })
      expect(ready.status).toBe("READY_FOR_DISPATCH")
      const invoice = await invoices.issue({ ...sellerActor, orderId: openOrder })
      expect(invoice.orderId).toBe(openOrder)
    } finally {
      await db.query(
        `update profile.activity_activations
            set state = 'ACTIVE', state_changed_at = now()
          where account_id = $1 and activity_id = 'market.sell'`,
        [seller.account.accountId],
      )
    }

    const revokedOrder = await seedOrder({
      buyerAccountId: buyer.accountId,
      storeId: seller.storeId,
      items: [{ productId, quantity: 1 }],
    })
    await sellerOrders.accept({ ...sellerActor, orderId: revokedOrder })
    await db.query(
      `update profile.verification_cases
          set state = 'EXPIRED'
        where account_id = $1 and lane = 'seller'`,
      [seller.account.accountId],
    )
    await expectFailure(
      sellerOrders.markReady({ ...sellerActor, orderId: revokedOrder }),
      "VERIFICATION_REQUIRED",
      403,
    )
    await expectFailure(
      invoices.issue({ ...sellerActor, orderId: revokedOrder }),
      "VERIFICATION_REQUIRED",
      403,
    )
    await expectFailure(sellerOrders.listMine(sellerActor), "VERIFICATION_REQUIRED", 403)

    const suspendedSeller = await seedSeller("suspended-store")
    const suspendedProduct = await seedProduct(suspendedSeller.storeId, "suspended", { stock: 2 })
    const suspendedOrder = await seedOrder({
      buyerAccountId: buyer.accountId,
      storeId: suspendedSeller.storeId,
      items: [{ productId: suspendedProduct, quantity: 1 }],
    })
    await db.query("update market.stores set status = 'SUSPENDED' where id = $1", [
      suspendedSeller.storeId,
    ])
    await expectFailure(
      sellerOrders.accept({ ...actorFor(suspendedSeller.account), orderId: suspendedOrder }),
      "INVALID_STATE_TRANSITION",
      409,
    )
    const suspendedInventory = await db.query<{
      available_quantity: number
      reserved_quantity: number
    }>("select available_quantity, reserved_quantity from market.inventory where product_id = $1", [
      suspendedProduct,
    ])
    expect(suspendedInventory.rows[0]).toEqual({ available_quantity: 2, reserved_quantity: 0 })
  })
})
