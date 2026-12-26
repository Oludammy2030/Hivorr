import { ApiError } from "../../common/errors"
import type { CapabilityDecision } from "../../domain/capabilities"
import { ErrandValidationError } from "./domain/errands"

export interface ErrandCapabilityMessages {
  readonly activity: string
  readonly forbidden?: string | undefined
}

export function errandCapabilityDenied(
  decision: CapabilityDecision,
  messages: ErrandCapabilityMessages,
): never {
  if (decision.allowed) {
    throw new Error("errandCapabilityDenied called for an allowed capability")
  }
  switch (decision.reason) {
    case "ACTIVITY_INACTIVE":
      throw new ApiError("ACTIVITY_INACTIVE", messages.activity, 403)
    default:
      throw new ApiError(
        "FORBIDDEN",
        messages.forbidden ?? "You do not have permission to perform this errand action.",
        403,
      )
  }
}

export function errandValidationError(error: unknown): never {
  if (error instanceof ErrandValidationError) {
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

export function mapErrandError(error: unknown): never {
  if (error instanceof ApiError) throw error
  if (error instanceof ErrandValidationError) {
    throw new ApiError("VALIDATION_FAILED", error.message, 400)
  }
  switch (errorCode(error)) {
    case "42501":
      throw new ApiError("FORBIDDEN", "You do not have permission to change this errand.", 403)
    case "23514":
      throw new ApiError(
        "INVALID_STATE_TRANSITION",
        "The errand change is not valid for its current state.",
        409,
      )
    case "23505":
      throw new ApiError("CONFLICT", "That errand conflicts with an existing record.", 409)
    case "23503":
      throw new ApiError("VALIDATION_FAILED", "A referenced record does not exist.", 400)
    case "22P02":
      throw new ApiError("VALIDATION_FAILED", "The request contains an invalid identifier.", 400)
    case "22023":
      throw new ApiError("VALIDATION_FAILED", "The request is not valid.", 400)
    case "P0002":
      throw new ApiError("NOT_FOUND", "The errand was not found.", 404)
    default:
      throw error instanceof Error ? error : new Error("The errand operation failed.")
  }
}
