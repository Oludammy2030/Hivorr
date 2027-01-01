import { ApiError } from "../../common/errors"
import type { CapabilityDecision } from "../../domain/capabilities"

export interface CapabilityDenyMessages {
  readonly activity: string
  readonly verification?: string | undefined
  readonly representative?: string | undefined
  readonly forbidden?: string | undefined
}

/** Maps a denied capability decision to the stable API error vocabulary. */
export function capabilityDenied(
  decision: CapabilityDecision,
  messages: CapabilityDenyMessages,
): never {
  if (decision.allowed) {
    throw new Error("capabilityDenied called for an allowed capability")
  }
  switch (decision.reason) {
    case "ACTIVITY_INACTIVE":
      throw new ApiError("ACTIVITY_INACTIVE", messages.activity, 403)
    case "VERIFICATION_REQUIRED":
      throw new ApiError(
        "VERIFICATION_REQUIRED",
        messages.verification ?? "The required verification lane must be approved.",
        403,
      )
    case "MEMBERSHIP_REQUIRED":
      throw new ApiError(
        "REPRESENTATIVE_REQUIRED",
        messages.representative ?? "An authorised representative membership is required.",
        403,
      )
    case "KYC_REQUIRED":
      throw new ApiError("KYC_REQUIRED", "A verified KYC tier is required.", 403)
    case "BUSINESS_STATE":
      throw new ApiError(
        "FORBIDDEN",
        messages.forbidden ?? "The business profile state does not allow this action.",
        403,
      )
    default:
      throw new ApiError(
        "FORBIDDEN",
        messages.forbidden ?? "You do not have permission to perform this action.",
        403,
      )
  }
}

function errorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const value = (error as { code?: unknown }).code
    return typeof value === "string" ? value : undefined
  }
  return undefined
}

function errorMessage(error: unknown): string {
  if (typeof error === "object" && error !== null && "message" in error) {
    const value = (error as { message?: unknown }).message
    return typeof value === "string" ? value : ""
  }
  return ""
}

export function mapServicesError(error: unknown): never {
  if (error instanceof ApiError) throw error
  switch (errorCode(error)) {
    case "42501":
      throw new ApiError("FORBIDDEN", "You do not have permission to change this record.", 403)
    case "23514": {
      const message = errorMessage(error)
      if (
        message.includes("milestone_fee_config_missing") ||
        message.includes("milestone_fee_config_ambiguous")
      ) {
        throw new ApiError(
          "CONFIGURATION_MISSING",
          "No single effective fee configuration is available for this milestone.",
          409,
        )
      }
      throw new ApiError(
        "INVALID_STATE_TRANSITION",
        "The change is not valid for the record's current state.",
        409,
      )
    }
    case "23505":
      throw new ApiError("CONFLICT", "That record conflicts with an existing record.", 409)
    case "23P01":
      throw new ApiError("CONFLICT", "That record overlaps an existing active record.", 409)
    case "23503":
      throw new ApiError("VALIDATION_FAILED", "A referenced record does not exist.", 400)
    case "22P02":
      throw new ApiError("VALIDATION_FAILED", "The request contains an invalid identifier.", 400)
    case "22023":
      throw new ApiError("VALIDATION_FAILED", "The request is not valid.", 400)
    case "P0002":
      throw new ApiError("NOT_FOUND", "The record was not found.", 404)
    default:
      throw error instanceof Error ? error : new Error("The services operation failed.")
  }
}
