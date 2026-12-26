import { PROOF_OF_DELIVERY_MAX_UPLOAD_ATTEMPTS } from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import type { CapabilityDecision } from "../../domain/capabilities"
import { LogisticsValidationError } from "./domain/logistics"
import { PodConfirmationConfigurationError } from "./pod-confirmation"

export interface LogisticsCapabilityMessages {
  readonly activity: string
  readonly forbidden?: string | undefined
}

export function logisticsCapabilityDenied(
  decision: CapabilityDecision,
  messages: LogisticsCapabilityMessages,
): never {
  if (decision.allowed) {
    throw new Error("logisticsCapabilityDenied called for an allowed capability")
  }
  switch (decision.reason) {
    case "ACTIVITY_INACTIVE":
      throw new ApiError("ACTIVITY_INACTIVE", messages.activity, 403)
    default:
      throw new ApiError(
        "FORBIDDEN",
        messages.forbidden ?? "You do not have permission to perform this logistics action.",
        403,
      )
  }
}

export function logisticsValidationError(error: unknown): never {
  if (error instanceof LogisticsValidationError) {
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

function errorField(error: unknown, field: string): string {
  if (typeof error === "object" && error !== null && field in error) {
    const value = (error as Record<string, unknown>)[field]
    return typeof value === "string" ? value : ""
  }
  return ""
}

export function mapLogisticsError(error: unknown): never {
  if (error instanceof ApiError) throw error
  if (error instanceof LogisticsValidationError) {
    throw new ApiError("VALIDATION_FAILED", error.message, 400)
  }
  if (error instanceof PodConfirmationConfigurationError) {
    throw new ApiError("SERVICE_UNAVAILABLE", "Delivery confirmation is not configured.", 503)
  }
  const message = errorField(error, "message")
  switch (errorCode(error)) {
    case "42501":
      throw new ApiError(
        "FORBIDDEN",
        "You do not have permission to change this logistics record.",
        403,
      )
    case "23505": {
      const constraint = errorField(error, "constraint")
      if (
        constraint === "assignments_one_active_per_context_idx" ||
        message.includes("assignments_one_active_per_context_idx")
      ) {
        throw new ApiError(
          "ASSIGNMENT_ALREADY_ACCEPTED",
          "Another provider took this assignment before your acceptance arrived. Nothing was moved.",
          409,
        )
      }
      if (
        constraint === "assignments_one_active_per_provider_idx" ||
        message.includes("assignments_one_active_per_provider_idx")
      ) {
        throw new ApiError("CONFLICT", "The provider already has an active assignment.", 409)
      }
      throw new ApiError(
        "CONFLICT",
        "That logistics record conflicts with an existing record.",
        409,
      )
    }
    case "23514": {
      if (message.includes("order_self_assignment") || message.includes("errand_self_assignment")) {
        throw new ApiError("SELF_DEALING_FORBIDDEN", "You cannot accept your own request.", 403)
      }
      if (
        message.includes("order_already_assigned") ||
        message.includes("errand_already_assigned")
      ) {
        throw new ApiError(
          "ASSIGNMENT_ALREADY_ACCEPTED",
          "Another provider took this assignment before your acceptance arrived. Nothing was moved.",
          409,
        )
      }
      if (message.includes("assignment_offer_expired")) {
        throw new ApiError("INVALID_STATE_TRANSITION", "This dispatch offer has expired.", 409)
      }
      if (message.includes("delivery_stop_out_of_order")) {
        throw new ApiError(
          "DELIVERY_STOP_OUT_OF_ORDER",
          "Earlier delivery stops must be completed first.",
          409,
        )
      }
      if (
        message.includes("proof_of_delivery_required") ||
        message.includes("proof_of_delivery_photo_required")
      ) {
        throw new ApiError(
          "INVALID_STATE_TRANSITION",
          "At least one CLEAN JPEG or PNG proof-of-delivery photo is required before completing the delivery.",
          409,
        )
      }
      if (message.includes("delivery_confirmation_not_consumed")) {
        throw new ApiError(
          "INVALID_STATE_TRANSITION",
          "The delivery confirmation code must be verified before completing the delivery.",
          409,
        )
      }
      if (message.includes("delivery_evidence_photo_only")) {
        throw new ApiError(
          "VALIDATION_FAILED",
          "Proof-of-delivery evidence must be a JPEG or PNG photo.",
          400,
        )
      }
      if (message.includes("delivery_stops_incomplete")) {
        throw new ApiError(
          "INVALID_STATE_TRANSITION",
          "All delivery stops must be completed before completing the delivery.",
          409,
        )
      }
      if (message.includes("delivery_evidence_upload_limit_exceeded")) {
        throw new ApiError(
          "VALIDATION_FAILED",
          `At most ${PROOF_OF_DELIVERY_MAX_UPLOAD_ATTEMPTS} proof-of-delivery upload attempts are allowed per delivery.`,
          400,
        )
      }
      if (message.includes("delivery_evidence_limit_exceeded")) {
        throw new ApiError(
          "VALIDATION_FAILED",
          "At most 5 proof-of-delivery photos are allowed per delivery.",
          400,
        )
      }
      throw new ApiError(
        "INVALID_STATE_TRANSITION",
        "The logistics change is not valid for the record's current state.",
        409,
      )
    }
    case "23503":
      throw new ApiError("VALIDATION_FAILED", "A referenced record does not exist.", 400)
    case "22P02":
      throw new ApiError("VALIDATION_FAILED", "The request contains an invalid identifier.", 400)
    case "22023":
      throw new ApiError("VALIDATION_FAILED", "The request is not valid.", 400)
    case "P0002":
      throw new ApiError("NOT_FOUND", "The record was not found.", 404)
    default:
      throw error instanceof Error ? error : new Error("The logistics operation failed.")
  }
}
