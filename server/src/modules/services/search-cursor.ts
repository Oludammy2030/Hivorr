import type { RankingInput } from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { decodeCursor, encodeCursor } from "../../common/pagination"

export interface RankingCursor {
  readonly e: number
  readonly a: number
  readonly r: number
  readonly c: number
  readonly p: string
  readonly id: string
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function parseRankingCursor(cursor: string): RankingCursor {
  const decoded = decodeCursor(cursor)
  let parsed: unknown
  try {
    parsed = JSON.parse(decoded)
  } catch {
    throw new ApiError("VALIDATION_FAILED", "The pagination cursor is invalid.", 400)
  }
  if (!parsed || typeof parsed !== "object") {
    throw new ApiError("VALIDATION_FAILED", "The pagination cursor is invalid.", 400)
  }
  const value = parsed as Record<string, unknown>
  if (
    (value.e !== 0 && value.e !== 1) ||
    (value.a !== 0 && value.a !== 1) ||
    typeof value.r !== "number" ||
    !Number.isFinite(value.r) ||
    typeof value.c !== "number" ||
    !Number.isInteger(value.c) ||
    value.c < 0 ||
    typeof value.p !== "string" ||
    Number.isNaN(Date.parse(value.p)) ||
    typeof value.id !== "string" ||
    !UUID_PATTERN.test(value.id)
  ) {
    throw new ApiError("VALIDATION_FAILED", "The pagination cursor is invalid.", 400)
  }
  return { e: value.e, a: value.a, r: value.r, c: value.c, p: value.p, id: value.id }
}

export function encodeRankingCursor(input: RankingInput): string {
  return encodeCursor(
    JSON.stringify({
      e: input.exactProfessionMatch ? 1 : 0,
      a: input.available ? 1 : 0,
      r: input.revealedRating === null ? -1 : input.revealedRating,
      c: input.completedEngagements,
      p: input.recencyAt,
      id: input.id,
    }),
  )
}

/** True when `input` sorts strictly after the cursor in the approved order. */
export function isAfterRankingCursor(input: RankingInput, cursor: RankingCursor): boolean {
  const exact = input.exactProfessionMatch ? 1 : 0
  if (exact !== cursor.e) return exact < cursor.e
  const available = input.available ? 1 : 0
  if (available !== cursor.a) return available < cursor.a
  const rating = input.revealedRating === null ? -1 : input.revealedRating
  if (rating !== cursor.r) return rating < cursor.r
  if (input.completedEngagements !== cursor.c) {
    return input.completedEngagements < cursor.c
  }
  const recency = Date.parse(input.recencyAt)
  const cursorRecency = Date.parse(cursor.p)
  if (recency !== cursorRecency) return recency < cursorRecency
  return input.id > cursor.id
}

export interface RankedEntry<T> {
  readonly input: RankingInput
  readonly row: T
}

export interface RankedPage<T> {
  readonly data: readonly T[]
  readonly page: {
    readonly hasMore: boolean
    readonly nextCursor: string | null
  }
}

/** Apply the opaque keyset cursor to an engine-ordered candidate list. */
export function paginateRanked<T>(
  ordered: readonly RankedEntry<T>[],
  limit: number,
  cursor: RankingCursor | null,
): RankedPage<T> {
  const remaining = cursor
    ? ordered.filter((entry) => isAfterRankingCursor(entry.input, cursor))
    : ordered
  const slice = remaining.slice(0, limit)
  const hasMore = remaining.length > limit
  const last = slice[slice.length - 1]
  return {
    data: slice.map((entry) => entry.row),
    page: {
      hasMore,
      nextCursor: hasMore && last ? encodeRankingCursor(last.input) : null,
    },
  }
}
