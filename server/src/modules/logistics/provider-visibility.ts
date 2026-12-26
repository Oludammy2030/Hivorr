import { ApiError } from "../../common/errors"
import { evaluateCapability, type AccessContext } from "../../domain/capabilities"
import { evaluateProviderPoolVisibility } from "./domain/logistics"

/**
 * Shared provider pool/dispatch visibility gate (EP-04-015/020).
 *
 * Matrix `logistics.pool.browse` remains activity-only; before any pool item
 * or dispatch detail is exposed the service additionally requires approved
 * identity/logistics lanes and KYC `tier_1`+. Acceptance separately enforces
 * `logistics.assignment.accept` including a verified payout destination.
 */
export function assertProviderPoolVisibility(access: AccessContext): void {
  const decision = evaluateCapability(access, "logistics.pool.browse")
  const visibility = evaluateProviderPoolVisibility({
    capabilityAllowed: decision.allowed,
    capabilityReason: decision.allowed ? undefined : decision.reason,
    identityApproved: access.verification?.identity === "APPROVED",
    logisticsApproved: access.verification?.logistics === "APPROVED",
    kycTier: access.kycTier,
  })
  if (visibility.allowed) return

  switch (visibility.reason) {
    case "ACTIVITY_INACTIVE":
      throw new ApiError(
        "ACTIVITY_INACTIVE",
        "Activate Provide logistics before browsing dispatch details.",
        403,
      )
    case "VERIFICATION_REQUIRED":
      throw new ApiError(
        "VERIFICATION_REQUIRED",
        "Identity and logistics verification must be approved to view dispatch details.",
        403,
      )
    case "KYC_REQUIRED":
      throw new ApiError(
        "KYC_REQUIRED",
        "KYC tier 1 or above is required to view dispatch details.",
        403,
      )
    default:
      throw new ApiError("FORBIDDEN", "You do not have permission to view dispatch details.", 403)
  }
}
