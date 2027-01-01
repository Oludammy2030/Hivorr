import { describe, expect, it } from "vitest"

import {
  AI_APPROVAL_REQUIRED_ACTIONS,
  aiApprovalRequired,
  calculateAiCostMicros,
  evaluateAiBudget,
  validateAiUsageEvent,
} from "../server/src/domain/ai-foundation"
import {
  AI_TOOL_POLICY,
  AiFoundationUnavailableError,
  AiToolNotAllowedError,
  UnconfiguredAiFoundationProvider,
  assertAiToolAllowed,
  isAiToolAllowed,
} from "../server/src/integrations/ai/foundation"
import { AiProviderUnavailableError, UnconfiguredAiProvider } from "../server/src/integrations/ai"

const UUID = "11111111-1111-4111-8111-111111111111"

describe("shared AI foundation fail-closed seam", () => {
  it("reports unconfigured status and refuses execution", async () => {
    const provider = new UnconfiguredAiFoundationProvider()
    expect(provider.configured).toBe(false)
    expect(provider.status()).toMatchObject({
      provider: "unconfigured",
      configured: false,
      executionAvailable: false,
      modalities: [],
    })
    await expect(
      provider.generate({
        modality: "text.generate",
        agentIdentity: "lab",
        accountId: UUID,
        contextRef: "ctx",
      }),
    ).rejects.toBeInstanceOf(AiFoundationUnavailableError)
  })

  it("keeps the tool allowlist frozen/empty and denies by default", () => {
    expect(AI_TOOL_POLICY).toEqual([])
    expect(Object.isFrozen(AI_TOOL_POLICY)).toBe(true)
    expect(isAiToolAllowed("finance.spend")).toBe(false)
    expect(() => assertAiToolAllowed("external.publish")).toThrow(AiToolNotAllowedError)
  })

  it("preserves the existing HSI investigation seam fail-closed behaviour", async () => {
    const hsi = new UnconfiguredAiProvider()
    expect(hsi.status().executionAvailable).toBe(false)
    await expect(
      hsi.investigate({ runId: "run", agentIdentity: "ogbon", eventIds: [], evidenceIds: [] }),
    ).rejects.toBeInstanceOf(AiProviderUnavailableError)
  })
})

describe("shared AI foundation accounting and approval policy", () => {
  it("fails closed: only explicitly exempt read/draft actions skip approval", () => {
    for (const action of AI_APPROVAL_REQUIRED_ACTIONS) {
      expect(aiApprovalRequired(action)).toBe(true)
    }
    expect(aiApprovalRequired("unknown.future.action")).toBe(true)
    expect(aiApprovalRequired("ai.read")).toBe(false)
    expect(aiApprovalRequired("ai.draft")).toBe(false)
  })

  it("computes integer micro-unit cost and rejects invalid numbers", () => {
    expect(calculateAiCostMicros(250, 400)).toBe(100000)
    expect(calculateAiCostMicros(0, 0)).toBe(0)
    expect(() => calculateAiCostMicros(-1, 1)).toThrow(RangeError)
    expect(() => calculateAiCostMicros(1.5, 1)).toThrow(RangeError)
    expect(() => calculateAiCostMicros(Number.MAX_SAFE_INTEGER, 2)).toThrow(RangeError)
  })

  it("validates usage events and rejects unknown identities/account ids", () => {
    const record = validateAiUsageEvent({
      accountId: UUID,
      module: "lab",
      modality: "text.generate",
      provider: "unconfigured",
      agentIdentity: "lab",
      outcome: "blocked_unconfigured",
      usageUnits: 3,
      unitCostMicros: 10,
    })
    expect(record.totalCostMicros).toBe(30)
    const valid = {
      accountId: UUID,
      module: "lab" as const,
      modality: "text.generate" as const,
      provider: "unconfigured",
      agentIdentity: "lab" as const,
      outcome: "blocked_unconfigured" as const,
      usageUnits: 1,
      unitCostMicros: 0,
    }
    expect(() => validateAiUsageEvent({ ...valid, accountId: "not-a-uuid" })).toThrow(RangeError)
    expect(() => validateAiUsageEvent({ ...valid, agentIdentity: "unknown" as never })).toThrow(
      RangeError,
    )
    expect(() => validateAiUsageEvent({ ...valid, provider: "live" })).toThrow(RangeError)
    expect(() => validateAiUsageEvent({ ...valid, usageUnits: 2_147_483_648 })).toThrow(RangeError)
    expect(() => validateAiUsageEvent({ ...valid, unitCostMicros: 9_007_199_254_740_992 })).toThrow(
      RangeError,
    )
  })

  it("evaluates budgets fail-closed when provider unconfigured or exceeded", () => {
    expect(
      evaluateAiBudget({
        providerConfigured: false,
        budgetUnits: 100,
        usedUnits: 0,
        requestedUnits: 10,
      }),
    ).toEqual({ allowed: false, remainingUnits: 100, reason: "provider_unconfigured" })
    expect(
      evaluateAiBudget({
        providerConfigured: true,
        budgetUnits: 100,
        usedUnits: 95,
        requestedUnits: 10,
      }),
    ).toEqual({ allowed: false, remainingUnits: 5, reason: "budget_exceeded" })
    expect(
      evaluateAiBudget({
        providerConfigured: true,
        budgetUnits: 100,
        usedUnits: 90,
        requestedUnits: 10,
      }),
    ).toEqual({ allowed: true, remainingUnits: 10, reason: "ok" })
  })
})
