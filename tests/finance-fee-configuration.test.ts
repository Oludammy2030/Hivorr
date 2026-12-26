import { randomUUID } from "node:crypto"

import { describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext } from "../server/src/db/transaction"
import {
  FeeConfigService,
  type CreateDeliveryFeeConfigurationInput,
  type CreateSellerCommissionConfigurationInput,
} from "../server/src/modules/market"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const AT = "2026-12-23T00:00:00.000Z"

const context = {
  audience: "control",
  environment: "staging",
  ip: "127.0.0.1",
  userAgent: "vitest-fee-config",
  correlationId: "corr-fee-config",
  sessionId: "33333333-3333-4333-8333-333333333333",
}

interface FeeRow {
  id: string
  currency: string
  base_fee: string
  included_km: string
  per_km_fee: string
  included_kg: string
  per_kg_fee: string
  rider_share_bps: number
  effective_from: string
  effective_to: string | null
  reason: string | null
  created_by: string | null
  created_at: string
}

interface CommissionRow {
  id: string
  seller_commission_bps: number
  currency: string
  effective_from: string
  effective_to: string | null
  reason: string | null
  created_by: string | null
  created_at: string
}

function feeRow(overrides: Partial<FeeRow> = {}): FeeRow {
  return {
    id: "01900000-0000-7000-8000-000000000401",
    currency: "NGN",
    base_fee: "500.0000",
    included_km: "3.000",
    per_km_fee: "100.0000",
    included_kg: "5.000",
    per_kg_fee: "50.0000",
    rider_share_bps: 8000,
    effective_from: "2026-01-01T00:00:00.000Z",
    effective_to: null,
    reason: "Synthetic staging fixture",
    created_by: USER_ID,
    created_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  }
}

function commissionRow(overrides: Partial<CommissionRow> = {}): CommissionRow {
  return {
    id: "01900000-0000-7000-8000-000000000402",
    seller_commission_bps: 500,
    currency: "NGN",
    effective_from: "2026-01-01T00:00:00.000Z",
    effective_to: null,
    reason: "Synthetic staging fixture",
    created_by: USER_ID,
    created_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  }
}

interface Call {
  readonly text: string
  readonly values: readonly unknown[] | undefined
  readonly client: boolean
}

interface FakeOptions {
  readonly permission?: boolean
  readonly feeRows?: readonly FeeRow[]
  readonly commissionRows?: readonly CommissionRow[]
  readonly insertedFee?: FeeRow | null
  readonly insertedCommission?: CommissionRow | null
  readonly error?: Error & { code?: string }
  readonly failOn?: "fee" | "commission"
}

class FakeTransaction {
  readonly calls: Call[] = []
  private readonly permission: boolean
  private readonly feeRows: readonly FeeRow[]
  private readonly commissionRows: readonly CommissionRow[]
  private readonly insertedFee: FeeRow | null
  private readonly insertedCommission: CommissionRow | null
  private readonly error: (Error & { code?: string }) | undefined
  private readonly failOn: "fee" | "commission"

  constructor(options: FakeOptions = {}) {
    this.permission = options.permission ?? true
    this.feeRows = options.feeRows ?? [feeRow()]
    this.commissionRows = options.commissionRows ?? [commissionRow()]
    this.insertedFee = options.insertedFee === undefined ? feeRow() : options.insertedFee
    this.insertedCommission =
      options.insertedCommission === undefined ? commissionRow() : options.insertedCommission
    this.error = options.error
    this.failOn = options.failOn ?? "fee"
  }

  readonly query = async (text: string, values?: readonly unknown[]) => {
    this.calls.push({ text, values, client: false })
    if (text.includes("actor_holds_platform_permission")) {
      return { rows: [{ allowed: this.permission }], rowCount: 1 }
    }
    if (text.includes("create_delivery_fee_configuration")) {
      if (this.error && this.failOn === "fee") throw this.error
      return {
        rows: this.insertedFee ? [this.insertedFee] : [],
        rowCount: this.insertedFee ? 1 : 0,
      }
    }
    if (text.includes("create_seller_commission_configuration")) {
      if (this.error && this.failOn === "commission") throw this.error
      return {
        rows: this.insertedCommission ? [this.insertedCommission] : [],
        rowCount: this.insertedCommission ? 1 : 0,
      }
    }
    if (text.includes("from market.delivery_fee_configurations")) {
      const list = text.includes("created_by") && text.includes("reason")
      return {
        rows: this.feeRows.map((row) => (list ? row : withoutAudit(row))),
        rowCount: this.feeRows.length,
      }
    }
    if (text.includes("from market.seller_commission_configurations")) {
      const list = text.includes("created_by") && text.includes("reason")
      return {
        rows: this.commissionRows.map((row) => (list ? row : withoutAudit(row))),
        rowCount: this.commissionRows.length,
      }
    }
    if (text.includes("insert into platform.audit_log")) {
      return { rows: [], rowCount: 1 }
    }
    throw new Error(`unexpected query: ${text}`)
  }

  readonly client = {
    query: async (text: string, values?: readonly unknown[]) => {
      this.calls.push({ text, values, client: true })
      if (text.includes("insert into platform.audit_log")) {
        return { rows: [], rowCount: 1 }
      }
      throw new Error(`unexpected client query: ${text}`)
    },
  }
}

function withoutAudit(row: FeeRow | CommissionRow): Record<string, unknown> {
  const { reason: _reason, created_by: _createdBy, ...rest } = row
  return rest
}

function serviceWith(transaction: FakeTransaction): FeeConfigService {
  const database = {
    withTransaction: async (
      _options: unknown,
      work: (value: TransactionContext) => Promise<unknown>,
    ) => work(transaction as unknown as TransactionContext),
  } as unknown as DatabaseService
  return new FeeConfigService(database)
}

function deliveryInput(
  overrides: Partial<CreateDeliveryFeeConfigurationInput> = {},
): CreateDeliveryFeeConfigurationInput {
  return {
    accountId: ACCOUNT_ID,
    userId: USER_ID,
    baseFee: "500.0000",
    includedKm: "3.000",
    perKmFee: "100.0000",
    includedKg: "5.000",
    perKgFee: "50.0000",
    riderShareBps: 8000,
    effectiveFrom: "2026-01-01T00:00:00.000Z",
    effectiveTo: null,
    reason: "Approve synthetic staging launch fee schedule",
    context,
    ...overrides,
  }
}

function commissionInput(
  overrides: Partial<CreateSellerCommissionConfigurationInput> = {},
): CreateSellerCommissionConfigurationInput {
  return {
    accountId: ACCOUNT_ID,
    userId: USER_ID,
    sellerCommissionBps: 0,
    effectiveFrom: "2026-01-01T00:00:00.000Z",
    effectiveTo: "2026-07-01T00:00:00.000Z",
    reason: "Approve synthetic launch zero-commission window",
    context,
    ...overrides,
  }
}

describe("market fee configuration service", () => {
  it("lists NGN configuration history with reason and creator for an authorised control reader", async () => {
    const transaction = new FakeTransaction({
      feeRows: [feeRow()],
      commissionRows: [
        commissionRow({
          id: "01900000-0000-7000-8000-000000000403",
          seller_commission_bps: 0,
          effective_to: "2026-07-01T00:00:00.000Z",
        }),
        commissionRow(),
      ],
    })
    const registry = await serviceWith(transaction).listConfigurations({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
    })

    expect(registry.deliveryFeeConfigurations).toHaveLength(1)
    expect(registry.deliveryFeeConfigurations[0]).toMatchObject({
      id: "01900000-0000-7000-8000-000000000401",
      currency: "NGN",
      baseFee: "500.0000",
      effectiveFrom: "2026-01-01T00:00:00.000Z",
      effectiveTo: null,
      reason: "Synthetic staging fixture",
      createdBy: USER_ID,
    })
    expect(registry.sellerCommissionConfigurations).toHaveLength(2)
    expect(registry.sellerCommissionConfigurations.map((row) => row.sellerCommissionBps)).toEqual([
      0, 500,
    ])
    expect(registry.sellerCommissionConfigurations.every((row) => row.currency === "NGN")).toBe(
      true,
    )
    const permission = transaction.calls.find((call) =>
      call.text.includes("actor_holds_platform_permission"),
    )
    expect(permission?.values).toEqual([USER_ID, "admin.configuration.read"])
  })

  it("refuses a configuration reader without admin.configuration.read", async () => {
    const transaction = new FakeTransaction({ permission: false })
    await expect(
      serviceWith(transaction).listConfigurations({ accountId: ACCOUNT_ID, userId: USER_ID }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    expect(
      transaction.calls.some((call) =>
        call.text.includes("from market.delivery_fee_configurations"),
      ),
    ).toBe(false)
  })

  it("appends a delivery fee row through the privileged function and audits with reason", async () => {
    const transaction = new FakeTransaction({
      insertedFee: feeRow({ reason: "  Approval for synthetic launch  ".trim() }),
    })
    const view = await serviceWith(transaction).createDeliveryFeeConfiguration(deliveryInput())

    expect(view).toMatchObject({
      currency: "NGN",
      baseFee: "500.0000",
      includedKm: "3.000",
      riderShareBps: 8000,
      effectiveFrom: "2026-01-01T00:00:00.000Z",
      createdBy: USER_ID,
      reason: "Approval for synthetic launch",
    })
    const insert = transaction.calls.find((call) =>
      call.text.includes("create_delivery_fee_configuration"),
    )
    expect(insert?.values?.slice(0, 10)).toEqual([
      USER_ID,
      "500.0000",
      "3.000",
      "100.0000",
      "5.000",
      "50.0000",
      8000,
      "2026-01-01T00:00:00.000Z",
      null,
      "Approve synthetic staging launch fee schedule",
    ])
    const audit = transaction.calls.find((call) => call.client)
    expect(audit?.values?.[4]).toBe("finance.delivery_fee_configuration_created")
    expect(audit?.values?.[5]).toBe("delivery_fee_configuration")
    expect(audit?.values?.[13]).toBe("Approve synthetic staging launch fee schedule")
    expect(audit?.values?.[15]).toBe("admin.configuration.write")
    expect(JSON.parse(String(audit?.values?.[8]))).toMatchObject({
      baseFee: "500.0000",
      riderShareBps: 8000,
      effectiveFrom: "2026-01-01T00:00:00.000Z",
      effectiveTo: null,
      currency: "NGN",
    })
  })

  it("appends a seller commission schedule row and audits the 0 bps window", async () => {
    const transaction = new FakeTransaction({
      insertedCommission: commissionRow({
        seller_commission_bps: 0,
        effective_to: "2026-07-01T00:00:00.000Z",
        reason: "Approve synthetic launch zero-commission window",
      }),
    })
    const view =
      await serviceWith(transaction).createSellerCommissionConfiguration(commissionInput())

    expect(view).toMatchObject({
      sellerCommissionBps: 0,
      currency: "NGN",
      effectiveFrom: "2026-01-01T00:00:00.000Z",
      effectiveTo: "2026-07-01T00:00:00.000Z",
      createdBy: USER_ID,
    })
    const insert = transaction.calls.find((call) =>
      call.text.includes("create_seller_commission_configuration"),
    )
    expect(insert?.values).toEqual([
      USER_ID,
      0,
      "2026-01-01T00:00:00.000Z",
      "2026-07-01T00:00:00.000Z",
      "Approve synthetic launch zero-commission window",
    ])
    const audit = transaction.calls.find((call) => call.client)
    expect(audit?.values?.[4]).toBe("finance.seller_commission_configuration_created")
    expect(audit?.values?.[5]).toBe("seller_commission_configuration")
    expect(audit?.values?.[13]).toBe("Approve synthetic launch zero-commission window")
    expect(audit?.values?.[15]).toBe("admin.configuration.write")
  })

  it("maps permission denial from the database function to forbidden without an audit row", async () => {
    const denied = Object.assign(new Error("fee_configuration_write_forbidden"), { code: "42501" })
    const transaction = new FakeTransaction({ error: denied })
    await expect(
      serviceWith(transaction).createDeliveryFeeConfiguration(deliveryInput()),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    expect(transaction.calls.some((call) => call.client)).toBe(false)
  })

  it("maps an overlapping effective window to conflict without an audit row", async () => {
    const overlap = Object.assign(new Error("delivery_fee_configuration_overlap"), {
      code: "23514",
    })
    const transaction = new FakeTransaction({ error: overlap })
    await expect(
      serviceWith(transaction).createDeliveryFeeConfiguration(deliveryInput()),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    expect(transaction.calls.some((call) => call.client)).toBe(false)
  })

  it("rejects malformed values and invalid effective windows before touching the database", async () => {
    const transaction = new FakeTransaction()
    const service = serviceWith(transaction)

    await expect(
      service.createDeliveryFeeConfiguration(deliveryInput({ baseFee: "-1.0000" })),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      service.createDeliveryFeeConfiguration(deliveryInput({ includedKm: "3.1234" })),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      service.createDeliveryFeeConfiguration(deliveryInput({ riderShareBps: 10_001 })),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      service.createDeliveryFeeConfiguration(deliveryInput({ reason: "no" })),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      service.createDeliveryFeeConfiguration(
        deliveryInput({
          effectiveFrom: "2026-07-01T00:00:00.000Z",
          effectiveTo: "2026-07-01T00:00:00.000Z",
        }),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      service.createSellerCommissionConfiguration(commissionInput({ sellerCommissionBps: -1 })),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      service.createSellerCommissionConfiguration(commissionInput({ effectiveFrom: "not-a-date" })),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })

    expect(transaction.calls).toHaveLength(0)
  })

  it("resolves effective configuration fail-closed for missing, gapped and expired windows", async () => {
    const missingTransaction = new FakeTransaction({ feeRows: [], commissionRows: [] })
    const missingService = serviceWith(missingTransaction)
    await expect(
      missingService.resolveEffectiveDeliveryFeeConfiguration(
        missingTransaction as unknown as TransactionContext,
        AT,
      ),
    ).rejects.toMatchObject({ code: "CONFIGURATION_MISSING", statusCode: 409 })
    await expect(
      missingService.resolveEffectiveSellerCommissionConfiguration(
        missingTransaction as unknown as TransactionContext,
        AT,
      ),
    ).rejects.toMatchObject({ code: "CONFIGURATION_MISSING", statusCode: 409 })

    const expiredTransaction = new FakeTransaction({
      feeRows: [
        feeRow({
          effective_from: "2025-01-01T00:00:00.000Z",
          effective_to: "2026-01-01T00:00:00.000Z",
        }),
      ],
      commissionRows: [
        commissionRow({
          effective_from: "2027-01-01T00:00:00.000Z",
        }),
      ],
    })
    const expiredService = serviceWith(expiredTransaction)
    await expect(
      expiredService.resolveEffectiveDeliveryFeeConfiguration(
        expiredTransaction as unknown as TransactionContext,
        AT,
      ),
    ).rejects.toMatchObject({ code: "CONFIGURATION_MISSING", statusCode: 409 })
    await expect(
      expiredService.resolveEffectiveSellerCommissionConfiguration(
        expiredTransaction as unknown as TransactionContext,
        AT,
      ),
    ).rejects.toMatchObject({ code: "CONFIGURATION_MISSING", statusCode: 409 })

    const overlappingTransaction = new FakeTransaction({
      feeRows: [
        feeRow(),
        feeRow({
          id: randomUUID(),
          effective_from: "2026-06-01T00:00:00.000Z",
          effective_to: "2027-01-01T00:00:00.000Z",
        }),
      ],
      commissionRows: [commissionRow()],
    })
    const overlappingService = serviceWith(overlappingTransaction)
    await expect(
      overlappingService.resolveEffectiveDeliveryFeeConfiguration(
        overlappingTransaction as unknown as TransactionContext,
        AT,
      ),
    ).rejects.toMatchObject({ code: "CONFIGURATION_MISSING", statusCode: 409 })

    const validTransaction = new FakeTransaction()
    const validService = serviceWith(validTransaction)
    await expect(
      validService.resolveEffectiveDeliveryFeeConfiguration(
        validTransaction as unknown as TransactionContext,
        AT,
      ),
    ).resolves.toMatchObject({ riderShareBps: 8000, currency: "NGN" })
    await expect(
      validService.resolveEffectiveSellerCommissionConfiguration(
        validTransaction as unknown as TransactionContext,
        AT,
      ),
    ).resolves.toMatchObject({ sellerCommissionBps: 500, currency: "NGN" })
  })
})
