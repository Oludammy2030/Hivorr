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

  it("keeps the tool allowlist empty/deny-by-default", () => {
    expect(AI_TOOL_POLICY).toEqual([])
    expect(isAiToolAllowed("finance.spend")).toBe(false)
    expect(() => assertAiToolAllowed("external.publish")).toThrow(AiFoundationUnavailableError)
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
  it("requires human approval for every side-effecting/external action", () => {
    for (const action of AI_APPROVAL_REQUIRED_ACTIONS) {
      expect(aiApprovalRequired(action)).toBe(true)
    }
    expect(aiApprovalRequired("read.draft")).toBe(false)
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
    expect(() =>
      validateAiUsageEvent({
        accountId: "not-a-uuid",
        module: "lab",
        modality: "text.generate",
        provider: "unconfigured",
        agentIdentity: "lab",
        outcome: "blocked_unconfigured",
        usageUnits: 1,
        unitCostMicros: 0,
      }),
    ).toThrow(RangeError)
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
