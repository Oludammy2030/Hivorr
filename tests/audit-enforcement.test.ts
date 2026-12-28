import type { PoolClient } from "pg"
import { describe, expect, it } from "vitest"

import { appendAudit, type AuditEntry } from "../server/src/modules/platform"

/**
 * Declared audit shape enforcement (EP-02-056).
 *
 * `appendAudit` refuses to write a verification or financial event that does not
 * match its declaration, and it refuses before the insert. The record is
 * evidence: a row with the wrong capability, no outcome, or no prior state is
 * worse than no row, because it looks like proof.
 */

interface WrittenRow {
  readonly text: string
  readonly values: readonly unknown[] | undefined
}

function recordingClient(): { client: PoolClient; written: WrittenRow[] } {
  const written: WrittenRow[] = []
  const client = {
    query: async (text: string, values?: readonly unknown[]) => {
      written.push({ text, values })
      return { rows: [] }
    },
  } as unknown as PoolClient
  return { client, written }
}

const base: AuditEntry = {
  actorType: "user",
  actorId: "11111111-1111-4111-8111-111111111111",
  actorAudience: "app",
  environment: "test",
  action: "profile.verification_started",
  targetType: "verification_lane",
  targetId: "identity",
  beforeSummary: { state: "draft" },
  afterSummary: { state: "in_progress" },
  correlationId: "corr-audit-enforcement",
}

function entry(overrides: Partial<AuditEntry>): AuditEntry {
  return { ...base, ...overrides }
}

async function failureOf(input: AuditEntry): Promise<Error> {
  const { client } = recordingClient()
  try {
    await appendAudit(client, input)
  } catch (error) {
    return error as Error
  }
  throw new Error("expected appendAudit to fail")
}

describe("appendAudit declaration enforcement", () => {
  it("writes a fully shaped self-service action and records its summaries", async () => {
    const { client, written } = recordingClient()

    await appendAudit(client, entry({}))

    expect(written).toHaveLength(1)
    const values = written[0]!.values!
    expect(values[4]).toBe("profile.verification_started")
    expect(values[5]).toBe("verification_lane")
    expect(values[6]).toBe("identity")
    expect(values[7]).toBe(JSON.stringify({ state: "draft" }))
    expect(values[8]).toBe(JSON.stringify({ state: "in_progress" }))
    expect(values[15]).toBeNull()
  })

  it("records the declared capability on a capability-authorised action", async () => {
    const { client, written } = recordingClient()

    await appendAudit(
      client,
      entry({
        actorType: "admin",
        actorAudience: "control",
        action: "verification.approved",
        targetType: "case",
        targetId: "22222222-2222-4222-8222-222222222222",
        reason: "The submitted identity document matches the account holder.",
        capability: "admin.verification.review",
      }),
    )

    expect(written[0]!.values![15]).toBe("admin.verification.review")
  })

  it("refuses a capability action with no capability", async () => {
    const error = await failureOf(
      entry({
        action: "verification.rejected",
        targetType: "case",
        reason: "The document is illegible.",
      }),
    )
    expect(error.message).toMatch(/capability required/)
  })

  it("refuses a capability action that claims a different capability", async () => {
    const error = await failureOf(
      entry({
        action: "verification.rejected",
        targetType: "case",
        reason: "The document is illegible.",
        capability: "admin.report.read",
      }),
    )
    expect(error.message).toMatch(/capability required/)
  })

  it("refuses a self-service action that claims a capability", async () => {
    const error = await failureOf(entry({ capability: "admin.verification.review" }))
    expect(error.message).toMatch(/capability not applicable/)
  })

  it("refuses an event against the wrong target type", async () => {
    const error = await failureOf(entry({ targetType: "case" }))
    expect(error.message).toMatch(/target mismatch/)
  })

  it("refuses a change with no outcome summary", async () => {
    const error = await failureOf(entry({ afterSummary: undefined }))
    expect(error.message).toMatch(/outcome summary required/)
  })

  it("refuses a change with no prior state where the declaration requires one", async () => {
    const error = await failureOf(entry({ beforeSummary: undefined }))
    expect(error.message).toMatch(/prior-state summary required/)
  })

  it("accepts a creation that genuinely has no prior state", async () => {
    const { client, written } = recordingClient()

    await appendAudit(
      client,
      entry({
        action: "finance.payout_requested",
        targetType: "payout_request",
        targetId: "PAY-1",
        beforeSummary: undefined,
        afterSummary: { status: "REQUESTED" },
      }),
    )

    expect(written).toHaveLength(1)
  })

  it("refuses a governed decision without a reason and writes nothing", async () => {
    const { client, written } = recordingClient()

    await expect(
      appendAudit(
        client,
        entry({
          actorType: "admin",
          actorAudience: "control",
          action: "identity.kyc_tier_changed",
          targetType: "account",
          reason: undefined,
          capability: "admin.verification.review",
        }),
      ),
    ).rejects.toThrow(/reason required/)
    expect(written).toEqual([])
  })

  it("leaves actions outside the catalogue untouched", async () => {
    const { client, written } = recordingClient()

    await appendAudit(
      client,
      entry({
        action: "identity.sign_in",
        targetType: "session",
        targetId: "session-1",
        beforeSummary: undefined,
        afterSummary: undefined,
      }),
    )

    expect(written).toHaveLength(1)
  })
})

describe("EP-04 declared audit actions", () => {
  it("accepts either declared capability for a buyer or seller cancellation", async () => {
    for (const capability of ["market.order.cancel", "market.order.fulfil"]) {
      const { client, written } = recordingClient()
      await appendAudit(
        client,
        entry({
          action: "market.order_cancelled",
          targetType: "market_order",
          targetId: "order-1",
          reason: "No longer needed.",
          beforeSummary: { status: "PAID" },
          afterSummary: { status: "CANCELLED" },
          capability,
        }),
      )
      expect(written[0]!.values![15]).toBe(capability)
    }
  })

  it("refuses a capability outside the declared set for an EP-04 action", async () => {
    const error = await failureOf(
      entry({
        action: "market.order_cancelled",
        targetType: "market_order",
        targetId: "order-1",
        reason: "No longer needed.",
        beforeSummary: { status: "PAID" },
        afterSummary: { status: "CANCELLED" },
        capability: "market.order.place",
      }),
    )
    expect(error.message).toMatch(/capability required/)
  })

  it("accepts an obligation continuation without a capability but still refuses a wrong one", async () => {
    const { client, written } = recordingClient()
    await appendAudit(
      client,
      entry({
        action: "market.invoice_issued",
        targetType: "market_invoice",
        targetId: "invoice-1",
        beforeSummary: undefined,
        afterSummary: { status: "ISSUED" },
        capability: undefined,
      }),
    )
    expect(written[0]!.values![15]).toBeNull()

    const error = await failureOf(
      entry({
        action: "market.invoice_issued",
        targetType: "market_invoice",
        targetId: "invoice-1",
        beforeSummary: undefined,
        afterSummary: { status: "ISSUED" },
        capability: "market.order.place",
      }),
    )
    expect(error.message).toMatch(/capability required/)
  })

  it("refuses an EP-04 action with a declared capability when none is recorded", async () => {
    const error = await failureOf(
      entry({
        action: "market.order_placed",
        targetType: "market_order",
        targetId: "order-1",
        beforeSummary: undefined,
        afterSummary: { status: "PENDING_PAYMENT" },
        capability: undefined,
      }),
    )
    expect(error.message).toMatch(/capability required/)
  })

  it("enforces target type, prior state and reason on declared EP-04 actions", async () => {
    expect(
      (
        await failureOf(
          entry({
            action: "market.product_created",
            targetType: "market_order",
            targetId: "product-1",
            beforeSummary: undefined,
            afterSummary: { status: "DRAFT" },
            capability: "market.product.draft",
          }),
        )
      ).message,
    ).toMatch(/target mismatch/)

    expect(
      (
        await failureOf(
          entry({
            action: "market.order_placed",
            targetType: "market_order",
            targetId: "order-1",
            beforeSummary: undefined,
            afterSummary: undefined,
            capability: "market.order.place",
          }),
        )
      ).message,
    ).toMatch(/outcome summary required/)

    expect(
      (
        await failureOf(
          entry({
            action: "market.order_funded",
            targetType: "market_order",
            targetId: "order-1",
            beforeSummary: undefined,
            afterSummary: { status: "PAID" },
            capability: "market.order.place",
          }),
        )
      ).message,
    ).toMatch(/prior-state summary required/)

    expect(
      (
        await failureOf(
          entry({
            action: "errands.request_cancelled",
            targetType: "errand_request",
            targetId: "errand-1",
            beforeSummary: { status: "SUBMITTED" },
            afterSummary: { status: "CANCELLED" },
            capability: "errands.request.cancel",
          }),
        )
      ).message,
    ).toMatch(/reason required/)
  })

  it("accepts system and self-service EP-04 actions without a capability and refuses a claimed one", async () => {
    const { client, written } = recordingClient()
    await appendAudit(
      client,
      entry({
        actorType: "system",
        actorAudience: "system",
        action: "market.order_auto_released",
        targetType: "market_order",
        targetId: "order-1",
        beforeSummary: { status: "DELIVERED" },
        afterSummary: { status: "DELIVERED" },
        capability: undefined,
      }),
    )
    await appendAudit(
      client,
      entry({
        action: "logistics.tracking_stream_opened",
        targetType: "logistics_tracking_context",
        targetId: "context-1",
        beforeSummary: undefined,
        afterSummary: { resumed: false },
        capability: undefined,
      }),
    )
    expect(written).toHaveLength(2)

    const error = await failureOf(
      entry({
        action: "logistics.tracking_stream_opened",
        targetType: "logistics_tracking_context",
        targetId: "context-1",
        beforeSummary: undefined,
        afterSummary: { resumed: false },
        capability: "logistics.pool.browse",
      }),
    )
    expect(error.message).toMatch(/capability not applicable/)
  })
})
