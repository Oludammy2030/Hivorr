import { describe, expect, it } from "vitest"
import type { TransactionContext } from "../server/src/db/transaction"
import {
  assignErrandProvider,
  recordErrandDeliveryCompleted,
  recordErrandDeliveryProgress,
} from "../server/src/modules/errands"
import {
  ACCOUNT_ID,
  PROVIDER_ACCOUNT_ID,
  actor,
  createErrandsHarness,
  dropoffAddress,
  errandDraftInput,
  otherActor,
  pickupAddress,
  providerActor,
} from "./helpers/errands-harness"

function expectFailure(promise: Promise<unknown>, code: string, statusCode: number) {
  return expect(promise).rejects.toMatchObject({ code, statusCode })
}

async function asActor<T>(
  h: ReturnType<typeof createErrandsHarness>,
  identity: { readonly accountId: string; readonly userId: string },
  work: (transaction: TransactionContext) => Promise<T>,
): Promise<T> {
  return h.database.withTransaction(
    { identity: { accountId: identity.accountId, userId: identity.userId } },
    work,
  )
}

describe("errand lifecycle service — delivery linkage and audit/outbox", () => {
  it("links assignment, delivery progress and delivery completion transitions with idempotent audit/outbox", async () => {
    const h = createErrandsHarness()
    const draft = await h.service.create({ ...actor, ...errandDraftInput })
    await h.service.submit({ ...actor, errandId: draft.id })

    const assigned = await asActor(h, providerActor, (transaction) =>
      assignErrandProvider(transaction, {
        errandId: draft.id,
        providerAccountId: PROVIDER_ACCOUNT_ID,
        actor: providerActor,
        capability: "logistics.assignment.accept",
        requesterAccountId: ACCOUNT_ID,
      }),
    )
    expect(assigned).toMatchObject({
      id: draft.id,
      status: "ASSIGNED",
      assignedProviderAccountId: PROVIDER_ACCOUNT_ID,
    })
    expect(h.requests.get(draft.id)?.status).toBe("ASSIGNED")
    expect([...h.events.values()].map((event) => event.status)).toEqual([
      "DRAFT",
      "SUBMITTED",
      "ASSIGNED",
    ])
    const assignAudit = h.audits.at(-1)
    expect(assignAudit?.[4]).toBe("errands.request_assigned")
    expect(assignAudit?.[5]).toBe("errand_request")
    expect(assignAudit?.[6]).toBe(draft.id)
    expect(assignAudit?.[15]).toBe("logistics.assignment.accept")
    expect(JSON.parse(String(assignAudit?.[8]))).toMatchObject({
      status: "ASSIGNED",
      previousStatus: "SUBMITTED",
    })
    expect(h.outbox.at(-1)).toEqual({
      eventType: "errand.assigned",
      aggregateType: "errand_request",
      aggregateId: draft.id,
      payload: {
        errandId: draft.id,
        requesterAccountId: ACCOUNT_ID,
        assignedProviderAccountId: PROVIDER_ACCOUNT_ID,
        status: "ASSIGNED",
      },
    })
    expect(JSON.stringify(assignAudit)).not.toContain(pickupAddress.addressLine1)
    expect(JSON.stringify(h.outbox.at(-1))).not.toContain(pickupAddress.phone)

    const progress = await asActor(h, providerActor, (transaction) =>
      recordErrandDeliveryProgress(transaction, {
        errandId: draft.id,
        actor: providerActor,
        capability: "logistics.delivery.progress",
        deliveryId: "01900000-0000-7000-8000-00000000d990",
      }),
    )
    expect(progress).toMatchObject({ changed: true, status: "IN_PROGRESS" })
    expect(h.requests.get(draft.id)?.status).toBe("IN_PROGRESS")
    expect([...h.events.values()].map((event) => event.status)).toEqual([
      "DRAFT",
      "SUBMITTED",
      "ASSIGNED",
      "IN_PROGRESS",
    ])
    const progressAudit = h.audits.at(-1)
    expect(progressAudit?.[4]).toBe("errands.request_progressed")
    expect(progressAudit?.[15]).toBe("logistics.delivery.progress")
    expect(JSON.parse(String(progressAudit?.[8]))).toMatchObject({
      status: "IN_PROGRESS",
      previousStatus: "ASSIGNED",
      deliveryId: "01900000-0000-7000-8000-00000000d990",
    })
    expect(h.outbox.at(-1)).toEqual({
      eventType: "errand.progressed",
      aggregateType: "errand_request",
      aggregateId: draft.id,
      payload: {
        errandId: draft.id,
        requesterAccountId: ACCOUNT_ID,
        assignedProviderAccountId: PROVIDER_ACCOUNT_ID,
        status: "IN_PROGRESS",
        previousStatus: "ASSIGNED",
        deliveryId: "01900000-0000-7000-8000-00000000d990",
      },
    })

    const countsAfterProgress = [h.events.size, h.audits.length, h.outbox.length]
    const progressReplay = await asActor(h, providerActor, (transaction) =>
      recordErrandDeliveryProgress(transaction, {
        errandId: draft.id,
        actor: providerActor,
        capability: "logistics.delivery.progress",
      }),
    )
    expect(progressReplay).toMatchObject({ changed: false, status: "IN_PROGRESS" })
    expect([h.events.size, h.audits.length, h.outbox.length]).toEqual(countsAfterProgress)

    await expectFailure(
      asActor(h, actor, (transaction) =>
        recordErrandDeliveryProgress(transaction, {
          errandId: draft.id,
          actor,
          capability: "logistics.delivery.progress",
        }),
      ),
      "FORBIDDEN",
      403,
    )

    const completed = await asActor(h, providerActor, (transaction) =>
      recordErrandDeliveryCompleted(transaction, {
        errandId: draft.id,
        actor: providerActor,
        capability: "logistics.delivery.complete",
        deliveryId: "01900000-0000-7000-8000-00000000d990",
      }),
    )
    expect(completed).toMatchObject({ changed: true, status: "DELIVERED" })
    const deliveredRequest = h.requests.get(draft.id)!
    expect(deliveredRequest.status).toBe("DELIVERED")
    expect(deliveredRequest.delivered_at).not.toBeNull()
    expect([...h.events.values()].map((event) => event.status)).toEqual([
      "DRAFT",
      "SUBMITTED",
      "ASSIGNED",
      "IN_PROGRESS",
      "DELIVERED",
    ])
    const deliveredAt = deliveredRequest.delivered_at!.toISOString()
    const expectedAutoReleaseAt = new Date(
      Date.parse(deliveredAt) + 48 * 60 * 60 * 1_000,
    ).toISOString()
    const completedAudit = h.audits.at(-1)
    expect(completedAudit?.[4]).toBe("errands.request_delivered")
    expect(completedAudit?.[15]).toBe("logistics.delivery.complete")
    expect(JSON.parse(String(completedAudit?.[8]))).toMatchObject({
      status: "DELIVERED",
      previousStatus: "IN_PROGRESS",
      deliveredAt,
      autoReleaseAt: expectedAutoReleaseAt,
      releaseRule: "D-04-06_48_HOUR",
      moneyMoved: false,
      deliveryId: "01900000-0000-7000-8000-00000000d990",
    })
    expect(h.outbox.at(-1)).toEqual({
      eventType: "errand.delivered",
      aggregateType: "errand_request",
      aggregateId: draft.id,
      payload: {
        errandId: draft.id,
        requesterAccountId: ACCOUNT_ID,
        assignedProviderAccountId: PROVIDER_ACCOUNT_ID,
        status: "DELIVERED",
        previousStatus: "IN_PROGRESS",
        deliveredAt,
        autoReleaseAt: expectedAutoReleaseAt,
        deliveryId: "01900000-0000-7000-8000-00000000d990",
      },
    })

    const countsAfterCompletion = [h.events.size, h.audits.length, h.outbox.length]
    const completionReplay = await asActor(h, providerActor, (transaction) =>
      recordErrandDeliveryCompleted(transaction, {
        errandId: draft.id,
        actor: providerActor,
        capability: "logistics.delivery.complete",
      }),
    )
    expect(completionReplay).toMatchObject({ changed: false, status: "DELIVERED" })
    expect([h.events.size, h.audits.length, h.outbox.length]).toEqual(countsAfterCompletion)

    const second = await h.service.create({ ...actor, ...errandDraftInput })
    await h.service.submit({ ...actor, errandId: second.id })
    await asActor(h, providerActor, (transaction) =>
      assignErrandProvider(transaction, {
        errandId: second.id,
        providerAccountId: PROVIDER_ACCOUNT_ID,
        actor: providerActor,
        capability: "logistics.assignment.accept",
        requesterAccountId: ACCOUNT_ID,
      }),
    )
    await expectFailure(
      asActor(h, providerActor, (transaction) =>
        recordErrandDeliveryCompleted(transaction, {
          errandId: second.id,
          actor: providerActor,
          capability: "logistics.delivery.complete",
        }),
      ),
      "INVALID_STATE_TRANSITION",
      409,
    )
    expect(h.requests.get(second.id)?.status).toBe("ASSIGNED")
  })
})

describe("errand lifecycle service — participant projection and release eligibility", () => {
  it("returns a minimal participant lifecycle/status history with D-04-06 release eligibility", async () => {
    const h = createErrandsHarness()
    const draft = await h.service.create({ ...actor, ...errandDraftInput })
    await h.service.submit({ ...actor, errandId: draft.id })
    await asActor(h, providerActor, (transaction) =>
      assignErrandProvider(transaction, {
        errandId: draft.id,
        providerAccountId: PROVIDER_ACCOUNT_ID,
        actor: providerActor,
        capability: "logistics.assignment.accept",
        requesterAccountId: ACCOUNT_ID,
      }),
    )

    const assignedView = await h.lifecycle.getLifecycle({ ...actor, errandId: draft.id })
    expect(assignedView).toMatchObject({
      errandId: draft.id,
      status: "ASSIGNED",
      title: errandDraftInput.title,
      pickupArea: "Lagos, Lagos",
      dropoffArea: "Lagos, Lagos",
      weightKg: "1.500",
      distanceKm: "5.000",
      quotedFeeAmount: "700.0000",
      quotedRiderPayout: "560.0000",
      currency: "NGN",
      deliveredAt: null,
      confirmedAt: null,
      completedAt: null,
      releaseEligibility: {
        eligible: false,
        reasonCode: "AWAITING_COMPLETION",
        autoReleaseAt: null,
      },
    })
    expect(assignedView.events.map((event) => event.status)).toEqual([
      "DRAFT",
      "SUBMITTED",
      "ASSIGNED",
    ])
    await expect(
      h.lifecycle.getLifecycle({ ...providerActor, errandId: draft.id }),
    ).resolves.toEqual(assignedView)
    await expectFailure(
      h.lifecycle.getLifecycle({ ...otherActor, errandId: draft.id }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      h.lifecycle.getLifecycle({ ...actor, errandId: "01900000-0000-7000-8000-000000000000" }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      h.lifecycle.getLifecycle({ ...actor, errandId: "not-a-uuid" }),
      "NOT_FOUND",
      404,
    )

    await asActor(h, providerActor, (transaction) =>
      recordErrandDeliveryProgress(transaction, {
        errandId: draft.id,
        actor: providerActor,
        capability: "logistics.delivery.progress",
      }),
    )
    await asActor(h, providerActor, (transaction) =>
      recordErrandDeliveryCompleted(transaction, {
        errandId: draft.id,
        actor: providerActor,
        capability: "logistics.delivery.complete",
      }),
    )
    const deliveredView = await h.lifecycle.getLifecycle({ ...actor, errandId: draft.id })
    expect(deliveredView.status).toBe("DELIVERED")
    expect(deliveredView.deliveredAt).not.toBeNull()
    const expectedAutoReleaseAt = new Date(
      Date.parse(deliveredView.deliveredAt!) + 48 * 60 * 60 * 1_000,
    ).toISOString()
    expect(deliveredView.releaseEligibility).toEqual({
      eligible: false,
      reasonCode: "AWAITING_WINDOW",
      autoReleaseAt: expectedAutoReleaseAt,
    })
    expect(deliveredView.events.map((event) => event.status)).toEqual([
      "DRAFT",
      "SUBMITTED",
      "ASSIGNED",
      "IN_PROGRESS",
      "DELIVERED",
    ])
    const serialized = JSON.stringify(deliveredView)
    for (const secret of [
      pickupAddress.addressLine1,
      pickupAddress.phone,
      pickupAddress.recipientName,
      dropoffAddress.addressLine1,
      dropoffAddress.phone,
      errandDraftInput.description,
      ACCOUNT_ID,
      PROVIDER_ACCOUNT_ID,
    ]) {
      expect(serialized).not.toContain(secret)
    }
    expect(Object.keys(deliveredView).sort()).toEqual(
      [
        "errandId",
        "status",
        "title",
        "pickupArea",
        "dropoffArea",
        "weightKg",
        "distanceKm",
        "quotedFeeAmount",
        "quotedRiderPayout",
        "currency",
        "refundRoute",
        "submittedAt",
        "deliveredAt",
        "confirmedAt",
        "completedAt",
        "cancelledAt",
        "createdAt",
        "updatedAt",
        "releaseEligibility",
        "events",
      ].sort(),
    )

    const confirmed = await h.service.confirmCompletion({ ...actor, errandId: draft.id })
    expect(confirmed.status).toBe("COMPLETED")
    const completedView = await h.lifecycle.getLifecycle({
      ...providerActor,
      errandId: draft.id,
    })
    expect(completedView.status).toBe("COMPLETED")
    expect(completedView.confirmedAt).not.toBeNull()
    expect(completedView.releaseEligibility).toEqual({
      eligible: true,
      reasonCode: "CONFIRMED",
      autoReleaseAt: null,
    })
    expect(completedView.events.map((event) => event.status)).toEqual([
      "DRAFT",
      "SUBMITTED",
      "ASSIGNED",
      "IN_PROGRESS",
      "DELIVERED",
      "COMPLETED",
    ])

    const disputed = await h.service.create({ ...actor, ...errandDraftInput })
    await h.service.submit({ ...actor, errandId: disputed.id })
    h.setRequestStatus(disputed.id, "ASSIGNED", PROVIDER_ACCOUNT_ID)
    h.setRequestStatus(disputed.id, "IN_PROGRESS", PROVIDER_ACCOUNT_ID)
    h.setRequestStatus(disputed.id, "DELIVERED", PROVIDER_ACCOUNT_ID)
    h.setRequestStatus(disputed.id, "DISPUTED", PROVIDER_ACCOUNT_ID)
    expect(
      (await h.lifecycle.getLifecycle({ ...actor, errandId: disputed.id })).releaseEligibility,
    ).toEqual({ eligible: false, reasonCode: "DISPUTE_OPEN", autoReleaseAt: null })

    const cancelled = await h.service.create({ ...actor, ...errandDraftInput })
    await h.service.submit({ ...actor, errandId: cancelled.id })
    await h.service.cancel({ ...actor, errandId: cancelled.id, reason: "Before assignment" })
    expect(
      (await h.lifecycle.getLifecycle({ ...actor, errandId: cancelled.id })).releaseEligibility,
    ).toEqual({ eligible: false, reasonCode: "CANCELLED", autoReleaseAt: null })
  })
})
