import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { ApiError } from "../server/src/common/errors"
import type { ApiConfig } from "../server/src/config"
import { testProviderConfig } from "./support/api-config"
import { DatabaseService } from "../server/src/db/database.service"
import { DepositEligibilityService } from "../server/src/modules/finance/deposit-eligibility.service"
import { FinanceLimitService } from "../server/src/modules/finance/limit.service"
import { IdentityService } from "../server/src/modules/identity/identity.service"

/**
 * Tier-gate integration (EP-02-014): the CBN ladder's database deny paths
 * against a real, fully migrated PostgreSQL.
 *
 * The unit suites prove the services with mocked SQL; this suite proves the
 * objects the services lean on — `identity.set_kyc_tier`'s verifier
 * permission, the seeded `finance.limits` caps, the KYC-upgrade hold's full
 * lifecycle, and the column privileges that make the audited function the
 * only way an application session can move a tier.
 *
 * Usage:
 *   IDENTITY_TEST_DATABASE_URL=postgres://… pnpm test:tier-gates
 * Skipped without the variable, like the identity integration suite.
 */

const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
const databaseName = `hivorr_tier_test_${Date.now()}`

const context = {
  audience: "app" as const,
  environment: "staging" as const,
  ip: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "tier-gates-integration",
}

describeIntegration("tier gates against a migrated database", () => {
  let admin: Client
  let setup: Client
  let database: DatabaseService
  let identity: IdentityService
  let limits: FinanceLimitService
  let deposit: DepositEligibilityService

  let subjectAccountId: string
  let subjectUserId: string
  let verifierUserId: string
  let outsiderAccountId: string

  beforeAll(async () => {
    admin = new Client({ connectionString: baseUrl })
    await admin.connect()
    await admin.query(`create database "${databaseName}"`)

    const url = new URL(baseUrl!)
    url.pathname = `/${databaseName}`
    const testUrl = url.toString()

    setup = new Client({ connectionString: testUrl })
    await setup.connect()

    const migrationsDirectory = path.join(process.cwd(), "supabase", "migrations")
    for (const file of readdirSync(migrationsDirectory)
      .filter((entry) => entry.endsWith(".sql"))
      .sort()) {
      await setup.query(readFileSync(path.join(migrationsDirectory, file), "utf8"))
    }

    const config: ApiConfig = {
      ...testProviderConfig,
      environment: "staging",
      backendEnvironment: "staging",
      supabaseProjectRef: "abcdefghijklmnopqrst",
      port: 3000,
      host: "127.0.0.1",
      logLevel: "silent",
      sessionIssuer: "hivorr-staging",
      mfaEncryptionKey: Buffer.alloc(32, 7).toString("base64"),
      databaseUrl: testUrl,
      corsAllowedOrigins: [],
      trustProxy: false,
      mail: {
        token: undefined,
        apiUrl: "https://api.zeptomail.com/v1.1/email",
        fromAddress: undefined,
        fromName: "Hivorr",
        appOrigin: undefined,
      },
      auth: {
        rateLimitWindowMs: 60_000,
        identifierMax: 100,
        ipMax: 1_000,
        lockoutAttempts: 5,
        lockoutMs: 15 * 60_1_000,
      },
      worker: {
        databaseUrl: testUrl,
        pollIntervalMs: 1_000,
        batchSize: 20,
        leaseMs: 60_000,
        maxAttempts: 5,
        retryBaseMs: 5_000,
        healthPort: 3001,
        healthHost: "127.0.0.1",
        workerId: "tier-gate-test-worker",
      },
    }

    database = new DatabaseService(config)
    identity = new IdentityService(database, config)
    limits = new FinanceLimitService(database)
    deposit = new DepositEligibilityService(database, limits, identity)

    const subject = await identity.register(
      { email: "subject@example.test", password: "correct-horse-battery", displayName: "Subject" },
      context,
    )
    subjectAccountId = subject.accountId
    subjectUserId = subject.userId

    const verifier = await identity.register(
      {
        email: "verifier@example.test",
        password: "correct-horse-battery",
        displayName: "Verifier",
      },
      context,
    )
    verifierUserId = verifier.userId

    const outsider = await identity.register(
      {
        email: "outsider@example.test",
        password: "correct-horse-battery",
        displayName: "Outsider",
      },
      context,
    )
    outsiderAccountId = outsider.accountId
  }, 60_000)

  afterAll(async () => {
    if (database) await database.onApplicationShutdown()
    if (setup) await setup.end()
    if (admin) {
      await admin.query(`drop database if exists "${databaseName}" with (force)`)
      await admin.end()
    }
  })

  /** Calls identity.set_kyc_tier as the migration grants it: the app role path. */
  async function callSetTier(actorUserId: string, accountId: string, tier: string, reason: string) {
    return database.withTransaction(
      { identity: { accountId, userId: actorUserId } },
      (transaction) =>
        transaction.query<{ account_id: string; kyc_tier: string; updated_at: Date }>(
          "select * from identity.set_kyc_tier($1, $2, $3, $4)",
          [actorUserId, accountId, tier, reason],
        ),
    )
  }

  /**
   * Runs one statement as hivorr_api with the given account context. The
   * work is rolled back unless `commit` is set, so a positive assertion can
   * read the committed row afterwards.
   */
  async function asAppRole<T extends { rows: unknown[] }>(
    accountId: string,
    userId: string,
    text: string,
    options: { commit?: boolean } = {},
  ) {
    const client = await database.pool.connect()
    try {
      await client.query("begin")
      await client.query("set local role hivorr_api")
      await client.query("select platform.set_identity_context($1, $2)", [accountId, userId])
      const result = await client.query(text)
      await client.query(options.commit ? "commit" : "rollback")
      return result as T
    } catch (error) {
      await client.query("rollback").catch(() => undefined)
      throw error
    } finally {
      client.release()
    }
  }

  async function tierOf(accountId: string): Promise<string> {
    const result = await setup.query<{ kyc_tier: string }>(
      "select kyc_tier from identity.accounts where id = $1",
      [accountId],
    )
    return result.rows[0]?.kyc_tier ?? "missing"
  }

  async function holdOf(accountId: string): Promise<string | null> {
    const result = await setup.query<{ financial_hold_reason: string | null }>(
      "select financial_hold_reason from identity.accounts where id = $1",
      [accountId],
    )
    return result.rows[0]?.financial_hold_reason ?? null
  }

  // --- set_kyc_tier permission and validation gates ------------------------

  it("refuses a tier change from an actor without the verifier permission", async () => {
    await expect(
      callSetTier(subjectUserId, subjectAccountId, "tier_2", "a genuine reason"),
    ).rejects.toMatchObject({
      code: "42501",
      message: expect.stringContaining("kyc_tier_forbidden"),
    })
  })

  it("assigns the tier when the actor holds admin.verification.review", async () => {
    await setup.query(
      `insert into admin.permission_grants (user_id, permission_key, scope_type, reason)
       values ($1, 'admin.verification.review', 'platform', 'integration test grant')`,
      [verifierUserId],
    )

    const result = await callSetTier(
      verifierUserId,
      subjectAccountId,
      "tier_2",
      "approved after review",
    )
    expect(result.rows[0]?.kyc_tier).toBe("tier_2")
    expect(await tierOf(subjectAccountId)).toBe("tier_2")
  })

  it("refuses a tier outside the approved ladder", async () => {
    await expect(
      callSetTier(verifierUserId, subjectAccountId, "tier_4", "a genuine reason"),
    ).rejects.toMatchObject({ code: "22023", message: expect.stringContaining("kyc_tier_invalid") })
  })

  it("refuses a reason shorter than five characters", async () => {
    await expect(
      callSetTier(verifierUserId, subjectAccountId, "tier_3", "no"),
    ).rejects.toMatchObject({
      code: "22023",
      message: expect.stringContaining("kyc_tier_reason_required"),
    })
  })

  it("refuses an unknown account", async () => {
    await expect(
      callSetTier(
        verifierUserId,
        "99999999-9999-4999-8999-999999999999",
        "tier_2",
        "a genuine reason",
      ),
    ).rejects.toMatchObject({
      code: "P0002",
      message: expect.stringContaining("kyc_account_not_found"),
    })
  })

  it("lets an access denial override the permission grant", async () => {
    await setup.query(
      `insert into admin.access_denials (user_id, permission_key, scope_type, reason)
       values ($1, 'admin.verification.review', 'platform', 'integration test denial')`,
      [verifierUserId],
    )

    await expect(
      callSetTier(verifierUserId, subjectAccountId, "tier_1", "a genuine reason"),
    ).rejects.toMatchObject({
      code: "42501",
      message: expect.stringContaining("kyc_tier_forbidden"),
    })

    await setup.query(
      "delete from admin.access_denials where user_id = $1 and permission_key = 'admin.verification.review'",
      [verifierUserId],
    )
  })

  // --- deposit caps and the KYC-upgrade hold lifecycle --------------------

  it("refuses a deposit for an unverified tier", async () => {
    const decision = await deposit.check({
      accountId: outsiderAccountId,
      userId: subjectUserId,
      tier: "tier_0",
      amount: "5000.0000",
      currency: "NGN",
      context,
    })
    expect(decision).toEqual({ allowed: false, reason: "kyc_required", cap: null })
  })

  it("allows a tier_1 deposit inside the seeded cap", async () => {
    // Land the account on tier_1 (it was set to tier_2 by the assignment
    // test above) so the cap tests speak the tier they gate.
    await callSetTier(verifierUserId, subjectAccountId, "tier_1", "deposit cap test setup")

    const decision = await deposit.check({
      accountId: subjectAccountId,
      userId: subjectUserId,
      tier: "tier_1",
      amount: "20000.0000",
      currency: "NGN",
      context,
    })
    expect(decision.allowed).toBe(true)
    expect(decision.reason).toBe("within_limit")
    expect(decision.cap).toBe("20000.0000")
  })

  it("blocks an over-cap tier_1 deposit and sets the KYC-upgrade hold with an audit row", async () => {
    const decision = await deposit.check({
      accountId: subjectAccountId,
      userId: subjectUserId,
      tier: "tier_1",
      amount: "20000.0001",
      currency: "NGN",
      context,
    })
    expect(decision).toEqual({ allowed: false, reason: "kyc_upgrade_required", cap: "20000.0000" })
    expect(await holdOf(subjectAccountId)).toBe("kyc_upgrade_required")

    const audit = await setup.query<{ count: number }>(
      "select count(*)::int as count from platform.audit_log where action = 'finance.deposit_blocked_kyc_upgrade'",
    )
    expect(audit.rows[0].count).toBeGreaterThanOrEqual(1)
  })

  it("blocks even a within-cap deposit while the hold is active", async () => {
    const decision = await deposit.check({
      accountId: subjectAccountId,
      userId: subjectUserId,
      tier: "tier_1",
      amount: "100.0000",
      currency: "NGN",
      context,
    })
    expect(decision).toEqual({ allowed: false, reason: "kyc_upgrade_required", cap: null })
  })

  it("re-assigning the same tier does not clear the hold", async () => {
    await callSetTier(verifierUserId, subjectAccountId, "tier_1", "re-approved without upgrade")
    expect(await holdOf(subjectAccountId)).toBe("kyc_upgrade_required")
  })

  it("an actual tier change clears the hold and lifts the deposit cap", async () => {
    await callSetTier(verifierUserId, subjectAccountId, "tier_3", "upgrade approved after review")

    expect(await holdOf(subjectAccountId)).toBeNull()

    const decision = await deposit.check({
      accountId: subjectAccountId,
      userId: subjectUserId,
      tier: "tier_3",
      amount: "5000000.0000",
      currency: "NGN",
      context,
    })
    expect(decision.allowed).toBe(true)
    expect(decision.reason).toBe("within_limit")
    expect(decision.cap).toBeNull()
  })

  // --- withdrawal caps read the seeded effective-dated rows ---------------

  it("refuses a tier_1 withdrawal above the daily cap", async () => {
    await expect(
      limits.check({
        accountId: subjectAccountId,
        userId: subjectUserId,
        tier: "tier_1",
        limitType: "withdrawal",
        currency: "NGN",
        amount: "30000.0001",
        direction: "out",
      }),
    ).rejects.toBeInstanceOf(ApiError)
  })

  it("allows a tier_3 withdrawal at the seeded cap", async () => {
    await expect(
      limits.check({
        accountId: subjectAccountId,
        userId: subjectUserId,
        tier: "tier_3",
        limitType: "withdrawal",
        currency: "NGN",
        amount: "1000000.0000",
        direction: "out",
      }),
    ).resolves.toBeUndefined()
  })

  // --- the app role cannot escalate a tier directly ----------------------

  it("refuses a direct tier write from the application role", async () => {
    await expect(
      asAppRole(
        subjectAccountId,
        subjectUserId,
        `update identity.accounts set kyc_tier = 'tier_3' where id = '${subjectAccountId}'`,
      ),
    ).rejects.toMatchObject({ code: "42501" })
    expect(await tierOf(subjectAccountId)).toBe("tier_3")
  })

  it("refuses every direct account-row update from the application role", async () => {
    await setup.query(
      "update identity.accounts set financial_hold_reason = 'kyc_upgrade_required' where id = $1",
      [subjectAccountId],
    )

    await expect(
      asAppRole(
        subjectAccountId,
        subjectUserId,
        `update identity.accounts set financial_hold_reason = null where id = '${subjectAccountId}'`,
      ),
    ).rejects.toMatchObject({ code: "42501" })

    await expect(
      asAppRole(
        subjectAccountId,
        subjectUserId,
        `update identity.accounts
            set financial_hold_reason = 'kyc_upgrade_required',
                financial_hold_at = now(),
                updated_at = now()
          where id = '${subjectAccountId}' and financial_hold_reason is null`,
      ),
    ).rejects.toMatchObject({ code: "42501" })
    expect(await holdOf(subjectAccountId)).toBe("kyc_upgrade_required")
  })

  it("refuses an account insert that names a tier", async () => {
    const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
    await expect(
      asAppRole(
        id,
        subjectUserId,
        `insert into identity.accounts (id, kyc_tier) values ('${id}', 'tier_3')`,
      ),
    ).rejects.toMatchObject({ code: "42501" })
  })

  it("still allows the application role to set the hold through the audited function", async () => {
    await setup.query("update identity.accounts set financial_hold_reason = null where id = $1", [
      subjectAccountId,
    ])

    await expect(
      asAppRole(
        subjectAccountId,
        subjectUserId,
        `select identity.set_kyc_upgrade_hold('${subjectAccountId}')`,
        { commit: true },
      ),
    ).resolves.toBeDefined()
    expect(await holdOf(subjectAccountId)).toBe("kyc_upgrade_required")

    // The function only tightens: a second call leaves the existing hold.
    await expect(
      asAppRole(
        subjectAccountId,
        subjectUserId,
        `select identity.set_kyc_upgrade_hold('${subjectAccountId}')`,
        { commit: true },
      ),
    ).resolves.toBeDefined()
    expect(await holdOf(subjectAccountId)).toBe("kyc_upgrade_required")
  })

  it("still allows the registration insert with only the id column", async () => {
    const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
    await expect(
      asAppRole(id, subjectUserId, `insert into identity.accounts (id) values ('${id}')`, {
        commit: true,
      }),
    ).resolves.toBeDefined()
    const rows = await setup.query<{ count: number }>(
      "select count(*)::int as count from identity.accounts where id = $1",
      [id],
    )
    expect(rows.rows[0].count).toBe(1)
    await setup.query("delete from identity.accounts where id = $1", [id])
  })

  it("hides another account's row from the application role", async () => {
    const result = await asAppRole<{ rows: { id: string }[] }>(
      subjectAccountId,
      subjectUserId,
      `select id from identity.accounts where id = '${outsiderAccountId}'`,
    )
    expect(result.rows).toHaveLength(0)
  })
})
