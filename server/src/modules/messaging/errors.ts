import { ApiError } from "../../common/errors"

export function mapMessagingError(error: unknown): never {
  if (error instanceof ApiError) throw error
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? (error as { code?: unknown }).code
      : undefined
  switch (code) {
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
    case "23503":
      throw new ApiError("VALIDATION_FAILED", "A referenced record does not exist.", 400)
    case "22P02":
      throw new ApiError("VALIDATION_FAILED", "The request contains an invalid identifier.", 400)
    case "22023":
      throw new ApiError("VALIDATION_FAILED", "The request is not valid.", 400)
    case "P0002":
      throw new ApiError("NOT_FOUND", "The record was not found.", 404)
    default:
      throw error instanceof Error ? error : new Error("The messaging operation failed.")
  }
}
