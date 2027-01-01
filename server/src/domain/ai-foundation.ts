import {
  AI_AGENT_IDENTITIES,
  type AiAgentIdentity,
  type AiModality,
} from "../integrations/ai/foundation"

/**
 * Pure shared AI foundation policy/accounting (FND-003).
 *
 * Integer arithmetic only: provider usage is metered in whole units and cost
 * in integer micro-units (1 unit = 1/1,000,000 of the account currency unit).
 * No provider call is made from this module.
 */
export const AI_APPROVAL_REQUIRED_ACTIONS = [
  "external.publish",
  "external.send",
  "finance.spend",
  "business.data_change",
  "account.data_change",
] as const
export type AiApprovalAction = (typeof AI_APPROVAL_REQUIRED_ACTIONS)[number]

export const AI_APPROVAL_STATUSES = ["pending", "approved", "rejected"] as const
export type AiApprovalStatus = (typeof AI_APPROVAL_STATUSES)[number]

export const AI_USAGE_OUTCOMES = ["blocked_unconfigured", "succeeded", "failed"] as const
export type AiUsageOutcome = (typeof AI_USAGE_OUTCOMES)[number]

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export interface AiUsageEventInput {
  readonly accountId: string
  readonly module: "lab" | "grow" | "imo" | "system"
  readonly modality: AiModality
  readonly provider: string
  readonly agentIdentity: AiAgentIdentity
  readonly outcome: AiUsageOutcome
  readonly usageUnits: number
  readonly unitCostMicros: number
}

export interface AiUsageEventRecord extends AiUsageEventInput {
  readonly totalCostMicros: number
}

export function isAiAgentIdentity(value: string): value is AiAgentIdentity {
  return (AI_AGENT_IDENTITIES as readonly string[]).includes(value)
}

export function aiApprovalRequired(action: string): boolean {
  return (AI_APPROVAL_REQUIRED_ACTIONS as readonly string[]).includes(action)
}

export function calculateAiCostMicros(usageUnits: number, unitCostMicros: number): number {
  if (!Number.isSafeInteger(usageUnits) || usageUnits < 0) {
    throw new RangeError("AI usage units must be a non-negative safe integer.")
  }
  if (!Number.isSafeInteger(unitCostMicros) || unitCostMicros < 0) {
    throw new RangeError("AI unit cost must be a non-negative safe integer.")
  }
  const total = usageUnits * unitCostMicros
  if (!Number.isSafeInteger(total)) {
    throw new RangeError("AI cost exceeds the safe integer range.")
  }
  return total
}

export function validateAiUsageEvent(input: AiUsageEventInput): AiUsageEventRecord {
  if (!UUID_PATTERN.test(input.accountId)) {
    throw new RangeError("AI usage account id must be a UUID.")
  }
  if (!isAiAgentIdentity(input.agentIdentity)) {
    throw new RangeError("Unknown AI agent identity.")
  }
  const totalCostMicros = calculateAiCostMicros(input.usageUnits, input.unitCostMicros)
  return { ...input, totalCostMicros }
}

export interface AiBudgetEvaluation {
  readonly allowed: boolean
  readonly remainingUnits: number
  readonly reason: "ok" | "provider_unconfigured" | "budget_exceeded"
}

export function evaluateAiBudget(input: {
  readonly providerConfigured: boolean
  readonly budgetUnits: number
  readonly usedUnits: number
  readonly requestedUnits: number
}): AiBudgetEvaluation {
  if (
    !Number.isSafeInteger(input.budgetUnits) ||
    !Number.isSafeInteger(input.usedUnits) ||
    !Number.isSafeInteger(input.requestedUnits) ||
    input.budgetUnits < 0 ||
    input.usedUnits < 0 ||
    input.requestedUnits < 0
  ) {
    throw new RangeError("AI budget values must be non-negative safe integers.")
  }
  const remainingUnits = Math.max(0, input.budgetUnits - input.usedUnits)
  if (!input.providerConfigured) {
    return { allowed: false, remainingUnits, reason: "provider_unconfigured" }
  }
  if (input.usedUnits + input.requestedUnits > input.budgetUnits) {
    return { allowed: false, remainingUnits, reason: "budget_exceeded" }
  }
  return { allowed: true, remainingUnits, reason: "ok" }
}
