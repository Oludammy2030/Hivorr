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
  "ai.external.publish",
  "ai.external.send",
  "ai.finance_spend",
  "ai.business_data_change",
  "ai.account_data_change",
] as const
export type AiApprovalAction = (typeof AI_APPROVAL_REQUIRED_ACTIONS)[number]

/** Only explicitly read/draft actions are exempt; everything else requires approval. */
export const AI_APPROVAL_EXEMPT_ACTIONS = ["ai.read", "ai.draft", "ai.summarize"] as const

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
  return !(AI_APPROVAL_EXEMPT_ACTIONS as readonly string[]).includes(action)
}

export function isKnownApprovalAction(action: string): action is AiApprovalAction {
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

const AI_MODULES = ["lab", "grow", "imo", "system"] as const
const AI_MODALITY_VALUES = ["text.generate", "image.generate", "image.edit"] as const
const AI_OUTCOMES = ["blocked_unconfigured", "succeeded", "failed"] as const
const MAX_AI_USAGE_UNITS = 2_147_483_647
const MAX_AI_MICROS = 9_007_199_254_740_991

export function validateAiUsageEvent(input: AiUsageEventInput): AiUsageEventRecord {
  if (!UUID_PATTERN.test(input.accountId)) {
    throw new RangeError("AI usage account id must be a UUID.")
  }
  if (!isAiAgentIdentity(input.agentIdentity)) {
    throw new RangeError("Unknown AI agent identity.")
  }
  if (!(AI_MODULES as readonly string[]).includes(input.module)) {
    throw new RangeError("Unknown AI usage module.")
  }
  if (!(AI_MODALITY_VALUES as readonly string[]).includes(input.modality)) {
    throw new RangeError("Unknown AI modality.")
  }
  if (!(AI_OUTCOMES as readonly string[]).includes(input.outcome)) {
    throw new RangeError("Unknown AI usage outcome.")
  }
  if (input.provider !== "unconfigured") {
    throw new RangeError("Only the unconfigured AI provider exists in this foundation.")
  }
  if (
    !Number.isSafeInteger(input.usageUnits) ||
    input.usageUnits < 0 ||
    input.usageUnits > MAX_AI_USAGE_UNITS
  ) {
    throw new RangeError("AI usage units are out of range.")
  }
  if (
    !Number.isSafeInteger(input.unitCostMicros) ||
    input.unitCostMicros < 0 ||
    input.unitCostMicros > MAX_AI_MICROS
  ) {
    throw new RangeError("AI unit cost is out of range.")
  }
  const totalCostMicros = calculateAiCostMicros(input.usageUnits, input.unitCostMicros)
  if (totalCostMicros > MAX_AI_MICROS) {
    throw new RangeError("AI total cost is out of range.")
  }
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
