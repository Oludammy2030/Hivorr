import { describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import { findEp02AuditAction } from "../server/src/modules/platform/audit-actions"
import {
  REVIEW_AUDIT_ACTIONS,
  ServicesReviewsService,
} from "../server/src/modules/services/reviews.service"
import {
  REVIEW_TRANSITIONS,
  canTransitionReview,
  containsPrivateEvidenceReference,
  evaluateReviewRevealDue,
  isReviewWindowOpen,
  isValidReviewRating,
  normaliseModerationReason,
  normaliseReviewComment,
  normaliseReviewResponseBody,
} from "../server/src/modules/services/domain/reviews"

const CLIENT_ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const CLIENT_USER_ID = "22222222-2222-4222-8222-222222222222"
const PRO_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const PRO_USER_ID = "44444444-4444-4444-8444-444444444444"
const OTHER_ACCOUNT_ID = "55555555-5555-4555-8555-555555555555"
const OTHER_USER_ID = "66666666-6666-4666-8666-666666666666"
const ADMIN_USER_ID = "77777777-7777-4777-8777-777777777777"
const ENGAGEMENT_ID = "01900000-0000-7000-8000-000000000031"
const REVIEW_ID = "01900000-0000-7000-8000-000000000071"
const REVIEW_ID_2 = "01900000-0000-7000-8000-000000000072"
const RESPONSE_ID = "01900000-0000-7000-8000-000000000081"
const NOW = "2026-12-20T00:00:00.000Z"
const WINDOW_CLOSES = "2027-01-03T00:00:00.000Z"
const WINDOW_CLOSED = "2026-12-19T00:00:00.000Z"

const appContext = {
  audience: "app" as const,
  environment: "staging" as const,
  ip: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "corr-review",
}

const controlContext = {
  ...appContext,
  audience: "control" as const,
  correlationId: "corr-moderation",
}

type EngagementStatus = "PENDING_FUNDING" | "ACTIVE" | "COMPLETED" | "CANCELLED" | "DISPUTED"
type ReviewStatus = "SUBMITTED" | "REVEALED" | "MODERATED"

interface EngagementRow {
  id: string
  client_account_id: string
  professional_account_id: string
  status: EngagementStatus
  completed_at: Date | string | null
  review_window_closes_at: Date | string | null
}

interface ReviewRow {
  id: string
  engagement_id: string
  reviewer_account_id: string
  reviewee_account_id: string
  rating: number
  comment: string | null
  status: ReviewStatus
  created_at: Date | string
  revealed_at: Date | string | null
  moderated_at: Date | string | null
  moderation_reason: string | null
  response_id: string | null
  response_review_id: string | null
  response_responder_account_id: string | null
  response_body: string | null
  response_created_at: Date | string | null
}

interface RevealRow {
  review_id: string
  engagement_id: string
  reviewer_account_id: string
  reviewee_account_id: string
  revealed_at: Date | string
  trigger_reason: "BOTH_SUBMITTED" | "WINDOW_CLOSED"
}

interface ModerationRow {
  id: string
  engagement_id: string
  reviewer_account_id: string
  reviewee_account_id: string
  rating: number
  comment: string | null
  status: ReviewStatus
  created_at: Date | string
  revealed_at: Date | string | null
  moderated_at: Date | string | null
  moderation_reason: string | null
  previous_status: ReviewStatus
  changed: boolean
}

interface HarnessOptions {
  readonly engagement?: EngagementRow | null
  readonly reviews?: readonly ReviewRow[]
  readonly reviewById?: ReadonlyMap<string, ReviewRow>
  readonly existingReview?: boolean
  readonly existingResponse?: boolean
  readonly revealRows?: readonly RevealRow[]
  readonly ratingRow?: {
    reviewee_account_id: string
    review_count: number
    rating_average: string | null
  } | null
  readonly adminPermissions?: readonly string[]
  readonly moderationError?: { code: string; message?: string }
}

function engagementRow(overrides: Partial<EngagementRow> = {}): EngagementRow {
  return {
    id: ENGAGEMENT_ID,
    client_account_id: CLIENT_ACCOUNT_ID,
    professional_account_id: PRO_ACCOUNT_ID,
    status: "COMPLETED",
    completed_at: new Date(NOW),
    review_window_closes_at: new Date(WINDOW_CLOSES),
    ...overrides,
  }
}

function reviewRow(overrides: Partial<ReviewRow> = {}): ReviewRow {
  return {
    id: REVIEW_ID,
    engagement_id: ENGAGEMENT_ID,
    reviewer_account_id: CLIENT_ACCOUNT_ID,
    reviewee_account_id: PRO_ACCOUNT_ID,
    rating: 5,
    comment: "Great work",
    status: "SUBMITTED",
    created_at: new Date(NOW),
    revealed_at: null,
    moderated_at: null,
    moderation_reason: null,
    response_id: null,
    response_review_id: null,
    response_responder_account_id: null,
    response_body: null,
    response_created_at: null,
    ...overrides,
  }
}

function harness(options: HarnessOptions = {}) {
  const queries: { text: string; values?: readonly unknown[] }[] = []
  const audits: unknown[][] = []
  const outbox: unknown[][] = []
  const reviewInserts: unknown[][] = []
  const responseInserts: unknown[][] = []
  const moderationCalls: unknown[][] = []

  const store = new Map<string, ReviewRow>()
  for (const review of options.reviews ?? []) store.set(review.id, review)
  for (const [id, review] of options.reviewById ?? []) store.set(id, review)

  const client = {
    async query(text: string, values?: readonly unknown[]) {
      if (text.includes("insert into platform.audit_log")) {
        audits.push(values ?? [])
        return { rows: [], rowCount: 1 }
      }
      if (text.includes("insert into platform.outbox")) {
        outbox.push(values ?? [])
        return { rows: [{ id: "01900000-0000-7000-8000-0000000000f1" }], rowCount: 1 }
      }
      if (text.includes("from identity.grants")) return { rows: [], rowCount: 0 }
      if (text.includes("from profile.activity_activations")) {
        return { rows: [], rowCount: 0 }
      }
      if (text.includes("from profile.verification_cases")) {
        return { rows: [], rowCount: 0 }
      }
      if (text.includes("from identity.memberships")) {
        return { rows: [{ present: true }], rowCount: 1 }
      }
      if (text.includes("from identity.accounts")) {
        return { rows: [{ kyc_tier: "tier_1" }], rowCount: 1 }
      }
      if (text.includes("from admin.role_assignments")) {
        const rows = (options.adminPermissions ?? []).map((permission) => ({
          source: "role",
          role_key: "founder",
          permission_key: permission,
          scope_type: "platform",
          scope_id: null,
          expires_at: null,
        }))
        return { rows, rowCount: rows.length }
      }
      if (text.includes("from admin.access_denials")) return { rows: [], rowCount: 0 }
      return { rows: [], rowCount: 0 }
    },
  }

  const transaction = {
    client,
    async query(text: string, values?: readonly unknown[]) {
      queries.push({ text, values })

      if (text.includes("from services.engagements")) {
        const row = options.engagement === undefined ? engagementRow() : options.engagement
        const accountId = values?.[1]
        if (!row) return { rows: [], rowCount: 0 }
        if (
          accountId !== undefined &&
          accountId !== row.client_account_id &&
          accountId !== row.professional_account_id
        ) {
          return { rows: [], rowCount: 0 }
        }
        return { rows: [row], rowCount: 1 }
      }

      if (text.includes("from services.reveal_due_reviews")) {
        const rows = options.revealRows ?? []
        for (const reveal of rows) {
          const current = store.get(reveal.review_id)
          if (current) {
            store.set(reveal.review_id, {
              ...current,
              status: "REVEALED",
              revealed_at: reveal.revealed_at,
            })
          }
        }
        return { rows, rowCount: rows.length }
      }

      if (text.includes("insert into services.reviews")) {
        reviewInserts.push(values ?? [])
        const inserted = reviewRow({
          id: REVIEW_ID,
          engagement_id: String(values?.[0]),
          reviewer_account_id: String(values?.[1]),
          reviewee_account_id: String(values?.[2]),
          rating: Number(values?.[3]),
          comment: (values?.[4] as string | null) ?? null,
          status: "SUBMITTED",
          created_at: new Date(NOW),
          revealed_at: null,
        })
        store.set(REVIEW_ID, inserted)
        return { rows: [{ id: REVIEW_ID }], rowCount: 1 }
      }

      if (
        text.includes("from services.reviews r") &&
        text.includes("left join services.review_responses rr")
      ) {
        if (text.includes("where r.id = $1")) {
          const row = store.get(String(values?.[0]))
          return { rows: row ? [row] : [], rowCount: row ? 1 : 0 }
        }
        if (text.includes("where r.engagement_id = $1")) {
          const rows = [...store.values()]
            .filter((review) => review.engagement_id === values?.[0])
            .sort((left, right) => String(left.created_at).localeCompare(String(right.created_at)))
          return { rows, rowCount: rows.length }
        }
        return { rows: [], rowCount: 0 }
      }

      if (
        text.includes("from services.reviews") &&
        text.includes("where engagement_id = $1 and reviewer_account_id = $2")
      ) {
        return {
          rows: options.existingReview ? [{ id: REVIEW_ID }] : [],
          rowCount: options.existingReview ? 1 : 0,
        }
      }

      if (text.includes("from services.review_responses where review_id = $1")) {
        return {
          rows: options.existingResponse ? [{ id: RESPONSE_ID }] : [],
          rowCount: options.existingResponse ? 1 : 0,
        }
      }

      if (text.includes("insert into services.review_responses")) {
        responseInserts.push(values ?? [])
        return {
          rows: [
            {
              id: RESPONSE_ID,
              review_id: String(values?.[0]),
              responder_account_id: String(values?.[1]),
              body: String(values?.[2]),
              created_at: new Date(NOW),
            },
          ],
          rowCount: 1,
        }
      }

      if (text.includes("from services.moderate_review")) {
        moderationCalls.push(values ?? [])
        if (options.moderationError) throw options.moderationError
        const review = store.get(String(values?.[1]))
        if (!review) return { rows: [], rowCount: 0 }
        if (review.status === "MODERATED") {
          const row: ModerationRow = {
            ...review,
            previous_status: "MODERATED",
            changed: false,
          }
          return { rows: [row], rowCount: 1 }
        }
        const updated: ReviewRow = {
          ...review,
          status: "MODERATED",
          moderated_at: new Date(NOW),
          moderation_reason: String(values?.[2]),
        }
        store.set(updated.id, updated)
        const row: ModerationRow = {
          ...updated,
          previous_status: review.status,
          changed: true,
        }
        return { rows: [row], rowCount: 1 }
      }

      if (text.includes("from services.public_rating_summary")) {
        const row = options.ratingRow
        return { rows: row ? [row] : [], rowCount: row ? 1 : 0 }
      }

      return { rows: [], rowCount: 0 }
    },
  }

  const database = {
    withTransaction: async (
      _options: unknown,
      work: (value: typeof transaction) => Promise<unknown>,
    ) => work(transaction),
  } as unknown as DatabaseService

  return {
    service: new ServicesReviewsService(database),
    queries,
    audits,
    outbox,
    reviewInserts,
    responseInserts,
    moderationCalls,
  }
}

function clientActor(overrides: Record<string, unknown> = {}) {
  return {
    accountId: CLIENT_ACCOUNT_ID,
    userId: CLIENT_USER_ID,
    context: appContext,
    engagementId: ENGAGEMENT_ID,
    ...overrides,
  }
}

function proActor(overrides: Record<string, unknown> = {}) {
  return {
    accountId: PRO_ACCOUNT_ID,
    userId: PRO_USER_ID,
    context: appContext,
    engagementId: ENGAGEMENT_ID,
    ...overrides,
  }
}

describe("services reviews domain — G0-04 rules", () => {
  it("bounds the rating to integers 1–5 and mirrors the review transition table", () => {
    expect(isValidReviewRating(1)).toBe(true)
    expect(isValidReviewRating(5)).toBe(true)
    for (const rating of [0, 6, 4.5, Number.NaN, -1]) {
      expect(isValidReviewRating(rating), String(rating)).toBe(false)
    }
    expect(REVIEW_TRANSITIONS).toEqual({
      SUBMITTED: ["REVEALED", "MODERATED"],
      REVEALED: ["MODERATED"],
      MODERATED: [],
    })
    expect(canTransitionReview("SUBMITTED", "REVEALED")).toBe(true)
    expect(canTransitionReview("REVEALED", "MODERATED")).toBe(true)
    expect(canTransitionReview("MODERATED", "REVEALED")).toBe(false)
    expect(canTransitionReview("SUBMITTED", "SUBMITTED")).toBe(true)
  })

  it("computes reveal due when both parties submit or the 14-day window closes", () => {
    expect(
      evaluateReviewRevealDue({
        engagementStatus: "COMPLETED",
        reviewCount: 2,
        reviewWindowClosesAt: WINDOW_CLOSES,
        now: NOW,
      }),
    ).toEqual({ due: true, triggerReason: "BOTH_SUBMITTED" })
    expect(
      evaluateReviewRevealDue({
        engagementStatus: "COMPLETED",
        reviewCount: 1,
        reviewWindowClosesAt: WINDOW_CLOSES,
        now: NOW,
      }),
    ).toEqual({ due: false, triggerReason: null })
    expect(
      evaluateReviewRevealDue({
        engagementStatus: "COMPLETED",
        reviewCount: 1,
        reviewWindowClosesAt: WINDOW_CLOSED,
        now: NOW,
      }),
    ).toEqual({ due: true, triggerReason: "WINDOW_CLOSED" })
    expect(
      evaluateReviewRevealDue({
        engagementStatus: "COMPLETED",
        reviewCount: 1,
        reviewWindowClosesAt: NOW,
        now: NOW,
      }),
    ).toEqual({ due: true, triggerReason: "WINDOW_CLOSED" })
    expect(
      evaluateReviewRevealDue({
        engagementStatus: "ACTIVE",
        reviewCount: 2,
        reviewWindowClosesAt: WINDOW_CLOSED,
        now: NOW,
      }),
    ).toEqual({ due: false, triggerReason: null })
  })

  it("treats the review window as open through its closing instant and closed after", () => {
    expect(
      isReviewWindowOpen({
        completedAt: NOW,
        reviewWindowClosesAt: WINDOW_CLOSES,
        now: NOW,
      }),
    ).toBe(true)
    expect(
      isReviewWindowOpen({
        completedAt: NOW,
        reviewWindowClosesAt: WINDOW_CLOSES,
        now: WINDOW_CLOSES,
      }),
    ).toBe(true)
    expect(
      isReviewWindowOpen({
        completedAt: NOW,
        reviewWindowClosesAt: WINDOW_CLOSES,
        now: "2027-01-03T00:00:00.001Z",
      }),
    ).toBe(false)
    expect(isReviewWindowOpen({ completedAt: null, reviewWindowClosesAt: null, now: NOW })).toBe(
      false,
    )
  })

  it("validates review text and blocks private evidence references", () => {
    expect(normaliseReviewComment(undefined)).toEqual({ ok: true, value: null })
    expect(normaliseReviewComment("   ")).toEqual({ ok: true, value: null })
    expect(normaliseReviewComment("  Great work  ")).toEqual({ ok: true, value: "Great work" })
    expect(normaliseReviewComment("x".repeat(2001)).ok).toBe(false)
    expect(normaliseReviewComment("bad\u0000text").ok).toBe(false)
    for (const unsafe of [
      "see private-documents copy",
      "https://bucket.test/x?X-Amz-Signature=abc",
      `services/${ENGAGEMENT_ID}/${PRO_ACCOUNT_ID}/${REVIEW_ID}`,
      `verification/${PRO_ACCOUNT_ID}/${ENGAGEMENT_ID}/${REVIEW_ID}`,
    ]) {
      expect(containsPrivateEvidenceReference(unsafe), unsafe).toBe(true)
      expect(normaliseReviewComment(unsafe).ok, unsafe).toBe(false)
    }
    expect(containsPrivateEvidenceReference("Great plumbing work, on time.")).toBe(false)
    expect(normaliseReviewResponseBody("  Thank you  ")).toEqual({ ok: true, value: "Thank you" })
    expect(normaliseReviewResponseBody("   ").ok).toBe(false)
    expect(normaliseReviewResponseBody("x".repeat(2001)).ok).toBe(false)
    expect(normaliseReviewResponseBody("see X-Amz-Credential").ok).toBe(false)
    expect(normaliseModerationReason("  Policy breach  ")).toEqual({
      ok: true,
      value: "Policy breach",
    })
    expect(normaliseModerationReason("no").ok).toBe(false)
    expect(normaliseModerationReason("x".repeat(1001)).ok).toBe(false)
  })
})

describe("services reviews service — submission", () => {
  it("accepts a review on a completed engagement inside the window with audit and outbox", async () => {
    const { service, audits, outbox, reviewInserts, queries } = harness()

    const review = await service.submitReview({
      ...clientActor(),
      rating: 5,
      comment: "  Great work  ",
    })

    expect(review).toMatchObject({
      id: REVIEW_ID,
      engagementId: ENGAGEMENT_ID,
      reviewerAccountId: CLIENT_ACCOUNT_ID,
      revieweeAccountId: PRO_ACCOUNT_ID,
      rating: 5,
      comment: "Great work",
      status: "SUBMITTED",
      revealedAt: null,
      moderatedAt: null,
      moderationReason: null,
      response: null,
    })
    expect(reviewInserts[0]).toEqual([
      ENGAGEMENT_ID,
      CLIENT_ACCOUNT_ID,
      PRO_ACCOUNT_ID,
      5,
      "Great work",
    ])
    expect(audits).toHaveLength(1)
    expect(audits[0]?.[4]).toBe(REVIEW_AUDIT_ACTIONS.submitted)
    expect(audits[0]?.[5]).toBe("service_review")
    expect(audits[0]?.[8]).toContain('"status":"SUBMITTED"')
    expect(outbox).toHaveLength(1)
    expect(outbox[0]?.[0]).toBe("review.submitted")
    expect(outbox[0]?.[1]).toBe("review")
    expect(outbox[0]?.[2]).toBe(REVIEW_ID)
    expect(JSON.parse(String(outbox[0]?.[3]))).toMatchObject({
      reviewId: REVIEW_ID,
      engagementId: ENGAGEMENT_ID,
      reviewerAccountId: CLIENT_ACCOUNT_ID,
      revieweeAccountId: PRO_ACCOUNT_ID,
      status: "SUBMITTED",
    })
    expect(
      queries.some(
        (query) =>
          query.text.includes("from services.reviews") &&
          query.text.includes("where engagement_id = $1 and reviewer_account_id = $2"),
      ),
    ).toBe(true)
  })

  it("reveals both reviews together when the second party submits, auditing and emitting outbox", async () => {
    const firstReview = reviewRow({
      id: REVIEW_ID,
      reviewer_account_id: CLIENT_ACCOUNT_ID,
      reviewee_account_id: PRO_ACCOUNT_ID,
      rating: 5,
      comment: "Great work",
    })
    const revealRows: RevealRow[] = [
      {
        review_id: REVIEW_ID,
        engagement_id: ENGAGEMENT_ID,
        reviewer_account_id: CLIENT_ACCOUNT_ID,
        reviewee_account_id: PRO_ACCOUNT_ID,
        revealed_at: new Date(NOW),
        trigger_reason: "BOTH_SUBMITTED",
      },
      {
        review_id: REVIEW_ID_2,
        engagement_id: ENGAGEMENT_ID,
        reviewer_account_id: PRO_ACCOUNT_ID,
        reviewee_account_id: CLIENT_ACCOUNT_ID,
        revealed_at: new Date(NOW),
        trigger_reason: "BOTH_SUBMITTED",
      },
    ]
    const { service, audits, outbox, reviewInserts } = harness({
      reviews: [firstReview],
      revealRows,
    })

    const review = await service.submitReview({
      ...proActor(),
      rating: 4,
      comment: "Good client",
    })

    expect(review.status).toBe("REVEALED")
    expect(review.revealedAt).toBe(NOW)
    expect(reviewInserts[0]?.slice(0, 3)).toEqual([
      ENGAGEMENT_ID,
      PRO_ACCOUNT_ID,
      CLIENT_ACCOUNT_ID,
    ])
    expect(audits.map((row) => row[4])).toEqual([
      REVIEW_AUDIT_ACTIONS.submitted,
      REVIEW_AUDIT_ACTIONS.revealed,
      REVIEW_AUDIT_ACTIONS.revealed,
    ])
    expect(audits[1]?.[0]).toBe("system")
    expect(audits[1]?.[8]).toContain("BOTH_SUBMITTED")
    expect(outbox.map((row) => row[0])).toEqual([
      "review.submitted",
      "review.revealed",
      "review.revealed",
    ])
    expect(JSON.parse(String(outbox[1]?.[3]))).toMatchObject({
      reviewId: REVIEW_ID,
      triggerReason: "BOTH_SUBMITTED",
    })
  })

  it("rejects any non-completed engagement", async () => {
    for (const status of ["PENDING_FUNDING", "ACTIVE", "CANCELLED", "DISPUTED"] as const) {
      const { service, reviewInserts, audits, outbox } = harness({
        engagement: engagementRow({ status }),
      })
      await expect(service.submitReview({ ...clientActor(), rating: 5 })).rejects.toMatchObject({
        code: "INVALID_STATE_TRANSITION",
        statusCode: 409,
      })
      expect(reviewInserts, status).toHaveLength(0)
      expect(audits, status).toHaveLength(0)
      expect(outbox, status).toHaveLength(0)
    }
  })

  it("rejects submissions after the 14-day window closes", async () => {
    const { service, reviewInserts } = harness({
      engagement: engagementRow({ review_window_closes_at: new Date(WINDOW_CLOSED) }),
    })
    await expect(service.submitReview({ ...clientActor(), rating: 5 })).rejects.toMatchObject({
      code: "INVALID_STATE_TRANSITION",
      statusCode: 409,
    })
    expect(reviewInserts).toHaveLength(0)

    const missingWindow = harness({
      engagement: engagementRow({ completed_at: null, review_window_closes_at: null }),
    })
    await expect(
      missingWindow.service.submitReview({ ...clientActor(), rating: 5 }),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })
  })

  it("rejects non-participants as not-found and duplicate reviews as conflict", async () => {
    const outsider = harness()
    await expect(
      outsider.service.submitReview({
        accountId: OTHER_ACCOUNT_ID,
        userId: OTHER_USER_ID,
        context: appContext,
        engagementId: ENGAGEMENT_ID,
        rating: 5,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const duplicate = harness({ existingReview: true })
    await expect(
      duplicate.service.submitReview({ ...clientActor(), rating: 5 }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    expect(duplicate.reviewInserts).toHaveLength(0)
  })

  it("rejects out-of-range ratings, unsafe comments and client-supplied authority", async () => {
    const { service, reviewInserts } = harness()

    for (const rating of [0, 6, 4.5, Number.NaN]) {
      await expect(service.submitReview({ ...clientActor(), rating })).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    for (const comment of [
      "x".repeat(2001),
      "bad\u0000text",
      "see private-documents copy",
      "https://bucket.test/x?X-Amz-Signature=abc",
      `services/${ENGAGEMENT_ID}/${PRO_ACCOUNT_ID}/${REVIEW_ID}`,
    ]) {
      await expect(
        service.submitReview({ ...clientActor(), rating: 5, comment }),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    expect(reviewInserts).toHaveLength(0)
  })
})

describe("services reviews service — double-blind visibility", () => {
  it("shows the caller their own review but hides a submitted counterparty review", async () => {
    const myReview = reviewRow({
      id: REVIEW_ID,
      reviewer_account_id: CLIENT_ACCOUNT_ID,
      reviewee_account_id: PRO_ACCOUNT_ID,
      status: "SUBMITTED",
    })
    const counterpartyHidden = reviewRow({
      id: REVIEW_ID_2,
      reviewer_account_id: PRO_ACCOUNT_ID,
      reviewee_account_id: CLIENT_ACCOUNT_ID,
      status: "SUBMITTED",
    })
    const { service } = harness({ reviews: [myReview, counterpartyHidden] })

    const view = await service.listEngagementReviews({
      accountId: CLIENT_ACCOUNT_ID,
      userId: CLIENT_USER_ID,
      context: appContext,
      engagementId: ENGAGEMENT_ID,
    })

    expect(view.engagementStatus).toBe("COMPLETED")
    expect(view.windowOpen).toBe(true)
    expect(view.canSubmit).toBe(false)
    expect(view.myReview?.id).toBe(REVIEW_ID)
    expect(view.counterpartyReview).toBeNull()
  })

  it("reveals the counterparty review after both submit and includes the response", async () => {
    const myReview = reviewRow({
      id: REVIEW_ID,
      reviewer_account_id: CLIENT_ACCOUNT_ID,
      reviewee_account_id: PRO_ACCOUNT_ID,
      status: "REVEALED",
      revealed_at: new Date(NOW),
    })
    const counterpartyReview = reviewRow({
      id: REVIEW_ID_2,
      reviewer_account_id: PRO_ACCOUNT_ID,
      reviewee_account_id: CLIENT_ACCOUNT_ID,
      status: "REVEALED",
      revealed_at: new Date(NOW),
      rating: 4,
      comment: "Good client",
      response_id: RESPONSE_ID,
      response_review_id: REVIEW_ID_2,
      response_responder_account_id: CLIENT_ACCOUNT_ID,
      response_body: "Thank you",
      response_created_at: new Date(NOW),
    })
    const { service } = harness({ reviews: [myReview, counterpartyReview] })

    const view = await service.listEngagementReviews({
      accountId: CLIENT_ACCOUNT_ID,
      userId: CLIENT_USER_ID,
      context: appContext,
      engagementId: ENGAGEMENT_ID,
    })

    expect(view.myReview?.status).toBe("REVEALED")
    expect(view.counterpartyReview).toMatchObject({
      id: REVIEW_ID_2,
      rating: 4,
      status: "REVEALED",
    })
    expect(view.counterpartyReview?.response).toMatchObject({
      id: RESPONSE_ID,
      body: "Thank you",
      responderAccountId: CLIENT_ACCOUNT_ID,
    })
  })

  it("evaluates due reveals on read and emits audit and outbox for window-closed reviews", async () => {
    const myReview = reviewRow({
      status: "SUBMITTED",
      revealed_at: null,
    })
    const revealRows: RevealRow[] = [
      {
        review_id: REVIEW_ID,
        engagement_id: ENGAGEMENT_ID,
        reviewer_account_id: CLIENT_ACCOUNT_ID,
        reviewee_account_id: PRO_ACCOUNT_ID,
        revealed_at: new Date(NOW),
        trigger_reason: "WINDOW_CLOSED",
      },
    ]
    const { service, audits, outbox } = harness({
      engagement: engagementRow({
        review_window_closes_at: new Date(WINDOW_CLOSED),
      }),
      reviews: [myReview],
      revealRows,
    })

    const view = await service.listEngagementReviews({
      accountId: PRO_ACCOUNT_ID,
      userId: PRO_USER_ID,
      context: appContext,
      engagementId: ENGAGEMENT_ID,
    })

    expect(view.windowOpen).toBe(false)
    expect(view.canSubmit).toBe(false)
    expect(view.counterpartyReview).toMatchObject({
      id: REVIEW_ID,
      status: "REVEALED",
    })
    expect(audits).toHaveLength(1)
    expect(audits[0]?.[4]).toBe(REVIEW_AUDIT_ACTIONS.revealed)
    expect(audits[0]?.[8]).toContain("WINDOW_CLOSED")
    expect(outbox[0]?.[0]).toBe("review.revealed")
    expect(JSON.parse(String(outbox[0]?.[3]))).toMatchObject({
      triggerReason: "WINDOW_CLOSED",
    })
  })

  it("allows submission when the engagement is completed, the window is open and no review exists", async () => {
    const { service } = harness()
    const view = await service.listEngagementReviews({
      accountId: CLIENT_ACCOUNT_ID,
      userId: CLIENT_USER_ID,
      context: appContext,
      engagementId: ENGAGEMENT_ID,
    })
    expect(view.myReview).toBeNull()
    expect(view.counterpartyReview).toBeNull()
    expect(view.canSubmit).toBe(true)
    expect(view.windowOpen).toBe(true)
  })

  it("returns not-found to non-participants", async () => {
    const { service } = harness()
    await expect(
      service.listEngagementReviews({
        accountId: OTHER_ACCOUNT_ID,
        userId: OTHER_USER_ID,
        context: appContext,
        engagementId: ENGAGEMENT_ID,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })
})

describe("services reviews service — responses", () => {
  it("lets the reviewed party post one immutable response to a revealed review", async () => {
    const review = reviewRow({
      id: REVIEW_ID,
      reviewer_account_id: CLIENT_ACCOUNT_ID,
      reviewee_account_id: PRO_ACCOUNT_ID,
      status: "REVEALED",
      revealed_at: new Date(NOW),
    })
    const { service, audits, outbox, responseInserts } = harness({
      reviewById: new Map([[REVIEW_ID, review]]),
    })

    const response = await service.postReviewResponse({
      ...proActor(),
      reviewId: REVIEW_ID,
      body: "  Thank you  ",
    })

    expect(response).toMatchObject({
      id: RESPONSE_ID,
      reviewId: REVIEW_ID,
      responderAccountId: PRO_ACCOUNT_ID,
      body: "Thank you",
    })
    expect(responseInserts[0]).toEqual([REVIEW_ID, PRO_ACCOUNT_ID, "Thank you"])
    expect(audits[0]?.[4]).toBe(REVIEW_AUDIT_ACTIONS.responsePosted)
    expect(audits[0]?.[5]).toBe("service_review_response")
    expect(outbox[0]?.[0]).toBe("review.response_posted")
    expect(JSON.parse(String(outbox[0]?.[3]))).toMatchObject({
      responseId: RESPONSE_ID,
      reviewId: REVIEW_ID,
      responderAccountId: PRO_ACCOUNT_ID,
      reviewerAccountId: CLIENT_ACCOUNT_ID,
    })
  })

  it("denies responses before reveal, from the reviewer, from outsiders and duplicates", async () => {
    const hidden = harness({
      reviewById: new Map(),
    })
    const missingError = await hidden.service
      .postReviewResponse({
        ...proActor(),
        reviewId: REVIEW_ID,
        body: "Thank you",
      })
      .then(
        () => null,
        (error: unknown) => error as { code: string; statusCode: number; message: string },
      )
    expect(missingError).toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const revealed = reviewRow({
      status: "REVEALED",
      revealed_at: new Date(NOW),
    })
    const reviewer = harness({ reviewById: new Map([[REVIEW_ID, revealed]]) })
    await expect(
      reviewer.service.postReviewResponse({
        ...clientActor(),
        reviewId: REVIEW_ID,
        body: "Thank you",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })

    const outsider = harness({ reviewById: new Map([[REVIEW_ID, revealed]]) })
    const outsiderError = await outsider.service
      .postReviewResponse({
        accountId: OTHER_ACCOUNT_ID,
        userId: OTHER_USER_ID,
        context: appContext,
        reviewId: REVIEW_ID,
        body: "Thank you",
      })
      .then(
        () => null,
        (error: unknown) => error as { code: string; statusCode: number; message: string },
      )
    expect(outsiderError).toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    expect(outsiderError?.message).toBe(missingError?.message)
    expect(
      outsider.queries.some(
        (query) =>
          query.text.includes("from services.engagements") &&
          query.text.includes("client_account_id = $2 or professional_account_id = $2"),
      ),
    ).toBe(true)

    const duplicate = harness({
      reviewById: new Map([[REVIEW_ID, revealed]]),
      existingResponse: true,
    })
    await expect(
      duplicate.service.postReviewResponse({
        ...proActor(),
        reviewId: REVIEW_ID,
        body: "Second response",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    expect(duplicate.responseInserts).toHaveLength(0)
  })

  it("validates response body content", async () => {
    const review = reviewRow({ status: "REVEALED", revealed_at: new Date(NOW) })
    const { service, responseInserts } = harness({
      reviewById: new Map([[REVIEW_ID, review]]),
    })
    for (const body of ["   ", "x".repeat(2001), "see private-documents", "bad\u0000text"]) {
      await expect(
        service.postReviewResponse({ ...proActor(), reviewId: REVIEW_ID, body }),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    expect(responseInserts).toHaveLength(0)
  })
})

describe("services reviews service — moderation and aggregates", () => {
  it("moderates a review with admin.dispute.resolve, reason, audit and outbox", async () => {
    const review = reviewRow({ status: "REVEALED", revealed_at: new Date(NOW) })
    const { service, audits, outbox, moderationCalls } = harness({
      reviewById: new Map([[REVIEW_ID, review]]),
      adminPermissions: ["admin.dispute.resolve"],
    })

    const moderated = await service.moderateReview({
      accountId: OTHER_ACCOUNT_ID,
      userId: ADMIN_USER_ID,
      context: controlContext,
      reviewId: REVIEW_ID,
      reason: "  Policy breach  ",
    })

    expect(moderated).toMatchObject({
      id: REVIEW_ID,
      status: "MODERATED",
      moderationReason: "Policy breach",
    })
    expect(moderationCalls[0]).toEqual([ADMIN_USER_ID, REVIEW_ID, "Policy breach"])
    expect(audits).toHaveLength(1)
    expect(audits[0]?.[4]).toBe(REVIEW_AUDIT_ACTIONS.moderated)
    expect(audits[0]?.[5]).toBe("service_review")
    expect(audits[0]?.[13]).toBe("Policy breach")
    expect(audits[0]?.[15]).toBe("admin.dispute.resolve")
    expect(outbox[0]?.[0]).toBe("review.moderated")
    expect(JSON.parse(String(outbox[0]?.[3]))).toMatchObject({
      reviewId: REVIEW_ID,
      status: "MODERATED",
    })
  })

  it("denies moderation without admin.dispute.resolve or outside the control portal", async () => {
    const review = reviewRow({ status: "REVEALED", revealed_at: new Date(NOW) })
    const noPermission = harness({ reviewById: new Map([[REVIEW_ID, review]]) })
    await expect(
      noPermission.service.moderateReview({
        accountId: OTHER_ACCOUNT_ID,
        userId: ADMIN_USER_ID,
        context: controlContext,
        reviewId: REVIEW_ID,
        reason: "Policy breach",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    expect(noPermission.moderationCalls).toHaveLength(0)

    const wrongAudience = harness({
      reviewById: new Map([[REVIEW_ID, review]]),
      adminPermissions: ["admin.dispute.resolve"],
    })
    await expect(
      wrongAudience.service.moderateReview({
        accountId: OTHER_ACCOUNT_ID,
        userId: ADMIN_USER_ID,
        context: appContext,
        reviewId: REVIEW_ID,
        reason: "Policy breach",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
  })

  it("treats repeated moderation as a no-op and validates the reason", async () => {
    const review = reviewRow({
      status: "MODERATED",
      moderated_at: new Date(NOW),
      moderation_reason: "Policy breach",
    })
    const { service, audits, outbox } = harness({
      reviewById: new Map([[REVIEW_ID, review]]),
      adminPermissions: ["admin.dispute.resolve"],
    })
    const view = await service.moderateReview({
      accountId: OTHER_ACCOUNT_ID,
      userId: ADMIN_USER_ID,
      context: controlContext,
      reviewId: REVIEW_ID,
      reason: "Policy breach again",
    })
    expect(view.status).toBe("MODERATED")
    expect(audits).toHaveLength(0)
    expect(outbox).toHaveLength(0)

    const invalid = harness({
      reviewById: new Map([[REVIEW_ID, review]]),
      adminPermissions: ["admin.dispute.resolve"],
    })
    for (const reason of ["  ", "no", "x".repeat(1001)]) {
      await expect(
        invalid.service.moderateReview({
          accountId: OTHER_ACCOUNT_ID,
          userId: ADMIN_USER_ID,
          context: controlContext,
          reviewId: REVIEW_ID,
          reason,
        }),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    expect(invalid.moderationCalls).toHaveLength(0)
  })

  it("maps a missing review and database errors from moderation", async () => {
    const missing = harness({
      adminPermissions: ["admin.dispute.resolve"],
      moderationError: { code: "P0002" },
    })
    await expect(
      missing.service.moderateReview({
        accountId: OTHER_ACCOUNT_ID,
        userId: ADMIN_USER_ID,
        context: controlContext,
        reviewId: REVIEW_ID,
        reason: "Policy breach",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("computes rating summaries from the server-side revealed-review read model", async () => {
    const { service, queries } = harness({
      ratingRow: {
        reviewee_account_id: PRO_ACCOUNT_ID,
        review_count: 3,
        rating_average: "4.67",
      },
    })

    const summary = await service.getRatingSummary({
      accountId: CLIENT_ACCOUNT_ID,
      userId: CLIENT_USER_ID,
      context: appContext,
      revieweeAccountId: PRO_ACCOUNT_ID,
    })

    expect(summary).toEqual({
      accountId: PRO_ACCOUNT_ID,
      reviewCount: 3,
      ratingAverage: 4.67,
    })
    expect(queries.some((query) => query.text.includes("services.public_rating_summary"))).toBe(
      true,
    )
  })

  it("returns zero count and null average when there are no revealed reviews and rejects bad ids", async () => {
    const { service } = harness({ ratingRow: null })
    await expect(
      service.getRatingSummary({
        accountId: CLIENT_ACCOUNT_ID,
        userId: CLIENT_USER_ID,
        context: appContext,
        revieweeAccountId: PRO_ACCOUNT_ID,
      }),
    ).resolves.toEqual({
      accountId: PRO_ACCOUNT_ID,
      reviewCount: 0,
      ratingAverage: null,
    })
    await expect(
      service.getRatingSummary({
        accountId: CLIENT_ACCOUNT_ID,
        userId: CLIENT_USER_ID,
        context: appContext,
        revieweeAccountId: "not-a-uuid",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("declares every review audit action in the platform catalogue", () => {
    for (const action of Object.values(REVIEW_AUDIT_ACTIONS)) {
      expect(findEp02AuditAction(action), action).toBeDefined()
    }
  })
})
