import { describe, expect, it } from "vitest"

import {
  BUYER_ACCOUNT_ID,
  ORDER_ID,
  OTHER_SELLER_ACCOUNT_ID,
  PRODUCT_ID,
  SELLER_ACCOUNT_ID,
  STORE_ID,
  buyerActor,
  createSellerHarness,
  deliveryAddress,
  otherSellerActor,
  sellerActor,
} from "./helpers/market-seller-harness"

function expectFailure(promise: Promise<unknown>, code: string, statusCode: number) {
  return expect(promise).rejects.toMatchObject({ code, statusCode })
}

function countAudits(h: ReturnType<typeof createSellerHarness>, action: string): number {
  return h.auditLog.filter((entry) => entry[4] === action).length
}

describe("market seller order service — acceptance, stock and dispatch readiness", () => {
  it("accepts a paid order with atomic stock reservation, fulfilment, event, audit and outbox, idempotently", async () => {
    const h = createSellerHarness()
    const accepted = await h.sellerOrders.accept({ ...sellerActor, orderId: ORDER_ID })
    expect(accepted).toMatchObject({
      id: ORDER_ID,
      status: "ACCEPTED",
      buyerAccountId: BUYER_ACCOUNT_ID,
      sellerAccountId: SELLER_ACCOUNT_ID,
      storeId: STORE_ID,
      invoiceReference: null,
      invoice: null,
      acceptedAt: expect.any(String),
    })
    expect(accepted.fulfilment).toMatchObject({
      orderId: ORDER_ID,
      storeId: STORE_ID,
      status: "ACCEPTED",
      acceptedAt: expect.any(String),
      readyForDispatchAt: null,
    })
    expect(accepted.deliveryAddress).toEqual(deliveryAddress)
    expect(accepted.items).toHaveLength(1)
    expect(h.inventory.get(PRODUCT_ID)).toMatchObject({
      available_quantity: 8,
      reserved_quantity: 2,
    })
    expect(h.movements).toEqual([
      expect.objectContaining({
        product_id: PRODUCT_ID,
        order_id: ORDER_ID,
        movement_type: "RESERVATION",
        quantity: 2,
        available_delta: -2,
        reserved_delta: 2,
        actor_account_id: SELLER_ACCOUNT_ID,
      }),
    ])
    expect([...h.orderEvents.values()].map((event) => event.status)).toEqual(["ACCEPTED"])
    const audit = h.auditLog.at(-1)
    expect(audit?.[4]).toBe("market.order_accepted")
    expect(audit?.[5]).toBe("market_order")
    expect(audit?.[6]).toBe(ORDER_ID)
    expect(audit?.[15]).toBe("market.order.fulfil")
    expect(JSON.parse(String(audit?.[8]))).toMatchObject({
      status: "ACCEPTED",
      fulfilmentStatus: "ACCEPTED",
      storeId: STORE_ID,
      reservedUnits: 2,
      itemCount: 1,
      currency: "NGN",
      itemSubtotal: "50000.0000",
      deliveryFee: "700.0000",
      buyerPayment: "50700.0000",
    })
    expect(JSON.stringify(audit)).not.toContain(deliveryAddress.addressLine1)
    expect(JSON.stringify(audit)).not.toContain(deliveryAddress.phone)
    expect(h.outboxLog.at(-1)).toEqual({
      eventType: "market.order_accepted",
      aggregateType: "market_order",
      aggregateId: ORDER_ID,
      payload: expect.objectContaining({
        orderId: ORDER_ID,
        buyerAccountId: BUYER_ACCOUNT_ID,
        sellerAccountId: SELLER_ACCOUNT_ID,
        storeId: STORE_ID,
        status: "ACCEPTED",
        fulfilmentStatus: "ACCEPTED",
        reservedUnits: 2,
        itemCount: 1,
      }),
    })
    expect(JSON.stringify(h.outboxLog.at(-1))).not.toContain(deliveryAddress.addressLine1)
    expect(JSON.stringify(h.outboxLog.at(-1))).not.toContain(deliveryAddress.phone)

    const counts = [h.auditLog.length, h.outboxLog.length, h.orderEvents.size, h.movements.length]
    const replay = await h.sellerOrders.accept({ ...sellerActor, orderId: ORDER_ID })
    expect(replay.id).toBe(ORDER_ID)
    expect(replay.status).toBe("ACCEPTED")
    expect([h.auditLog.length, h.outboxLog.length, h.orderEvents.size, h.movements.length]).toEqual(
      counts,
    )
    expect(h.inventory.get(PRODUCT_ID)).toMatchObject({
      available_quantity: 8,
      reserved_quantity: 2,
    })

    const ready = await h.sellerOrders.markReady({ ...sellerActor, orderId: ORDER_ID })
    expect(ready.status).toBe("READY_FOR_DISPATCH")
    expect(ready.fulfilment).toMatchObject({
      status: "READY_FOR_DISPATCH",
      readyForDispatchAt: expect.any(String),
    })
    expect(h.inventory.get(PRODUCT_ID)).toMatchObject({
      available_quantity: 8,
      reserved_quantity: 0,
    })
    expect(h.movements.map((movement) => movement.movement_type)).toEqual(["RESERVATION", "COMMIT"])
    expect(h.movements[1]).toMatchObject({
      quantity: 2,
      available_delta: 0,
      reserved_delta: -2,
    })
    expect([...h.orderEvents.values()].map((event) => event.status)).toEqual([
      "ACCEPTED",
      "READY_FOR_DISPATCH",
    ])
    const readyAudit = h.auditLog.at(-1)
    expect(readyAudit?.[4]).toBe("market.order_ready_for_dispatch")
    expect(readyAudit?.[15]).toBe("market.order.fulfil")
    expect(JSON.parse(String(readyAudit?.[8]))).toMatchObject({
      status: "READY_FOR_DISPATCH",
      fulfilmentStatus: "READY_FOR_DISPATCH",
      committedUnits: 2,
      dispatchReady: true,
    })
    expect(h.outboxLog.at(-1)).toEqual({
      eventType: "market.order_ready_for_dispatch",
      aggregateType: "market_order",
      aggregateId: ORDER_ID,
      payload: expect.objectContaining({
        orderId: ORDER_ID,
        status: "READY_FOR_DISPATCH",
        fulfilmentStatus: "READY_FOR_DISPATCH",
        committedUnits: 2,
        dispatchReady: true,
      }),
    })

    const readyCounts = [
      h.auditLog.length,
      h.outboxLog.length,
      h.orderEvents.size,
      h.movements.length,
    ]
    const readyReplay = await h.sellerOrders.markReady({ ...sellerActor, orderId: ORDER_ID })
    expect(readyReplay.status).toBe("READY_FOR_DISPATCH")
    expect([h.auditLog.length, h.outboxLog.length, h.orderEvents.size, h.movements.length]).toEqual(
      readyCounts,
    )

    const detail = await h.sellerOrders.getOrder({ ...sellerActor, orderId: ORDER_ID })
    expect(detail).toMatchObject({ id: ORDER_ID, status: "READY_FOR_DISPATCH" })
    expect(detail.fulfilment?.status).toBe("READY_FOR_DISPATCH")
    const events = await h.sellerOrders.listEvents({ ...sellerActor, orderId: ORDER_ID })
    expect(events.map((event) => event.status)).toEqual(["ACCEPTED", "READY_FOR_DISPATCH"])
  })

  it("refuses oversell atomically, guards ownership/If-Match and enforces seller-lane/deactivation rules", async () => {
    const oversell = createSellerHarness({ availableQuantity: 1 })
    await expectFailure(
      oversell.sellerOrders.accept({ ...sellerActor, orderId: ORDER_ID }),
      "CONFLICT",
      409,
    )
    expect(oversell.orders.get(ORDER_ID)?.status).toBe("PAID")
    expect(oversell.fulfilments.size).toBe(0)
    expect(oversell.movements).toHaveLength(0)
    expect(oversell.orderEvents.size).toBe(0)
    expect(oversell.auditLog).toHaveLength(0)
    expect(oversell.outboxLog).toHaveLength(0)
    expect(oversell.inventory.get(PRODUCT_ID)).toMatchObject({
      available_quantity: 1,
      reserved_quantity: 0,
    })

    const unapproved = createSellerHarness({ sellerVerification: "NOT_STARTED" })
    await expectFailure(
      unapproved.sellerOrders.accept({ ...sellerActor, orderId: ORDER_ID }),
      "VERIFICATION_REQUIRED",
      403,
    )
    await expectFailure(unapproved.sellerOrders.listMine(sellerActor), "VERIFICATION_REQUIRED", 403)

    const inactive = createSellerHarness()
    const secondOrderId = inactive.seedOrder({
      id: "01900000-0000-7000-8000-000000000703",
      status: "PAID",
      items: [{ productId: PRODUCT_ID, quantity: 1 }],
    })
    await inactive.sellerOrders.accept({ ...sellerActor, orderId: ORDER_ID })
    inactive.setSellerActivity("INACTIVE")
    await expectFailure(
      inactive.sellerOrders.accept({ ...sellerActor, orderId: secondOrderId }),
      "ACTIVITY_INACTIVE",
      403,
    )
    const continuation = await inactive.sellerOrders.markReady({
      ...sellerActor,
      orderId: ORDER_ID,
    })
    expect(continuation.status).toBe("READY_FOR_DISPATCH")
    expect(
      (await inactive.sellerOrders.getOrder({ ...sellerActor, orderId: ORDER_ID })).status,
    ).toBe("READY_FOR_DISPATCH")
    expect(
      (await inactive.sellerOrders.listMine(sellerActor)).data.map((order) => order.id),
    ).toContain(ORDER_ID)

    const revokedAfterAccept = createSellerHarness()
    await revokedAfterAccept.sellerOrders.accept({ ...sellerActor, orderId: ORDER_ID })
    revokedAfterAccept.setSellerVerification("NOT_STARTED")
    await expectFailure(
      revokedAfterAccept.sellerOrders.markReady({ ...sellerActor, orderId: ORDER_ID }),
      "VERIFICATION_REQUIRED",
      403,
    )

    const guarded = createSellerHarness()
    await expectFailure(
      guarded.sellerOrders.getOrder({ ...otherSellerActor, orderId: ORDER_ID }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      guarded.sellerOrders.listEvents({ ...buyerActor, orderId: ORDER_ID }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      guarded.sellerOrders.accept({ ...otherSellerActor, orderId: ORDER_ID }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      guarded.sellerOrders.accept({ ...buyerActor, orderId: ORDER_ID }),
      "NOT_FOUND",
      404,
    )
    expect((await guarded.sellerOrders.listMine(otherSellerActor)).data).toEqual([])
    await expectFailure(
      guarded.sellerOrders.accept({
        ...sellerActor,
        orderId: ORDER_ID,
        ifMatch: '"stale"',
      }),
      "CONFLICT",
      409,
    )
    expect(guarded.orders.get(ORDER_ID)?.status).toBe("PAID")
    expect(guarded.movements).toHaveLength(0)
    expect(await countAudits(guarded, "market.order_accepted")).toBe(0)

    guarded.setOrderStatus(ORDER_ID, "READY_FOR_DISPATCH")
    await expectFailure(
      guarded.sellerOrders.accept({ ...sellerActor, orderId: ORDER_ID }),
      "INVALID_STATE_TRANSITION",
      409,
    )
    await expectFailure(
      guarded.sellerOrders.markReady({ ...buyerActor, orderId: ORDER_ID }),
      "NOT_FOUND",
      404,
    )
    guarded.setOrderStatus(ORDER_ID, "PAID")
    await expectFailure(
      guarded.sellerOrders.markReady({ ...sellerActor, orderId: ORDER_ID }),
      "INVALID_STATE_TRANSITION",
      409,
    )
    guarded.setOrderStatus(ORDER_ID, "READY_FOR_DISPATCH")
    // markReady is idempotent when an order is already READY_FOR_DISPATCH.
    const readyReplay = await guarded.sellerOrders.markReady({ ...sellerActor, orderId: ORDER_ID })
    expect(readyReplay.status).toBe("READY_FOR_DISPATCH")
  })

  it("cancels before dispatch with stock release and FULL_REFUND route; refuses post-dispatch", async () => {
    const h = createSellerHarness()
    await h.sellerOrders.accept({ ...sellerActor, orderId: ORDER_ID })
    const cancelled = await h.sellerOrders.cancel({
      ...sellerActor,
      orderId: ORDER_ID,
      reason: "Supplier cannot fulfil",
    })
    expect(cancelled).toMatchObject({
      status: "CANCELLED",
      cancelledAt: expect.any(String),
    })
    expect(cancelled.fulfilment).toMatchObject({
      status: "CANCELLED",
      cancelledAt: expect.any(String),
    })
    expect(h.inventory.get(PRODUCT_ID)).toMatchObject({
      available_quantity: 10,
      reserved_quantity: 0,
    })
    expect(h.movements.map((movement) => movement.movement_type)).toEqual([
      "RESERVATION",
      "RELEASE",
    ])
    expect(h.movements[1]).toMatchObject({
      quantity: 2,
      available_delta: 2,
      reserved_delta: -2,
      actor_account_id: SELLER_ACCOUNT_ID,
    })
    expect([...h.orderEvents.values()].map((event) => event.status)).toEqual([
      "ACCEPTED",
      "CANCELLED",
    ])
    const audit = h.auditLog.at(-1)
    expect(audit?.[4]).toBe("market.order_cancelled")
    expect(audit?.[13]).toBe("Supplier cannot fulfil")
    expect(audit?.[15]).toBe("market.order.fulfil")
    expect(JSON.parse(String(audit?.[8]))).toMatchObject({
      status: "CANCELLED",
      cancelledBy: "seller",
      beforeDispatch: true,
      refundRoute: "FULL_REFUND",
      fulfilmentStatus: "CANCELLED",
      stockReleasedUnits: 2,
      stockReleased: true,
    })
    expect(h.outboxLog.at(-1)).toEqual({
      eventType: "market.order_cancelled",
      aggregateType: "market_order",
      aggregateId: ORDER_ID,
      payload: expect.objectContaining({
        orderId: ORDER_ID,
        previousStatus: "ACCEPTED",
        status: "CANCELLED",
        cancelledBy: "seller",
        beforeDispatch: true,
        refundRoute: "FULL_REFUND",
        fulfilmentStatus: "CANCELLED",
        stockReleasedUnits: 2,
      }),
    })
    expect(JSON.stringify(audit)).not.toContain(deliveryAddress.addressLine1)
    expect(JSON.stringify(h.outboxLog.at(-1))).not.toContain(deliveryAddress.phone)

    const cancelCounts = [
      h.auditLog.length,
      h.outboxLog.length,
      h.orderEvents.size,
      h.movements.length,
    ]
    const replay = await h.sellerOrders.cancel({
      ...sellerActor,
      orderId: ORDER_ID,
      reason: "Supplier cannot fulfil",
    })
    expect(replay.status).toBe("CANCELLED")
    expect([h.auditLog.length, h.outboxLog.length, h.orderEvents.size, h.movements.length]).toEqual(
      cancelCounts,
    )
    expect(h.inventory.get(PRODUCT_ID)).toMatchObject({
      available_quantity: 10,
      reserved_quantity: 0,
    })

    const readyCancel = createSellerHarness()
    await readyCancel.sellerOrders.accept({ ...sellerActor, orderId: ORDER_ID })
    await readyCancel.sellerOrders.markReady({ ...sellerActor, orderId: ORDER_ID })
    const fromReady = await readyCancel.sellerOrders.cancel({
      ...sellerActor,
      orderId: ORDER_ID,
      reason: "No rider available risk",
    })
    expect(fromReady.status).toBe("CANCELLED")
    expect(readyCancel.inventory.get(PRODUCT_ID)).toMatchObject({
      available_quantity: 10,
      reserved_quantity: 0,
    })
    expect(readyCancel.movements.map((movement) => movement.movement_type)).toEqual([
      "RESERVATION",
      "COMMIT",
      "RELEASE",
    ])
    expect(readyCancel.movements[2]).toMatchObject({
      quantity: 2,
      available_delta: 2,
      reserved_delta: 0,
    })

    const paidCancel = createSellerHarness()
    const direct = await paidCancel.sellerOrders.cancel({
      ...sellerActor,
      orderId: ORDER_ID,
      reason: "Changed supply plan",
    })
    expect(direct.status).toBe("CANCELLED")
    expect(direct.fulfilment).toBeNull()
    expect(paidCancel.movements).toHaveLength(0)
    expect(paidCancel.inventory.get(PRODUCT_ID)).toMatchObject({
      available_quantity: 10,
      reserved_quantity: 0,
    })
    expect(JSON.parse(String(paidCancel.auditLog.at(-1)?.[8]))).toMatchObject({
      refundRoute: "FULL_REFUND",
      stockReleasedUnits: 0,
      beforeDispatch: true,
    })

    const dispatched = createSellerHarness()
    await dispatched.sellerOrders.accept({ ...sellerActor, orderId: ORDER_ID })
    await dispatched.sellerOrders.markReady({ ...sellerActor, orderId: ORDER_ID })
    dispatched.setOrderStatus(ORDER_ID, "DISPATCHED")
    const before = dispatched.auditLog.length
    await expectFailure(
      dispatched.sellerOrders.cancel({
        ...sellerActor,
        orderId: ORDER_ID,
        reason: "Too late",
      }),
      "CANCELLATION_NOT_PERMITTED",
      409,
    )
    expect(dispatched.orders.get(ORDER_ID)?.status).toBe("DISPATCHED")
    expect(dispatched.auditLog.length).toBe(before)
  })
})

describe("market seller order service — listing and invoices", () => {
  it("lists, filters and paginates seller-owned orders without leaking addresses to list/audit", async () => {
    const h = createSellerHarness()
    h.setOrderStatus(ORDER_ID, "PAID")
    const secondId = h.seedOrder({
      id: "01900000-0000-7000-8000-000000000703",
      status: "ACCEPTED",
      items: [{ productId: PRODUCT_ID, quantity: 1 }],
      placedAt: new Date("2026-12-23T02:00:00.000Z"),
    })
    const thirdId = h.seedOrder({
      id: "01900000-0000-7000-8000-000000000704",
      status: "PAID",
      items: [{ productId: PRODUCT_ID, quantity: 1 }],
      placedAt: new Date("2026-12-23T03:00:00.000Z"),
    })

    const pageOne = await h.sellerOrders.listMine({ ...sellerActor, limit: 2 })
    expect(pageOne.data.map((order) => order.id)).toEqual([thirdId, secondId])
    expect(pageOne.page.hasMore).toBe(true)
    expect(pageOne.page.nextCursor).toBeTruthy()
    expect(JSON.stringify(pageOne)).not.toContain(deliveryAddress.addressLine1)
    expect(JSON.stringify(pageOne)).not.toContain(deliveryAddress.phone)
    expect("deliveryAddress" in pageOne.data[0]!).toBe(false)
    expect("items" in pageOne.data[0]!).toBe(false)

    const pageTwo = await h.sellerOrders.listMine({
      ...sellerActor,
      limit: 2,
      cursor: pageOne.page.nextCursor!,
    })
    expect(pageTwo.data.map((order) => order.id)).toEqual([ORDER_ID])
    expect(pageTwo.page.hasMore).toBe(false)

    const filtered = await h.sellerOrders.listMine({
      ...sellerActor,
      status: "ACCEPTED",
    })
    expect(filtered.data.map((order) => order.id)).toEqual([secondId])

    expect((await h.sellerOrders.listMine(otherSellerActor)).data).toEqual([])
    await expectFailure(h.sellerOrders.listMine(buyerActor), "ACTIVITY_INACTIVE", 403)
    const otherUnapproved = createSellerHarness({ sellerVerification: "NOT_STARTED" })
    await expectFailure(
      otherUnapproved.sellerOrders.listMine(sellerActor),
      "VERIFICATION_REQUIRED",
      403,
    )
    await expectFailure(
      h.sellerOrders.listMine({ ...sellerActor, limit: 0 }),
      "VALIDATION_FAILED",
      400,
    )
    await expectFailure(
      h.sellerOrders.listMine({ ...sellerActor, cursor: "not-a-cursor" }),
      "VALIDATION_FAILED",
      400,
    )
  })

  it("issues deterministic immutable invoices idempotently with server totals, ownership and audit/outbox", async () => {
    const h = createSellerHarness()
    const unapproved = createSellerHarness({ sellerVerification: "NOT_STARTED" })
    await expectFailure(
      unapproved.invoices.issue({ ...sellerActor, orderId: ORDER_ID }),
      "VERIFICATION_REQUIRED",
      403,
    )

    await h.sellerOrders.accept({ ...sellerActor, orderId: ORDER_ID })
    const issued = await h.invoices.issue({ ...sellerActor, orderId: ORDER_ID })
    expect(issued).toMatchObject({
      orderId: ORDER_ID,
      storeId: STORE_ID,
      sellerAccountId: SELLER_ACCOUNT_ID,
      reference: "INV-01900000000070008000000000000701",
      currency: "NGN",
      itemSubtotal: "50000.0000",
      deliveryFee: "700.0000",
      buyerPayment: "50700.0000",
      issuedAt: expect.any(String),
    })
    expect(h.orders.get(ORDER_ID)?.invoice_reference).toBe(issued.reference)
    expect(h.invoicesMap.size).toBe(1)
    const audit = h.auditLog.at(-1)
    expect(audit?.[4]).toBe("market.invoice_issued")
    expect(audit?.[5]).toBe("market_invoice")
    expect(audit?.[6]).toBe(issued.id)
    expect(audit?.[15]).toBe("market.invoice.issue")
    expect(JSON.parse(String(audit?.[8]))).toMatchObject({
      orderId: ORDER_ID,
      storeId: STORE_ID,
      reference: issued.reference,
      currency: "NGN",
      itemSubtotal: "50000.0000",
      deliveryFee: "700.0000",
      buyerPayment: "50700.0000",
    })
    expect(JSON.stringify(audit)).not.toContain(deliveryAddress.addressLine1)
    expect(JSON.stringify(audit)).not.toContain(deliveryAddress.phone)
    expect(h.outboxLog.at(-1)).toEqual({
      eventType: "market.invoice_issued",
      aggregateType: "market_invoice",
      aggregateId: issued.id,
      payload: expect.objectContaining({
        invoiceId: issued.id,
        orderId: ORDER_ID,
        storeId: STORE_ID,
        sellerAccountId: SELLER_ACCOUNT_ID,
        buyerAccountId: BUYER_ACCOUNT_ID,
        reference: issued.reference,
        currency: "NGN",
        itemSubtotal: "50000.0000",
        deliveryFee: "700.0000",
        buyerPayment: "50700.0000",
      }),
    })
    expect(JSON.stringify(h.outboxLog.at(-1))).not.toContain(deliveryAddress.addressLine1)

    const counts = [h.auditLog.length, h.outboxLog.length, h.invoicesMap.size]
    const replay = await h.invoices.issue({ ...sellerActor, orderId: ORDER_ID })
    expect(replay).toEqual(issued)
    expect([h.auditLog.length, h.outboxLog.length, h.invoicesMap.size]).toEqual(counts)
    expect(await h.invoices.getInvoice({ ...sellerActor, orderId: ORDER_ID })).toEqual(issued)
    const detail = await h.sellerOrders.getOrder({ ...sellerActor, orderId: ORDER_ID })
    expect(detail.invoiceReference).toBe(issued.reference)
    expect(detail.invoice).toEqual(issued)

    await expectFailure(
      h.invoices.issue({ ...sellerActor, orderId: ORDER_ID, ifMatch: '"stale"' }),
      "CONFLICT",
      409,
    )
    await expectFailure(
      h.invoices.getInvoice({ ...otherSellerActor, orderId: ORDER_ID }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(h.invoices.issue({ ...buyerActor, orderId: ORDER_ID }), "NOT_FOUND", 404)
    await expectFailure(
      h.invoices.issue({ ...sellerActor, orderId: "not-a-uuid" }),
      "NOT_FOUND",
      404,
    )

    const pending = createSellerHarness()
    pending.setOrderStatus(ORDER_ID, "PENDING_PAYMENT")
    await expectFailure(
      pending.invoices.issue({ ...sellerActor, orderId: ORDER_ID }),
      "INVALID_STATE_TRANSITION",
      409,
    )
    pending.setOrderStatus(ORDER_ID, "CANCELLED")
    await expectFailure(
      pending.invoices.issue({ ...sellerActor, orderId: ORDER_ID }),
      "INVALID_STATE_TRANSITION",
      409,
    )
    await expectFailure(
      pending.invoices.getInvoice({ ...sellerActor, orderId: ORDER_ID }),
      "NOT_FOUND",
      404,
    )

    const inactive = createSellerHarness()
    await inactive.sellerOrders.accept({ ...sellerActor, orderId: ORDER_ID })
    inactive.setSellerActivity("INACTIVE")
    const continuation = await inactive.invoices.issue({ ...sellerActor, orderId: ORDER_ID })
    expect(continuation.reference).toBe(issued.reference)
    expect(await inactive.invoices.getInvoice({ ...sellerActor, orderId: ORDER_ID })).toEqual(
      continuation,
    )
    expect(await countAudits(inactive, "market.invoice_issued")).toBe(1)
  })

  it("prevents oversell across sequential competing orders and restores stock on release", async () => {
    const h = createSellerHarness({ seedDefaultOrder: false, availableQuantity: 1 })
    const orderOne = h.seedOrder({
      id: "01900000-0000-7000-8000-000000000711",
      status: "PAID",
      items: [{ productId: PRODUCT_ID, quantity: 1 }],
    })
    const orderTwo = h.seedOrder({
      id: "01900000-0000-7000-8000-000000000712",
      status: "PAID",
      items: [{ productId: PRODUCT_ID, quantity: 1 }],
    })
    const accepted = await h.sellerOrders.accept({ ...sellerActor, orderId: orderOne })
    expect(accepted.status).toBe("ACCEPTED")
    expect(h.inventory.get(PRODUCT_ID)).toMatchObject({
      available_quantity: 0,
      reserved_quantity: 1,
    })
    await expectFailure(
      h.sellerOrders.accept({ ...sellerActor, orderId: orderTwo }),
      "CONFLICT",
      409,
    )
    expect(h.orders.get(orderTwo)?.status).toBe("PAID")
    expect(h.fulfilments.size).toBe(1)
    expect(h.movements).toHaveLength(1)
    expect(h.inventory.get(PRODUCT_ID)).toMatchObject({
      available_quantity: 0,
      reserved_quantity: 1,
    })

    await h.sellerOrders.markReady({ ...sellerActor, orderId: orderOne })
    expect(h.inventory.get(PRODUCT_ID)).toMatchObject({
      available_quantity: 0,
      reserved_quantity: 0,
    })
    await h.sellerOrders.cancel({
      ...sellerActor,
      orderId: orderOne,
      reason: "Release stock",
    })
    expect(h.inventory.get(PRODUCT_ID)).toMatchObject({
      available_quantity: 1,
      reserved_quantity: 0,
    })
    const secondAttempt = await h.sellerOrders.accept({ ...sellerActor, orderId: orderTwo })
    expect(secondAttempt.status).toBe("ACCEPTED")
    expect(h.inventory.get(PRODUCT_ID)).toMatchObject({
      available_quantity: 0,
      reserved_quantity: 1,
    })
    expect(OTHER_SELLER_ACCOUNT_ID).not.toBe(SELLER_ACCOUNT_ID)
  })
})
