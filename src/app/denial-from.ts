import { ApiClientError } from "@hivorr/api-client"
import { denialFor, type DenialCopy } from "@hivorr/shared"

/** The refusal behind an error, in words a person can act on. */
export function denialFrom(error: unknown): DenialCopy {
  if (error instanceof ApiClientError) return denialFor(error.code, error.message)
  return denialFor(undefined)
}
