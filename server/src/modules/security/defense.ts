import {
  isSecurityEventCategory,
  isSecuritySeverity,
  type SecurityDefensiveAction,
  type SecurityDefensiveResult,
  type SecurityEventCategory,
  type SecuritySeverity,
} from "./security"

/**
 * Deterministic defensive-control evaluator (HSI Phase 3).
 *
 * Pure function only: exact category, optional exact event type, minimum
 * severity threshold and activation priority. No AI, randomness, clock, I/O or
 * external side effect is involved. Rules with unimplemented non-empty
 * conditions fail closed and are not matched.
 */
export const DEFENSIVE_RULE_ACTIONS = [
  "observed",
  "rejected",
  "rate_limited",
  "blocked",
  "quarantined",
] as const
export type DefensiveRuleAction = (typeof DEFENSIVE_RULE_ACTIONS)[number]

export interface DefensiveRule {
  readonly ruleKey: string
  readonly name: string
  readonly description: string
  readonly category: SecurityEventCategory
  readonly eventType: string | null
  readonly minSeverity: SecuritySeverity
  readonly action: DefensiveRuleAction
  readonly requiresApproval: boolean
  readonly priority: number
  readonly conditions: Readonly<Record<string, unknown>>
}

export interface DefensiveEventFacts {
  readonly category: SecurityEventCategory
  readonly eventType: string
  readonly severity: SecuritySeverity
}

export interface DefensiveDecision {
  readonly ruleKey: string
  readonly ruleName: string
  readonly description: string
  readonly action: DefensiveRuleAction
  readonly requiresApproval: boolean
  readonly priority: number
}

const SEVERITY_RANK: Readonly<Record<SecuritySeverity, number>> = {
  unknown: 0,
  informational: 1,
  low: 2,
  medium: 3,
  high: 4,
  critical: 5,
}

export function isDefensiveRuleAction(value: unknown): value is DefensiveRuleAction {
  return typeof value === "string" && (DEFENSIVE_RULE_ACTIONS as readonly string[]).includes(value)
}

export function defensiveResultForAction(action: SecurityDefensiveAction): SecurityDefensiveResult {
  return action === "none" || action === "observed" ? "not_applicable" : "unknown"
}

export function evaluateSecurityDefense(
  facts: DefensiveEventFacts,
  rules: readonly DefensiveRule[],
): DefensiveDecision | null {
  if (!isSecurityEventCategory(facts.category) || !isSecuritySeverity(facts.severity)) {
    return null
  }
  if (typeof facts.eventType !== "string" || facts.eventType.length < 3) return null

  const ordered = [...rules].sort(
    (left, right) =>
      left.priority - right.priority ||
      (left.ruleKey < right.ruleKey ? -1 : left.ruleKey > right.ruleKey ? 1 : 0),
  )
  for (const rule of ordered) {
    if (!isSecurityEventCategory(rule.category) || !isSecuritySeverity(rule.minSeverity)) continue
    if (!isDefensiveRuleAction(rule.action)) continue
    if (rule.category !== facts.category) continue
    if (rule.eventType !== null && rule.eventType !== facts.eventType) continue
    if (SEVERITY_RANK[facts.severity] < SEVERITY_RANK[rule.minSeverity]) continue
    if (rule.conditions && Object.keys(rule.conditions).length > 0) continue
    return {
      ruleKey: rule.ruleKey,
      ruleName: rule.name,
      description: rule.description,
      action: rule.action,
      requiresApproval: rule.requiresApproval,
      priority: rule.priority,
    }
  }
  return null
}
