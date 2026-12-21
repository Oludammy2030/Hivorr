import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext, TransactionOptions } from "../server/src/db/transaction"
import type { ObjectStorage } from "../server/src/integrations/storage"
import { ServicesPortfolioService } from "../server/src/modules/services"

/**
 * Portfolio CRUD, public-media signing and public projection against a real
 * PostgreSQL with every migration applied (EP-03-024). Skipped when no test
 * database is configured, the same gate the other integration suites use.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
const databaseName = `hivorr_services_portfolio_test_${Date.now()}`
const RUN = Date.now()

const context = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-integration",
  correlationId: "corr-portfolio-integration",
}

interface Account {
  accountId: string
  userId: string
}

let admin: Client
let db: Client
let pool: Pool
let professional: Account
let outsider: Account
let unverified: Account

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
        expiresAt: "2026-12-20T10:10:00.000Z",
        headers: { "content-type": String(input.contentType) },
        publicUrl: "https://media.hivorr.test/portfolio/1.jpg",
      }
    },
  } as unknown as ObjectStorage
  return { storage, calls }
}

function serviceFor(storage = fakeStorage().storage): ServicesPortfolioService {
  return new ServicesPortfolioService(adapterFor(pool, "hivorr_api"), storage)
}

async function seedAccount(email: string): Promise<Account> {
  const account = await db.query<{ id: string }>(
    "insert into identity.accounts (legal_name) values ($1) returning id",
    [`Portfolio ${email}`],
  )
  const user = await db.query<{ id: string }>(
    "insert into identity.users (account_id, email) values ($1, $2) returning id",
    [account.rows[0]!.id, email],
  )
  return { accountId: account.rows[0]!.id, userId: user.rows[0]!.id }
}

async function countAudits(action: string, targetId: string): Promise<number> {
  const result = await db.query<{ count: number }>(
    `select count(*)::int as count from platform.audit_log
      where action = $1 and target_id = $2`,
    [action, targetId],
  )
  return result.rows[0]!.count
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

  professional = await seedAccount(`portfolio-pro-${RUN}@example.test`)
  outsider = await seedAccount(`portfolio-outsider-${RUN}@example.test`)
  unverified = await seedAccount(`portfolio-unverified-${RUN}@example.test`)

  await db.query(
    `insert into profile.activity_activations (account_id, activity_id, state)
     values ($1, 'services.offer', 'ACTIVE'), ($2, 'services.offer', 'ACTIVE')`,
    [professional.accountId, unverified.accountId],
  )
  await db.query(
    `insert into profile.verification_cases (account_id, lane, state)
     values ($1, 'identity', 'APPROVED'), ($1, 'trade', 'APPROVED')`,
    [professional.accountId],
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

describeIntegration("services portfolio integration", () => {
  it("signs public-media uploads, creates drafts and gates publication on Offer + identity + trade", async () => {
    const { storage, calls } = fakeStorage()
    const service = serviceFor(storage)
    const upload = await service.beginMediaUpload({
      accountId: professional.accountId,
      userId: professional.userId,
      context,
      contentType: "image/jpeg",
      sizeBytes: 2048,
    })
    expect(upload).toMatchObject({
      bucket: "public-media",
      uploadUrl: "https://storage.test/public-upload",
      publicUrl: "https://media.hivorr.test/portfolio/1.jpg",
    })
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ bucket: "public", contentType: "image/jpeg", expiresIn: 600 })
    expect(upload.mediaKey).toMatch(/^public-media\/portfolio\/[0-9a-f-]{36}\.jpg$/)
    expect(String(calls[0]?.key)).toMatch(/^portfolio\/[0-9a-f-]{36}\.jpg$/)
    expect(await countAudits("services.portfolio_media_upload_granted", upload.mediaKey)).toBe(1)

    const created = await service.create({
      accountId: professional.accountId,
      userId: professional.userId,
      context,
      title: "  Bathroom refit  ",
      description: "Full refit",
      mediaKey: upload.mediaKey,
    })
    expect(created).toMatchObject({
      professionalAccountId: professional.accountId,
      title: "Bathroom refit",
      description: "Full refit",
      mediaKey: upload.mediaKey,
      status: "DRAFT",
    })
    expect(await countAudits("services.portfolio_created", created.id)).toBe(1)

    await expect(
      service.beginMediaUpload({
        accountId: professional.accountId,
        userId: professional.userId,
        context,
        contentType: "image/svg+xml",
        sizeBytes: 2048,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      service.beginMediaUpload({
        accountId: professional.accountId,
        userId: professional.userId,
        context,
        contentType: "image/jpeg",
        sizeBytes: 10 * 1024 * 1024 + 1,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })

    const unconfigured = serviceFor(fakeStorage({ publicConfigured: false }).storage)
    await expect(
      unconfigured.beginMediaUpload({
        accountId: professional.accountId,
        userId: professional.userId,
        context,
        contentType: "image/jpeg",
        sizeBytes: 2048,
      }),
    ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", statusCode: 503 })

    const unverifiedDraft = await service.create({
      accountId: unverified.accountId,
      userId: unverified.userId,
      context,
      title: "Unverified draft",
    })
    await expect(
      service.publish({
        accountId: unverified.accountId,
        userId: unverified.userId,
        context,
        portfolioItemId: unverifiedDraft.id,
      }),
    ).rejects.toMatchObject({ code: "VERIFICATION_REQUIRED", statusCode: 403 })

    const published = await service.publish({
      accountId: professional.accountId,
      userId: professional.userId,
      context,
      portfolioItemId: created.id,
    })
    expect(published.status).toBe("PUBLISHED")
    expect(await countAudits("services.portfolio_published", created.id)).toBe(1)
    const audit = await db.query<{ capability: string | null }>(
      `select capability from platform.audit_log
        where action = 'services.portfolio_published' and target_id = $1`,
      [created.id],
    )
    expect(audit.rows[0]?.capability).toBe("services.service.publish")
  })

  it("projects only the public allowlist, hides private drafts from outsiders and keeps edits owner-only", async () => {
    const service = serviceFor()
    const list = await service.listMine({
      accountId: professional.accountId,
      userId: professional.userId,
      context,
    })
    const published = list.find((item) => item.status === "PUBLISHED")!
    expect(published).toBeDefined()

    const publicItem = await service.getPublicItem({
      accountId: outsider.accountId,
      userId: outsider.userId,
      context,
      portfolioItemId: published.id,
    })
    expect(Object.keys(publicItem).sort()).toEqual(
      ["description", "id", "mediaKey", "professionId", "status", "title"].sort(),
    )
    expect(JSON.stringify(publicItem)).not.toContain(professional.accountId)
    expect(JSON.stringify(publicItem)).not.toContain("private-documents")

    const publicList = await service.listPublicForProfessional({
      accountId: outsider.accountId,
      userId: outsider.userId,
      context,
      professionalAccountId: professional.accountId,
    })
    expect(publicList.map((item) => item.id)).toContain(published.id)

    await expect(
      service.getMine({
        accountId: outsider.accountId,
        userId: outsider.userId,
        context,
        portfolioItemId: published.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      service.update({
        accountId: outsider.accountId,
        userId: outsider.userId,
        context,
        portfolioItemId: published.id,
        title: "Hijacked",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const updated = await service.update({
      accountId: professional.accountId,
      userId: professional.userId,
      context,
      portfolioItemId: published.id,
      title: "Bathroom refit updated",
      description: null,
    })
    expect(updated.title).toBe("Bathroom refit updated")
    expect(updated.description).toBeNull()
    expect(await countAudits("services.portfolio_updated", published.id)).toBe(1)
  })

  it("unpublishes and archives with audit, and archived items are terminal and no longer public", async () => {
    const service = serviceFor()
    const list = await service.listMine({
      accountId: professional.accountId,
      userId: professional.userId,
      context,
    })
    const published = list.find((item) => item.status === "PUBLISHED")!
    expect(published).toBeDefined()

    const unpublished = await service.unpublish({
      accountId: professional.accountId,
      userId: professional.userId,
      context,
      portfolioItemId: published.id,
    })
    expect(unpublished.status).toBe("DRAFT")
    expect(await countAudits("services.portfolio_unpublished", published.id)).toBe(1)
    await expect(
      service.getPublicItem({
        accountId: outsider.accountId,
        userId: outsider.userId,
        context,
        portfolioItemId: published.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    await service.publish({
      accountId: professional.accountId,
      userId: professional.userId,
      context,
      portfolioItemId: published.id,
    })
    const archived = await service.archive({
      accountId: professional.accountId,
      userId: professional.userId,
      context,
      portfolioItemId: published.id,
    })
    expect(archived.status).toBe("ARCHIVED")
    expect(await countAudits("services.portfolio_archived", published.id)).toBe(1)

    await expect(
      service.update({
        accountId: professional.accountId,
        userId: professional.userId,
        context,
        portfolioItemId: published.id,
        title: "Edited after archive",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    await expect(
      service.publish({
        accountId: professional.accountId,
        userId: professional.userId,
        context,
        portfolioItemId: published.id,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    await expect(
      service.getPublicItem({
        accountId: outsider.accountId,
        userId: outsider.userId,
        context,
        portfolioItemId: published.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })
})
