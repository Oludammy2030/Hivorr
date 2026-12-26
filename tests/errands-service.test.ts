import { describe, expect, it, vi } from "vitest"

import {
  ACCOUNT_ID,
  PROVIDER_ACCOUNT_ID,
  actor,
  createErrandsHarness,
  dropoffAddress,
  errandDraftInput,
  feeConfigurationRow,
  geoFromProvider,
  pickupAddress,
  providerActor,
  staticGeo,
} from "./helpers/errands-harness"

function expectFailure(promise: Promise<unknown>, code: string, statusCode: number) {
  return expect(promise).rejects.toMatchObject({ code, statusCode })
}

describe("errands requester service", () => {
  it("creates an owner-scoped draft with derived areas, initial event, audit and outbox", async () => {
    const h = createErrandsHarness()
    const draft = await h.service.create({ ...actor, ...errandDraftInput })
    // Wait: use actor account explicitly through the same helper shape.
    expect(draft).toMatchObject({
      requesterAccountId: ACCOUNT_ID,
      title: "Pick up sealed documents",
      description: "Collect the sealed envelope from reception and deliver it.",
      pickupAddress,
      dropoffAddress,
      weightKg: "1.500",
      status: "DRAFT",
      quotedFeeAmount: null,
      quotedRiderPayout: null,
      distanceKm: null,
      currency: "NGN",
      assignedProviderAccountId: null,
      submittedAt: null,
      completedAt: null,
      refundRoute: null,
      cancelledAt: null,
    })
    expect(h.requests.get(draft.id)).toMatchObject({
      status: "DRAFT",
      pickup_area: "Lagos, Lagos",
      dropoff_area: "Lagos, Lagos",
    })
    expect([...h.events.values()].map((event) => event.status)).toEqual(["DRAFT"])
    expect(h.audits).toHaveLength(1)
    expect(h.audits[0]?.[4]).toBe("errands.request_created")
    expect(h.audits[0]?.[15]).toBe("errands.request.create")
    expect(JSON.stringify(h.audits[0])).not.toContain(pickupAddress.addressLine1)
    expect(JSON.stringify(h.audits[0])).not.toContain(pickupAddress.phone)
    expect(h.outbox).toEqual([
      {
        eventType: "errand.draft_created",
        aggregateType: "errand_request",
        aggregateId: draft.id,
        payload: { errandId: draft.id, requesterAccountId: ACCOUNT_ID, status: "DRAFT" },
      },
    ])
    expect(JSON.stringify(h.outbox)).not.toContain(pickupAddress.addressLine1)
    expect(JSON.stringify(h.outbox)).not.toContain(dropoffAddress.phone)

    await expect(h.service.getDetail({ ...actor, errandId: draft.id })).resolves.toEqual(draft)
  })

  it("edits only the owner's draft with optimistic concurrency and safe audit/outbox", async () => {
    const h = createErrandsHarness()
    const draft = await h.service.create({ ...actor, ...errandDraftInput })
    const updated = await h.service.updateDraft({
      ...actor,
      errandId: draft.id,
      title: "Deliver sealed envelope",
      description: "Updated description",
      pickupAddress: { ...pickupAddress, city: "Abuja", state: "FCT" },
      dropoffAddress: { ...dropoffAddress, phone: "+2348000000099" },
      weightKg: "2.250",
      ifMatch: `"${draft.updatedAt}"`,
    })
    expect(updated).toMatchObject({
      title: "Deliver sealed envelope",
      description: "Updated description",
      weightKg: "2.250",
      pickupAddress: { ...pickupAddress, city: "Abuja", state: "FCT" },
      dropoffAddress: { ...dropoffAddress, phone: "+2348000000099" },
    })
    expect(updated.updatedAt).not.toBe(draft.updatedAt)
    expect(h.requests.get(draft.id)).toMatchObject({
      pickup_area: "Abuja, FCT",
      dropoff_area: "Lagos, Lagos",
    })
    expect(h.audits.at(-1)?.[4]).toBe("errands.request_updated")
    expect(JSON.stringify(h.audits.at(-1)?.[8])).toContain("changedFields")
    expect(JSON.stringify(h.audits.at(-1))).not.toContain("Updated description")
    expect(JSON.stringify(h.audits.at(-1))).not.toContain("Adeola Odeku")
    expect(h.outbox.at(-1)?.eventType).toBe("errand.draft_updated")
    expect(JSON.stringify(h.outbox.at(-1))).not.toContain("Adeola Odeku")

    await expectFailure(
      h.service.updateDraft({
        ...actor,
        errandId: draft.id,
        title: "Another title",
        ifMatch: '"stale"',
      }),
      "CONFLICT",
      409,
    )
    await expectFailure(
      h.service.updateDraft({ ...providerActor, errandId: draft.id, title: "Hijack errand" }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      h.service.updateDraft({ ...actor, errandId: draft.id }),
      "VALIDATION_FAILED",
      400,
    )
    await h.service.submit({ ...actor, errandId: draft.id, ifMatch: `"${updated.updatedAt}"` })
    await expectFailure(
      h.service.updateDraft({ ...actor, errandId: draft.id, title: "Too late to edit" }),
      "INVALID_STATE_TRANSITION",
      409,
    )
  })

  it("reviews and submits using the platform GeoProvider and existing ep04-v1 fee engine", async () => {
    const geoInfo = staticGeo(5_000)
    const h = createErrandsHarness({ geo: geoInfo.service })
    const draft = await h.service.create({ ...actor, ...errandDraftInput })

    const review = await h.service.review({ ...actor, errandId: draft.id })
    expect(review).toEqual({
      errandId: draft.id,
      status: "DRAFT",
      title: "Pick up sealed documents",
      pickupArea: "Lagos, Lagos",
      dropoffArea: "Lagos, Lagos",
      weightKg: "1.500",
      distanceKm: "5.000",
      quotedFeeAmount: "700.0000",
      quotedRiderPayout: "560.0000",
      currency: "NGN",
    })
    expect(geoInfo.geocoded).toHaveLength(2)
    for (const query of geoInfo.geocoded) {
      expect(query).not.toContain(pickupAddress.recipientName)
      expect(query).not.toContain(pickupAddress.phone)
      expect(query).not.toContain(dropoffAddress.recipientName)
      expect(query).not.toContain(dropoffAddress.phone)
    }
    expect(h.requests.get(draft.id)?.status).toBe("DRAFT")
    expect(h.events.size).toBe(1)

    const submitted = await h.service.submit({ ...actor, errandId: draft.id })
    expect(submitted).toMatchObject({
      status: "SUBMITTED",
      distanceKm: "5.000",
      quotedFeeAmount: "700.0000",
      quotedRiderPayout: "560.0000",
      currency: "NGN",
      assignedProviderAccountId: null,
    })
    expect(submitted.submittedAt).not.toBeNull()
    expect([...h.events.values()].map((event) => event.status)).toEqual(["DRAFT", "SUBMITTED"])
    expect(h.audits.filter((entry) => entry[4] === "errands.request_submitted")).toHaveLength(1)
    expect(h.audits.at(-1)?.[15]).toBe("errands.request.create")
    expect(JSON.parse(String(h.audits.at(-1)?.[8]))).toMatchObject({
      status: "SUBMITTED",
      distanceKm: "5.000",
      quotedFeeAmount: "700.0000",
      quotedRiderPayout: "560.0000",
      currency: "NGN",
    })
    expect(h.outbox.at(-1)).toEqual({
      eventType: "errand.submitted",
      aggregateType: "errand_request",
      aggregateId: draft.id,
      payload: {
        errandId: draft.id,
        requesterAccountId: ACCOUNT_ID,
        itemSummary: "Pick up sealed documents",
        pickupArea: "Lagos, Lagos",
        dropoffArea: "Lagos, Lagos",
        weightKg: "1.500",
        distanceKm: "5.000",
        quotedDeliveryFee: "700.0000",
        quotedRiderPayout: "560.0000",
        currency: "NGN",
      },
    })
    expect(JSON.stringify(h.outbox.at(-1))).not.toContain(pickupAddress.addressLine1)
    expect(JSON.stringify(h.outbox.at(-1))).not.toContain(pickupAddress.phone)
    expect(JSON.stringify(h.outbox.at(-1))).not.toContain("Collect the sealed")

    const eventsBefore = h.events.size
    const auditsBefore = h.audits.length
    const outboxBefore = h.outbox.length
    await expect(h.service.submit({ ...actor, errandId: draft.id })).resolves.toEqual(submitted)
    expect(h.events.size).toBe(eventsBefore)
    expect(h.audits.length).toBe(auditsBefore)
    expect(h.outbox.length).toBe(outboxBefore)
  })

  it("fails closed on missing/ambiguous fee configuration and geo failures without mutating", async () => {
    for (const feeConfigurations of [
      [],
      [
        feeConfigurationRow(),
        feeConfigurationRow({
          id: "01900000-0000-7000-8000-000000000702",
          effective_from: "2026-06-01T00:00:00.000Z",
        }),
      ],
    ]) {
      const h = createErrandsHarness({ feeConfigurations })
      const draft = await h.service.create({ ...actor, ...errandDraftInput })
      const auditsBefore = h.audits.length
      const outboxBefore = h.outbox.length
      await expectFailure(
        h.service.review({ ...actor, errandId: draft.id }),
        "CONFIGURATION_MISSING",
        409,
      )
      await expectFailure(
        h.service.submit({ ...actor, errandId: draft.id }),
        "CONFIGURATION_MISSING",
        409,
      )
      expect(h.requests.get(draft.id)?.status).toBe("DRAFT")
      expect(h.requests.get(draft.id)?.quoted_fee_amount).toBeNull()
      expect(h.events.size).toBe(1)
      expect(h.audits).toHaveLength(auditsBefore)
      expect(h.outbox).toHaveLength(outboxBefore)
    }

    const noGeo = staticGeo().provider
    const failingGeo = geoFromProvider({
      ...noGeo,
      geocode: vi.fn(async () => {
        throw new Error("upstream provider down")
      }),
    })
    const h = createErrandsHarness({ geo: failingGeo })
    const draft = await h.service.create({ ...actor, ...errandDraftInput })
    await expectFailure(
      h.service.submit({ ...actor, errandId: draft.id }),
      "GEO_PROVIDER_UNAVAILABLE",
      503,
    )
    expect(h.requests.get(draft.id)?.status).toBe("DRAFT")

    const noResultGeo = geoFromProvider({
      ...noGeo,
      geocode: vi.fn(async () => ({ results: [] })),
    })
    const h2 = createErrandsHarness({ geo: noResultGeo })
    const draft2 = await h2.service.create({ ...actor, ...errandDraftInput })
    await expectFailure(
      h2.service.review({ ...actor, errandId: draft2.id }),
      "VALIDATION_FAILED",
      400,
    )

    const failingDistanceGeo = geoFromProvider({
      ...noGeo,
      distance: vi.fn(async () => {
        throw new Error("distance failed")
      }),
    })
    const h3 = createErrandsHarness({ geo: failingDistanceGeo })
    const draft3 = await h3.service.create({ ...actor, ...errandDraftInput })
    await expectFailure(
      h3.service.submit({ ...actor, errandId: draft3.id }),
      "GEO_PROVIDER_UNAVAILABLE",
      503,
    )
  })

  it("requires an active errands.request for new work while keeping open obligations actionable", async () => {
    const activities = [{ activity_id: "errands.request", state: "ACTIVE" }]
    const h = createErrandsHarness({ activities })
    const draft = await h.service.create({ ...actor, ...errandDraftInput })
    const submittedDraft = await h.service.create({ ...actor, ...errandDraftInput })
    const submitted = await h.service.submit({ ...actor, errandId: submittedDraft.id })
    const deliveredDraft = await h.service.create({ ...actor, ...errandDraftInput })
    await h.service.submit({ ...actor, errandId: deliveredDraft.id })
    h.setRequestStatus(deliveredDraft.id, "DELIVERED", PROVIDER_ACCOUNT_ID)

    activities[0]!.state = "INACTIVE"
    await expectFailure(
      h.service.create({ ...actor, ...errandDraftInput }),
      "ACTIVITY_INACTIVE",
      403,
    )
    await expectFailure(
      h.service.updateDraft({ ...actor, errandId: draft.id, title: "Blocked" }),
      "ACTIVITY_INACTIVE",
      403,
    )
    await expectFailure(
      h.service.submit({ ...actor, errandId: draft.id }),
      "ACTIVITY_INACTIVE",
      403,
    )
    await expectFailure(
      h.service.cancel({ ...actor, errandId: draft.id, reason: "No longer needed" }),
      "ACTIVITY_INACTIVE",
      403,
    )

    expect(h.requests.get(draft.id)?.status).toBe("DRAFT")
    const detail = await h.service.getDetail({ ...actor, errandId: submitted.id })
    expect(detail.id).toBe(submitted.id)
    const page = await h.service.listMine({ ...actor })
    expect(page.data.map((item) => item.id)).toContain(draft.id)

    const cancelled = await h.service.cancel({
      ...actor,
      errandId: submitted.id,
      reason: "Wind down open obligation",
    })
    expect(cancelled).toMatchObject({ status: "CANCELLED", refundRoute: "FULL_REFUND" })
    const confirmed = await h.service.confirmCompletion({ ...actor, errandId: deliveredDraft.id })
    expect(confirmed.status).toBe("COMPLETED")
    expect(h.requests.get(draft.id)?.status).toBe("DRAFT")
  })

  it("cancels before assignment with the D-04-06 full-refund route and denies after assignment", async () => {
    const h = createErrandsHarness()
    const draft = await h.service.create({ ...actor, ...errandDraftInput })
    const draftCancelled = await h.service.cancel({
      ...actor,
      errandId: draft.id,
      reason: "Draft no longer needed",
    })
    expect(draftCancelled).toMatchObject({
      status: "CANCELLED",
      refundRoute: "NOT_REQUIRED",
    })
    expect(draftCancelled.cancelledAt).not.toBeNull()
    expect(h.details.get(draft.id)?.cancellation_reason).toBe("Draft no longer needed")

    const submitted = await h.service.create({ ...actor, ...errandDraftInput })
    const submittedReq = await h.service.submit({ ...actor, errandId: submitted.id })
    const cancelled = await h.service.cancel({
      ...actor,
      errandId: submitted.id,
      reason: "Changed my mind",
      ifMatch: `"${submittedReq.updatedAt}"`,
    })
    expect(cancelled).toMatchObject({ status: "CANCELLED", refundRoute: "FULL_REFUND" })
    expect(cancelled.cancelledAt).not.toBeNull()
    expect(h.details.get(submitted.id)?.cancellation_reason).toBe("Changed my mind")
    expect(
      [...h.events.values()].filter((e) => e.errand_id === submitted.id).map((e) => e.status),
    ).toEqual(["DRAFT", "SUBMITTED", "CANCELLED"])
    const cancelAudit = h.audits.filter((entry) => entry[4] === "errands.request_cancelled").at(-1)
    expect(cancelAudit?.[13]).toBe("Changed my mind")
    expect(cancelAudit?.[15]).toBe("errands.request.cancel")
    expect(JSON.parse(String(cancelAudit?.[8]))).toMatchObject({
      status: "CANCELLED",
      previousStatus: "SUBMITTED",
      refundRoute: "FULL_REFUND",
      beforeProviderAssignment: true,
    })
    const cancelOutbox = h.outbox.filter((entry) => entry.eventType === "errand.cancelled").at(-1)
    expect(cancelOutbox?.payload).toMatchObject({
      errandId: submitted.id,
      previousStatus: "SUBMITTED",
      refundRoute: "FULL_REFUND",
    })
    expect(JSON.stringify(cancelOutbox)).not.toContain("Changed my mind")
    expect(JSON.stringify(cancelOutbox)).not.toContain(pickupAddress.addressLine1)

    const eventCount = h.events.size
    const auditCount = h.audits.length
    const outboxCount = h.outbox.length
    await expect(
      h.service.cancel({ ...actor, errandId: submitted.id, reason: "Replay" }),
    ).resolves.toEqual(cancelled)
    expect(h.events.size).toBe(eventCount)
    expect(h.audits.length).toBe(auditCount)
    expect(h.outbox.length).toBe(outboxCount)

    for (const status of ["ASSIGNED", "IN_PROGRESS", "DELIVERED", "COMPLETED"] as const) {
      const req = await h.service.create({ ...actor, ...errandDraftInput })
      await h.service.submit({ ...actor, errandId: req.id })
      h.setRequestStatus(req.id, status, PROVIDER_ACCOUNT_ID)
      await expectFailure(
        h.service.cancel({ ...actor, errandId: req.id, reason: "Too late" }),
        "CANCELLATION_NOT_PERMITTED",
        409,
      )
      expect(h.requests.get(req.id)?.status).toBe(status)
    }
  })

  it("confirms completion only for delivered errands, idempotently, with no money movement", async () => {
    const h = createErrandsHarness()
    const req = await h.service.create({ ...actor, ...errandDraftInput })
    await h.service.submit({ ...actor, errandId: req.id })
    await expectFailure(
      h.service.confirmCompletion({ ...actor, errandId: req.id }),
      "INVALID_STATE_TRANSITION",
      409,
    )
    h.setRequestStatus(req.id, "DELIVERED", PROVIDER_ACCOUNT_ID)
    const completed = await h.service.confirmCompletion({ ...actor, errandId: req.id })
    expect(completed.status).toBe("COMPLETED")
    expect(completed.completedAt).not.toBeNull()
    expect([...h.events.values()].map((event) => event.status)).toEqual([
      "DRAFT",
      "SUBMITTED",
      "COMPLETED",
    ])
    const audit = h.audits.find((entry) => entry[4] === "errands.request_completed")
    expect(JSON.parse(String(audit?.[8]))).toMatchObject({
      status: "COMPLETED",
      releaseRoute: "IMMEDIATE",
      moneyMoved: false,
    })
    expect(audit?.[15]).toBe("errands.request.track")
    expect(h.outbox.at(-1)).toEqual({
      eventType: "errand.completed",
      aggregateType: "errand_request",
      aggregateId: req.id,
      payload: {
        errandId: req.id,
        requesterAccountId: ACCOUNT_ID,
        assignedProviderAccountId: PROVIDER_ACCOUNT_ID,
        completedAt: completed.completedAt,
        releaseRoute: "IMMEDIATE",
      },
    })
    const events = await h.service.listEvents({ ...actor, errandId: req.id })
    expect(events.map((event) => event.status)).toEqual(["DRAFT", "SUBMITTED", "COMPLETED"])

    const counts = [h.events.size, h.audits.length, h.outbox.length]
    await expect(h.service.confirmCompletion({ ...actor, errandId: req.id })).resolves.toEqual(
      completed,
    )
    expect([h.events.size, h.audits.length, h.outbox.length]).toEqual(counts)
    await expectFailure(
      h.service.confirmCompletion({ ...providerActor, errandId: req.id }),
      "NOT_FOUND",
      404,
    )
  })

  it("enforces ownership with not-found on every read and mutation", async () => {
    const h = createErrandsHarness()
    const draft = await h.service.create({ ...actor, ...errandDraftInput })
    const calls: (() => Promise<unknown>)[] = [
      () => h.service.getDetail({ ...providerActor, errandId: draft.id }),
      () => h.service.review({ ...providerActor, errandId: draft.id }),
      () => h.service.updateDraft({ ...providerActor, errandId: draft.id, title: "Hijack" }),
      () => h.service.submit({ ...providerActor, errandId: draft.id }),
      () => h.service.cancel({ ...providerActor, errandId: draft.id, reason: "Hijack" }),
      () => h.service.confirmCompletion({ ...providerActor, errandId: draft.id }),
      () => h.service.listEvents({ ...providerActor, errandId: draft.id }),
    ]
    for (const call of calls) {
      await expectFailure(call(), "NOT_FOUND", 404)
    }
    await expectFailure(h.service.getDetail({ ...actor, errandId: "not-a-uuid" }), "NOT_FOUND", 404)
    await expect(h.service.listMine({ ...providerActor })).resolves.toMatchObject({ data: [] })
  })

  it("lists own errands with deterministic cursor pagination and status filtering", async () => {
    const h = createErrandsHarness()
    const ids: string[] = []
    for (let index = 0; index < 3; index += 1) {
      const draft = await h.service.create({
        ...actor,
        ...errandDraftInput,
        title: `Errand number ${index + 1}`,
      })
      ids.push(draft.id)
    }
    const first = await h.service.listMine({ ...actor, limit: 2 })
    expect(first.data.map((item) => item.id)).toEqual([ids[2], ids[1]])
    expect(first.page.hasMore).toBe(true)
    expect(first.page.nextCursor).not.toBeNull()
    expect("pickupAddress" in first.data[0]!).toBe(false)
    expect(JSON.stringify(first)).not.toContain("Marina Road")
    expect(JSON.stringify(first)).not.toContain("Amara Diallo")
    const second = await h.service.listMine({ ...actor, limit: 2, cursor: first.page.nextCursor! })
    expect(second.data.map((item) => item.id)).toEqual([ids[0]])
    expect(second.page).toEqual({ hasMore: false, nextCursor: null })

    await h.service.submit({ ...actor, errandId: ids[2] })
    const submitted = await h.service.listMine({ ...actor, status: "SUBMITTED" })
    expect(submitted.data.map((item) => item.id)).toEqual([ids[2]])
    expect(submitted.data[0]?.quotedFeeAmount).toBe("700.0000")

    await expectFailure(
      h.service.listMine({ ...actor, cursor: "not-a-cursor" }),
      "VALIDATION_FAILED",
      400,
    )
    await expectFailure(h.service.listMine({ ...actor, limit: 0 }), "VALIDATION_FAILED", 400)
    await expectFailure(h.service.listMine({ ...actor, limit: 101 }), "VALIDATION_FAILED", 400)
    await expectFailure(
      h.service.listMine({ ...actor, status: "UNKNOWN" as never }),
      "VALIDATION_FAILED",
      400,
    )
  })

  it("projects only pool-safe submitted errands, excluding own, draft, cancelled and assigned rows", async () => {
    const h = createErrandsHarness()
    const submitted = await h.service.create({ ...actor, ...errandDraftInput })
    await h.service.submit({ ...actor, errandId: submitted.id })
    const draft = await h.service.create({ ...actor, ...errandDraftInput })
    const cancelled = await h.service.create({ ...actor, ...errandDraftInput })
    await h.service.submit({ ...actor, errandId: cancelled.id })
    await h.service.cancel({
      ...actor,
      errandId: cancelled.id,
      reason: "Withdrawn before assignment",
    })
    const assigned = await h.service.create({ ...actor, ...errandDraftInput })
    await h.service.submit({ ...actor, errandId: assigned.id })
    h.setRequestStatus(assigned.id, "ASSIGNED", PROVIDER_ACCOUNT_ID)

    const items = await h.service.listPoolCandidates({
      ...providerActor,
      accountId: PROVIDER_ACCOUNT_ID,
      limit: 10,
    })
    expect(items).toHaveLength(1)
    expect(items[0]).toEqual({
      id: submitted.id,
      kind: "errand",
      pickupArea: "Lagos, Lagos",
      dropoffArea: "Lagos, Lagos",
      itemSummary: "Pick up sealed documents",
      weightKg: "1.500",
      distanceKm: "5.000",
      quotedDeliveryFee: "700.0000",
      quotedRiderPayout: "560.0000",
      currency: "NGN",
      expiresAt: null,
      createdAt: expect.any(String),
    })
    expect(Object.keys(items[0]!).sort()).toEqual(
      [
        "id",
        "kind",
        "pickupArea",
        "dropoffArea",
        "itemSummary",
        "weightKg",
        "distanceKm",
        "quotedDeliveryFee",
        "quotedRiderPayout",
        "currency",
        "expiresAt",
        "createdAt",
      ].sort(),
    )
    const serialized = JSON.stringify(items)
    for (const secret of [
      pickupAddress.addressLine1,
      pickupAddress.phone,
      pickupAddress.recipientName,
      dropoffAddress.addressLine1,
      dropoffAddress.phone,
      "Collect the sealed envelope",
      ACCOUNT_ID,
      draft.id,
      cancelled.id,
      assigned.id,
    ]) {
      expect(serialized).not.toContain(secret)
    }
    // The requester's own view of the pool never returns its own request.
    await expect(h.service.listPoolCandidates({ ...actor, limit: 10 })).resolves.toEqual([])
  })

  it("maps validation errors and rejects malformed input without leaving stale or guessed data", async () => {
    const h = createErrandsHarness()
    await expectFailure(
      h.service.create({ ...actor, ...errandDraftInput, title: "ab" }),
      "VALIDATION_FAILED",
      400,
    )
    const draft = await h.service.create({ ...actor, ...errandDraftInput })
    await expectFailure(
      h.service.cancel({ ...actor, errandId: draft.id, reason: "no" }),
      "VALIDATION_FAILED",
      400,
    )
    await expectFailure(
      h.service.updateDraft({
        ...actor,
        errandId: draft.id,
        pickupAddress: { ...pickupAddress, country: "Nigeria" } as never,
      }),
      "VALIDATION_FAILED",
      400,
    )
    expect(h.requests.get(draft.id)?.status).toBe("DRAFT")
    expect(JSON.stringify(h.audits)).not.toContain(pickupAddress.addressLine1)
    expect(JSON.stringify(h.outbox)).not.toContain(pickupAddress.addressLine1)
  })
})
