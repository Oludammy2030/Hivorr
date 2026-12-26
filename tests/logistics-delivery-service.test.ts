import { describe, expect, it } from "vitest"

import {
  ASSIGNMENT_ID,
  DELIVERY_ID,
  PROVIDER_ACCOUNT_ID,
  PROVIDER_USER_ID,
  REQUESTER_ACCOUNT_ID,
  STOP_ONE_ID,
  STOP_TWO_ID,
  createDeliveryHarness,
  outsiderActor,
  requesterActor,
  riderActor,
} from "./helpers/delivery-harness"

const SHA = "a".repeat(64)
const UPLOAD = {
  contentType: "image/jpeg",
  sizeBytes: 2048,
  sha256: SHA,
}

function expectFailure(promise: Promise<unknown>, code: string, statusCode: number) {
  return expect(promise).rejects.toMatchObject({ code, statusCode })
}

describe("logistics delivery service — staged progression, stops, tracking and proof", () => {
  it("runs the complete two-stop delivery lifecycle with ordered stops, private POD and audit/outbox", async () => {
    const h = createDeliveryHarness()
    const seeded = h.seedDelivery()
    const deliveryId = seeded.deliveryId

    const initial = await h.deliveries.getByAssignment({
      ...requesterActor,
      assignmentId: ASSIGNMENT_ID,
    })
    expect(initial).toMatchObject({
      id: DELIVERY_ID,
      assignmentId: ASSIGNMENT_ID,
      contextType: "order",
      status: "ASSIGNED",
      completedAt: null,
    })
    expect(initial.stops.map((stop) => stop.sequence)).toEqual([1, 2])
    expect(initial.legs).toHaveLength(1)
    expect(initial.stops[0]?.label).toBe("Lagos Storefront")
    await expect(h.deliveries.getById({ ...riderActor, deliveryId: DELIVERY_ID })).resolves.toEqual(
      initial,
    )

    const picked = await h.deliveries.progress({
      ...riderActor,
      deliveryId,
      action: "PICK_UP",
    })
    expect(picked.status).toBe("PICKED_UP")
    expect(picked.stops[0]?.status).toBe("ARRIVED")
    expect(picked.stops[1]?.status).toBe("PENDING")

    await expectFailure(
      h.deliveries.completeStop({
        ...riderActor,
        deliveryId,
        stopId: STOP_TWO_ID,
      }),
      "DELIVERY_STOP_OUT_OF_ORDER",
      409,
    )
    await expectFailure(
      h.deliveries.progress({ ...riderActor, deliveryId, action: "START_TRANSIT" }),
      "INVALID_STATE_TRANSITION",
      409,
    )
    const stopOne = await h.deliveries.completeStop({
      ...riderActor,
      deliveryId,
      stopId: STOP_ONE_ID,
    })
    expect(stopOne.stops[0]).toMatchObject({ status: "COMPLETED" })
    expect(stopOne.stops[0]?.completedAt).not.toBeNull()
    expect(stopOne.stops[1]?.status).toBe("PENDING")

    const transit = await h.deliveries.progress({
      ...riderActor,
      deliveryId,
      action: "START_TRANSIT",
    })
    expect(transit.status).toBe("IN_TRANSIT")
    expect(transit.legs[0]).toMatchObject({ status: "IN_PROGRESS" })
    expect(transit.legs[0]?.startedAt).not.toBeNull()
    expect(transit.legs[0]?.completedAt).toBeNull()

    const arrived = await h.deliveries.progress({
      ...riderActor,
      deliveryId,
      action: "ARRIVE",
      stopId: STOP_TWO_ID,
    })
    expect(arrived.status).toBe("ARRIVED")
    expect(arrived.stops[1]?.status).toBe("ARRIVED")

    await expectFailure(
      h.deliveries.complete({
        ...riderActor,
        deliveryId,
        confirmationCode: seeded.confirmationCode,
      }),
      "INVALID_STATE_TRANSITION",
      409,
    )
    const stopTwo = await h.deliveries.completeStop({
      ...riderActor,
      deliveryId,
      stopId: STOP_TWO_ID,
    })
    expect(stopTwo.stops.every((stop) => stop.status === "COMPLETED")).toBe(true)

    await expectFailure(
      h.deliveries.complete({
        ...riderActor,
        deliveryId,
        confirmationCode: seeded.confirmationCode,
      }),
      "INVALID_STATE_TRANSITION",
      409,
    )

    const upload = await h.evidence.beginUpload({
      ...riderActor,
      deliveryId,
      ...UPLOAD,
    })
    expect(upload).toEqual({
      evidenceId: expect.any(String),
      uploadUrl: expect.stringMatching(/^https:\/\/storage\.test\/upload\//),
      headers: { "content-type": "image/jpeg" },
      expiresAt: "2026-12-23T00:10:00.000Z",
      scanState: "PENDING",
    })
    const storedEvidence = h.state.evidence.get(upload.evidenceId)!
    expect(storedEvidence.object_key).toMatch(
      new RegExp(`^logistics/${deliveryId}/${PROVIDER_ACCOUNT_ID}/`),
    )
    expect(storedEvidence.bucket).toBe("private-documents")
    expect(storedEvidence.scan_state).toBe("PENDING")
    expect(h.audits.at(-1)?.[4]).toBe("logistics.proof_of_delivery_upload_granted")
    expect(h.audits.at(-1)?.[5]).toBe("delivery_evidence")
    expect(h.audits.at(-1)?.[6]).toBe(upload.evidenceId)
    expect(h.audits.at(-1)?.[15]).toBe("logistics.delivery.complete")
    expect(JSON.stringify(h.audits.at(-1))).not.toContain(storedEvidence.object_key)

    await expectFailure(
      h.evidence.signedRead({
        ...requesterActor,
        deliveryId,
        evidenceId: upload.evidenceId,
      }),
      "CONFLICT",
      409,
    )
    h.setEvidenceScanState(upload.evidenceId, "CLEAN")
    const readByRequester = await h.evidence.signedRead({
      ...requesterActor,
      deliveryId,
      evidenceId: upload.evidenceId,
    })
    expect(readByRequester).toEqual({
      url: expect.stringMatching(/^https:\/\/storage\.test\/read\//),
      expiresAt: "2026-12-23T00:05:00.000Z",
    })
    expect(h.downloadCalls.at(-1)).toMatchObject({
      key: storedEvidence.object_key,
      expiresIn: 300,
    })
    expect(h.audits.at(-1)?.[4]).toBe("logistics.proof_of_delivery_read_granted")
    expect(h.audits.at(-1)?.[5]).toBe("delivery_evidence")
    expect(h.audits.at(-1)?.[6]).toBe(upload.evidenceId)
    expect(JSON.stringify(h.audits.at(-1))).not.toContain(storedEvidence.object_key)

    const readByRider = await h.evidence.signedRead({
      ...riderActor,
      deliveryId,
      evidenceId: upload.evidenceId,
    })
    expect(readByRider.url).toMatch(/^https:\/\/storage\.test\/read\//)

    const proofBefore = await h.evidence.getProofView({
      ...requesterActor,
      deliveryId,
    })
    expect(proofBefore).toEqual({
      deliveryId,
      note: null,
      evidence: [
        {
          evidenceId: upload.evidenceId,
          contentType: "image/jpeg",
          sizeBytes: 2048,
          sha256: SHA,
          scanState: "CLEAN",
        },
      ],
      recordedAt: null,
    })

    const completed = await h.deliveries.complete({
      ...riderActor,
      deliveryId,
      note: "  Handed to recipient  ",
      evidenceIds: [upload.evidenceId],
      confirmationCode: seeded.confirmationCode,
    })
    expect(completed.status).toBe("DELIVERED")
    expect(completed.completedAt).not.toBeNull()
    expect(completed.legs[0]).toMatchObject({ status: "COMPLETED" })
    expect(completed.legs[0]?.completedAt).not.toBeNull()

    const completionAudit = h.audits.find((entry) => entry[4] === "logistics.delivery_completed")
    expect(completionAudit).toMatchObject({
      // actor user provider, target delivery
      0: "user",
      1: PROVIDER_USER_ID,
      4: "logistics.delivery_completed",
      5: "logistics_delivery",
      6: deliveryId,
      15: "logistics.delivery.complete",
    })
    expect(JSON.parse(String(completionAudit?.[8]))).toMatchObject({
      status: "DELIVERED",
      contextType: "order",
      completedStops: 2,
      proofEvidenceCount: 1,
      hasNote: true,
    })
    expect(JSON.stringify(completionAudit)).not.toContain("Handed to recipient")
    expect(JSON.stringify(completionAudit)).not.toContain("Lagos Storefront")

    const completionOutbox = h.outbox.find(
      (event) => event.eventType === "logistics.delivery_completed",
    )
    expect(completionOutbox).toMatchObject({
      aggregateType: "logistics_delivery",
      aggregateId: deliveryId,
      payload: {
        deliveryId,
        assignmentId: ASSIGNMENT_ID,
        contextType: "order",
        requesterAccountId: REQUESTER_ACCOUNT_ID,
        providerAccountId: PROVIDER_ACCOUNT_ID,
        completedAt: completed.completedAt,
        completedStops: 2,
        proofEvidenceCount: 1,
        proofEvidenceIds: [upload.evidenceId],
      },
    })
    expect(
      h.outbox.filter((event) => event.eventType === "logistics.delivery_progressed").length,
    ).toBeGreaterThanOrEqual(5)

    const proofAfter = await h.evidence.getProofView({
      ...riderActor,
      deliveryId,
    })
    expect(proofAfter).toMatchObject({
      deliveryId,
      note: "Handed to recipient",
      recordedAt: completed.completedAt,
      evidence: [{ evidenceId: upload.evidenceId, scanState: "CLEAN" }],
    })

    const events = await h.deliveries.listEvents({
      ...requesterActor,
      deliveryId,
    })
    expect(events.map((event) => event.eventType)).toEqual([
      "DELIVERY_STATUS_CHANGED",
      "DELIVERY_PROGRESS",
      "STOP_COMPLETED",
      "DELIVERY_PROGRESS",
      "DELIVERY_PROGRESS",
      "STOP_COMPLETED",
      "DELIVERY_COMPLETED",
    ])
    expect(events.map((event) => event.sequence)).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(events.at(-1)).toMatchObject({
      contextType: "order",
      deliveryId,
      eventType: "DELIVERY_COMPLETED",
      deliveryStatus: "DELIVERED",
      stopSequence: null,
    })
    const serializedEvents = JSON.stringify(events)
    expect(serializedEvents).not.toContain("Lagos Storefront")
    expect(serializedEvents).not.toContain("Lagos, Lagos")
    expect(serializedEvents).not.toContain("Handed to recipient")

    const firstPage = await h.deliveries.listEvents({
      ...requesterActor,
      deliveryId,
      limit: 2,
    })
    expect(firstPage.map((event) => event.sequence)).toEqual([1, 2])
    const secondPage = await h.deliveries.listEvents({
      ...requesterActor,
      deliveryId,
      limit: 3,
      cursor: firstPage.at(-1)!.id,
    })
    expect(secondPage.map((event) => event.sequence)).toEqual([3, 4, 5])
    await expectFailure(
      h.deliveries.listEvents({
        ...requesterActor,
        deliveryId,
        cursor: "not-a-cursor",
      }),
      "VALIDATION_FAILED",
      400,
    )
    await expectFailure(
      h.deliveries.listEvents({
        ...requesterActor,
        deliveryId,
        cursor: "01900000-0000-7000-8000-000000000000",
      }),
      "VALIDATION_FAILED",
      400,
    )

    await expectFailure(
      h.deliveries.progress({ ...riderActor, deliveryId, action: "PICK_UP" }),
      "INVALID_STATE_TRANSITION",
      409,
    )
    await expectFailure(
      h.evidence.beginUpload({ ...riderActor, deliveryId, ...UPLOAD }),
      "INVALID_STATE_TRANSITION",
      409,
    )
  })

  it("allows ARRIVE without a stop id to select the next ordered stop", async () => {
    const h = createDeliveryHarness()
    const seeded = h.seedDelivery()
    const deliveryId = seeded.deliveryId
    await h.deliveries.progress({ ...riderActor, deliveryId, action: "PICK_UP" })
    await h.deliveries.completeStop({ ...riderActor, deliveryId, stopId: STOP_ONE_ID })
    await h.deliveries.progress({ ...riderActor, deliveryId, action: "START_TRANSIT" })
    const arrived = await h.deliveries.progress({
      ...riderActor,
      deliveryId,
      action: "ARRIVE",
    })
    expect(arrived.status).toBe("ARRIVED")
    expect(arrived.stops[1]?.status).toBe("ARRIVED")
    const events = await h.deliveries.listEvents({ ...requesterActor, deliveryId })
    expect(events.at(-1)).toMatchObject({
      eventType: "DELIVERY_PROGRESS",
      deliveryStatus: "ARRIVED",
      stopSequence: 2,
    })
  })

  it("refuses completeStop before pickup, pending stop completion and non-rider participants", async () => {
    const h = createDeliveryHarness()
    const seeded = h.seedDelivery()
    const deliveryId = seeded.deliveryId

    await expectFailure(
      h.deliveries.completeStop({ ...riderActor, deliveryId, stopId: STOP_ONE_ID }),
      "INVALID_STATE_TRANSITION",
      409,
    )
    await expectFailure(
      h.deliveries.progress({ ...requesterActor, deliveryId, action: "PICK_UP" }),
      "FORBIDDEN",
      403,
    )
    await expectFailure(
      h.deliveries.completeStop({
        ...requesterActor,
        deliveryId,
        stopId: STOP_ONE_ID,
      }),
      "FORBIDDEN",
      403,
    )
    await expectFailure(
      h.deliveries.complete({
        ...requesterActor,
        deliveryId,
        confirmationCode: seeded.confirmationCode,
      }),
      "FORBIDDEN",
      403,
    )
    await expectFailure(
      h.evidence.beginUpload({ ...requesterActor, deliveryId, ...UPLOAD }),
      "FORBIDDEN",
      403,
    )
    await h.deliveries.progress({ ...riderActor, deliveryId, action: "PICK_UP" })
    await expectFailure(
      h.deliveries.completeStop({ ...riderActor, deliveryId, stopId: STOP_TWO_ID }),
      "DELIVERY_STOP_OUT_OF_ORDER",
      409,
    )
    await expectFailure(
      h.deliveries.progress({
        ...riderActor,
        deliveryId,
        action: "PICK_UP",
        stopId: STOP_ONE_ID,
      }),
      "VALIDATION_FAILED",
      400,
    )
    await expectFailure(
      h.deliveries.completeStop({
        ...riderActor,
        deliveryId,
        stopId: "not-a-uuid",
      }),
      "NOT_FOUND",
      404,
    )
  })

  it("returns not-found for non-participants across reads, actions, tracking and evidence", async () => {
    const h = createDeliveryHarness()
    const seeded = h.seedDelivery({
      evidence: [{ id: "01900000-0000-7000-8000-00000000f201", scanState: "CLEAN" }],
    })
    const deliveryId = seeded.deliveryId
    const evidenceId = "01900000-0000-7000-8000-00000000f201"

    await expectFailure(h.deliveries.getById({ ...outsiderActor, deliveryId }), "NOT_FOUND", 404)
    await expectFailure(
      h.deliveries.getByAssignment({ ...outsiderActor, assignmentId: ASSIGNMENT_ID }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      h.deliveries.progress({ ...outsiderActor, deliveryId, action: "PICK_UP" }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      h.deliveries.completeStop({
        ...outsiderActor,
        deliveryId,
        stopId: STOP_ONE_ID,
      }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      h.deliveries.complete({
        ...outsiderActor,
        deliveryId,
        confirmationCode: seeded.confirmationCode,
      }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(h.deliveries.listEvents({ ...outsiderActor, deliveryId }), "NOT_FOUND", 404)
    await expectFailure(h.evidence.getProofView({ ...outsiderActor, deliveryId }), "NOT_FOUND", 404)
    await expectFailure(
      h.evidence.signedRead({ ...outsiderActor, deliveryId, evidenceId }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      h.evidence.beginUpload({ ...outsiderActor, deliveryId, ...UPLOAD }),
      "NOT_FOUND",
      404,
    )
  })

  it("enforces capability gates while allowing G0-09 open-obligation continuation on activity deactivation", async () => {
    const unverified = createDeliveryHarness({
      verification: { identity: "APPROVED", logistics: "SUBMITTED" },
    })
    unverified.seedDelivery()
    await expectFailure(
      unverified.deliveries.progress({
        ...riderActor,
        deliveryId: DELIVERY_ID,
        action: "PICK_UP",
      }),
      "VERIFICATION_REQUIRED",
      403,
    )
    await expectFailure(
      unverified.evidence.beginUpload({ ...riderActor, deliveryId: DELIVERY_ID, ...UPLOAD }),
      "VERIFICATION_REQUIRED",
      403,
    )

    const deactivated = createDeliveryHarness({
      activities: [{ activity_id: "logistics.provide", state: "INACTIVE" }],
    })
    deactivated.seedDelivery()
    const continued = await deactivated.deliveries.progress({
      ...riderActor,
      deliveryId: DELIVERY_ID,
      action: "PICK_UP",
    })
    expect(continued.status).toBe("PICKED_UP")
    const audit = deactivated.audits.at(-1)
    expect(audit?.[4]).toBe("logistics.delivery_progressed")
    expect(audit?.[15]).toBeNull()

    const deactivatedUnverified = createDeliveryHarness({
      activities: [{ activity_id: "logistics.provide", state: "INACTIVE" }],
      verification: { identity: "APPROVED", logistics: "SUBMITTED" },
    })
    deactivatedUnverified.seedDelivery()
    await expectFailure(
      deactivatedUnverified.deliveries.progress({
        ...riderActor,
        deliveryId: DELIVERY_ID,
        action: "PICK_UP",
      }),
      "VERIFICATION_REQUIRED",
      403,
    )
  })

  it("validates private proof uploads, caps files, gates storage and enforces clean-proof completion selection", async () => {
    const noStorage = createDeliveryHarness({ storageConfigured: false })
    noStorage.seedDelivery({
      status: "ARRIVED",
      stops: [
        { id: STOP_ONE_ID, label: "Pickup", status: "COMPLETED" },
        { id: STOP_TWO_ID, label: "Drop-off", status: "COMPLETED" },
      ],
      legStatus: "IN_PROGRESS",
      evidence: [{ id: "01900000-0000-7000-8000-00000000f301", scanState: "CLEAN" }],
    })
    await expectFailure(
      noStorage.evidence.beginUpload({ ...riderActor, deliveryId: DELIVERY_ID, ...UPLOAD }),
      "SERVICE_UNAVAILABLE",
      503,
    )
    await expectFailure(
      noStorage.evidence.signedRead({
        ...requesterActor,
        deliveryId: DELIVERY_ID,
        evidenceId: "01900000-0000-7000-8000-00000000f301",
      }),
      "SERVICE_UNAVAILABLE",
      503,
    )
    expect(noStorage.audits).toEqual([])

    const h = createDeliveryHarness()
    const seeded = h.seedDelivery({
      status: "ARRIVED",
      stops: [
        { id: STOP_ONE_ID, label: "Pickup", status: "COMPLETED" },
        { id: STOP_TWO_ID, label: "Drop-off", status: "COMPLETED" },
      ],
      legStatus: "IN_PROGRESS",
    })
    for (const bad of [
      { ...UPLOAD, contentType: "application/x-msdownload" },
      { ...UPLOAD, contentType: "application/pdf" },
      { ...UPLOAD, contentType: "not a media type" },
      { ...UPLOAD, sizeBytes: 0 },
      { ...UPLOAD, sizeBytes: 25 * 1024 * 1024 + 1 },
      { ...UPLOAD, sha256: "not-a-sha" },
    ]) {
      await expectFailure(
        h.evidence.beginUpload({ ...riderActor, deliveryId: DELIVERY_ID, ...bad }),
        "VALIDATION_FAILED",
        400,
      )
    }
    expect(h.uploadCalls).toEqual([])

    await expectFailure(
      h.deliveries.complete({
        ...riderActor,
        deliveryId: DELIVERY_ID,
        confirmationCode: seeded.confirmationCode,
      }),
      "INVALID_STATE_TRANSITION",
      409,
    )

    const pendingUpload = await h.evidence.beginUpload({
      ...riderActor,
      deliveryId: DELIVERY_ID,
      ...UPLOAD,
    })
    await expectFailure(
      h.deliveries.complete({
        ...riderActor,
        deliveryId: DELIVERY_ID,
        evidenceIds: [pendingUpload.evidenceId],
        confirmationCode: seeded.confirmationCode,
      }),
      "INVALID_STATE_TRANSITION",
      409,
    )
    await expectFailure(
      h.deliveries.complete({
        ...riderActor,
        deliveryId: DELIVERY_ID,
        evidenceIds: [pendingUpload.evidenceId, pendingUpload.evidenceId],
        confirmationCode: seeded.confirmationCode,
      }),
      "VALIDATION_FAILED",
      400,
    )
    await expectFailure(
      h.deliveries.complete({
        ...riderActor,
        deliveryId: DELIVERY_ID,
        evidenceIds: ["01900000-0000-7000-8000-000000000999"],
        confirmationCode: seeded.confirmationCode,
      }),
      "NOT_FOUND",
      404,
    )
    h.setEvidenceScanState(pendingUpload.evidenceId, "CLEAN")
    await expectFailure(
      h.deliveries.complete({
        ...riderActor,
        deliveryId: DELIVERY_ID,
        note: "x".repeat(1001),
        confirmationCode: seeded.confirmationCode,
      }),
      "VALIDATION_FAILED",
      400,
    )
    const completed = await h.deliveries.complete({
      ...riderActor,
      deliveryId: DELIVERY_ID,
      confirmationCode: seeded.confirmationCode,
    })
    expect(completed.status).toBe("DELIVERED")

    const capped = createDeliveryHarness()
    capped.seedDelivery({
      evidence: Array.from({ length: 5 }, (_, index) => ({
        id: `01900000-0000-7000-8000-00000000f4${String(index).padStart(2, "0")}`,
        scanState: "CLEAN" as const,
      })),
    })
    await expectFailure(
      capped.evidence.beginUpload({ ...riderActor, deliveryId: DELIVERY_ID, ...UPLOAD }),
      "VALIDATION_FAILED",
      400,
    )

    const failedSlots = createDeliveryHarness()
    failedSlots.seedDelivery({
      evidence: Array.from({ length: 5 }, (_, index) => ({
        id: `01900000-0000-7000-8000-00000000f5${String(index).padStart(2, "0")}`,
        scanState: "FAILED" as const,
      })),
    })
    const replacement = await failedSlots.evidence.beginUpload({
      ...riderActor,
      deliveryId: DELIVERY_ID,
      ...UPLOAD,
    })
    expect(replacement.scanState).toBe("PENDING")

    const exhaustedAttempts = createDeliveryHarness()
    exhaustedAttempts.seedDelivery({
      evidence: Array.from({ length: 15 }, (_, index) => ({
        id: `01900000-0000-7000-8000-00000000f6${String(index).padStart(2, "0")}`,
        scanState: "FAILED" as const,
      })),
    })
    await expectFailure(
      exhaustedAttempts.evidence.beginUpload({
        ...riderActor,
        deliveryId: DELIVERY_ID,
        ...UPLOAD,
      }),
      "VALIDATION_FAILED",
      400,
    )
  })
})

describe("logistics delivery service — participant metadata and evidence view", () => {
  it("returns proof metadata without object keys or signed URLs", async () => {
    const h = createDeliveryHarness()
    const seeded = h.seedDelivery({
      status: "DELIVERED",
      stops: [
        { id: STOP_ONE_ID, label: "Pickup", status: "COMPLETED" },
        { id: STOP_TWO_ID, label: "Drop-off", status: "COMPLETED" },
      ],
      legStatus: "COMPLETED",
      proofNote: "Left with concierge",
      evidence: [
        {
          id: "01900000-0000-7000-8000-00000000f501",
          scanState: "CLEAN",
          objectKey: `logistics/${DELIVERY_ID}/${PROVIDER_ACCOUNT_ID}/private-key`,
        },
      ],
    })
    const view = await h.evidence.getProofView({
      ...requesterActor,
      deliveryId: seeded.deliveryId,
    })
    expect(view).toEqual({
      deliveryId: seeded.deliveryId,
      note: "Left with concierge",
      evidence: [
        {
          evidenceId: "01900000-0000-7000-8000-00000000f501",
          contentType: "image/jpeg",
          sizeBytes: 2048,
          sha256: SHA,
          scanState: "CLEAN",
        },
      ],
      recordedAt: expect.any(String),
    })
    expect(JSON.stringify(view)).not.toContain("private-key")
    expect(JSON.stringify(view)).not.toContain("private-documents")

    await expectFailure(
      h.evidence.signedRead({
        ...requesterActor,
        deliveryId: seeded.deliveryId,
        evidenceId: "01900000-0000-7000-8000-000000000999",
      }),
      "NOT_FOUND",
      404,
    )

    const legacyPdf = createDeliveryHarness()
    const legacy = legacyPdf.seedDelivery({
      status: "DELIVERED",
      stops: [
        { id: STOP_ONE_ID, label: "Pickup", status: "COMPLETED" },
        { id: STOP_TWO_ID, label: "Drop-off", status: "COMPLETED" },
      ],
      legStatus: "COMPLETED",
      evidence: [
        {
          id: "01900000-0000-7000-8000-00000000f502",
          scanState: "CLEAN",
          contentType: "application/pdf",
        },
      ],
    })
    await expectFailure(
      legacyPdf.evidence.signedRead({
        ...requesterActor,
        deliveryId: legacy.deliveryId,
        evidenceId: "01900000-0000-7000-8000-00000000f502",
      }),
      "NOT_FOUND",
      404,
    )

    const retainedAttempts = createDeliveryHarness()
    const retained = retainedAttempts.seedDelivery({
      evidence: [
        ...Array.from({ length: 5 }, (_, index) => ({
          id: `01900000-0000-7000-8000-00000000f7${String(index).padStart(2, "0")}`,
          scanState: "FAILED" as const,
        })),
        {
          id: "01900000-0000-7000-8000-00000000f7ff",
          scanState: "CLEAN" as const,
        },
      ],
    })
    const retainedView = await retainedAttempts.evidence.getProofView({
      ...requesterActor,
      deliveryId: retained.deliveryId,
    })
    expect(retainedView.evidence).toHaveLength(6)
    expect(retainedView.evidence.filter((entry) => entry.scanState === "CLEAN")).toHaveLength(1)

    const fullAttempts = createDeliveryHarness()
    const full = fullAttempts.seedDelivery({
      evidence: Array.from({ length: 15 }, (_, index) => ({
        id: `01900000-0000-7000-8000-00000000f8${String(index).padStart(2, "0")}`,
        scanState: (index === 14 ? "CLEAN" : "FAILED") as "CLEAN" | "FAILED",
      })),
    })
    const fullView = await fullAttempts.evidence.getProofView({
      ...requesterActor,
      deliveryId: full.deliveryId,
    })
    expect(fullView.evidence).toHaveLength(15)
  })

  it("returns no recipient code when an active delivery's stored confirmation state is already terminal", async () => {
    const h = createDeliveryHarness()
    const seeded = h.seedDelivery({ status: "ARRIVED" })
    const state = h.state.confirmations.get(seeded.deliveryId)!
    state.used_at = new Date("2026-12-23T00:05:00.000Z")
    await expect(
      h.deliveries.getRecipientConfirmationCode({
        ...requesterActor,
        deliveryId: seeded.deliveryId,
      }),
    ).resolves.toEqual({ deliveryId: seeded.deliveryId, code: null })
    state.used_at = null
    state.invalidated_at = new Date("2026-12-23T00:06:00.000Z")
    await expect(
      h.deliveries.getRecipientConfirmationCode({
        ...requesterActor,
        deliveryId: seeded.deliveryId,
      }),
    ).resolves.toEqual({ deliveryId: seeded.deliveryId, code: null })
    const audits = h.audits.filter(
      (entry) => entry[4] === "logistics.delivery_confirmation_code_viewed",
    )
    expect(audits).toHaveLength(2)
    expect(JSON.stringify(audits)).not.toContain(seeded.confirmationCode)
  })

  it("supports a legacy-style errand delivery with null seller context and rejects bad ids", async () => {
    const h = createDeliveryHarness()
    const seeded = h.seedDelivery({
      contextType: "errand",
      contextId: "01900000-0000-7000-8000-00000000d202",
      requesterAccountId: "33333333-3333-4333-8333-333333333333",
      providerAccountId: PROVIDER_ACCOUNT_ID,
    })
    const view = await h.deliveries.getById({
      ...requesterActor,
      deliveryId: seeded.deliveryId,
    })
    expect(view.contextType).toBe("errand")
    expect(view.contextId).toBe("01900000-0000-7000-8000-00000000d202")
    await expectFailure(
      h.deliveries.getById({ ...requesterActor, deliveryId: "bad-id" }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      h.deliveries.getByAssignment({ ...requesterActor, assignmentId: "bad-id" }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      h.deliveries.listEvents({
        ...outsiderActor,
        deliveryId: seeded.deliveryId,
      }),
      "NOT_FOUND",
      404,
    )
    expect(STOP_ONE_ID).not.toBe(STOP_TWO_ID)
  })
})

const CLEAN_PHOTO_ID = "01900000-0000-7000-8000-00000000f601"

function arrivedDeliveryHarness() {
  const h = createDeliveryHarness()
  const seeded = h.seedDelivery({
    status: "ARRIVED",
    stops: [
      { id: STOP_ONE_ID, label: "Pickup", status: "COMPLETED" },
      { id: STOP_TWO_ID, label: "Drop-off", status: "COMPLETED" },
    ],
    legStatus: "IN_PROGRESS",
    evidence: [{ id: CLEAN_PHOTO_ID, scanState: "CLEAN" }],
  })
  return { h, seeded }
}

function wrongCodeFor(code: string): string {
  return code === "000000" ? "111111" : "000000"
}

describe("logistics delivery service — D-04-11 confirmation code and idempotency", () => {
  it("shows the code only to the recipient, audits the view without the code and returns null after completion", async () => {
    const h = createDeliveryHarness()
    const seeded = h.seedDelivery()
    const view = await h.deliveries.getRecipientConfirmationCode({
      ...requesterActor,
      deliveryId: seeded.deliveryId,
    })
    expect(view).toEqual({ deliveryId: seeded.deliveryId, code: seeded.confirmationCode })
    expect(view.code).toMatch(/^\d{6}$/)
    expect(view.code).toBe(seeded.confirmationCode)

    await expectFailure(
      h.deliveries.getRecipientConfirmationCode({
        ...riderActor,
        deliveryId: seeded.deliveryId,
      }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      h.deliveries.getRecipientConfirmationCode({
        ...outsiderActor,
        deliveryId: seeded.deliveryId,
      }),
      "NOT_FOUND",
      404,
    )
    const audit = h.audits.at(-1)
    expect(audit?.[4]).toBe("logistics.delivery_confirmation_code_viewed")
    expect(audit?.[5]).toBe("logistics_delivery")
    expect(audit?.[6]).toBe(seeded.deliveryId)
    expect(JSON.stringify(audit)).not.toContain(seeded.confirmationCode)

    const delivered = h.seedDelivery({
      deliveryId: "01900000-0000-7000-8000-00000000e299",
      status: "DELIVERED",
      stops: [
        { id: STOP_ONE_ID, label: "Pickup", status: "COMPLETED" },
        { id: STOP_TWO_ID, label: "Drop-off", status: "COMPLETED" },
      ],
      legStatus: "COMPLETED",
      evidence: [{ id: CLEAN_PHOTO_ID, scanState: "CLEAN" }],
    })
    await expect(
      h.deliveries.getRecipientConfirmationCode({
        ...requesterActor,
        deliveryId: delivered.deliveryId,
      }),
    ).resolves.toEqual({ deliveryId: delivered.deliveryId, code: null })
  })

  it("commits failed attempts, locks for 15 minutes and consumes the code once on success", async () => {
    const { h, seeded } = arrivedDeliveryHarness()
    const wrong = wrongCodeFor(seeded.confirmationCode)
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      await expectFailure(
        h.deliveries.complete({
          ...riderActor,
          deliveryId: seeded.deliveryId,
          confirmationCode: wrong,
          evidenceIds: [CLEAN_PHOTO_ID],
        }),
        "VALIDATION_FAILED",
        400,
      )
      expect(h.state.confirmations.get(seeded.deliveryId)?.failed_attempts).toBe(attempt)
      expect(h.state.confirmations.get(seeded.deliveryId)?.locked_until).toBeNull()
    }
    await expectFailure(
      h.deliveries.complete({
        ...riderActor,
        deliveryId: seeded.deliveryId,
        confirmationCode: wrong,
        evidenceIds: [CLEAN_PHOTO_ID],
      }),
      "VALIDATION_FAILED",
      400,
    )
    expect(h.state.confirmations.get(seeded.deliveryId)?.failed_attempts).toBe(5)
    expect(h.state.confirmations.get(seeded.deliveryId)?.locked_until).not.toBeNull()

    await expectFailure(
      h.deliveries.complete({
        ...riderActor,
        deliveryId: seeded.deliveryId,
        confirmationCode: seeded.confirmationCode,
        evidenceIds: [CLEAN_PHOTO_ID],
      }),
      "VALIDATION_FAILED",
      400,
    )
    expect(h.state.confirmations.get(seeded.deliveryId)?.failed_attempts).toBe(5)

    h.advanceClock(15 * 60 * 1_000 + 1_000)
    const completed = await h.deliveries.complete({
      ...riderActor,
      deliveryId: seeded.deliveryId,
      confirmationCode: seeded.confirmationCode,
      evidenceIds: [CLEAN_PHOTO_ID],
    })
    expect(completed.status).toBe("DELIVERED")
    const confirmation = h.state.confirmations.get(seeded.deliveryId)!
    expect(confirmation.used_at).not.toBeNull()
    expect(confirmation.failed_attempts).toBe(0)
    expect(confirmation.locked_until).toBeNull()
    expect(JSON.stringify(h.audits)).not.toContain(seeded.confirmationCode)
    expect(JSON.stringify(h.outbox)).not.toContain(seeded.confirmationCode)
    expect(JSON.stringify(h.audits)).not.toContain(confirmation.code_hash)
  })

  it("replays idempotent completion, binds the key to the body and does not count replay as a new attempt", async () => {
    const { h, seeded } = arrivedDeliveryHarness()
    const wrong = wrongCodeFor(seeded.confirmationCode)
    await expectFailure(
      h.deliveries.complete({
        ...riderActor,
        deliveryId: seeded.deliveryId,
        confirmationCode: wrong,
        evidenceIds: [CLEAN_PHOTO_ID],
        idempotencyKey: "completion-key-1",
        requestHash: "hash-wrong-1",
      }),
      "VALIDATION_FAILED",
      400,
    )
    expect(h.state.confirmations.get(seeded.deliveryId)?.failed_attempts).toBe(1)

    await expectFailure(
      h.deliveries.complete({
        ...riderActor,
        deliveryId: seeded.deliveryId,
        confirmationCode: wrong,
        evidenceIds: [CLEAN_PHOTO_ID],
        idempotencyKey: "completion-key-1",
        requestHash: "hash-wrong-1",
      }),
      "VALIDATION_FAILED",
      400,
    )
    expect(h.state.confirmations.get(seeded.deliveryId)?.failed_attempts).toBe(1)

    await expectFailure(
      h.deliveries.complete({
        ...riderActor,
        deliveryId: seeded.deliveryId,
        confirmationCode: wrong,
        evidenceIds: [CLEAN_PHOTO_ID],
        idempotencyKey: "completion-key-2",
        requestHash: "hash-wrong-2",
      }),
      "VALIDATION_FAILED",
      400,
    )
    expect(h.state.confirmations.get(seeded.deliveryId)?.failed_attempts).toBe(2)

    const completed = await h.deliveries.complete({
      ...riderActor,
      deliveryId: seeded.deliveryId,
      confirmationCode: seeded.confirmationCode,
      evidenceIds: [CLEAN_PHOTO_ID],
      idempotencyKey: "completion-key-3",
      requestHash: "hash-correct-3",
    })
    expect(completed.status).toBe("DELIVERED")
    const replayed = await h.deliveries.complete({
      ...riderActor,
      deliveryId: seeded.deliveryId,
      confirmationCode: seeded.confirmationCode,
      evidenceIds: [CLEAN_PHOTO_ID],
      idempotencyKey: "completion-key-3",
      requestHash: "hash-correct-3",
    })
    expect(replayed).toEqual(completed)
    await expectFailure(
      h.deliveries.complete({
        ...riderActor,
        deliveryId: seeded.deliveryId,
        confirmationCode: seeded.confirmationCode,
        evidenceIds: [CLEAN_PHOTO_ID],
        idempotencyKey: "completion-key-3",
        requestHash: "hash-different-3",
      }),
      "CONFLICT",
      409,
    )
  })

  it("replays idempotent progress and stop completion without duplicating events", async () => {
    const h = createDeliveryHarness()
    const seeded = h.seedDelivery()
    const first = await h.deliveries.progress({
      ...riderActor,
      deliveryId: seeded.deliveryId,
      action: "PICK_UP",
      idempotencyKey: "progress-key-1",
      requestHash: "progress-hash-1",
    })
    expect(first.status).toBe("PICKED_UP")
    const eventCount = h.state.events.length
    const replay = await h.deliveries.progress({
      ...riderActor,
      deliveryId: seeded.deliveryId,
      action: "PICK_UP",
      idempotencyKey: "progress-key-1",
      requestHash: "progress-hash-1",
    })
    expect(replay).toEqual(first)
    expect(h.state.events.length).toBe(eventCount)
    await expectFailure(
      h.deliveries.progress({
        ...riderActor,
        deliveryId: seeded.deliveryId,
        action: "PICK_UP",
        idempotencyKey: "progress-key-1",
        requestHash: "progress-hash-other",
      }),
      "CONFLICT",
      409,
    )

    const stopFirst = await h.deliveries.completeStop({
      ...riderActor,
      deliveryId: seeded.deliveryId,
      stopId: STOP_ONE_ID,
      idempotencyKey: "stop-key-1",
      requestHash: "stop-hash-1",
    })
    expect(stopFirst.stops[0]?.status).toBe("COMPLETED")
    const stopReplay = await h.deliveries.completeStop({
      ...riderActor,
      deliveryId: seeded.deliveryId,
      stopId: STOP_ONE_ID,
      idempotencyKey: "stop-key-1",
      requestHash: "stop-hash-1",
    })
    expect(stopReplay).toEqual(stopFirst)
  })

  it("ignores legacy CLEAN PDF evidence for proof views and completion", async () => {
    const h = createDeliveryHarness()
    const seeded = h.seedDelivery({
      status: "ARRIVED",
      stops: [
        { id: STOP_ONE_ID, label: "Pickup", status: "COMPLETED" },
        { id: STOP_TWO_ID, label: "Drop-off", status: "COMPLETED" },
      ],
      legStatus: "IN_PROGRESS",
      evidence: [
        {
          id: "01900000-0000-7000-8000-00000000f602",
          scanState: "CLEAN",
          contentType: "application/pdf",
        },
      ],
    })
    const view = await h.evidence.getProofView({
      ...requesterActor,
      deliveryId: seeded.deliveryId,
    })
    expect(view.evidence).toEqual([])
    await expectFailure(
      h.deliveries.complete({
        ...riderActor,
        deliveryId: seeded.deliveryId,
        confirmationCode: seeded.confirmationCode,
      }),
      "INVALID_STATE_TRANSITION",
      409,
    )
  })
})
