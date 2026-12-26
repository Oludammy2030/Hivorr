import { ApiError } from "../../common/errors"

/** Strong ETag for a record whose `updated_at` advances on every write. */
export function entityEtag(updatedAt: string): string {
  return `"${updatedAt}"`
}

/** Optional optimistic concurrency check on the locked profile row. */
export function assertIfMatch(
  ifMatch: string | undefined,
  updatedAt: string,
  message = "The provider profile changed since it was read.",
): void {
  if (ifMatch === undefined) return
  const value = ifMatch.trim()
  if (!value || value === "*") return
  const tags = value.split(",").map((part) => part.trim().replace(/^W\//, ""))
  if (!tags.includes(entityEtag(updatedAt))) {
    throw new ApiError("CONFLICT", message, 409)
  }
}
