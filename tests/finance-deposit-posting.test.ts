import { createHmac } from "node:crypto"
import { createServer, type Server } from "node:http"

import { afterAll, beforeAll, describe, expect, it } from "vitest"

import type { ApiConfig } from "../server/src/config"
import type { DatabaseService } from "../server/src/db/database.service"
import type { IdentityService } from "../server/src/modules/identity"
import type { DepositEligibilityService } from "../server/src/modules/finance/deposit-eligibility.service"
import type { LedgerService } from "../server/src/modules/finance/ledger.service"
import { DepositPostingService } from "../server/src/modules/finance/deposit-posting.service"
import type { PaymentProviderSettingsService } from "../server/src/modules/platform"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const REFERENCE_ID = "33333333-3333-4333-8333-333333333333"
const ENTRY_ID = "44444444-4444-4444-8444-444444444444"
const CASE_ID = "55555555-5555-4555-8555-555555555555"
const CASE_REFERENCE = "CASE-000000001"
const TEST_KEY = "sk_test_deposit_posting"
const LIVE_KEY = "sk_live_deposit_posting"

const context = {
  audience: "app" as const,
  environment: "staging" as const,
  correlationId: "corr-deposit",
}

interface QueryCall {
  readonly text: string
  readonly values?: readonly unknown[]
}

interface CollectionOwner {
  readonly account_id: string
  readonly owner_user_id: string
}

interface ProviderSetting {
  readonly provider: "paystack" | "vfd"
  readonly mode: "test" | "live"
}

interface DepositDecision {
  readonly allowed: boolean
  readonly reason: "within_limit" | "kyc_upgrade_required" | "kyc_required"
}

interface HarnessOptions {
  /** `none` makes the insert hit the conflict path. */
  readonly insert?: "new" | "none"
  readonly existing?: Record<string, unknown> | null
  readonly collection?: CollectionOwner | null
  readonly decision?: DepositDecision
  /** The verified legal name; `null` is an explicit missing name. */
  readonly legalName?: string | null
  readonly queue?: {
    readonly case_id: string
    readonly case_reference: string
    readonly created: boolean
  }
  readonly throwCode?: string
  readonly baseUrl?: string
  readonly secretKeyTest?: string
  readonly settings?: ProviderSetting
  readonly duplicate?: boolean
}

function config(overrides: HarnessOptions = {}): ApiConfig {
  return {
    environment: "test",
    paystack: {
      baseUrl: overrides.baseUrl ?? "https://api.paystack.test",
      secretKeyTest: overrides.secretKeyTest ?? TEST_KEY,
      secretKeyLive: LIVE_KEY,
      preferredBank: "titan-paystack",
    },
    vfd: {
      requestTimeoutMs: 500,
      maxRetries: 0,
      retryBaseMs: 1,
    },
  } as unknown as ApiConfig
}

function harness(options: HarnessOptions = {}) {
  const queries: QueryCall[] = []
  const audits: unknown[][] = []
  const ledgerCalls: unknown[] = []
  const queueCalls: unknown[][] = []
  const eligibilityCalls: unknown[] = []
  const ledgerIds = ["ledger-wallet", "ledger-clearing"]
  const queueResult = options.queue ?? {
    case_id: CASE_ID,
    case_reference: CASE_REFERENCE,
    created: true,
  }

  const transaction = {
    client: {
      async query(text: string, values?: readonly unknown[]) {
        if (text.includes("platform.audit_log")) audits.push(values ?? [])
        return { rows: [], rowCount: 1 }
      },
    },
    async query(text: string, values?: readonly unknown[]) {
      if (options.throwCode) {
        throw Object.assign(new Error("database refused the write"), {
          code: options.throwCode,
        })
      }
      queries.push({ text, values })

      if (text.includes("finance.enqueue_webhook_event")) {
        return {
          rows: [
            {
              event_id: "66666666-6666-4666-8666-666666666666",
              duplicate: options.duplicate ?? false,
            },
          ],
          rowCount: 1,
        }
      }
      if (text.includes("finance.resolve_collection_account")) {
        return {
          rows: options.collection ? [options.collection] : [],
          rowCount: options.collection ? 1 : 0,
        }
      }
      if (text.includes("finance.queue_deposit_review")) {
        queueCalls.push(values ?? [])
        return { rows: [queueResult], rowCount: 1 }
      }
      if (text.includes("insert into finance.provider_references")) {
        return {
          rows:
            options.insert === "none"
              ? []
              : [
                  {
                    id: REFERENCE_ID,
                    status: "received",
                    journal_entry_id: null,
                  },
                ],
        }
      }
      if (text.includes("from finance.provider_references") && text.includes("for update")) {
        return { rows: options.existing ? [options.existing] : [] }
      }
      if (text.includes("from finance.collection_accounts")) {
        return { rows: options.collection ? [options.collection] : [] }
      }
      if (text.includes("finance.ensure_ledger_account")) {
        const id = ledgerIds.shift() ?? "ledger-extra"
        return { rows: [{ id }] }
      }
      if (text.includes("update finance.provider_references")) {
        return { rows: [], rowCount: 1 }
      }
      return { rows: [], rowCount: 0 }
    },
  }

  const database = {
    withTransaction: async (
      _options: unknown,
      work: (value: typeof transaction) => Promise<unknown>,
    ) => work(transaction),
  } as unknown as DatabaseService

  const identity = {
    getKycTierInTransaction: async () => "tier_1",
    getAccountLegalNameInTransaction: async () =>
      options.legalName === undefined ? "KUTI SEMA" : options.legalName,
  } as unknown as IdentityService

  const eligibility = {
    checkInTransaction: async (_transaction: unknown, input: unknown) => {
      eligibilityCalls.push(input)
      return options.decision ?? { allowed: true, reason: "within_limit" }
    },
  } as unknown as DepositEligibilityService

  const ledger = {
    postEntryInTransaction: async (_transaction: unknown, input: unknown, _context: unknown) => {
      ledgerCalls.push(input)
      return { id: ENTRY_ID }
    },
  } as unknown as LedgerService

  const settings = {
    activeSetting: async () => options.settings ?? { provider: "paystack", mode: "test" },
  } as unknown as PaymentProviderSettingsService

  const service = new DepositPostingService(
    database,
    config(options),
    identity,
    eligibility,
    ledger,
    settings,
  )

  return { service, queries, audits, ledgerCalls, queueCalls, eligibilityCalls }
}

function depositInput(overrides: Record<string, unknown> = {}) {
  return {
    accountId: ACCOUNT_ID,
    userId: USER_ID,
    provider: "paystack",
    providerReference: "dep-1",
    amount: "50.0000",
    currency: "NGN",
    occurredAt: "2026-11-26T10:00:00.000Z",
    payerName: "Kuti Sema",
    context,
    ...overrides,
  }
}

function existingRow(overrides: Record<string, unknown> = {}) {
  return {
    id: REFERENCE_ID,
    account_id: ACCOUNT_ID,
    direction: "deposit",
    status: "received",
    amount: "50.0000",
    currency: "NGN",
    journal_entry_id: null,
    payer_name_raw: null,
    payer_name_normalized: null,
    failure_reason: null,
    ...overrides,
  }
}

describe("deposit posting", () => {
  it("posts a deposit, marks the reference and audits it", async () => {
    const { service, queries, audits, ledgerCalls } = harness()

    const result = await service.postDeposit(depositInput())

    expect(result).toEqual({
      reference: "dep-1",
      accountId: ACCOUNT_ID,
      amount: "50.0000",
      currency: "NGN",
      status: "posted",
      journalEntryId: ENTRY_ID,
    })
    expect(ledgerCalls).toHaveLength(1)
    expect(ledgerCalls[0]).toMatchObject({
      kind: "deposit",
      reference: "DEP-dep-1",
      idempotencyKey: "deposit:paystack:dep-1",
      postings: [
        { accountId: "ledger-wallet", direction: "debit", amount: "50.0000" },
        {
          accountId: "ledger-clearing",
          direction: "credit",
          amount: "50.0000",
        },
      ],
    })
    expect(
      queries.some(
        (call) => call.text.includes("set status = 'posted'") && call.values?.[1] === ENTRY_ID,
      ),
    ).toBe(true)
    expect(audits).toHaveLength(2)
    expect(audits[0]).toContain("finance.deposit_payer_name_matched")
    expect(audits[0]).toContain("exact_normalised_match")
    expect(audits[1]).toContain("finance.deposit_posted")
  })

  it("replays an already posted reference without posting again", async () => {
    const { service, ledgerCalls, queries } = harness({
      insert: "none",
      existing: existingRow({
        status: "posted",
        journal_entry_id: ENTRY_ID,
        payer_name_raw: "Kuti Sema",
        payer_name_normalized: "KUTI SEMA",
      }),
    })

    const result = await service.postDeposit(depositInput())

    expect(result.status).toBe("replayed")
    expect(result.journalEntryId).toBe(ENTRY_ID)
    expect(ledgerCalls).toHaveLength(0)
    expect(
      queries.some(
        (call) =>
          call.text.includes("update finance.provider_references") &&
          call.text.includes("set status = 'posted'"),
      ),
    ).toBe(false)
  })

  it("keeps a held reference blocked without posting it", async () => {
    const { service, ledgerCalls, audits } = harness({
      insert: "none",
      existing: existingRow({ status: "failed" }),
    })

    const result = await service.postDeposit(depositInput())

    expect(result.status).toBe("blocked")
    expect(result.reason).toBe("kyc_upgrade_required")
    expect(ledgerCalls).toHaveLength(0)
    expect(audits).toHaveLength(0)
  })

  it("returns the stored failure reason for a failed reference replay", async () => {
    const { service, ledgerCalls, audits, queueCalls } = harness({
      insert: "none",
      existing: existingRow({
        status: "failed",
        failure_reason: "payer_name_mismatch",
        payer_name_raw: "Wrong Payer",
        payer_name_normalized: "PAYER WRONG",
      }),
    })

    const result = await service.postDeposit(depositInput())

    expect(result).toMatchObject({
      status: "blocked",
      reason: "payer_name_mismatch",
      journalEntryId: null,
    })
    expect(ledgerCalls).toHaveLength(0)
    expect(audits).toHaveLength(0)
    expect(queueCalls).toHaveLength(0)
  })

  it("refuses an over-cap deposit and marks the reference failed", async () => {
    const { service, queries, audits, ledgerCalls, queueCalls } = harness({
      decision: { allowed: false, reason: "kyc_upgrade_required" },
    })

    const result = await service.postDeposit(depositInput({ amount: "90000.0000" }))

    expect(result.status).toBe("blocked")
    expect(result.reason).toBe("kyc_upgrade_required")
    expect(result.journalEntryId).toBeNull()
    expect(ledgerCalls).toHaveLength(0)
    expect(audits).toHaveLength(1)
    expect(audits[0]).toContain("finance.deposit_payer_name_matched")
    expect(queueCalls).toHaveLength(0)
    expect(
      queries.some(
        (call) =>
          call.text.includes("set status = 'failed'") &&
          call.text.includes("failure_reason = $2") &&
          call.values?.[1] === "kyc_upgrade_required",
      ),
    ).toBe(true)
  })

  it("queues a manual review and credits nothing when the payer name mismatches", async () => {
    const { service, queries, audits, ledgerCalls, queueCalls, eligibilityCalls } = harness()

    const result = await service.postDeposit(depositInput({ payerName: "Wrong Payer" }))

    expect(result).toMatchObject({
      status: "blocked",
      reason: "payer_name_mismatch",
      journalEntryId: null,
    })
    expect(ledgerCalls).toHaveLength(0)
    expect(eligibilityCalls).toHaveLength(0)
    expect(queueCalls).toEqual([
      [REFERENCE_ID, "payer_name_mismatch", "Wrong Payer", "PAYER WRONG", "KUTI SEMA"],
    ])
    expect(
      queries.some(
        (call) =>
          call.text.includes("insert into finance.provider_references") &&
          call.values?.[5] === "Wrong Payer" &&
          call.values?.[6] === "PAYER WRONG",
      ),
    ).toBe(true)
    expect(audits).toHaveLength(1)
    expect(audits[0]).toContain("finance.deposit_payer_name_rejected")
    expect(audits[0]).toContain("payer_name_mismatch")
  })

  it("queues a manual review when the verified legal name is missing", async () => {
    const { service, ledgerCalls, audits, queueCalls } = harness({ legalName: null })

    const result = await service.postDeposit(depositInput())

    expect(result).toMatchObject({
      status: "blocked",
      reason: "legal_name_missing",
      journalEntryId: null,
    })
    expect(ledgerCalls).toHaveLength(0)
    expect(queueCalls).toEqual([
      [REFERENCE_ID, "legal_name_missing", "Kuti Sema", "KUTI SEMA", null],
    ])
    expect(audits).toHaveLength(1)
    expect(audits[0]).toContain("finance.deposit_payer_name_rejected")
    expect(audits[0]).toContain("legal_name_missing")
  })

  it("queues a manual review when the provider sent no payer name", async () => {
    const { service, ledgerCalls, audits, queueCalls } = harness()

    const result = await service.postDeposit(depositInput({ payerName: null }))

    expect(result).toMatchObject({
      status: "blocked",
      reason: "payer_name_missing",
      journalEntryId: null,
    })
    expect(ledgerCalls).toHaveLength(0)
    expect(queueCalls).toEqual([[REFERENCE_ID, "payer_name_missing", null, null, "KUTI SEMA"]])
    expect(audits).toHaveLength(1)
    expect(audits[0]).toContain("finance.deposit_payer_name_rejected")
    expect(audits[0]).toContain("payer_name_missing")
  })

  it("allows a reordered payer name and stores its canonical form", async () => {
    const { service, queries, audits, ledgerCalls } = harness()

    const result = await service.postDeposit(depositInput({ payerName: "  Sema   Kuti " }))

    expect(result.status).toBe("posted")
    expect(ledgerCalls).toHaveLength(1)
    expect(
      queries.some(
        (call) =>
          call.text.includes("insert into finance.provider_references") &&
          call.values?.[5] === "  Sema   Kuti " &&
          call.values?.[6] === "KUTI SEMA",
      ),
    ).toBe(true)
    expect(audits.map((values) => values[4])).toEqual([
      "finance.deposit_payer_name_matched",
      "finance.deposit_posted",
    ])
  })

  it("backfills missing payer names on a pre-migration reference replay", async () => {
    const { service, queries, ledgerCalls } = harness({
      insert: "none",
      existing: existingRow(),
    })

    const result = await service.postDeposit(depositInput())

    expect(result.status).toBe("posted")
    expect(ledgerCalls).toHaveLength(1)
    expect(
      queries.some(
        (call) =>
          call.text.includes("set payer_name_raw = coalesce(payer_name_raw, $2)") &&
          call.values?.[1] === "Kuti Sema" &&
          call.values?.[2] === "KUTI SEMA",
      ),
    ).toBe(true)
  })

  it("refuses a deposit when the account is not KYC verified", async () => {
    const { service, ledgerCalls } = harness({
      decision: { allowed: false, reason: "kyc_required" },
    })

    const result = await service.postDeposit(depositInput())

    expect(result).toMatchObject({
      status: "blocked",
      reason: "kyc_required",
    })
    expect(ledgerCalls).toHaveLength(0)
  })

  it("rejects a reference reused for a different movement", async () => {
    const { service } = harness({
      insert: "none",
      existing: existingRow({ amount: "10.0000" }),
    })

    await expect(service.postDeposit(depositInput())).rejects.toMatchObject({
      code: "CONFLICT",
      statusCode: 409,
    })
  })

  it("rejects a reference that cannot be resolved after a conflict", async () => {
    const { service } = harness({ insert: "none", existing: null })

    await expect(service.postDeposit(depositInput())).rejects.toMatchObject({
      code: "CONFLICT",
    })
  })

  it("maps a database permission denial to FORBIDDEN", async () => {
    const { service } = harness({ throwCode: "42501" })

    await expect(service.postDeposit(depositInput())).rejects.toMatchObject({
      code: "FORBIDDEN",
      statusCode: 403,
    })
  })

  it("maps a duplicate or check violation to CONFLICT", async () => {
    const { service } = harness({ throwCode: "23505" })

    await expect(service.postDeposit(depositInput())).rejects.toMatchObject({
      code: "CONFLICT",
    })
  })
})

/** Webhook intake: signature, event shape and provider configuration. */
describe("Paystack webhook intake", () => {
  let server: Server
  let baseUrl: string
  let verifyCalls = 0
  let authorization: string | undefined
  let senderName: string | undefined = "KUTI SEMA"
  let verifiedStatus = "success"

  beforeAll(async () => {
    server = createServer((request, response) => {
      if (request.url?.startsWith("/transaction/verify/")) {
        verifyCalls += 1
        authorization = String(request.headers.authorization ?? "")
        response.writeHead(200, { "content-type": "application/json" })
        response.end(
          JSON.stringify({
            status: true,
            data: {
              reference: "dep-1",
              amount: 5000,
              currency: "NGN",
              status: verifiedStatus,
              paid_at: "2026-11-26T10:00:00.000Z",
              customer: { email: "user@example.com", customer_code: "CUS_1" },
              authorization: senderName === undefined ? {} : { sender_name: senderName },
              dedicated_account: { account_number: "1234567890" },
            },
          }),
        )
        return
      }
      response.writeHead(404, { "content-type": "application/json" })
      response.end(JSON.stringify({ status: false }))
    })
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()))
    const address = server.address()
    if (!address || typeof address === "string") {
      throw new Error("the test server did not bind a port")
    }
    baseUrl = `http://127.0.0.1:${address.port}`
  })

  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    )
  })

  function webhookHarness(options: Omit<HarnessOptions, "baseUrl"> = {}) {
    return harness({ ...options, baseUrl })
  }

  function sign(body: string, key = TEST_KEY): string {
    return createHmac("sha512", key).update(Buffer.from(body)).digest("hex")
  }

  const depositBody = JSON.stringify({
    event: "charge.success",
    data: {
      reference: "dep-1",
      amount: 5000,
      currency: "NGN",
      status: "success",
      paid_at: "2026-11-26T10:00:00.000Z",
      dedicated_account: { account_number: "1234567890" },
    },
  })

  it("ignores a webhook while VFD is the active provider without enqueueing", async () => {
    const { service, queries } = webhookHarness({
      settings: { provider: "vfd", mode: "test" },
    })

    await expect(service.acceptPaystackWebhook(Buffer.from("{}"), "abc")).resolves.toEqual({
      accepted: false,
      posted: false,
      reason: "provider_paused",
    })
    expect(queries).toHaveLength(0)
  })

  it("refuses to verify a webhook without a configured key", async () => {
    const { service, queries } = webhookHarness({ secretKeyTest: "" })

    await expect(service.acceptPaystackWebhook(Buffer.from("{}"), "abc")).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      statusCode: 503,
    })
    expect(queries).toHaveLength(0)
  })

  it("rejects a signature that does not match the body without storing it", async () => {
    const { service, queries } = webhookHarness()
    const body = JSON.stringify({ event: "charge.success", data: {} })

    await expect(
      service.acceptPaystackWebhook(Buffer.from(body), sign(`${body} `)),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED", statusCode: 401 })
    expect(queries).toHaveLength(0)
  })

  it("accepts a live-mode signature with the live key and refuses cross-mode signatures", async () => {
    const body = depositBody
    const live = webhookHarness({ settings: { provider: "paystack", mode: "live" } })
    await expect(
      live.service.acceptPaystackWebhook(Buffer.from(body), sign(body, LIVE_KEY)),
    ).resolves.toEqual({ accepted: true, posted: false, reason: "queued" })
    expect(live.queries.filter((call) => call.text.includes("enqueue_webhook_event"))).toHaveLength(
      1,
    )

    const liveWrongKey = webhookHarness({ settings: { provider: "paystack", mode: "live" } })
    await expect(
      liveWrongKey.service.acceptPaystackWebhook(Buffer.from(body), sign(body, TEST_KEY)),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED", statusCode: 401 })
    expect(liveWrongKey.queries).toHaveLength(0)

    const testWrongKey = webhookHarness()
    await expect(
      testWrongKey.service.acceptPaystackWebhook(Buffer.from(body), sign(body, LIVE_KEY)),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED", statusCode: 401 })
    expect(testWrongKey.queries).toHaveLength(0)
  })

  it("stores a signed body that is not JSON instead of parsing it in the request", async () => {
    verifyCalls = 0
    const { service, queries, ledgerCalls } = webhookHarness()
    const body = "not-json"

    await expect(service.acceptPaystackWebhook(Buffer.from(body), sign(body))).resolves.toEqual({
      accepted: true,
      posted: false,
      reason: "queued",
    })
    expect(verifyCalls).toBe(0)
    expect(ledgerCalls).toHaveLength(0)
    const enqueue = queries.find((call) => call.text.includes("enqueue_webhook_event"))
    expect(enqueue?.values?.[2]).toEqual(Buffer.from(body))

    await expect(service.processPaystackWebhook(Buffer.from(body))).resolves.toEqual({
      accepted: false,
      posted: false,
      reason: "invalid_json",
    })
  })

  it("stores a signed deposit without provider or ledger work and reports duplicate deliveries", async () => {
    verifyCalls = 0
    const { service, queries, ledgerCalls } = webhookHarness()
    const body = depositBody

    await expect(service.acceptPaystackWebhook(Buffer.from(body), sign(body))).resolves.toEqual({
      accepted: true,
      posted: false,
      reason: "queued",
    })
    expect(verifyCalls).toBe(0)
    expect(ledgerCalls).toHaveLength(0)
    const enqueue = queries.find((call) => call.text.includes("enqueue_webhook_event"))
    expect(enqueue?.values?.[0]).toBe("paystack")
    expect(enqueue?.values?.[2]).toEqual(Buffer.from(body))

    const duplicate = webhookHarness({ duplicate: true })
    await expect(
      duplicate.service.acceptPaystackWebhook(Buffer.from(body), sign(body)),
    ).resolves.toEqual({ accepted: true, posted: false, reason: "duplicate" })
  })

  it("processes a stored non-deposit event as ignored without posting", async () => {
    const { service, ledgerCalls } = webhookHarness()
    const body = JSON.stringify({ event: "transfer.success", data: {} })

    await expect(service.processPaystackWebhook(Buffer.from(body))).resolves.toEqual({
      accepted: false,
      posted: false,
      reason: "not_a_deposit",
    })
    expect(ledgerCalls).toHaveLength(0)
  })

  it("processes a stored deposit, verifies it and posts it once", async () => {
    verifyCalls = 0
    authorization = undefined
    senderName = "KUTI SEMA"
    const { service, ledgerCalls } = webhookHarness({
      collection: { account_id: ACCOUNT_ID, owner_user_id: USER_ID },
    })

    const result = await service.processPaystackWebhook(Buffer.from(depositBody))

    expect(result).toEqual({ accepted: true, posted: true })
    expect(verifyCalls).toBe(1)
    expect(authorization).toBe(`Bearer ${TEST_KEY}`)
    expect(ledgerCalls).toHaveLength(1)
    expect(ledgerCalls[0]).toMatchObject({
      idempotencyKey: "deposit:paystack:dep-1",
      postings: [
        { direction: "debit", amount: "50.0000" },
        { direction: "credit", amount: "50.0000" },
      ],
    })
  })

  it("does not fall back to email when the sender name is missing", async () => {
    verifyCalls = 0
    senderName = undefined
    try {
      const { service, ledgerCalls, queueCalls } = webhookHarness({
        collection: { account_id: ACCOUNT_ID, owner_user_id: USER_ID },
      })

      const result = await service.processPaystackWebhook(Buffer.from(depositBody))

      expect(result).toEqual({
        accepted: true,
        posted: false,
        reason: "payer_name_missing",
      })
      expect(ledgerCalls).toHaveLength(0)
      expect(queueCalls).toEqual([[REFERENCE_ID, "payer_name_missing", null, null, "KUTI SEMA"]])
    } finally {
      senderName = "KUTI SEMA"
    }
  })

  it("marks a provider-verified non-received deposit as terminal not_paid without collection or ledger work", async () => {
    verifyCalls = 0
    verifiedStatus = "failed"
    try {
      const { service, queries, ledgerCalls } = webhookHarness({
        collection: { account_id: ACCOUNT_ID, owner_user_id: USER_ID },
      })

      await expect(service.processPaystackWebhook(Buffer.from(depositBody))).resolves.toEqual({
        accepted: true,
        posted: false,
        reason: "not_paid",
      })
      expect(verifyCalls).toBe(1)
      expect(queries.some((call) => call.text.includes("resolve_collection_account"))).toBe(false)
      expect(ledgerCalls).toHaveLength(0)
    } finally {
      verifiedStatus = "success"
    }
  })

  it("ignores a stored deposit it cannot attribute to a collection account", async () => {
    const { service, ledgerCalls } = webhookHarness({ collection: null })

    const result = await service.processPaystackWebhook(Buffer.from(depositBody))

    expect(result).toEqual({
      accepted: true,
      posted: false,
      reason: "collection_not_found",
    })
    expect(ledgerCalls).toHaveLength(0)
  })

  it("uses the live key when the active mode is live", async () => {
    authorization = undefined
    const { service } = webhookHarness({
      settings: { provider: "paystack", mode: "live" },
      collection: { account_id: ACCOUNT_ID, owner_user_id: USER_ID },
    })
    const body = depositBody

    await service.processPaystackWebhook(Buffer.from(body))

    expect(authorization).toBe(`Bearer ${LIVE_KEY}`)
  })
})
