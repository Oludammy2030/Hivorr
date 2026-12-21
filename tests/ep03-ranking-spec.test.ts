import { readFileSync } from "node:fs"
import path from "node:path"

import {
  RANKING_EXCLUSION_REASONS,
  RANKING_ORDER,
  RANKING_VERSION,
  rankingEngineInputSchema,
  rankingQuerySchema,
  rankingResultSchema,
  rankingExclusionReasonSchema,
  rankingInputSchema,
  type RankingExclusionReason,
  type RankingInput,
  type RankingKind,
  type RankingQuery,
} from "@hivorr/shared"
import { describe, expect, it } from "vitest"

const fixturePath = path.join(process.cwd(), "tests/fixtures/ep03-ranking/fixtures.json")

interface FixtureCandidate {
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

function assertCandidate(value: unknown): FixtureCandidate {
  if (!value || typeof value !== "object") throw new Error("candidate must be an object")
  const candidate = value as Record<string, unknown>
  const stringFields = ["id", "ownerAccountId", "activityId", "recencyAt"]
  for (const field of stringFields) {
    if (typeof candidate[field] !== "string") throw new Error(`candidate.${field} must be a string`)
  }
  const booleanFields = [
    "accountActive",
    "activityActive",
    "identityApproved",
    "tradeApproved",
    "published",
    "available",
  ]
  for (const field of booleanFields) {
    if (typeof candidate[field] !== "boolean") {
      throw new Error(`candidate.${field} must be a boolean`)
    }
  }
  if (
    !Array.isArray(candidate.skills) ||
    candidate.skills.some((skill) => typeof skill !== "string")
  ) {
    throw new Error("candidate.skills must be a string array")
  }
  if (candidate.professionId !== null && typeof candidate.professionId !== "string") {
    throw new Error("candidate.professionId must be a string or null")
  }
  if (candidate.locationText !== null && typeof candidate.locationText !== "string") {
    throw new Error("candidate.locationText must be a string or null")
  }
  if (candidate.revealedRating !== null && typeof candidate.revealedRating !== "number") {
    throw new Error("candidate.revealedRating must be a number or null")
  }
  if (
    typeof candidate.completedEngagements !== "number" ||
    !Number.isInteger(candidate.completedEngagements) ||
    candidate.completedEngagements < 0
  ) {
    throw new Error("candidate.completedEngagements must be a non-negative integer")
  }
  if (candidate.expiresAt !== null && typeof candidate.expiresAt !== "string") {
    throw new Error("candidate.expiresAt must be a string or null")
  }
  return candidate as unknown as FixtureCandidate
}

type FixtureQuery = Pick<RankingQuery, "professionId" | "skills" | "locationText">

interface FixtureCase {
  readonly name: string
  readonly kind: RankingKind
  readonly callerAccountId: string
  readonly now: string
  readonly query: FixtureQuery
  readonly candidates: readonly FixtureCandidate[]
  readonly expected: {
    readonly ordered: readonly string[]
    readonly excluded: Readonly<Record<string, RankingExclusionReason>>
  }
}

interface FixtureFile {
  readonly version: string
  readonly orderKeys: readonly string[]
  readonly exclusionReasons: readonly string[]
  readonly fixtures: readonly FixtureCase[]
}

const fixtureFile = JSON.parse(readFileSync(fixturePath, "utf8")) as FixtureFile

function normalise(value: string): string {
  return value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ")
}

/**
 * Test-only reference implementation of the approved specification. The
 * production pure engine is implemented by EP-03-013 against the same fixtures.
 */
function exclusionFor(
  candidate: FixtureCandidate,
  kind: RankingKind,
  callerAccountId: string,
  now: string,
  query: FixtureQuery,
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
    const wanted = new Set(query.skills.map(normalise))
    if (!candidate.skills.some((skill) => wanted.has(normalise(skill)))) {
      return "SKILLS_MISMATCH"
    }
  }
  if (query.locationText) {
    const wanted = normalise(query.locationText)
    if (
      wanted.length > 0 &&
      (candidate.locationText === null || !normalise(candidate.locationText).includes(wanted))
    ) {
      return "LOCATION_MISMATCH"
    }
  }
  return null
}

function prepare(fixture: FixtureCase): {
  readonly engineInput: { readonly kind: RankingKind; readonly candidates: readonly RankingInput[] }
  readonly excluded: Record<string, RankingExclusionReason>
} {
  const excluded: Record<string, RankingExclusionReason> = {}
  const candidates: RankingInput[] = []
  for (const candidate of fixture.candidates) {
    const reason = exclusionFor(
      candidate,
      fixture.kind,
      fixture.callerAccountId,
      fixture.now,
      fixture.query,
    )
    if (reason) {
      excluded[candidate.id] = reason
      continue
    }
    const input = rankingInputSchema.parse({
      id: candidate.id,
      kind: fixture.kind,
      exactProfessionMatch:
        fixture.query.professionId === undefined
          ? true
          : candidate.professionId === fixture.query.professionId,
      available: candidate.available,
      revealedRating: candidate.revealedRating,
      completedEngagements: candidate.completedEngagements,
      recencyAt: candidate.recencyAt,
    })
    candidates.push(input)
  }
  return { engineInput: { kind: fixture.kind, candidates }, excluded }
}

function compare(left: RankingInput, right: RankingInput): number {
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

function rank(engineInput: {
  readonly kind: RankingKind
  readonly candidates: readonly RankingInput[]
}) {
  const parsed = rankingEngineInputSchema.parse(engineInput)
  const sorted = [...parsed.candidates].sort(compare)
  const result = {
    rankingVersion: RANKING_VERSION,
    kind: parsed.kind,
    items: sorted.map((candidate, index) => ({ id: candidate.id, position: index + 1 })),
  }
  return rankingResultSchema.parse(result)
}

describe("EP-03 deterministic ranking specification", () => {
  it("declares the approved version, order keys and exclusion vocabulary", () => {
    expect(fixtureFile.version).toBe(RANKING_VERSION)
    expect(fixtureFile.orderKeys).toEqual([...RANKING_ORDER])
    expect(fixtureFile.exclusionReasons).toEqual([...RANKING_EXCLUSION_REASONS])
    expect(RANKING_ORDER).toEqual([
      "exactProfessionMatch",
      "available",
      "revealedRating",
      "completedEngagements",
      "recencyAt",
      "id",
    ])
    expect(fixtureFile.fixtures.length).toBeGreaterThanOrEqual(5)
  })

  it("accepts skills and location filters and rejects client authority", () => {
    expect(
      rankingQuerySchema.safeParse({
        kind: "services",
        skills: ["plumbing"],
        locationText: "Lagos",
      }).success,
    ).toBe(true)
    for (const field of ["score", "weight", "eligibility", "boost", "paidPlacement"]) {
      expect(rankingQuerySchema.safeParse({ kind: "services", [field]: 1 }).success, field).toBe(
        false,
      )
    }
    expect(
      rankingEngineInputSchema.safeParse({
        kind: "services",
        candidates: [
          {
            id: "01900000-0000-7000-8000-000000000001",
            kind: "services",
            exactProfessionMatch: true,
            available: true,
            revealedRating: 4.5,
            completedEngagements: 1,
            recencyAt: "2026-12-20T00:00:00.000Z",
          },
        ],
      }).success,
    ).toBe(true)
    expect(
      rankingEngineInputSchema.safeParse({ kind: "services", candidates: [], weight: 2 }).success,
    ).toBe(false)
  })

  for (const fixture of fixtureFile.fixtures) {
    it(`${fixture.name}: matches the approved fixture`, () => {
      const query = rankingQuerySchema.parse({ ...fixture.query, kind: fixture.kind })
      const parsedFixture: FixtureCase = {
        ...fixture,
        query,
        candidates: fixture.candidates.map(assertCandidate),
      }
      const prepared = prepare(parsedFixture)
      const result = rank(prepared.engineInput)
      const ordered = result.items.map((item) => item.id)

      expect(ordered).toEqual([...fixture.expected.ordered])
      expect(prepared.excluded).toEqual(fixture.expected.excluded)
      expect(result.rankingVersion).toBe(RANKING_VERSION)
      expect(result.kind).toBe(fixture.kind)
      expect(result.items.map((item) => item.position)).toEqual(
        result.items.map((_item, index) => index + 1),
      )

      const allIds = fixture.candidates.map((candidate) => candidate.id)
      expect(new Set(ordered).size).toBe(ordered.length)
      for (const id of ordered) expect(allIds).toContain(id)
      for (const id of Object.keys(prepared.excluded)) {
        expect(ordered).not.toContain(id)
        expect(rankingExclusionReasonSchema.safeParse(prepared.excluded[id]).success).toBe(true)
      }
    })
  }

  it("produces identical results from reversed and shuffled input order", () => {
    for (const fixture of fixtureFile.fixtures) {
      const query = rankingQuerySchema.parse({ ...fixture.query, kind: fixture.kind })
      const candidates = fixture.candidates.map(assertCandidate)
      const base: FixtureCase = { ...fixture, query, candidates }
      const first = rank(prepare(base).engineInput).items.map((item) => item.id)
      const reversed = rank(
        prepare({ ...base, candidates: [...candidates].reverse() }).engineInput,
      ).items.map((item) => item.id)
      const shuffled = rank(
        prepare({
          ...base,
          candidates: [...candidates].sort((left, right) =>
            left.id.slice(-2).localeCompare(right.id.slice(-2)),
          ),
        }).engineInput,
      ).items.map((item) => item.id)
      expect(reversed, fixture.name).toEqual(first)
      expect(shuffled, fixture.name).toEqual(first)
      expect(first, fixture.name).toEqual([...fixture.expected.ordered])
    }
  })

  it("covers every approved exclusion and match-filter reason in the fixtures", () => {
    const seen = new Set<string>()
    for (const fixture of fixtureFile.fixtures) {
      for (const reason of Object.values(fixture.expected.excluded)) seen.add(reason)
    }
    for (const reason of RANKING_EXCLUSION_REASONS) {
      expect(seen.has(reason), reason).toBe(true)
    }
  })
})
