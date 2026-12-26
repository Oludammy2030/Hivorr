import { ApiError } from "../../common/errors"
import type { CapabilityDecision } from "../../domain/capabilities"
import { MarketValidationError } from "./domain/catalogue"

export interface MarketCapabilityMessages {
  readonly activity: string
  readonly verification?: string | undefined
  readonly kyc?: string | undefined
  readonly forbidden?: string | undefined
}

export function marketCapabilityDenied(
  decision: CapabilityDecision,
  messages: MarketCapabilityMessages,
): never {
  if (decision.allowed) {
    throw new Error("marketCapabilityDenied called for an allowed capability")
  }
  switch (decision.reason) {
    case "ACTIVITY_INACTIVE":
      throw new ApiError("ACTIVITY_INACTIVE", messages.activity, 403)
    case "VERIFICATION_REQUIRED":
      throw new ApiError(
        "VERIFICATION_REQUIRED",
        messages.verification ?? "The seller verification lane must be approved.",
        403,
      )
    case "KYC_REQUIRED":
      throw new ApiError(
        "KYC_REQUIRED",
        messages.kyc ?? "A verified identity tier is required for this market action.",
        403,
      )
    default:
      throw new ApiError(
        "FORBIDDEN",
        messages.forbidden ?? "You do not have permission to perform this market action.",
        403,
      )
  }
}

export function marketValidationError(error: unknown): never {
  if (error instanceof MarketValidationError) {
    throw new ApiError("VALIDATION_FAILED", error.message, 400)
  }
  throw error
}

function errorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const value = (error as { code?: unknown }).code
    return typeof value === "string" ? value : undefined
  }
  return undefined
}

export function mapMarketError(error: unknown): never {
  if (error instanceof ApiError) throw error
  switch (errorCode(error)) {
    case "42501":
      throw new ApiError("FORBIDDEN", "You do not have permission to change this record.", 403)
    case "23514":
      throw new ApiError(
        "INVALID_STATE_TRANSITION",
        "The change is not valid for the record's current state.",
        409,
      )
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
      throw error instanceof Error ? error : new Error("The market operation failed.")
  }
}
