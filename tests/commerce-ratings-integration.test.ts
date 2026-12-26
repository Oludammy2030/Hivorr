import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext, TransactionOptions } from "../server/src/db/transaction"
import { ErrandsRatingsService } from "../server/src/modules/errands"
import { MarketRatingsService } from "../server/src/modules/market"

/**
 * Real PostgreSQL 17 integration for EP-04-040 (D-04-09): completed-only
 * order/errand ratings, allowed pair matrix, one rating per target role,
 * bounded integer scale and private-text guards, pair-specific double-blind
 * reveal, one immutable response, audited moderation, server-computed
 * aggregates over revealed non-moderated ratings only, and the 14-day window.
 * Skipped when no test database is configured.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
vi.setConfig({ testTimeout: 45_000 })
const databaseName = `hivorr_commerce_rating_test_${Date.now()}`
const RUN = Date.now()

const context = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-commerce-ratings",
  correlationId: "corr-commerce-ratings",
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
let rider: Account
let outsider: Account
let moderator: Account

function adapterFor() {
  return {
    withTransaction: async <T>(
      options: TransactionOptions,
      work: (transaction: TransactionContext) => Promise<T>,
    ): Promise<T> => {
      const connection = await pool.connect()
      try {
        await connection.query("begin")
        await connection.query("set local role hivorr_api")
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

function marketRatings(): MarketRatingsService {
  return new MarketRatingsService(adapterFor())
}

function errandRatings(): ErrandsRatingsService {
  return new ErrandsRatingsService(adapterFor())
}

function actorFor(account: Account) {
  return {
    accountId: account.accountId,
    userId: account.userId,
    context,
  }
}

async function seedAccount(label: string): Promise<Account> {
  const account = await db.query<{ id: string }>(
    `insert into identity.accounts (legal_name, kyc_tier, status)
     values ($1, 'tier_1', 'active')
     returning id`,
    [`Rating ${label}`],
  )
  const accountId = account.rows[0]!.id
  const user = await db.query<{ id: string }>(
    `insert into identity.users (account_id, email)
     values ($1, $2)
     returning id`,
    [accountId, `rating-${label}-${RUN}@example.test`],
  )
  return { accountId, userId: user.rows[0]!.id }
}

interface OrderFixture {
  readonly buyer: Account
  readonly seller: Account
  readonly rider: Account
  readonly storeId: string
  readonly productId: string
}

interface ErrandFixture {
  readonly requester: Account
  readonly rider: Account
}

let primaryOrderFixture: OrderFixture
let skuSequence = 0

async function seedOrderFixture(label: string): Promise<OrderFixture> {
  const buyerAcc = await seedAccount(`${label}-buyer`)
  const sellerAcc = await seedAccount(`${label}-seller`)
  const riderAcc = await seedAccount(`${label}-rider`)
  skuSequence += 1
  const store = await db.query<{ id: string }>(
    `insert into market.stores (owner_account_id, name, description)
     values ($1, $2, 'Synthetic rating integration store')
     returning id`,
    [sellerAcc.accountId, `Rating Store ${label}`],
  )
  const storeIdForFixture = store.rows[0]!.id
  const product = await db.query<{ id: string }>(
    `insert into market.products
       (store_id, seller_account_id, title, description, category_id,
        price_amount, currency, weight_kg, sku, status, published_at)
     values ($1, $2, 'Rating Basket', 'Synthetic rating product', $3,
             25000.0000, 'NGN', 1.500, $4, 'PUBLISHED', now())
     returning id`,
    [
      storeIdForFixture,
      sellerAcc.accountId,
      "01900000-0000-7000-8000-00000000c040",
      `RT-${skuSequence}-${label}`.slice(0, 64),
    ],
  )
  return {
    buyer: buyerAcc,
    seller: sellerAcc,
    rider: riderAcc,
    storeId: storeIdForFixture,
    productId: product.rows[0]!.id,
  }
}

async function seedErrandFixture(label: string): Promise<ErrandFixture> {
  const requesterAcc = await seedAccount(`${label}-requester`)
  const riderAcc = await seedAccount(`${label}-rider`)
  return { requester: requesterAcc, rider: riderAcc }
}

async function seedOrder(
  state: "COMPLETED" | "DELIVERED" | "CANCELLED",
  fixture: OrderFixture = primaryOrderFixture,
): Promise<string> {
  await db.query("begin")
  try {
    const inserted = await db.query<{ id: string }>(
      `insert into market.orders
         (buyer_account_id, store_id, item_subtotal, delivery_fee, buyer_payment,
          currency, delivery_address)
       values ($1, $2, 25000.0000, 0.0000, 25000.0000, 'NGN', '{}'::jsonb)
       returning id`,
      [fixture.buyer.accountId, fixture.storeId],
    )
    const orderId = inserted.rows[0]!.id
    await db.query(
      "insert into market.order_items (order_id, product_id, quantity) values ($1, $2, 1)",
      [orderId, fixture.productId],
    )
    if (state === "CANCELLED") {
      await db.query("update market.orders set status = 'CANCELLED' where id = $1", [orderId])
    } else {
      for (const next of [
        "PAID",
        "ACCEPTED",
        "READY_FOR_DISPATCH",
        "DISPATCHED",
        "DELIVERED",
        ...(state === "COMPLETED" ? ["COMPLETED"] : []),
      ]) {
        if (next === "DISPATCHED") {
          await db.query(
            "update market.orders set status = 'DISPATCHED', rider_account_id = $2 where id = $1",
            [orderId, fixture.rider.accountId],
          )
        } else {
          await db.query("update market.orders set status = $2 where id = $1", [orderId, next])
        }
      }
    }
    await db.query("commit")
    return orderId
  } catch (error) {
    await db.query("rollback").catch(() => undefined)
    throw error
  }
}

async function seedErrand(
  state: "COMPLETED" | "DELIVERED",
  fixture: ErrandFixture,
): Promise<string> {
  await db.query("begin")
  try {
    const inserted = await db.query<{ id: string }>(
      `insert into errands.errand_requests
         (requester_account_id, title, pickup_area, dropoff_area, weight_kg, currency)
       values ($1, 'Rating integration errand', 'Lagos, Lagos', 'Abuja, FCT', 1.500, 'NGN')
       returning id`,
      [fixture.requester.accountId],
    )
    const errandId = inserted.rows[0]!.id
    await db.query(
      `update errands.errand_requests
          set status = 'SUBMITTED', distance_km = 5.000,
              quoted_fee_amount = 700.0000, quoted_rider_payout = 560.0000
        where id = $1`,
      [errandId],
    )
    await db.query(
      `update errands.errand_requests
          set status = 'ASSIGNED', assigned_provider_account_id = $2
        where id = $1`,
      [errandId, fixture.rider.accountId],
    )
    for (const next of [
      "IN_PROGRESS",
      "DELIVERED",
      ...(state === "COMPLETED" ? ["COMPLETED"] : []),
    ]) {
      await db.query("update errands.errand_requests set status = $2 where id = $1", [
        errandId,
        next,
      ])
    }
    await db.query("commit")
    return errandId
  } catch (error) {
    await db.query("rollback").catch(() => undefined)
    throw error
  }
}

async function rawFailure(promise: Promise<unknown>) {
  try {
    await promise
  } catch (error) {
    return error as { code?: string; message?: string }
  }
  throw new Error("expected the database statement to fail")
}

async function auditCountFor(action: string, targetId: string): Promise<number> {
  const result = await db.query<{ count: number }>(
    `select count(*)::int as count from platform.audit_log
      where action = $1 and target_id = $2`,
    [action, targetId],
  )
  return result.rows[0]!.count
}

async function outboxEventsFor(targetId: string, eventType: string) {
  const result = await db.query<{
    event_type: string
    aggregate_type: string
    payload: Record<string, unknown>
  }>(
    `select event_type, aggregate_type, payload
       from platform.outbox
      where aggregate_id = $1 and event_type = $2
      order by occurred_at asc, id asc`,
    [targetId, eventType],
  )
  return result.rows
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
  pool = new Pool({ connectionString: url.toString(), max: 16 })

  primaryOrderFixture = await seedOrderFixture("primary")
  buyer = primaryOrderFixture.buyer
  seller = primaryOrderFixture.seller
  rider = primaryOrderFixture.rider
  outsider = await seedAccount("outsider")
  moderator = await seedAccount("moderator")
  await db.query(
    `insert into admin.permission_grants (user_id, permission_key, scope_type, reason)
     values ($1, 'admin.dispute.resolve', 'platform', 'rating integration moderator probe')`,
    [moderator.userId],
  )
}, 180_000)

afterAll(async () => {
  if (pool) await pool.end()
  if (db) await db.end()
  if (admin) {
    await admin.query(`drop database if exists "${databaseName}" with (force)`)
    await admin.end()
  }
}, 30_000)

describeIntegration("EP-04-040 commerce and errand ratings integration", () => {
  it("enforces completed-only, pair matrix, one rating per target role, bounds and private-text guards", async () => {
    const completedOrderId = await seedOrder("COMPLETED")
    const deliveredOrderId = await seedOrder("DELIVERED")
    const cancelledOrderId = await seedOrder("CANCELLED")
    const ratings = marketRatings()
    const buyerActor = actorFor(buyer)
    const sellerActor = actorFor(seller)
    const riderActor = actorFor(rider)
    const outsiderActor = actorFor(outsider)

    const view = await ratings.listOrderRatings({ ...buyerActor, orderId: completedOrderId })
    expect(view).toMatchObject({
      contextType: "order",
      contextId: completedOrderId,
      contextStatus: "COMPLETED",
      windowOpen: true,
      canSubmit: true,
      availableTargetRoles: ["seller", "rider"],
      myRatings: [],
      receivedRatings: [],
    })
    expect(view.completedAt).not.toBeNull()
    expect(view.ratingWindowClosesAt).not.toBeNull()

    for (const incompleteId of [deliveredOrderId, cancelledOrderId]) {
      await expect(
        ratings.submitOrderRating({
          ...buyerActor,
          orderId: incompleteId,
          targetRole: "seller",
          rating: 5,
        }),
      ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })
    }

    for (const invalidRating of [0, 6, 4.5]) {
      await expect(
        ratings.submitOrderRating({
          ...buyerActor,
          orderId: completedOrderId,
          targetRole: "seller",
          rating: invalidRating,
        }),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    for (const disallowedComment of [
      "See private-documents/market/evidence",
      "Contact buyer@example.test",
      "Deliver to 12 Marina Road",
      "Link https://storage.example/signed",
      "x".repeat(2001),
    ]) {
      await expect(
        ratings.submitOrderRating({
          ...buyerActor,
          orderId: completedOrderId,
          targetRole: "seller",
          rating: 5,
          comment: disallowedComment,
        }),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }

    const buyerSeller = await ratings.submitOrderRating({
      ...buyerActor,
      orderId: completedOrderId,
      targetRole: "seller",
      rating: 5,
      comment: "  Well packed  ",
    })
    expect(buyerSeller).toMatchObject({
      contextType: "order",
      contextId: completedOrderId,
      raterAccountId: buyer.accountId,
      raterRole: "buyer",
      targetAccountId: seller.accountId,
      targetRole: "seller",
      rating: 5,
      comment: "Well packed",
      status: "SUBMITTED",
      revealedAt: null,
      moderatedAt: null,
      moderationReason: null,
      response: null,
    })
    await expect(
      ratings.submitOrderRating({
        ...buyerActor,
        orderId: completedOrderId,
        targetRole: "seller",
        rating: 4,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })

    const buyerRider = await ratings.submitOrderRating({
      ...buyerActor,
      orderId: completedOrderId,
      targetRole: "rider",
      rating: 4,
      comment: "Careful delivery",
    })
    expect(buyerRider).toMatchObject({
      raterRole: "buyer",
      targetAccountId: rider.accountId,
      targetRole: "rider",
      status: "SUBMITTED",
    })
    const buyerAfter = await ratings.listOrderRatings({ ...buyerActor, orderId: completedOrderId })
    expect(buyerAfter.myRatings).toHaveLength(2)
    expect(buyerAfter.availableTargetRoles).toEqual([])
    expect(buyerAfter.canSubmit).toBe(false)

    for (const invalid of [
      { ...sellerActor, orderId: completedOrderId, targetRole: "rider", rating: 4 },
      { ...riderActor, orderId: completedOrderId, targetRole: "seller", rating: 4 },
      { ...buyerActor, orderId: completedOrderId, targetRole: "buyer", rating: 4 },
      { ...sellerActor, orderId: completedOrderId, targetRole: "seller", rating: 4 },
    ]) {
      await expect(ratings.submitOrderRating(invalid)).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    await expect(
      ratings.listOrderRatings({ ...outsiderActor, orderId: completedOrderId }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      ratings.submitOrderRating({
        ...outsiderActor,
        orderId: completedOrderId,
        targetRole: "seller",
        rating: 5,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("reveals per pair when both sides submit and permits one immutable response", async () => {
    const orderId = await seedOrder("COMPLETED")
    const ratings = marketRatings()
    const buyerActor = actorFor(buyer)
    const sellerActor = actorFor(seller)
    const riderActor = actorFor(rider)
    const outsiderActor = actorFor(outsider)

    const buyerSeller = await ratings.submitOrderRating({
      ...buyerActor,
      orderId,
      targetRole: "seller",
      rating: 5,
      comment: "Well packed",
    })
    const buyerRider = await ratings.submitOrderRating({
      ...buyerActor,
      orderId,
      targetRole: "rider",
      rating: 4,
      comment: "Careful delivery",
    })
    expect(buyerSeller.status).toBe("SUBMITTED")
    expect(buyerRider.status).toBe("SUBMITTED")

    const sellerBefore = await ratings.listOrderRatings({ ...sellerActor, orderId })
    expect(sellerBefore.receivedRatings).toEqual([])
    expect(sellerBefore.myRatings).toEqual([])
    expect(sellerBefore.canSubmit).toBe(true)
    expect(sellerBefore.availableTargetRoles).toEqual(["buyer"])
    const riderBefore = await ratings.listOrderRatings({ ...riderActor, orderId })
    expect(riderBefore.receivedRatings).toEqual([])
    expect(riderBefore.myRatings).toEqual([])
    expect(riderBefore.canSubmit).toBe(true)
    expect(riderBefore.availableTargetRoles).toEqual(["buyer"])

    const sellerBuyer = await ratings.submitOrderRating({
      ...sellerActor,
      orderId,
      targetRole: "buyer",
      rating: 4,
      comment: "Paid promptly",
    })
    expect(sellerBuyer).toMatchObject({
      raterRole: "seller",
      targetAccountId: buyer.accountId,
      targetRole: "buyer",
      rating: 4,
      status: "REVEALED",
    })
    expect(sellerBuyer.revealedAt).not.toBeNull()

    const sellerAfter = await ratings.listOrderRatings({ ...sellerActor, orderId })
    expect(sellerAfter.receivedRatings).toHaveLength(1)
    expect(sellerAfter.receivedRatings[0]).toMatchObject({
      id: buyerSeller.id,
      raterAccountId: buyer.accountId,
      raterRole: "buyer",
      rating: 5,
      comment: "Well packed",
      status: "REVEALED",
    })
    expect(sellerAfter.myRatings.map((entry) => entry.id)).toEqual([sellerBuyer.id])
    expect(sellerAfter.canSubmit).toBe(false)

    const buyerAfterSellerPair = await ratings.listOrderRatings({ ...buyerActor, orderId })
    expect(
      buyerAfterSellerPair.myRatings.find((entry) => entry.id === buyerSeller.id)?.status,
    ).toBe("REVEALED")
    expect(buyerAfterSellerPair.myRatings.find((entry) => entry.id === buyerRider.id)?.status).toBe(
      "SUBMITTED",
    )
    expect(buyerAfterSellerPair.receivedRatings.map((entry) => entry.id)).toEqual([sellerBuyer.id])

    const riderBuyer = await ratings.submitOrderRating({
      ...riderActor,
      orderId,
      targetRole: "buyer",
      rating: 3,
      comment: "Smooth handoff",
    })
    expect(riderBuyer).toMatchObject({
      raterRole: "rider",
      targetAccountId: buyer.accountId,
      targetRole: "buyer",
      status: "REVEALED",
    })
    const buyerAfterRiderPair = await ratings.listOrderRatings({ ...buyerActor, orderId })
    expect(buyerAfterRiderPair.receivedRatings.map((entry) => entry.id).sort()).toEqual(
      [sellerBuyer.id, riderBuyer.id].sort(),
    )
    expect(buyerAfterRiderPair.myRatings.find((entry) => entry.id === buyerRider.id)?.status).toBe(
      "REVEALED",
    )
    const riderAfter = await ratings.listOrderRatings({ ...riderActor, orderId })
    expect(riderAfter.receivedRatings.map((entry) => entry.id)).toEqual([buyerRider.id])
    expect(riderAfter.receivedRatings[0]).toMatchObject({
      rating: 4,
      status: "REVEALED",
    })

    const response = await ratings.postOrderRatingResponse({
      ...sellerActor,
      ratingId: buyerSeller.id,
      body: "  Thank you for the kind feedback  ",
    })
    expect(response).toMatchObject({
      ratingId: buyerSeller.id,
      responderAccountId: seller.accountId,
      body: "Thank you for the kind feedback",
    })
    await expect(
      ratings.postOrderRatingResponse({
        ...sellerActor,
        ratingId: buyerSeller.id,
        body: "Second response",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    await expect(
      ratings.postOrderRatingResponse({
        ...riderActor,
        ratingId: buyerSeller.id,
        body: "Not the reviewed party",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    await expect(
      ratings.postOrderRatingResponse({
        ...outsiderActor,
        ratingId: buyerSeller.id,
        body: "Outsider response",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    for (const disallowedBody of [
      "See private-documents/market/proof",
      "Email seller@example.test",
      "Deliver to 12 Marina Road",
    ]) {
      await expect(
        ratings.postOrderRatingResponse({
          ...riderActor,
          ratingId: buyerRider.id,
          body: disallowedBody,
        }),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    const responseDetail = await ratings.listOrderRatings({ ...sellerActor, orderId })
    expect(
      responseDetail.receivedRatings.find((entry) => entry.id === buyerSeller.id)?.response,
    ).toMatchObject({ body: "Thank you for the kind feedback" })

    const hiddenOrderId = await seedOrder("COMPLETED")
    const hiddenRating = await ratings.submitOrderRating({
      ...buyerActor,
      orderId: hiddenOrderId,
      targetRole: "seller",
      rating: 5,
    })
    await expect(
      ratings.postOrderRatingResponse({
        ...sellerActor,
        ratingId: hiddenRating.id,
        body: "Response before reveal",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const immutableContent = await rawFailure(
      db.query("update market.order_ratings set rating = 1 where id = $1", [buyerSeller.id]),
    )
    expect(immutableContent.code).toBe("23514")
    expect(immutableContent.message).toContain("rating_content_immutable")
    const immutableResponse = await rawFailure(
      db.query("update market.order_rating_responses set body = 'Edited' where id = $1", [
        response.id,
      ]),
    )
    expect(immutableResponse.code).toBe("42501")
    expect(immutableResponse.message).toContain("rating_response_append_only")
  })

  it("computes revealed aggregates, audits and outboxes mutations, and moderates with reason/audit", async () => {
    const fixture = await seedOrderFixture("aggregate")
    const { buyer, seller, rider } = fixture
    const orderId = await seedOrder("COMPLETED", fixture)
    const ratings = marketRatings()
    const buyerActor = actorFor(buyer)
    const sellerActor = actorFor(seller)
    const riderActor = actorFor(rider)
    const outsiderActor = actorFor(outsider)
    const moderatorActor = actorFor(moderator)

    const buyerSeller = await ratings.submitOrderRating({
      ...buyerActor,
      orderId,
      targetRole: "seller",
      rating: 5,
      comment: "Buyer seller comment token",
    })
    await ratings.submitOrderRating({
      ...buyerActor,
      orderId,
      targetRole: "rider",
      rating: 4,
      comment: "Buyer rider comment token",
    })
    await ratings.submitOrderRating({
      ...sellerActor,
      orderId,
      targetRole: "buyer",
      rating: 4,
    })
    await ratings.submitOrderRating({
      ...riderActor,
      orderId,
      targetRole: "buyer",
      rating: 3,
    })
    const response = await ratings.postOrderRatingResponse({
      ...sellerActor,
      ratingId: buyerSeller.id,
      body: "Response body token",
    })

    const sellerSummary = await ratings.getMarketRatingSummary({
      ...outsiderActor,
      targetAccountId: seller.accountId,
    })
    expect(sellerSummary.asSeller).toEqual({ ratingCount: 1, ratingAverage: 5 })
    expect(sellerSummary.asBuyer).toEqual({ ratingCount: 0, ratingAverage: null })
    expect(sellerSummary.asRider).toEqual({ ratingCount: 0, ratingAverage: null })
    const buyerSummary = await ratings.getMarketRatingSummary({
      ...buyerActor,
      targetAccountId: buyer.accountId,
    })
    expect(buyerSummary).toMatchObject({
      accountId: buyer.accountId,
      asBuyer: { ratingCount: 2, ratingAverage: 3.5 },
      asSeller: { ratingCount: 0, ratingAverage: null },
      asRider: { ratingCount: 0, ratingAverage: null },
    })
    const riderSummary = await ratings.getMarketRatingSummary({
      ...outsiderActor,
      targetAccountId: rider.accountId,
    })
    expect(riderSummary.asRider).toEqual({ ratingCount: 1, ratingAverage: 4 })

    const submittedAudits = await db.query<{ count: number }>(
      `select count(*)::int as count from platform.audit_log
        where action = 'commerce.rating_submitted'
          and target_id = any($1::text[])`,
      [[buyerSeller.id]],
    )
    expect(submittedAudits.rows[0]!.count).toBe(1)
    const revealAudits = await db.query<{ count: number }>(
      `select count(*)::int as count from platform.audit_log
        where action = 'commerce.rating_revealed'
          and target_id = $1`,
      [buyerSeller.id],
    )
    expect(revealAudits.rows[0]!.count).toBe(1)
    const submittedEvents = await outboxEventsFor(buyerSeller.id, "commerce.rating_submitted")
    expect(submittedEvents).toHaveLength(1)
    expect(submittedEvents[0]).toMatchObject({
      aggregate_type: "commerce_rating",
      payload: {
        ratingId: buyerSeller.id,
        contextType: "order",
        contextId: orderId,
        status: "SUBMITTED",
      },
    })
    const revealEvents = await outboxEventsFor(buyerSeller.id, "commerce.rating_revealed")
    expect(revealEvents).toHaveLength(1)
    expect(JSON.stringify(revealEvents[0]!.payload)).not.toContain("Buyer seller comment token")
    expect(JSON.stringify(submittedEvents[0]!.payload)).not.toContain("Buyer seller comment token")
    expect(revealEvents[0]!.payload).toMatchObject({ triggerReason: "BOTH_SUBMITTED" })
    const responseAudits = await auditCountFor("commerce.rating_response_posted", response.id)
    expect(responseAudits).toBe(1)
    expect(await outboxEventsFor(response.id, "commerce.rating_response_posted")).toHaveLength(1)

    await expect(
      ratings.moderateOrderRating({
        ...buyerActor,
        ratingId: buyerSeller.id,
        reason: "Abusive language",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    for (const invalidReason of ["ab", "See private-documents/market/evidence"]) {
      await expect(
        ratings.moderateOrderRating({
          ...moderatorActor,
          ratingId: buyerSeller.id,
          reason: invalidReason,
        }),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    const moderated = await ratings.moderateOrderRating({
      ...moderatorActor,
      ratingId: buyerSeller.id,
      reason: "  Abusive language  ",
    })
    expect(moderated).toMatchObject({
      id: buyerSeller.id,
      contextType: "order",
      contextId: orderId,
      rating: 5,
      comment: "Buyer seller comment token",
      status: "MODERATED",
      moderationReason: "Abusive language",
    })
    expect(moderated.moderatedAt).not.toBeNull()
    expect(moderated.revealedAt).not.toBeNull()
    const moderatedAudit = await db.query<{
      actor_type: string
      actor_id: string
      reason: string | null
      capability: string | null
      after_summary: Record<string, unknown>
    }>(
      `select actor_type, actor_id, reason, capability, after_summary
         from platform.audit_log
        where action = 'commerce.rating_moderated' and target_id = $1`,
      [buyerSeller.id],
    )
    expect(moderatedAudit.rowCount).toBe(1)
    expect(moderatedAudit.rows[0]).toMatchObject({
      actor_type: "user",
      actor_id: moderator.userId,
      reason: "Abusive language",
      capability: "admin.dispute.resolve",
      after_summary: {
        status: "MODERATED",
        contextType: "order",
        contextId: orderId,
      },
    })
    expect(await outboxEventsFor(buyerSeller.id, "commerce.rating_moderated")).toHaveLength(1)
    const repeated = await ratings.moderateOrderRating({
      ...moderatorActor,
      ratingId: buyerSeller.id,
      reason: "Abusive language",
    })
    expect(repeated.status).toBe("MODERATED")
    expect(await auditCountFor("commerce.rating_moderated", buyerSeller.id)).toBe(1)
    expect(await outboxEventsFor(buyerSeller.id, "commerce.rating_moderated")).toHaveLength(1)

    const sellerAfterModeration = await ratings.listOrderRatings({
      ...sellerActor,
      orderId,
    })
    expect(sellerAfterModeration.receivedRatings.map((entry) => entry.id)).not.toContain(
      buyerSeller.id,
    )
    expect(sellerAfterModeration.myRatings.map((entry) => entry.id)).toHaveLength(1)
    const buyerAfterModeration = await ratings.listOrderRatings({ ...buyerActor, orderId })
    const moderatedOwn = buyerAfterModeration.myRatings.find((entry) => entry.id === buyerSeller.id)
    expect(moderatedOwn).toMatchObject({
      status: "MODERATED",
      moderationReason: "Abusive language",
      response: { body: "Response body token" },
    })

    const sellerSummaryAfter = await ratings.getMarketRatingSummary({
      ...outsiderActor,
      targetAccountId: seller.accountId,
    })
    expect(sellerSummaryAfter.asSeller).toEqual({ ratingCount: 0, ratingAverage: null })
    const buyerSummaryAfter = await ratings.getMarketRatingSummary({
      ...outsiderActor,
      targetAccountId: buyer.accountId,
    })
    expect(buyerSummaryAfter.asBuyer).toEqual({ ratingCount: 2, ratingAverage: 3.5 })
    const directModeration = await db.query<{
      moderated_by: string
      moderation_reason: string
      status: string
    }>(
      `select moderated_by, moderation_reason, status
         from market.order_ratings where id = $1`,
      [buyerSeller.id],
    )
    expect(directModeration.rows[0]).toEqual({
      moderated_by: moderator.userId,
      moderation_reason: "Abusive language",
      status: "MODERATED",
    })
  })

  it("rejects ratings after the 14-day order window and reveals due ratings when it closes", async () => {
    const fixture = await seedOrderFixture("order-window")
    const { buyer, seller } = fixture
    const orderId = await seedOrder("COMPLETED", fixture)
    const ratings = marketRatings()
    const buyerActor = actorFor(buyer)
    const sellerActor = actorFor(seller)
    const submitted = await ratings.submitOrderRating({
      ...buyerActor,
      orderId,
      targetRole: "seller",
      rating: 5,
      comment: "Window close reveal",
    })
    const before = await ratings.listOrderRatings({ ...sellerActor, orderId })
    expect(before.receivedRatings).toEqual([])
    expect(before.canSubmit).toBe(true)

    await db.query(
      "update market.orders set completed_at = now() - interval '15 days' where id = $1",
      [orderId],
    )
    const sellerAfter = await ratings.listOrderRatings({ ...sellerActor, orderId })
    expect(sellerAfter.windowOpen).toBe(false)
    expect(sellerAfter.canSubmit).toBe(false)
    expect(sellerAfter.availableTargetRoles).toEqual([])
    expect(sellerAfter.receivedRatings).toHaveLength(1)
    expect(sellerAfter.receivedRatings[0]).toMatchObject({
      id: submitted.id,
      status: "REVEALED",
      rating: 5,
    })
    const revealAudit = await db.query<{ after_summary: Record<string, unknown> }>(
      `select after_summary from platform.audit_log
        where action = 'commerce.rating_revealed' and target_id = $1`,
      [submitted.id],
    )
    expect(revealAudit.rows[0]?.after_summary).toMatchObject({
      triggerReason: "WINDOW_CLOSED",
      status: "REVEALED",
    })
    const summary = await ratings.getMarketRatingSummary({
      ...sellerActor,
      targetAccountId: seller.accountId,
    })
    expect(summary.asSeller).toEqual({ ratingCount: 1, ratingAverage: 5 })

    const expiredOrderId = await seedOrder("COMPLETED", fixture)
    await db.query(
      "update market.orders set completed_at = now() - interval '15 days' where id = $1",
      [expiredOrderId],
    )
    const expiredView = await ratings.listOrderRatings({
      ...buyerActor,
      orderId: expiredOrderId,
    })
    expect(expiredView).toMatchObject({
      windowOpen: false,
      canSubmit: false,
      availableTargetRoles: [],
      myRatings: [],
      receivedRatings: [],
    })
    await expect(
      ratings.submitOrderRating({
        ...buyerActor,
        orderId: expiredOrderId,
        targetRole: "seller",
        rating: 5,
      }),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })
  })

  it("runs the completed-only errand rating, pair reveal, response, aggregate and moderation flow", async () => {
    const fixture = await seedErrandFixture("errand-main")
    const { requester, rider } = fixture
    const completedErrandId = await seedErrand("COMPLETED", fixture)
    const deliveredErrandId = await seedErrand("DELIVERED", fixture)
    const ratings = errandRatings()
    const requesterActor = actorFor(requester)
    const riderActor = actorFor(rider)
    const outsiderActor = actorFor(outsider)
    const moderatorActor = actorFor(moderator)

    const view = await ratings.listErrandRatings({
      ...requesterActor,
      errandId: completedErrandId,
    })
    expect(view).toMatchObject({
      contextType: "errand",
      contextId: completedErrandId,
      contextStatus: "COMPLETED",
      windowOpen: true,
      canSubmit: true,
      availableTargetRoles: ["rider"],
      myRatings: [],
      receivedRatings: [],
    })
    await expect(
      ratings.submitErrandRating({
        ...requesterActor,
        errandId: deliveredErrandId,
        targetRole: "rider",
        rating: 5,
      }),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })
    await expect(
      ratings.listErrandRatings({ ...outsiderActor, errandId: completedErrandId }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      ratings.submitErrandRating({
        ...outsiderActor,
        errandId: completedErrandId,
        targetRole: "rider",
        rating: 5,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    for (const invalidRating of [0, 6, 4.5]) {
      await expect(
        ratings.submitErrandRating({
          ...requesterActor,
          errandId: completedErrandId,
          targetRole: "rider",
          rating: invalidRating,
        }),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    for (const disallowedComment of [
      "See private-documents/errands/proof",
      "Email rider@example.test",
      "Call +2348000000000",
    ]) {
      await expect(
        ratings.submitErrandRating({
          ...requesterActor,
          errandId: completedErrandId,
          targetRole: "rider",
          rating: 5,
          comment: disallowedComment,
        }),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    await expect(
      ratings.submitErrandRating({
        ...requesterActor,
        errandId: completedErrandId,
        targetRole: "requester",
        rating: 5,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })

    const requesterRider = await ratings.submitErrandRating({
      ...requesterActor,
      errandId: completedErrandId,
      targetRole: "rider",
      rating: 5,
      comment: "Handled with care",
    })
    expect(requesterRider).toMatchObject({
      contextType: "errand",
      contextId: completedErrandId,
      raterAccountId: requester.accountId,
      raterRole: "requester",
      targetAccountId: rider.accountId,
      targetRole: "rider",
      rating: 5,
      comment: "Handled with care",
      status: "SUBMITTED",
      response: null,
    })
    await expect(
      ratings.submitErrandRating({
        ...requesterActor,
        errandId: completedErrandId,
        targetRole: "rider",
        rating: 4,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })

    const riderBefore = await ratings.listErrandRatings({
      ...riderActor,
      errandId: completedErrandId,
    })
    expect(riderBefore.receivedRatings).toEqual([])
    expect(riderBefore.myRatings).toEqual([])
    expect(riderBefore.canSubmit).toBe(true)
    expect(riderBefore.availableTargetRoles).toEqual(["requester"])

    const riderRequester = await ratings.submitErrandRating({
      ...riderActor,
      errandId: completedErrandId,
      targetRole: "requester",
      rating: 4,
      comment: "Clear pickup notes",
    })
    expect(riderRequester).toMatchObject({
      raterRole: "rider",
      targetAccountId: requester.accountId,
      targetRole: "requester",
      status: "REVEALED",
    })
    expect(riderRequester.revealedAt).not.toBeNull()
    const requesterAfter = await ratings.listErrandRatings({
      ...requesterActor,
      errandId: completedErrandId,
    })
    expect(requesterAfter.receivedRatings.map((entry) => entry.id)).toEqual([riderRequester.id])
    expect(requesterAfter.receivedRatings[0]).toMatchObject({
      rating: 4,
      status: "REVEALED",
    })
    expect(requesterAfter.myRatings.find((entry) => entry.id === requesterRider.id)?.status).toBe(
      "REVEALED",
    )
    const riderAfter = await ratings.listErrandRatings({
      ...riderActor,
      errandId: completedErrandId,
    })
    expect(riderAfter.receivedRatings.map((entry) => entry.id)).toEqual([requesterRider.id])
    expect(riderAfter.myRatings.map((entry) => entry.id)).toEqual([riderRequester.id])
    expect(riderAfter.canSubmit).toBe(false)

    const requesterSummary = await ratings.getErrandRatingSummary({
      ...outsiderActor,
      targetAccountId: requester.accountId,
    })
    expect(requesterSummary).toMatchObject({
      accountId: requester.accountId,
      asRequester: { ratingCount: 1, ratingAverage: 4 },
      asRider: { ratingCount: 0, ratingAverage: null },
    })
    const riderSummary = await ratings.getErrandRatingSummary({
      ...outsiderActor,
      targetAccountId: rider.accountId,
    })
    expect(riderSummary).toMatchObject({
      accountId: rider.accountId,
      asRequester: { ratingCount: 0, ratingAverage: null },
      asRider: { ratingCount: 1, ratingAverage: 5 },
    })

    const response = await ratings.postErrandRatingResponse({
      ...requesterActor,
      ratingId: riderRequester.id,
      body: "Thank you for the update",
    })
    expect(response).toMatchObject({
      ratingId: riderRequester.id,
      responderAccountId: requester.accountId,
      body: "Thank you for the update",
    })
    await expect(
      ratings.postErrandRatingResponse({
        ...requesterActor,
        ratingId: riderRequester.id,
        body: "Second errand response",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    await expect(
      ratings.postErrandRatingResponse({
        ...riderActor,
        ratingId: riderRequester.id,
        body: "Rater cannot respond",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    await expect(
      ratings.postErrandRatingResponse({
        ...outsiderActor,
        ratingId: riderRequester.id,
        body: "Outsider response",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      ratings.postErrandRatingResponse({
        ...riderActor,
        ratingId: requesterRider.id,
        body: "See private-documents/errands/proof",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })

    expect(await auditCountFor("commerce.rating_submitted", requesterRider.id)).toBe(1)
    expect(await auditCountFor("commerce.rating_revealed", requesterRider.id)).toBe(1)
    expect(await outboxEventsFor(requesterRider.id, "commerce.rating_submitted")).toHaveLength(1)
    expect(await outboxEventsFor(requesterRider.id, "commerce.rating_revealed")).toHaveLength(1)
    expect(await auditCountFor("commerce.rating_response_posted", response.id)).toBe(1)

    await expect(
      ratings.moderateErrandRating({
        ...requesterActor,
        ratingId: requesterRider.id,
        reason: "Abusive language",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    const moderated = await ratings.moderateErrandRating({
      ...moderatorActor,
      ratingId: requesterRider.id,
      reason: "Abusive language",
    })
    expect(moderated).toMatchObject({
      id: requesterRider.id,
      contextType: "errand",
      contextId: completedErrandId,
      rating: 5,
      comment: "Handled with care",
      status: "MODERATED",
      moderationReason: "Abusive language",
    })
    expect(moderated.moderatedAt).not.toBeNull()
    expect(await auditCountFor("commerce.rating_moderated", requesterRider.id)).toBe(1)
    expect(await outboxEventsFor(requesterRider.id, "commerce.rating_moderated")).toHaveLength(1)
    const repeated = await ratings.moderateErrandRating({
      ...moderatorActor,
      ratingId: requesterRider.id,
      reason: "Abusive language",
    })
    expect(repeated.status).toBe("MODERATED")
    expect(await auditCountFor("commerce.rating_moderated", requesterRider.id)).toBe(1)
    expect(await outboxEventsFor(requesterRider.id, "commerce.rating_moderated")).toHaveLength(1)
    const moderatedAudit = await db.query<{
      actor_id: string
      reason: string | null
      capability: string | null
    }>(
      `select actor_id, reason, capability from platform.audit_log
        where action = 'commerce.rating_moderated' and target_id = $1`,
      [requesterRider.id],
    )
    expect(moderatedAudit.rows[0]).toEqual({
      actor_id: moderator.userId,
      reason: "Abusive language",
      capability: "admin.dispute.resolve",
    })

    const riderAfterModeration = await ratings.listErrandRatings({
      ...riderActor,
      errandId: completedErrandId,
    })
    expect(riderAfterModeration.receivedRatings.map((entry) => entry.id)).not.toContain(
      requesterRider.id,
    )
    const requesterAfterModeration = await ratings.listErrandRatings({
      ...requesterActor,
      errandId: completedErrandId,
    })
    expect(
      requesterAfterModeration.myRatings.find((entry) => entry.id === requesterRider.id),
    ).toMatchObject({ status: "MODERATED", moderationReason: "Abusive language" })
    const riderSummaryAfter = await ratings.getErrandRatingSummary({
      ...outsiderActor,
      targetAccountId: rider.accountId,
    })
    expect(riderSummaryAfter.asRider).toEqual({ ratingCount: 0, ratingAverage: null })
    const requesterSummaryAfter = await ratings.getErrandRatingSummary({
      ...outsiderActor,
      targetAccountId: requester.accountId,
    })
    expect(requesterSummaryAfter.asRequester).toEqual({ ratingCount: 1, ratingAverage: 4 })

    const immutableContent = await rawFailure(
      db.query("update errands.errand_ratings set rating = 1 where id = $1", [riderRequester.id]),
    )
    expect(immutableContent.code).toBe("23514")
    expect(immutableContent.message).toContain("rating_content_immutable")
    const immutableResponse = await rawFailure(
      db.query("update errands.errand_rating_responses set body = 'Edited' where id = $1", [
        response.id,
      ]),
    )
    expect(immutableResponse.code).toBe("42501")
    expect(immutableResponse.message).toContain("rating_response_append_only")
    const retainDelete = await rawFailure(
      db.query("delete from errands.errand_ratings where id = $1", [riderRequester.id]),
    )
    expect(retainDelete.code).toBe("42501")
    expect(retainDelete.message).toContain("errand_record_retained")
  })

  it("enforces the 14-day errand window and reveals due errand ratings when it closes", async () => {
    const fixture = await seedErrandFixture("errand-window")
    const { requester, rider } = fixture
    const errandId = await seedErrand("COMPLETED", fixture)
    const ratings = errandRatings()
    const requesterActor = actorFor(requester)
    const riderActor = actorFor(rider)
    const submitted = await ratings.submitErrandRating({
      ...requesterActor,
      errandId,
      targetRole: "rider",
      rating: 5,
      comment: "Window close errand reveal",
    })
    const riderBefore = await ratings.listErrandRatings({ ...riderActor, errandId })
    expect(riderBefore.receivedRatings).toEqual([])
    expect(riderBefore.canSubmit).toBe(true)

    await db.query(
      "update errands.errand_requests set completed_at = now() - interval '15 days' where id = $1",
      [errandId],
    )
    const riderAfter = await ratings.listErrandRatings({ ...riderActor, errandId })
    expect(riderAfter.windowOpen).toBe(false)
    expect(riderAfter.canSubmit).toBe(false)
    expect(riderAfter.availableTargetRoles).toEqual([])
    expect(riderAfter.receivedRatings).toHaveLength(1)
    expect(riderAfter.receivedRatings[0]).toMatchObject({
      id: submitted.id,
      status: "REVEALED",
      rating: 5,
    })
    const revealAudit = await db.query<{ after_summary: Record<string, unknown> }>(
      `select after_summary from platform.audit_log
        where action = 'commerce.rating_revealed' and target_id = $1`,
      [submitted.id],
    )
    expect(revealAudit.rows[0]?.after_summary).toMatchObject({
      triggerReason: "WINDOW_CLOSED",
      status: "REVEALED",
    })
    const summary = await ratings.getErrandRatingSummary({
      ...riderActor,
      targetAccountId: rider.accountId,
    })
    expect(summary.asRider).toEqual({ ratingCount: 1, ratingAverage: 5 })

    const expiredErrandId = await seedErrand("COMPLETED", fixture)
    await db.query(
      "update errands.errand_requests set completed_at = now() - interval '15 days' where id = $1",
      [expiredErrandId],
    )
    const expiredView = await ratings.listErrandRatings({
      ...requesterActor,
      errandId: expiredErrandId,
    })
    expect(expiredView).toMatchObject({
      windowOpen: false,
      canSubmit: false,
      availableTargetRoles: [],
      myRatings: [],
      receivedRatings: [],
    })
    await expect(
      ratings.submitErrandRating({
        ...requesterActor,
        errandId: expiredErrandId,
        targetRole: "rider",
        rating: 5,
      }),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })
  })
})
