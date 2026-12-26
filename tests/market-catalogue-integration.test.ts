import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext, TransactionOptions } from "../server/src/db/transaction"
import type { ObjectStorage } from "../server/src/integrations/storage"
import {
  MarketCatalogueService,
  MarketMediaService,
  MarketProductsService,
  MarketStoresService,
} from "../server/src/modules/market"

/**
 * Store/product/catalogue integration against a real PostgreSQL with every
 * migration applied (EP-04-011). Skipped when no test database is configured,
 * the same gate the other integration suites use.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
const databaseName = `hivorr_market_catalogue_test_${Date.now()}`

const context = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-integration",
  correlationId: "corr-market-integration",
}

const VERTICAL_ID = "01900000-0000-7000-8000-00000000c001"
const CATEGORY_ID = "01900000-0000-7000-8000-00000000c002"
const SUBCATEGORY_ID = "01900000-0000-7000-8000-00000000c003"
const PRODUCT_TYPE_ID = "01900000-0000-7000-8000-00000000c004"
const BUSINESS_ID = "01900000-0000-7000-8000-00000000c005"
const BLOCKED_BUSINESS_ID = "01900000-0000-7000-8000-00000000c006"

interface Account {
  accountId: string
  userId: string
}

let admin: Client
let db: Client
let pool: Pool
let approvedSeller: Account
let unapprovedSeller: Account
let buyer: Account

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

function fakeStorage(options: { configured?: boolean; publicConfigured?: boolean } = {}) {
  const calls: Record<string, unknown>[] = []
  const storage = {
    provider: "fake",
    configured: options.configured ?? true,
    publicMediaConfigured: options.publicConfigured ?? true,
    presignUpload(input: Record<string, unknown>) {
      calls.push(input)
      return {
        url: "https://storage.test/public-upload",
        expiresAt: "2026-12-21T10:10:00.000Z",
        headers: { "content-type": String(input.contentType) },
        publicUrl: "https://media.hivorr.test/products/1.jpg",
      }
    },
  } as unknown as ObjectStorage
  return { storage, calls }
}

function servicesFor(storage: ObjectStorage) {
  const database = adapterFor(pool, "hivorr_api")
  return {
    stores: new MarketStoresService(database),
    products: new MarketProductsService(database),
    media: new MarketMediaService(database, storage),
    catalogue: new MarketCatalogueService(database),
  }
}

async function seedAccount(email: string): Promise<Account> {
  const account = await db.query<{ id: string }>(
    "insert into identity.accounts (legal_name) values ($1) returning id",
    [`Market ${email}`],
  )
  const userId = account.rows[0]!.id
  const user = await db.query<{ id: string }>(
    "insert into identity.users (account_id, email) values ($1, $2) returning id",
    [userId, email],
  )
  const resolvedUserId = user.rows[0]!.id
  await db.query(
    `insert into identity.memberships (user_id, account_id, role) values ($1, $2, 'owner')`,
    [resolvedUserId, userId],
  )
  return { accountId: userId, userId: resolvedUserId }
}

async function countAudits(action: string, targetId: string): Promise<number> {
  const result = await db.query<{ count: number }>(
    `select count(*)::int as count from platform.audit_log
      where action = $1 and target_id = $2`,
    [action, targetId],
  )
  return result.rows[0]!.count
}

let approvedStoreId = ""
let approvedMediaKey = ""
let unapprovedStoreId = ""
let unapprovedProductId = ""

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

  approvedSeller = await seedAccount(`market-approved-${Date.now()}@example.test`)
  unapprovedSeller = await seedAccount(`market-unapproved-${Date.now()}@example.test`)
  buyer = await seedAccount(`market-buyer-${Date.now()}@example.test`)

  await db.query(
    `insert into profile.activity_activations (account_id, activity_id, state)
     values ($1, 'market.sell', 'ACTIVE'), ($2, 'market.sell', 'ACTIVE'),
            ($3, 'market.buy', 'ACTIVE')`,
    [approvedSeller.accountId, unapprovedSeller.accountId, buyer.accountId],
  )
  await db.query(
    `insert into profile.verification_cases (account_id, lane, state)
     values ($1, 'seller', 'APPROVED'), ($1, 'business', 'APPROVED')`,
    [approvedSeller.accountId],
  )
  await db.query(
    `insert into profile.businesses
       (id, account_id, trading_name, legal_name, registration_number)
     values ($1, $2, 'Zuri Craft House', 'Zuri Craft House Ltd', 'RC-MKT-INT-1')`,
    [BUSINESS_ID, approvedSeller.accountId],
  )
  await db.query(
    `insert into profile.businesses
       (id, account_id, trading_name, legal_name, registration_number)
     values ($1, $2, 'Blocked Biz', 'Blocked Biz Ltd', 'RC-MKT-INT-2')`,
    [BLOCKED_BUSINESS_ID, unapprovedSeller.accountId],
  )

  await db.query(
    `insert into platform.taxonomy_nodes (id, taxonomy, level, parent_id, slug, name)
     values ($1, 'product', 'vertical', null, 'fashion', 'Fashion')`,
    [VERTICAL_ID],
  )
  await db.query(
    `insert into platform.taxonomy_nodes (id, taxonomy, level, parent_id, slug, name)
     values ($1, 'product', 'category', $2, 'fashion-beauty', 'Fashion & Beauty')`,
    [CATEGORY_ID, VERTICAL_ID],
  )
  await db.query(
    `insert into platform.taxonomy_nodes (id, taxonomy, level, parent_id, slug, name)
     values ($1, 'product', 'subcategory', $2, 'bags', 'Bags')`,
    [SUBCATEGORY_ID, CATEGORY_ID],
  )
  await db.query(
    `insert into platform.taxonomy_nodes (id, taxonomy, level, parent_id, slug, name)
     values ($1, 'product', 'product_type', $2, 'tote-bags', 'Tote bags')`,
    [PRODUCT_TYPE_ID, SUBCATEGORY_ID],
  )
  await db.query(
    `insert into platform.taxonomy_attributes
       (node_id, key, label, data_type, is_required, enum_values)
     values ($1, 'material', 'Material', 'enum', true, array['cotton', 'leather'])`,
    [PRODUCT_TYPE_ID],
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

describeIntegration("market catalogue integration", () => {
  it("creates a business-backed store and keeps public projections allowlisted", async () => {
    const { storage } = fakeStorage()
    const { stores, catalogue } = servicesFor(storage)
    const store = await stores.create({
      accountId: approvedSeller.accountId,
      userId: approvedSeller.userId,
      context,
      name: "Zuri Craft House",
      description: "Homeware from Lagos",
      categoryId: CATEGORY_ID,
      businessId: BUSINESS_ID,
    })
    expect(store).toMatchObject({
      ownerAccountId: approvedSeller.accountId,
      businessId: BUSINESS_ID,
      status: "ACTIVE",
    })
    expect(await countAudits("market.store_created", store.id)).toBe(1)
    approvedStoreId = store.id

    const mine = await stores.getMine({
      accountId: approvedSeller.accountId,
      userId: approvedSeller.userId,
      context,
    })
    expect(mine?.id).toBe(store.id)

    const publicStore = await catalogue.getPublicStore({
      accountId: buyer.accountId,
      userId: buyer.userId,
      context,
      id: store.id,
    })
    expect(Object.keys(publicStore).sort()).toEqual(
      ["categoryId", "description", "id", "name"].sort(),
    )
    expect(JSON.stringify(publicStore)).not.toContain("Zuri Craft House Ltd")
    expect(JSON.stringify(publicStore)).not.toContain(approvedSeller.accountId)
    await expect(
      stores.getOwned({
        accountId: buyer.accountId,
        userId: buyer.userId,
        context,
        storeId: store.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    await expect(
      stores.create({
        accountId: unapprovedSeller.accountId,
        userId: unapprovedSeller.userId,
        context,
        name: "Blocked Store",
        businessId: BLOCKED_BUSINESS_ID,
      }),
    ).rejects.toMatchObject({ code: "VERIFICATION_REQUIRED", statusCode: 403 })
  })

  it("allows draft + media before approval and denies publish/inventory until the seller lane is approved", async () => {
    const { storage } = fakeStorage()
    const { stores, products, media } = servicesFor(storage)
    const store = await stores.create({
      accountId: unapprovedSeller.accountId,
      userId: unapprovedSeller.userId,
      context,
      name: "Draft Seller Store",
    })
    unapprovedStoreId = store.id
    const upload = await media.beginProductMediaUpload({
      accountId: unapprovedSeller.accountId,
      userId: unapprovedSeller.userId,
      context,
      contentType: "image/jpeg",
      sizeBytes: 2048,
    })
    expect(upload.bucket).toBe("public-media")
    expect(await countAudits("market.product_media_upload_granted", upload.mediaKey)).toBe(1)

    const product = await products.create({
      accountId: unapprovedSeller.accountId,
      userId: unapprovedSeller.userId,
      context,
      title: "Draft Product",
      description: "Unapproved seller draft",
      categoryId: CATEGORY_ID,
      priceAmount: "12000.0000",
      currency: "NGN",
      weightKg: "0.800",
    })
    unapprovedProductId = product.id
    expect(product.status).toBe("DRAFT")
    const attached = await media.addProductMedia({
      accountId: unapprovedSeller.accountId,
      userId: unapprovedSeller.userId,
      context,
      productId: product.id,
      mediaKey: upload.mediaKey,
    })
    expect(attached.media.mediaKey).toBe(upload.mediaKey)

    await expect(
      products.publish({
        accountId: unapprovedSeller.accountId,
        userId: unapprovedSeller.userId,
        context,
        productId: product.id,
      }),
    ).rejects.toMatchObject({ code: "VERIFICATION_REQUIRED", statusCode: 403 })
    await expect(
      products.adjustInventory({
        accountId: unapprovedSeller.accountId,
        userId: unapprovedSeller.userId,
        context,
        productId: product.id,
        quantityDelta: 5,
        reason: "STOCK_RECEIVED",
      }),
    ).rejects.toMatchObject({ code: "VERIFICATION_REQUIRED", statusCode: 403 })

    await db.query(
      `insert into profile.verification_cases (account_id, lane, state)
       values ($1, 'seller', 'APPROVED')`,
      [unapprovedSeller.accountId],
    )
    const published = await products.publish({
      accountId: unapprovedSeller.accountId,
      userId: unapprovedSeller.userId,
      context,
      productId: product.id,
    })
    expect(published.status).toBe("PUBLISHED")
    expect(published.publishedAt).not.toBeNull()
    expect(await countAudits("market.product_published", product.id)).toBe(1)
    const audit = await db.query<{ capability: string | null }>(
      `select capability from platform.audit_log
        where action = 'market.product_published' and target_id = $1`,
      [product.id],
    )
    expect(audit.rows[0]?.capability).toBe("market.product.publish")

    const adjusted = await products.adjustInventory({
      accountId: unapprovedSeller.accountId,
      userId: unapprovedSeller.userId,
      context,
      productId: product.id,
      quantityDelta: 5,
      reason: "STOCK_RECEIVED",
    })
    expect(adjusted.availableQuantity).toBe(5)
    expect(await countAudits("market.inventory_adjusted", product.id)).toBe(1)
  })

  it("publishes with valid taxonomy/media, enforces If-Match, paginates deterministically and hides drafts", async () => {
    const { storage, calls } = fakeStorage()
    const { products, media, catalogue } = servicesFor(storage)
    const upload = await media.beginProductMediaUpload({
      accountId: approvedSeller.accountId,
      userId: approvedSeller.userId,
      context,
      contentType: "image/png",
      sizeBytes: 4096,
    })
    approvedMediaKey = upload.mediaKey
    expect(String(calls[0]?.key)).toMatch(/^products\/[0-9a-f-]{36}\.png$/)

    await expect(
      products.create({
        accountId: approvedSeller.accountId,
        userId: approvedSeller.userId,
        context,
        title: "Invalid taxonomy product",
        description: "Bad binding",
        categoryId: CATEGORY_ID,
        subcategoryId: SUBCATEGORY_ID,
        productTypeId: PRODUCT_TYPE_ID,
        attributes: {},
        priceAmount: "1000.0000",
        currency: "NGN",
        weightKg: "0.200",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })

    const created = await products.create({
      accountId: approvedSeller.accountId,
      userId: approvedSeller.userId,
      context,
      title: "Indigo Basket",
      description: "Handwoven storage basket",
      categoryId: CATEGORY_ID,
      subcategoryId: SUBCATEGORY_ID,
      productTypeId: PRODUCT_TYPE_ID,
      attributes: { material: "cotton" },
      priceAmount: "25000.0000",
      currency: "NGN",
      weightKg: "1.500",
      sku: "ZURI-001",
    })
    expect(created.status).toBe("DRAFT")
    expect(created.media).toEqual([])

    await expect(
      products.getMine({
        accountId: buyer.accountId,
        userId: buyer.userId,
        context,
        productId: created.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    await expect(
      media.addProductMedia({
        accountId: unapprovedSeller.accountId,
        userId: unapprovedSeller.userId,
        context,
        productId: unapprovedProductId,
        mediaKey: approvedMediaKey,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })

    const attached = await media.addProductMedia({
      accountId: approvedSeller.accountId,
      userId: approvedSeller.userId,
      context,
      productId: created.id,
      mediaKey: upload.mediaKey,
    })
    expect(attached.media.mediaKey).toBe(upload.mediaKey)

    const draftPublic = await catalogue.browseProducts({
      accountId: buyer.accountId,
      userId: buyer.userId,
      context,
      query: { storeId: approvedStoreId, limit: 10 },
    })
    expect(draftPublic.data.map((item) => item.id)).not.toContain(created.id)

    const published = await products.publish({
      accountId: approvedSeller.accountId,
      userId: approvedSeller.userId,
      context,
      productId: created.id,
    })
    expect(published.status).toBe("PUBLISHED")
    expect(published.publishedAt).not.toBeNull()

    const publicProduct = await catalogue.getPublicProduct({
      accountId: buyer.accountId,
      userId: buyer.userId,
      context,
      id: created.id,
    })
    expect(Object.keys(publicProduct).sort()).toEqual(
      [
        "attributes",
        "categoryId",
        "currency",
        "description",
        "id",
        "inStock",
        "mediaKeys",
        "priceAmount",
        "productTypeId",
        "publishedAt",
        "status",
        "storeId",
        "subcategoryId",
        "title",
      ].sort(),
    )
    expect(publicProduct.mediaKeys).toContain(upload.mediaKey)
    expect(publicProduct.inStock).toBe(false)
    expect(JSON.stringify(publicProduct)).not.toContain(approvedSeller.accountId)

    await products.adjustInventory({
      accountId: approvedSeller.accountId,
      userId: approvedSeller.userId,
      context,
      productId: created.id,
      quantityDelta: 3,
      reason: "STOCK_RECEIVED",
    })
    expect(
      (
        await catalogue.getPublicProduct({
          accountId: buyer.accountId,
          userId: buyer.userId,
          context,
          id: created.id,
        })
      ).inStock,
    ).toBe(true)

    await expect(
      products.update({
        accountId: approvedSeller.accountId,
        userId: approvedSeller.userId,
        context,
        productId: created.id,
        title: "Stale edit",
        ifMatch: '"stale"',
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    const updated = await products.update({
      accountId: approvedSeller.accountId,
      userId: approvedSeller.userId,
      context,
      productId: created.id,
      title: "Indigo Basket XL",
      priceAmount: "26000.0000",
    })
    expect(updated.title).toBe("Indigo Basket XL")
    expect(updated.priceAmount).toBe("26000.0000")

    const second = await products.create({
      accountId: approvedSeller.accountId,
      userId: approvedSeller.userId,
      context,
      title: "Second Product",
      description: "Another published product",
      categoryId: CATEGORY_ID,
      attributes: {},
      priceAmount: "9000.0000",
      currency: "NGN",
      weightKg: "0.400",
    })
    await products.publish({
      accountId: approvedSeller.accountId,
      userId: approvedSeller.userId,
      context,
      productId: second.id,
    })
    const firstPage = await catalogue.browseProducts({
      accountId: buyer.accountId,
      userId: buyer.userId,
      context,
      query: { storeId: approvedStoreId, limit: 1 },
    })
    expect(firstPage.page.hasMore).toBe(true)
    expect(firstPage.page.nextCursor).toBeTruthy()
    const secondPage = await catalogue.browseProducts({
      accountId: buyer.accountId,
      userId: buyer.userId,
      context,
      query: {
        storeId: approvedStoreId,
        limit: 1,
        cursor: firstPage.page.nextCursor!,
      },
    })
    const seen = [firstPage.data[0]?.id, secondPage.data[0]?.id]
    expect(new Set(seen).size).toBe(2)
    expect(seen).toContain(created.id)
    expect(seen).toContain(second.id)

    const paused = await products.pause({
      accountId: approvedSeller.accountId,
      userId: approvedSeller.userId,
      context,
      productId: created.id,
    })
    expect(paused.status).toBe("PAUSED")
    await expect(
      catalogue.getPublicProduct({
        accountId: buyer.accountId,
        userId: buyer.userId,
        context,
        id: created.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const archived = await products.archive({
      accountId: approvedSeller.accountId,
      userId: approvedSeller.userId,
      context,
      productId: created.id,
    })
    expect(archived.status).toBe("ARCHIVED")
    await expect(
      products.publish({
        accountId: approvedSeller.accountId,
        userId: approvedSeller.userId,
        context,
        productId: created.id,
      }),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })
    expect(unapprovedStoreId).toBeTruthy()
  })
})
