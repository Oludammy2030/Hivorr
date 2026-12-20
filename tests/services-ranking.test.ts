import { readFileSync } from "node:fs"
import path from "node:path"

import {
  RANKING_EXCLUSION_REASONS,
  RANKING_ORDER,
  RANKING_VERSION,
  type RankingExclusionReason,
  type RankingKind,
  type RankingQuery,
} from "@hivorr/shared"
import { describe, expect, it } from "vitest"

import {
  compareRankingInputs,
  normaliseRankingText,
  prepare,
  rank,
  type ServerRankingCandidate,
} from "../server/src/modules/services/ranking"

const fixturePath = path.join(process.cwd(), "tests/fixtures/ep03-ranking/fixtures.json")

interface FixtureCase {
  readonly name: string
  readonly kind: RankingKind
  readonly callerAccountId: string
  readonly now: string
  readonly query: Pick<RankingQuery, "professionId" | "skills" | "locationText">
  readonly candidates: readonly ServerRankingCandidate[]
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

function evaluate(fixture: FixtureCase) {
  const prepared = prepare(
    fixture.kind,
    fixture.callerAccountId,
    fixture.now,
    fixture.query,
    fixture.candidates,
  )
  const result = rank({ kind: fixture.kind, candidates: prepared.eligible })
  return { prepared, result }
}

function candidate(overrides: Partial<ServerRankingCandidate> = {}): ServerRankingCandidate {
  return {
    id: "01900000-0000-7000-8000-000000000001",
    ownerAccountId: "01900000-0000-7000-8000-0000000000b1",
    activityId: "services.offer",
    accountActive: true,
    activityActive: true,
    identityApproved: true,
    tradeApproved: true,
    published: true,
    professionId: "01900000-0000-7000-8000-0000000000a1",
    skills: ["plumbing"],
    locationText: "Lagos",
    available: true,
    revealedRating: 4.5,
    completedEngagements: 3,
    recencyAt: "2026-12-20T00:00:00.000Z",
    expiresAt: null,
    ...overrides,
  }
}

describe("EP-03 production ranking engine", () => {
  it("declares the approved version, order and exclusion vocabulary", () => {
    expect(fixtureFile.version).toBe(RANKING_VERSION)
    expect(fixtureFile.orderKeys).toEqual([...RANKING_ORDER])
    expect(fixtureFile.exclusionReasons).toEqual([...RANKING_EXCLUSION_REASONS])
  })

  for (const fixture of fixtureFile.fixtures) {
    it(`${fixture.name}: matches the approved fixture`, () => {
      const { prepared, result } = evaluate(fixture)

      expect(result.items.map((item) => item.id)).toEqual([...fixture.expected.ordered])
      expect(Object.fromEntries(prepared.excluded)).toEqual(fixture.expected.excluded)
      expect(result.rankingVersion).toBe(RANKING_VERSION)
      expect(result.kind).toBe(fixture.kind)
      expect(result.items.map((item) => item.position)).toEqual(
        result.items.map((_item, index) => index + 1),
      )
      const allIds = fixture.candidates.map((entry) => entry.id)
      expect(new Set(result.items.map((item) => item.id)).size).toBe(result.items.length)
      for (const id of result.items.map((item) => item.id)) expect(allIds).toContain(id)
    })
  }

  it("covers every approved exclusion and match-filter reason", () => {
    const seen = new Set<string>()
    for (const fixture of fixtureFile.fixtures) {
      for (const reason of Object.values(fixture.expected.excluded)) seen.add(reason)
    }
    for (const reason of RANKING_EXCLUSION_REASONS) {
      expect(seen.has(reason), reason).toBe(true)
    }
  })

  it("applies exclusion precedence in the approved order", () => {
    const outOfScope = candidate({
      id: "01900000-0000-7000-8000-000000000011",
      activityId: "services.hire",
      accountActive: false,
      published: false,
    })
    const inactiveAccount = candidate({
      id: "01900000-0000-7000-8000-000000000012",
      accountActive: false,
      activityActive: false,
      published: false,
    })
    const inactiveActivity = candidate({
      id: "01900000-0000-7000-8000-000000000013",
      activityActive: false,
      identityApproved: false,
    })
    const identity = candidate({
      id: "01900000-0000-7000-8000-000000000014",
      identityApproved: false,
      tradeApproved: false,
    })
    const trade = candidate({
      id: "01900000-0000-7000-8000-000000000015",
      tradeApproved: false,
      published: false,
    })
    const unpublished = candidate({
      id: "01900000-0000-7000-8000-000000000016",
      published: false,
      ownerAccountId: "01900000-0000-7000-8000-0000000000ff",
    })
    const self = candidate({
      id: "01900000-0000-7000-8000-000000000017",
      ownerAccountId: "01900000-0000-7000-8000-0000000000ff",
      skills: ["electrical"],
    })
    const expired = candidate({
      id: "01900000-0000-7000-8000-000000000018",
      expiresAt: "2026-12-20T00:00:00.000Z",
      skills: ["electrical"],
    })
    const skills = candidate({
      id: "01900000-0000-7000-8000-000000000019",
      skills: ["electrical"],
    })
    const location = candidate({
      id: "01900000-0000-7000-8000-00000000001a",
      locationText: "Abuja",
    })

    const prepared = prepare(
      "services",
      "01900000-0000-7000-8000-0000000000ff",
      "2026-12-20T00:00:00.000Z",
      { skills: ["plumbing"], locationText: "Lagos" },
      [
        outOfScope,
        inactiveAccount,
        inactiveActivity,
        identity,
        trade,
        unpublished,
        self,
        expired,
        skills,
        location,
      ],
    )

    expect(Object.fromEntries(prepared.excluded)).toEqual({
      "01900000-0000-7000-8000-000000000011": "OUT_OF_SCOPE_ACTIVITY",
      "01900000-0000-7000-8000-000000000012": "ACCOUNT_INACTIVE",
      "01900000-0000-7000-8000-000000000013": "ACTIVITY_INACTIVE",
      "01900000-0000-7000-8000-000000000014": "IDENTITY_NOT_APPROVED",
      "01900000-0000-7000-8000-000000000015": "TRADE_NOT_APPROVED",
      "01900000-0000-7000-8000-000000000016": "NOT_PUBLISHED",
      "01900000-0000-7000-8000-000000000017": "SELF_RECORD",
      "01900000-0000-7000-8000-000000000018": "EXPIRED",
      "01900000-0000-7000-8000-000000000019": "SKILLS_MISMATCH",
      "01900000-0000-7000-8000-00000000001a": "LOCATION_MISMATCH",
    })
    expect(prepared.eligible).toHaveLength(0)
  })

  it("normalises skills and location text deterministically", () => {
    expect(normaliseRankingText("  Pipe   Fitting ")).toBe("pipe fitting")
    expect(normaliseRankingText("ＬＡＧＯＳ")).toBe("lagos")

    const prepared = prepare(
      "jobs",
      "01900000-0000-7000-8000-0000000000ff",
      "2026-12-20T00:00:00.000Z",
      { professionId: "01900000-0000-7000-8000-0000000000a1", locationText: "  Lagos  " },
      [
        candidate({
          id: "01900000-0000-7000-8000-000000000021",
          activityId: "services.hire",
          ownerAccountId: "01900000-0000-7000-8000-0000000000b1",
          locationText: "Lagos Island",
        }),
        candidate({
          id: "01900000-0000-7000-8000-000000000022",
          activityId: "services.hire",
          ownerAccountId: "01900000-0000-7000-8000-0000000000b2",
          professionId: "01900000-0000-7000-8000-0000000000a2",
          locationText: "Lagos Mainland",
        }),
      ],
    )

    expect(prepared.excluded.size).toBe(0)
    const result = rank({ kind: "jobs", candidates: prepared.eligible })
    expect(result.items.map((item) => item.id)).toEqual([
      "01900000-0000-7000-8000-000000000021",
      "01900000-0000-7000-8000-000000000022",
    ])
  })

  it("ignores identity and trade lanes for job discovery", () => {
    const prepared = prepare(
      "jobs",
      "01900000-0000-7000-8000-0000000000ff",
      "2026-12-20T00:00:00.000Z",
      {},
      [
        candidate({
          activityId: "services.hire",
          identityApproved: false,
          tradeApproved: false,
        }),
      ],
    )
    expect(prepared.excluded.size).toBe(0)
    expect(prepared.eligible).toHaveLength(1)
  })

  it("rejects malformed engine input, unknown fields and client authority", () => {
    expect(() =>
      rank({
        kind: "services",
        candidates: [],
        weight: 2,
      } as never),
    ).toThrow()
    expect(() =>
      rank({
        kind: "services",
        candidates: [{ ...candidate(), score: 99 }],
      } as never),
    ).toThrow()
    expect(() =>
      rank({
        kind: "services",
        candidates: [{ ...candidate(), revealedRating: -1 }],
      } as never),
    ).toThrow()
    expect(() => rank({ kind: "other" as never, candidates: [] })).toThrow()
  })

  it("does not mutate input and resolves ties by UUIDv7 ascending", () => {
    const records = [
      candidate({ id: "01900000-0000-7000-8000-000000000003" }),
      candidate({ id: "01900000-0000-7000-8000-000000000001" }),
      candidate({ id: "01900000-0000-7000-8000-000000000002" }),
    ]
    const snapshot = JSON.stringify(records)
    const prepared = prepare(
      "services",
      "01900000-0000-7000-8000-0000000000ff",
      "2026-12-20T00:00:00.000Z",
      {},
      records,
    )
    const candidates = prepared.eligible
    const candidateSnapshot = JSON.stringify(candidates)
    const result = rank({ kind: "services", candidates })
    expect(result.items.map((item) => item.id)).toEqual([
      "01900000-0000-7000-8000-000000000001",
      "01900000-0000-7000-8000-000000000002",
      "01900000-0000-7000-8000-000000000003",
    ])
    expect(JSON.stringify(records)).toBe(snapshot)
    expect(JSON.stringify(candidates)).toBe(candidateSnapshot)
    expect(compareRankingInputs(candidates[0]!, candidates[1]!)).toBeGreaterThan(0)
  })
})
