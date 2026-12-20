import { ApiClientError, type ApiErrorBody } from "@hivorr/api-client"

/**
 * The generated client returns expected 4xx response bodies, including the
 * `{ error }` envelope, instead of throwing. A Client screen must never treat a
 * refusal as data, so every call passes through this guard before use.
 */
function isApiErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== "object" || value === null) return false
  const candidate = (value as { readonly error?: unknown }).error
  if (typeof candidate !== "object" || candidate === null) return false
  const error = candidate as { readonly code?: unknown; readonly message?: unknown }
  return typeof error.code === "string" && typeof error.message === "string"
}

export function expectResult<T>(response: T): T {
  if (isApiErrorBody(response)) {
    throw new ApiClientError(0, response)
  }
  return response
}
