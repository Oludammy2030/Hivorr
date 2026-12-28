import { readFileSync } from "node:fs"
import path from "node:path"

import {
  DISPATCH_EXCLUSION_REASONS,
  DISPATCH_SPEC_VERSION,
  dispatchCandidateInputSchema,
  dispatchEngineInputSchema,
  dispatchResultSchema,
  type DispatchCandidateInput,
} from "@hivorr/shared"
import { describe, expect, it } from "vitest"

import {
  EP04_DISPATCH_ORDER,
  Ep04DispatchError,
  compareDispatchCandidates,
  evaluateDispatchCandidate,
  rankDispatch,
} from "../server/src/domain/ep04-dispatch"

const fixturePath = path.join(process.cwd(), "tests/fixtures/ep04-dispatch/fixtures.json")

interface DispatchFixture {
  readonly name: string
  readonly candidates: readonly DispatchCandidateInput[]
  readonly expected: {
    readonly ranked: readonly {
      readonly providerAccountId: string
      readonly rank: number
      readonly distanceMetres: number
    }[]
    readonly excluded: readonly {
      readonly providerAccountId: string
      readonly eligible: boolean
      readonly exclusionReasons: readonly string[]
    }[]
  }
}

interface DispatchFixtureFile {
  readonly version: string
  readonly specification: string
  readonly synthetic: boolean
  readonly orderKeys: readonly string[]
  readonly exclusionReasons: readonly string[]
  readonly fixtures: readonly DispatchFixture[]
}

const fixtureFile = JSON.parse(readFileSync(fixturePath, "utf8")) as DispatchFixtureFile

function errorCodeOf(callback: () => unknown): string | undefined {
  try {
    callback()
    return undefined
  } catch (error) {
    return error instanceof Ep04DispatchError ? error.code : "UNEXPECTED_ERROR"
  }
}

describe("EP-04 deterministic dispatch specification", () => {
  it("declares the approved version, order keys, exclusion vocabulary and synthetic fixtures", () => {
    expect(fixtureFile.version).toBe(DISPATCH_SPEC_VERSION)
    expect(fixtureFile.synthetic).toBe(true)
    expect(fixtureFile.specification).toBe(
      "documents/Engineering-Execution/Phase-Specifications/EP-04-DISPATCH-PRICING-SPLIT-SPECIFICATION.md",
    )
    expect(fixtureFile.orderKeys).toEqual([...EP04_DISPATCH_ORDER])
    expect(EP04_DISPATCH_ORDER).toEqual(["distanceMetres", "providerAccountId"])
    expect(fixtureFile.exclusionReasons).toEqual([...DISPATCH_EXCLUSION_REASONS])
    expect(fixtureFile.fixtures.length).toBeGreaterThanOrEqual(6)
  })

  for (const fixture of fixtureFile.fixtures) {
    it(`${fixture.name}: matches the approved fixture`, () => {
      const candidates = fixture.candidates.map((candidate) =>
        dispatchCandidateInputSchema.parse(candidate),
      )
      const result = rankDispatch({ candidates })

      expect(result.dispatchVersion).toBe(DISPATCH_SPEC_VERSION)
      expect(result.ranked).toEqual([...fixture.expected.ranked])
      expect(result.excluded).toEqual([...fixture.expected.excluded])
      expect(dispatchResultSchema.safeParse(result).success).toBe(true)
      expect(result.ranked.map((item) => item.rank)).toEqual(
        result.ranked.map((_item, index) => index + 1),
      )

      const rankedIds = result.ranked.map((item) => item.providerAccountId)
      const excludedIds = result.excluded.map((item) => item.providerAccountId)
      expect(new Set([...rankedIds, ...excludedIds]).size).toBe(fixture.candidates.length)
      for (const id of excludedIds) expect(rankedIds).not.toContain(id)
    })
  }

  it("produces identical full results from forward, reversed and shuffled input order", () => {
    for (const fixture of fixtureFile.fixtures) {
      const candidates = fixture.candidates.map((candidate) =>
        dispatchCandidateInputSchema.parse(candidate),
      )
      const expected = rankDispatch({ candidates })
      const reversed = rankDispatch({ candidates: [...candidates].reverse() })
      const shuffled = rankDispatch({
        candidates: [...candidates].sort((left, right) =>
          left.providerAccountId.slice(-2).localeCompare(right.providerAccountId.slice(-2)),
        ),
      })
      expect(reversed, fixture.name).toEqual(expected)
      expect(shuffled, fixture.name).toEqual(expected)
    }
  })

  it("does not mutate its input and remains deterministic across repeated runs", () => {
    const fixture = fixtureFile.fixtures[0]!
    const candidates = fixture.candidates.map((candidate) =>
      dispatchCandidateInputSchema.parse(candidate),
    )
    const snapshot = JSON.stringify(candidates)
    const first = rankDispatch({ candidates })
    const second = rankDispatch({ candidates })
    expect(second).toEqual(first)
    expect(JSON.stringify(candidates)).toBe(snapshot)
  })

  it("covers every approved exclusion reason in the fixture set", () => {
    const seen = new Set<string>()
    for (const fixture of fixtureFile.fixtures) {
      for (const excluded of fixture.expected.excluded) {
        for (const reason of excluded.exclusionReasons) seen.add(reason)
      }
    }
    for (const reason of DISPATCH_EXCLUSION_REASONS) {
      expect(seen.has(reason), reason).toBe(true)
    }
  })

  it("orders eligible candidates by distance then canonical provider account id", () => {
    const left = { providerAccountId: "01900000-0000-7000-8000-00000000000B", distanceMetres: 500 }
    const right = { providerAccountId: "01900000-0000-7000-8000-00000000000a", distanceMetres: 500 }
    expect(compareDispatchCandidates(left, right)).toBeGreaterThan(0)
    expect(compareDispatchCandidates(right, left)).toBeLessThan(0)
    expect(
      compareDispatchCandidates(
        { providerAccountId: "01900000-0000-7000-8000-00000000000c", distanceMetres: 100 },
        { providerAccountId: "01900000-0000-7000-8000-000000000001", distanceMetres: 200 },
      ),
    ).toBeLessThan(0)
  })

  it("excludes self-dealing and records every reason in precedence order", () => {
    const candidate = {
      ...fixtureFile.fixtures[0]!.candidates[0]!,
      isRequesterAccount: true,
      requestEligible: false,
      accountActive: false,
      withinRadius: false,
    }
    const decision = evaluateDispatchCandidate(candidate)
    expect(decision).toEqual({
      providerAccountId: candidate.providerAccountId,
      eligible: false,
      exclusionReasons: [
        "REQUEST_NOT_ELIGIBLE",
        "SELF_REQUEST",
        "ACCOUNT_INACTIVE",
        "OUT_OF_RADIUS",
      ],
    })
  })

  it("rejects unknown/client authority fields and duplicate provider accounts", () => {
    const candidate = fixtureFile.fixtures[0]!.candidates[0]!
    for (const field of ["score", "weight", "rank", "paidPlacement", "revealedRating", "order"]) {
      expect(
        dispatchCandidateInputSchema.safeParse({ ...candidate, [field]: 1 }).success,
        field,
      ).toBe(false)
      expect(errorCodeOf(() => evaluateDispatchCandidate({ ...candidate, [field]: 1 }))).toBe(
        "VALIDATION_FAILED",
      )
    }
    expect(dispatchEngineInputSchema.safeParse({ candidates: [], weight: 2 }).success).toBe(false)
    expect(
      errorCodeOf(() =>
        rankDispatch({
          candidates: [candidate, candidate],
        }),
      ),
    ).toBe("VALIDATION_FAILED")
    expect(
      errorCodeOf(() =>
        rankDispatch({
          candidates: [],
          weight: 2,
        } as unknown as Parameters<typeof rankDispatch>[0]),
      ),
    ).toBe("VALIDATION_FAILED")
  })
})
