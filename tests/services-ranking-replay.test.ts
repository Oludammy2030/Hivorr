import { readFileSync } from "node:fs"
import path from "node:path"

import { type RankingExclusionReason, type RankingKind, type RankingQuery } from "@hivorr/shared"
import { describe, expect, it } from "vitest"

import { prepare, rank, type ServerRankingCandidate } from "../server/src/modules/services/ranking"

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

const fixtureFile = JSON.parse(readFileSync(fixturePath, "utf8")) as {
  readonly fixtures: readonly FixtureCase[]
}

function evaluate(fixture: FixtureCase, candidates: readonly ServerRankingCandidate[]) {
  const prepared = prepare(
    fixture.kind,
    fixture.callerAccountId,
    fixture.now,
    fixture.query,
    candidates,
  )
  return {
    ordered: rank({ kind: fixture.kind, candidates: prepared.eligible }).items.map(
      (item) => item.id,
    ),
    excluded: Object.fromEntries(prepared.excluded),
  }
}

describe("EP-03 deterministic ranking replay", () => {
  it("produces identical order and exclusions from reversed and shuffled input", () => {
    for (const fixture of fixtureFile.fixtures) {
      const baseline = evaluate(fixture, fixture.candidates)
      expect(baseline.ordered, fixture.name).toEqual([...fixture.expected.ordered])
      expect(baseline.excluded, fixture.name).toEqual(fixture.expected.excluded)

      const reversed = evaluate(fixture, [...fixture.candidates].reverse())
      expect(reversed, fixture.name).toEqual(baseline)

      const shuffled = evaluate(
        fixture,
        [...fixture.candidates].sort((left, right) =>
          right.id.slice(-2).localeCompare(left.id.slice(-2)),
        ),
      )
      expect(shuffled, fixture.name).toEqual(baseline)
    }
  })

  it("produces the same result when run twice on the same inputs", () => {
    for (const fixture of fixtureFile.fixtures) {
      const first = evaluate(fixture, fixture.candidates)
      const second = evaluate(fixture, fixture.candidates)
      expect(second, fixture.name).toEqual(first)
    }
  })

  it("returns an empty result for an empty candidate set", () => {
    const result = rank({ kind: "services", candidates: [] })
    expect(result).toEqual({ rankingVersion: "ep03-v1", kind: "services", items: [] })
  })

  it("keeps positions contiguous and unique for every fixture", () => {
    for (const fixture of fixtureFile.fixtures) {
      const prepared = prepare(
        fixture.kind,
        fixture.callerAccountId,
        fixture.now,
        fixture.query,
        fixture.candidates,
      )
      const result = rank({ kind: fixture.kind, candidates: prepared.eligible })
      expect(new Set(result.items.map((item) => item.id)).size, fixture.name).toBe(
        result.items.length,
      )
      expect(
        result.items.map((item) => item.position),
        fixture.name,
      ).toEqual(result.items.map((_item, index) => index + 1))
    }
  })
})
