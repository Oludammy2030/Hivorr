import type { CapabilityId, ModuleId } from "@hivorr/shared"

import { evaluateCapability, type AccessContext } from "./capabilities"

/**
 * Pure module-registry projection (FND-001).
 *
 * The registry descriptor lives in `platform.module_registry`. Availability is
 * computed per caller from the descriptor state and the existing capability
 * engine; it is never trusted from the client and never inferred from Hub
 * visibility. Unreleased/disabled descriptors are omitted from the response
 * entirely so an environment cannot advertise a module with no route.
 */
export const MODULE_AVAILABILITY_STATES = [
  "available",
  "needs_activation",
  "ineligible",
  "hidden",
] as const
export type ModuleAvailability = (typeof MODULE_AVAILABILITY_STATES)[number]

export const MODULE_SURFACES = ["hub", "contextual_only", "both"] as const
export type ModuleSurface = (typeof MODULE_SURFACES)[number]

export const MODULE_ELIGIBILITY_BASELINES = ["authenticated", "business_verified"] as const
export type ModuleEligibilityBaseline = (typeof MODULE_ELIGIBILITY_BASELINES)[number]

export interface ModuleRegistryEntry {
  readonly id: ModuleId
  readonly kind: "module"
  readonly displayName: string
  readonly description: string
  readonly iconToken: string
  readonly accentToken: string
  readonly routeBase: string
  readonly requiredCapability: CapabilityId
  readonly eligibility: ModuleEligibilityBaseline
  readonly availabilityState: "hidden" | "available"
  readonly surface: ModuleSurface
  readonly sortOrder: number
  readonly enabled: boolean
}

export interface ModuleHubEntryView {
  readonly id: ModuleId
  readonly displayName: string
  readonly description: string
  readonly iconToken: string
  readonly accentToken: string
  readonly routeBase: string
  readonly availability: ModuleAvailability
  readonly surface: ModuleSurface
  readonly ordering: number
}

export function evaluateModuleAvailability(
  entry: ModuleRegistryEntry,
  context: AccessContext,
): ModuleAvailability {
  if (!entry.enabled || entry.availabilityState !== "available") return "hidden"
  // The descriptor's declared eligibility baseline is enforced here so the
  // column is not a shadow security control. This restricts (never widens)
  // access; the capability rule is still evaluated below.
  if (entry.eligibility === "business_verified" && context.verification?.business !== "APPROVED") {
    return "ineligible"
  }
  const decision = evaluateCapability(context, entry.requiredCapability)
  if (decision.allowed) return "available"
  if (decision.reason === "UNAUTHENTICATED" || decision.reason === "WRONG_AUDIENCE") {
    return "hidden"
  }
  if (
    decision.reason === "VERIFICATION_REQUIRED" ||
    decision.reason === "ACTIVITY_INACTIVE" ||
    decision.reason === "MEMBERSHIP_REQUIRED"
  ) {
    return "ineligible"
  }
  return "needs_activation"
}

export function listModuleHubEntries(
  entries: readonly ModuleRegistryEntry[],
  context: AccessContext,
): ModuleHubEntryView[] {
  return entries
    .map((entry) => {
      const availability = evaluateModuleAvailability(entry, context)
      return {
        entry,
        availability,
      }
    })
    .filter(({ availability }) => availability !== "hidden")
    .sort((left, right) => {
      if (left.entry.sortOrder !== right.entry.sortOrder) {
        return left.entry.sortOrder - right.entry.sortOrder
      }
      return left.entry.id.localeCompare(right.entry.id)
    })
    .map(({ entry, availability }) => ({
      id: entry.id,
      displayName: entry.displayName,
      description: entry.description,
      iconToken: entry.iconToken,
      accentToken: entry.accentToken,
      routeBase: entry.routeBase,
      availability,
      surface: entry.surface,
      ordering: entry.sortOrder,
    }))
}
