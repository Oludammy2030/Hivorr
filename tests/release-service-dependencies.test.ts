import { describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import { ErrandsService } from "../server/src/modules/errands/errands.service"
import { MarketOrdersService } from "../server/src/modules/market/orders.service"

function untouchableDatabase() {
  let transactions = 0
  const database = {
    withTransaction: async () => {
      transactions += 1
      throw new Error("database must not be reached")
    },
  } as unknown as DatabaseService
  return { database, transactions: () => transactions }
}

describe("G4-008 L-07 release-only service dependencies", () => {
  it("constructs a release-only market orders service without a checkout dependency", async () => {
    const probe = untouchableDatabase()
    const service = new MarketOrdersService(probe.database, undefined)

    expect(() =>
      (service as unknown as { requireCheckout(): unknown }).requireCheckout(),
    ).toThrowError(
      expect.objectContaining({
        code: "INTERNAL_ERROR",
        statusCode: 500,
      }),
    )
    await expect(
      service.releaseOrderAsSystem({
        orderId: "not-a-uuid",
        buyerAccountId: "11111111-1111-4111-8111-111111111111",
        environment: "test",
      }),
    ).resolves.toEqual({ released: false, reasonCode: "ORDER_NOT_FOUND" })
    expect(probe.transactions()).toBe(0)
  })

  it("constructs a release-only errands service without a geo dependency", () => {
    const probe = untouchableDatabase()
    const service = new ErrandsService(probe.database, undefined)

    expect(() => (service as unknown as { requireGeo(): unknown }).requireGeo()).toThrowError(
      expect.objectContaining({
        code: "INTERNAL_ERROR",
        statusCode: 500,
      }),
    )
    expect(probe.transactions()).toBe(0)
  })
})
