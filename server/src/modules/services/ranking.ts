import {
  RANKING_VERSION,
  rankingEngineInputSchema,
  rankingInputSchema,
  rankingResultSchema,
  type RankingEngineInput,
  type RankingExclusionReason,
  type RankingInput,
  type RankingKind,
  type RankingQuery,
  type RankingResult,
} from "@hivorr/shared"

/**
 * Pure deterministic ranking and matching engine (EP-03-013).
 *
 * Implements the approved `ep03-v1` specification
 * (`documents/Engineering-Execution/Phase-Specifications/EP-03-RANKING-SPECIFICATION.md`). This
 * module performs no I/O, reads no clock, uses no randomness and never calls a
 * model or external service. The service layer loads the server-owned
 * candidates and calls `prepare` then `rank`.
 */

export interface ServerRankingCandidate {
  readonly id: string
  readonly ownerAccountId: string
  readonly activityId: string
  readonly accountActive: boolean
  readonly activityActive: boolean
  readonly identityApproved: boolean
  readonly tradeApproved: boolean
  readonly published: boolean
  readonly professionId: string | null
  readonly skills: readonly string[]
  readonly locationText: string | null
  readonly available: boolean
  readonly revealedRating: number | null
  readonly completedEngagements: number
  readonly recencyAt: string
  readonly expiresAt: string | null
}

export type RankingMatchQuery = Pick<RankingQuery, "professionId" | "skills" | "locationText">

export interface PreparedRanking {
  readonly eligible: RankingInput[]
  readonly excluded: ReadonlyMap<string, RankingExclusionReason>
}

/** NFKC + trim + lowercase + collapse internal whitespace (spec §2.2). */
export function normaliseRankingText(value: string): string {
  return value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ")
}

function exclusionFor(
  candidate: ServerRankingCandidate,
  kind: RankingKind,
  callerAccountId: string,
  now: string,
  query: RankingMatchQuery,
): RankingExclusionReason | null {
  const expectedActivity = kind === "services" ? "services.offer" : "services.hire"
  if (candidate.activityId !== expectedActivity) return "OUT_OF_SCOPE_ACTIVITY"
  if (!candidate.accountActive) return "ACCOUNT_INACTIVE"
  if (!candidate.activityActive) return "ACTIVITY_INACTIVE"
  if (kind === "services" && !candidate.identityApproved) return "IDENTITY_NOT_APPROVED"
  if (kind === "services" && !candidate.tradeApproved) return "TRADE_NOT_APPROVED"
  if (!candidate.published) return "NOT_PUBLISHED"
  if (candidate.ownerAccountId === callerAccountId) return "SELF_RECORD"
  if (candidate.expiresAt !== null && Date.parse(candidate.expiresAt) <= Date.parse(now)) {
    return "EXPIRED"
  }
  if (query.skills && query.skills.length > 0) {
    const wanted = new Set(query.skills.map(normaliseRankingText))
    if (!candidate.skills.some((skill) => wanted.has(normaliseRankingText(skill)))) {
      return "SKILLS_MISMATCH"
    }
  }
  if (query.locationText) {
    const wanted = normaliseRankingText(query.locationText)
    if (
      wanted.length > 0 &&
      (candidate.locationText === null ||
        !normaliseRankingText(candidate.locationText).includes(wanted))
    ) {
      return "LOCATION_MISMATCH"
    }
  }
  return null
}

/**
 * Filter server-loaded records by the approved eligibility and match-filter
 * rules, in the approved precedence order, and build engine inputs.
 */
export function prepare(
  kind: RankingKind,
  callerAccountId: string,
  now: string,
  query: RankingMatchQuery,
  serverRecords: readonly ServerRankingCandidate[],
): PreparedRanking {
  const eligible: RankingInput[] = []
  const excluded = new Map<string, RankingExclusionReason>()

  for (const candidate of serverRecords) {
    const reason = exclusionFor(candidate, kind, callerAccountId, now, query)
    if (reason) {
      excluded.set(candidate.id, reason)
      continue
    }
    eligible.push(
      rankingInputSchema.parse({
        id: candidate.id,
        kind,
        exactProfessionMatch:
          query.professionId === undefined ? true : candidate.professionId === query.professionId,
        available: candidate.available,
        revealedRating: candidate.revealedRating,
        completedEngagements: candidate.completedEngagements,
        recencyAt: candidate.recencyAt,
      }),
    )
  }

  return { eligible, excluded }
}

/** Total-order comparator over the approved `RANKING_ORDER` keys. */
export function compareRankingInputs(left: RankingInput, right: RankingInput): number {
  if (left.exactProfessionMatch !== right.exactProfessionMatch) {
    return left.exactProfessionMatch ? -1 : 1
  }
  if (left.available !== right.available) return left.available ? -1 : 1
  if (left.revealedRating !== right.revealedRating) {
    if (left.revealedRating === null) return 1
    if (right.revealedRating === null) return -1
    return right.revealedRating - left.revealedRating
  }
  if (left.completedEngagements !== right.completedEngagements) {
    return right.completedEngagements - left.completedEngagements
  }
  const leftTime = Date.parse(left.recencyAt)
  const rightTime = Date.parse(right.recencyAt)
  if (leftTime !== rightTime) return rightTime - leftTime
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0
}

/**
 * Validate the strict engine input (rejecting client authority fields and
 * malformed candidates), sort a copy and return the versioned result.
 */
export function rank(input: RankingEngineInput): RankingResult {
  const parsed = rankingEngineInputSchema.parse(input)
  const sorted = [...parsed.candidates].sort(compareRankingInputs)
  return rankingResultSchema.parse({
    rankingVersion: RANKING_VERSION,
    kind: parsed.kind,
    items: sorted.map((candidate, index) => ({ id: candidate.id, position: index + 1 })),
  })
}
