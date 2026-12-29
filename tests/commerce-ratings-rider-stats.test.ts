import { describe, expect, it } from "vitest"

import { ErrandsRatingsService } from "../server/src/modules/errands/ratings.service"
import { MarketRatingsService } from "../server/src/modules/market/ratings.service"

const ACTOR_ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const ACTOR_USER_ID = "22222222-2222-4222-8222-222222222222"
const OTHER_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"

const context = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-ratings-rider-stats",
  correlationId: "corr-ratings-rider-stats",
}

function untouchableDatabase() {
  let transactions = 0
  const database = {
    withTransaction: async () => {
      transactions += 1
      throw new Error("database must not be reached for a mismatched rider identity")
    },
  } as unknown as ConstructorParameters<typeof MarketRatingsService>[0]
  return { database, transactions: () => transactions }
}

const actor = {
  accountId: ACTOR_ACCOUNT_ID,
  userId: ACTOR_USER_ID,
  context,
}

describe("G4-008 L-02 rider rating stats caller binding", () => {
  it("rejects a market riderAccountId that does not match the caller before querying", async () => {
    const probe = untouchableDatabase()
    const service = new MarketRatingsService(probe.database)

    await expect(
      service.getRiderRatingStats({
        ...actor,
        riderAccountId: OTHER_ACCOUNT_ID,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    expect(probe.transactions()).toBe(0)
  })

  it("rejects an errand riderAccountId that does not match the caller before querying", async () => {
    const probe = untouchableDatabase()
    const service = new ErrandsRatingsService(
      probe.database as unknown as ConstructorParameters<typeof ErrandsRatingsService>[0],
    )

    await expect(
      service.getRiderRatingStats({
        ...actor,
        riderAccountId: OTHER_ACCOUNT_ID,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    expect(probe.transactions()).toBe(0)
  })

  it("rejects malformed riderAccountId values even when they match the caller string", async () => {
    const probe = untouchableDatabase()
    const market = new MarketRatingsService(probe.database)
    const errands = new ErrandsRatingsService(
      probe.database as unknown as ConstructorParameters<typeof ErrandsRatingsService>[0],
    )
    const malformed = {
      accountId: "not-a-uuid",
      userId: ACTOR_USER_ID,
      context,
      riderAccountId: "not-a-uuid",
    }

    await expect(market.getRiderRatingStats(malformed)).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    })
    await expect(errands.getRiderRatingStats(malformed)).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    })
    expect(probe.transactions()).toBe(0)
  })
})
