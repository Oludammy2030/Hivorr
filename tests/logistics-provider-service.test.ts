import { describe, expect, it } from "vitest"

import {
  ACCOUNT_ID,
  OTHER_ACCOUNT_ID,
  actor,
  context,
  createLogisticsHarness,
  otherActor,
  profileInput,
} from "./helpers/logistics-harness"

function expectFailure(promise: Promise<unknown>, code: string, statusCode: number) {
  return expect(promise).rejects.toMatchObject({ code, statusCode })
}

describe("logistics provider service", () => {
  it("creates, reads and updates an owner-scoped profile with availability history and audit", async () => {
    const h = createLogisticsHarness()
    await expect(h.provider.getProfile(actor)).resolves.toBeNull()

    const created = await h.provider.createProfile({ ...actor, ...profileInput })
    expect(created).toMatchObject({
      accountId: ACCOUNT_ID,
      displayName: "Kemi Adisa",
      serviceAreaText: "Lagos Island",
      transportType: "MOTORCYCLE",
      availability: "AVAILABLE",
      active: true,
    })
    expect(h.availabilityEvents).toHaveLength(1)
    expect(h.availabilityEvents[0]).toMatchObject({
      provider_profile_id: created.id,
      provider_account_id: ACCOUNT_ID,
      availability: "AVAILABLE",
      previous_availability: null,
      actor_account_id: ACCOUNT_ID,
    })
    expect(h.audits).toHaveLength(1)
    expect(h.audits[0]?.[4]).toBe("logistics.provider_profile_created")
    expect(h.audits[0]?.[5]).toBe("provider_profile")
    expect(h.audits[0]?.[6]).toBe(created.id)
    expect(h.audits[0]?.[7]).toBeNull()
    expect(JSON.parse(String(h.audits[0]?.[8]))).toEqual({
      displayName: "Kemi Adisa",
      transportType: "MOTORCYCLE",
      availability: "AVAILABLE",
      active: true,
      hasServiceArea: true,
    })
    expect(h.audits[0]?.[15]).toBe("logistics.pool.browse")
    expect(JSON.stringify(h.audits[0])).not.toContain("Lagos Island")
    await expect(h.provider.getProfile(actor)).resolves.toEqual(created)

    await expectFailure(h.provider.createProfile({ ...actor, ...profileInput }), "CONFLICT", 409)
    expect(h.availabilityEvents).toHaveLength(1)
    expect(h.audits).toHaveLength(1)

    await expectFailure(
      h.provider.updateProfile({
        ...actor,
        ...profileInput,
        displayName: "Kemi A.",
        ifMatch: '"stale"',
      }),
      "CONFLICT",
      409,
    )
    expect(h.profiles.get(ACCOUNT_ID)?.display_name).toBe("Kemi Adisa")

    const updated = await h.provider.updateProfile({
      ...actor,
      ...profileInput,
      displayName: "Kemi Adeyemi",
      serviceAreaText: "Lagos Mainland",
      transportType: "CAR",
      availability: "BUSY",
      ifMatch: `"${created.updatedAt}"`,
    })
    expect(updated).toMatchObject({
      id: created.id,
      displayName: "Kemi Adeyemi",
      serviceAreaText: "Lagos Mainland",
      transportType: "CAR",
      availability: "BUSY",
      active: true,
    })
    expect(updated.updatedAt).not.toBe(created.updatedAt)
    expect(h.availabilityEvents).toHaveLength(2)
    expect(h.availabilityEvents[1]).toMatchObject({
      provider_profile_id: created.id,
      availability: "BUSY",
      previous_availability: "AVAILABLE",
    })
    const updateAudit = h.audits.at(-1)
    expect(updateAudit?.[4]).toBe("logistics.provider_profile_updated")
    expect(JSON.parse(String(updateAudit?.[8]))).toMatchObject({
      displayName: "Kemi Adeyemi",
      transportType: "CAR",
      availability: "BUSY",
      active: true,
      hasServiceArea: true,
      serviceAreaChanged: true,
    })
    expect(JSON.stringify(updateAudit)).not.toContain("Lagos Mainland")

    const profileNoAvailabilityChange = await h.provider.updateProfile({
      ...actor,
      ...profileInput,
      displayName: "Kemi Adeyemi",
      serviceAreaText: "Lagos Mainland",
      transportType: "CAR",
      availability: "BUSY",
    })
    expect(h.availabilityEvents).toHaveLength(2)
    expect(profileNoAvailabilityChange.availability).toBe("BUSY")
    expect(JSON.parse(String(h.audits.at(-1)?.[8]))).toMatchObject({
      serviceAreaChanged: false,
    })

    const offline = await h.provider.updateAvailability({
      ...actor,
      availability: "OFFLINE",
      ifMatch: `"${profileNoAvailabilityChange.updatedAt}"`,
    })
    expect(offline.availability).toBe("OFFLINE")
    expect(h.availabilityEvents).toHaveLength(3)
    expect(h.availabilityEvents[2]).toMatchObject({
      availability: "OFFLINE",
      previous_availability: "BUSY",
    })
    expect(h.audits.at(-1)?.[4]).toBe("logistics.provider_availability_updated")

    const eventCount = h.availabilityEvents.length
    const auditCount = h.audits.length
    const replay = await h.provider.updateAvailability({ ...actor, availability: "OFFLINE" })
    expect(replay).toEqual(offline)
    expect(h.availabilityEvents).toHaveLength(eventCount)
    expect(h.audits).toHaveLength(auditCount)
  })

  it("enforces ownership isolation and not-found for missing profiles", async () => {
    const h = createLogisticsHarness()
    await expectFailure(h.provider.updateProfile({ ...actor, ...profileInput }), "NOT_FOUND", 404)
    await expectFailure(
      h.provider.updateAvailability({ ...actor, availability: "AVAILABLE" }),
      "NOT_FOUND",
      404,
    )

    await h.provider.createProfile({ ...actor, ...profileInput })
    await expect(h.provider.getProfile(otherActor)).resolves.toBeNull()
    await expectFailure(
      h.provider.updateProfile({ ...otherActor, ...profileInput, displayName: "Hijack Rider" }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      h.provider.updateAvailability({ ...otherActor, availability: "BUSY" }),
      "NOT_FOUND",
      404,
    )
    expect(h.profiles.get(ACCOUNT_ID)?.display_name).toBe("Kemi Adisa")
    expect(h.profiles.has(OTHER_ACCOUNT_ID)).toBe(false)
    expect(h.availabilityEvents).toHaveLength(1)
  })

  it("requires active logistics.provide, app audience and valid profile input", async () => {
    const h = createLogisticsHarness({
      activities: [{ activity_id: "logistics.provide", state: "INACTIVE" }],
    })
    await expectFailure(h.provider.getProfile(actor), "ACTIVITY_INACTIVE", 403)
    await expectFailure(
      h.provider.createProfile({ ...actor, ...profileInput }),
      "ACTIVITY_INACTIVE",
      403,
    )
    expect(h.profiles.size).toBe(0)
    expect(h.audits).toHaveLength(0)

    h.access.activities = [{ activity_id: "logistics.provide", state: "ACTIVE" }]
    const created = await h.provider.createProfile({ ...actor, ...profileInput })
    h.access.activities = [{ activity_id: "logistics.provide", state: "RESTRICTED" }]
    await expectFailure(h.provider.getProfile(actor), "ACTIVITY_INACTIVE", 403)
    await expectFailure(
      h.provider.updateProfile({ ...actor, ...profileInput, displayName: "Blocked" }),
      "ACTIVITY_INACTIVE",
      403,
    )
    await expectFailure(
      h.provider.updateAvailability({ ...actor, availability: "BUSY" }),
      "ACTIVITY_INACTIVE",
      403,
    )
    expect(h.profiles.get(ACCOUNT_ID)?.display_name).toBe(created.displayName)

    h.access.activities = [{ activity_id: "logistics.provide", state: "ACTIVE" }]
    await expectFailure(
      h.provider.getProfile({
        ...actor,
        context: { ...context, audience: "control" },
      }),
      "FORBIDDEN",
      403,
    )

    for (const bad of [
      { displayName: "K" },
      { displayName: "bad\u0000name" },
      { displayName: "private-documents/x" },
      { serviceAreaText: "x" },
      { transportType: "BIKE" },
      { availability: "ONLINE" },
    ]) {
      await expectFailure(
        h.provider.updateProfile({
          ...actor,
          ...profileInput,
          ...bad,
        } as never),
        "VALIDATION_FAILED",
        400,
      )
      await expectFailure(
        h.provider.createProfile({
          ...actor,
          ...profileInput,
          ...bad,
        } as never),
        "VALIDATION_FAILED",
        400,
      )
    }
    await expectFailure(
      h.provider.updateAvailability({ ...actor, availability: "ONLINE" as never }),
      "VALIDATION_FAILED",
      400,
    )
    await expectFailure(
      h.provider.updateAvailability({ ...actor, availability: "BUSY", ifMatch: '"old"' }),
      "CONFLICT",
      409,
    )
    expect(h.profiles.get(ACCOUNT_ID)?.display_name).toBe("Kemi Adisa")
    expect(h.audits).toHaveLength(1)
  })

  it("reports acceptance eligibility including the verified payout destination", async () => {
    const h = createLogisticsHarness({ payoutBound: false })
    await expect(h.provider.getAcceptanceEligibility(actor)).resolves.toEqual({
      eligible: false,
      exclusionReasons: ["PAYOUT_DESTINATION_REQUIRED"],
    })
    h.access.payoutBound = true
    await expect(h.provider.getAcceptanceEligibility(actor)).resolves.toEqual({
      eligible: true,
      exclusionReasons: [],
    })

    h.access.kycTier = "tier_0"
    h.access.payoutBound = false
    await expect(h.provider.getAcceptanceEligibility(actor)).resolves.toEqual({
      eligible: false,
      exclusionReasons: ["KYC_REQUIRED", "PAYOUT_DESTINATION_REQUIRED"],
    })

    h.access.kycTier = "tier_1"
    h.access.verification = { identity: "DRAFT", logistics: "APPROVED" }
    await expect(h.provider.getAcceptanceEligibility(actor)).resolves.toEqual({
      eligible: false,
      exclusionReasons: ["IDENTITY_NOT_APPROVED", "PAYOUT_DESTINATION_REQUIRED"],
    })
    h.access.verification = { identity: "APPROVED", logistics: "SUBMITTED" }
    await expect(h.provider.getAcceptanceEligibility(actor)).resolves.toEqual({
      eligible: false,
      exclusionReasons: ["LOGISTICS_NOT_APPROVED", "PAYOUT_DESTINATION_REQUIRED"],
    })

    h.access.verification = { identity: "APPROVED", logistics: "APPROVED" }
    h.access.activities = [{ activity_id: "logistics.provide", state: "INACTIVE" }]
    await expect(h.provider.getAcceptanceEligibility(actor)).resolves.toEqual({
      eligible: false,
      exclusionReasons: ["ACTIVITY_INACTIVE", "PAYOUT_DESTINATION_REQUIRED"],
    })
    expect(h.audits).toHaveLength(0)
    expect(h.availabilityEvents).toHaveLength(0)
  })
})
