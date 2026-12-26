import { z } from "zod"

/**
 * Stable API error codes shared by the server and every client.
 *
 * A client must be able to distinguish unauthenticated, unauthorised,
 * activity-inactive, validation and not-found outcomes without reading prose.
 */
export const API_ERROR_CODES = [
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "ACTIVITY_INACTIVE",
  "VALIDATION_FAILED",
  "VERIFICATION_REQUIRED",
  "KYC_REQUIRED",
  "PAYOUT_ACCOUNT_REQUIRED",
  "INSUFFICIENT_FUNDS",
  "LIMIT_EXCEEDED",
  "DUPLICATE_REQUEST",
  "PROVIDER_ERROR",
  "SELF_DEALING_FORBIDDEN",
  "REPRESENTATIVE_REQUIRED",
  "INVALID_STATE_TRANSITION",
  "RELEASE_NOT_PERMITTED",
  "CONFIGURATION_MISSING",
  "GEO_PROVIDER_UNAVAILABLE",
  "DISPATCH_UNAVAILABLE",
  "ASSIGNMENT_ALREADY_ACCEPTED",
  "PAYEE_NOT_ELIGIBLE",
  "CANCELLATION_NOT_PERMITTED",
  "DELIVERY_STOP_OUT_OF_ORDER",
  "NOT_FOUND",
  "CONFLICT",
  "RATE_LIMITED",
  "SERVICE_UNAVAILABLE",
  "INTERNAL_ERROR",
] as const

export type ApiErrorCode = (typeof API_ERROR_CODES)[number]

export interface ApiErrorBody {
  readonly error: {
    readonly code: ApiErrorCode
    readonly message: string
    readonly correlationId?: string
  }
}

export const apiErrorCodeSchema = z.enum(API_ERROR_CODES)

export const apiErrorBodySchema = z.object({
  error: z.object({
    code: apiErrorCodeSchema,
    message: z.string().min(1),
    correlationId: z.string().min(1).optional(),
  }),
})

export function isApiErrorCode(value: string): value is ApiErrorCode {
  return (API_ERROR_CODES as readonly string[]).includes(value)
}
