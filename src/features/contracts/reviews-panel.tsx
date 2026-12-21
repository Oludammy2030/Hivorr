import { useState } from "react"

import { MessageSquare, Star } from "lucide-react"
import { useQueryClient } from "@tanstack/react-query"

import { colorTokens, fontTokens } from "@hivorr/design"
import type { Engagement, EngagementReviews } from "@hivorr/shared"

import { denialFrom } from "../finance/action-dialog"
import type { DenialCopy } from "../finance/denials"
import { apiClient } from "../identity/client"
import { expectResult } from "../hire/result"
import {
  Card,
  DenialNotice,
  EmptyState,
  InfoNote,
  SectionHeader,
  StatusFor,
  TextAreaField,
  formatDateTime,
  useBreakpoint,
} from "../hire/ui"
import { AccentButton, type ContractRole } from "./ui"

const RATING_OPTIONS = [5, 4, 3, 2, 1] as const

export function ReviewsPanel({
  role,
  engagement,
  reviews,
  loading = false,
  denial,
  onRefresh,
}: {
  readonly role: ContractRole
  readonly engagement: Engagement
  readonly reviews?: EngagementReviews
  readonly loading?: boolean
  readonly denial?: DenialCopy
  readonly onRefresh: () => void
}) {
  const { isDesktop } = useBreakpoint()
  const queryClient = useQueryClient()
  const [rating, setRating] = useState<number>(5)
  const [comment, setComment] = useState("")
  const [submitBusy, setSubmitBusy] = useState(false)
  const [submitDenial, setSubmitDenial] = useState<DenialCopy | undefined>()
  const [submitNotice, setSubmitNotice] = useState<string | undefined>()
  const [responseBody, setResponseBody] = useState("")
  const [responseBusy, setResponseBusy] = useState(false)
  const [responseDenial, setResponseDenial] = useState<DenialCopy | undefined>()
  const [responseNotice, setResponseNotice] = useState<string | undefined>()

  async function refreshAll() {
    await queryClient.invalidateQueries({ queryKey: ["contracts"] })
    onRefresh()
  }

  async function submitReview() {
    setSubmitBusy(true)
    setSubmitDenial(undefined)
    setSubmitNotice(undefined)
    try {
      expectResult(
        await apiClient.submitReview(
          { id: engagement.id },
          { rating, ...(comment.trim() ? { comment: comment.trim() } : {}) },
        ),
      )
      await refreshAll()
      setComment("")
      setRating(5)
      setSubmitNotice("Review submitted. Double-blind reveal rules are applied by the server.")
    } catch (error) {
      setSubmitDenial(denialFrom(error))
    } finally {
      setSubmitBusy(false)
    }
  }

  async function postResponse() {
    if (!reviews?.counterpartyReview) return
    setResponseBusy(true)
    setResponseDenial(undefined)
    setResponseNotice(undefined)
    try {
      expectResult(
        await apiClient.postReviewResponse(
          { reviewId: reviews.counterpartyReview.id },
          { body: responseBody.trim() },
        ),
      )
      await refreshAll()
      setResponseBody("")
      setResponseNotice("Response posted.")
    } catch (error) {
      setResponseDenial(denialFrom(error))
    } finally {
      setResponseBusy(false)
    }
  }

  if (engagement.status !== "COMPLETED") {
    return (
      <div>
        {denial ? <DenialNotice denial={denial} /> : null}
        <Card>
          <EmptyState
            icon={<Star size={22} color={colorTokens.gray} />}
            title="Reviews open after completion"
            description="Once all milestones are settled and the engagement is completed, both parties can submit a double-blind review during the review window."
          />
        </Card>
      </div>
    )
  }

  if (loading) {
    return (
      <div>
        {denial ? <DenialNotice denial={denial} /> : null}
        <p role="status" style={{ color: colorTokens.gray, fontSize: 12 }}>
          Loading reviews…
        </p>
      </div>
    )
  }

  if (!reviews) {
    return (
      <div>
        {denial ? <DenialNotice denial={denial} /> : null}
        <Card>
          <EmptyState
            icon={<Star size={22} color={colorTokens.gray} />}
            title="Review state not loaded"
            description="The server returns the review window and reveal state for completed engagements."
          />
        </Card>
      </div>
    )
  }

  const counterparty = reviews.counterpartyReview

  return (
    <div>
      {denial ? <DenialNotice denial={denial} /> : null}
      {submitNotice ? (
        <p role="status" style={{ fontSize: 12, color: colorTokens.success, marginBottom: 12 }}>
          {submitNotice}
        </p>
      ) : null}
      {responseNotice ? (
        <p role="status" style={{ fontSize: 12, color: colorTokens.success, marginBottom: 12 }}>
          {responseNotice}
        </p>
      ) : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "minmax(0, 1fr) 320px" : "1fr",
          gap: 18,
          alignItems: "start",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
          {reviews.canSubmit ? (
            <Card>
              <SectionHeader
                title="Submit your review"
                description="Double-blind until both parties submit or the review window closes"
              />
              {submitDenial ? <DenialNotice denial={submitDenial} /> : null}
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div>
                  <p
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: colorTokens.body,
                      marginBottom: 6,
                    }}
                  >
                    Rating *
                  </p>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {RATING_OPTIONS.map((value) => {
                      const active = rating === value
                      return (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={active}
                          aria-label={`${value} star${value === 1 ? "" : "s"}`}
                          onClick={() => setRating(value)}
                          style={{
                            padding: "7px 12px",
                            borderRadius: 10,
                            border: `1.5px solid ${active ? colorTokens.success : colorTokens.border}`,
                            background: active ? colorTokens.successTint : colorTokens.surface,
                            color: active ? colorTokens.success : colorTokens.gray,
                            fontWeight: 700,
                            fontSize: 12,
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                          }}
                        >
                          <Star size={12} />
                          {value}
                        </button>
                      )
                    })}
                  </div>
                </div>
                <TextAreaField
                  label="Comment (optional)"
                  value={comment}
                  onChange={setComment}
                  placeholder="Share what went well or what could be improved."
                  rows={3}
                  disabled={submitBusy}
                />
                <div>
                  <AccentButton
                    role={role}
                    onClick={() => void submitReview()}
                    disabled={submitBusy}
                    icon={<Star size={14} />}
                  >
                    {submitBusy ? "Submitting…" : "Submit review"}
                  </AccentButton>
                </div>
              </div>
            </Card>
          ) : reviews.myReview === null ? (
            <Card>
              <InfoNote tone="attention" icon={<Star size={16} />} title="Review window is closed">
                The review window for this engagement has closed and no review was submitted.
              </InfoNote>
            </Card>
          ) : null}

          {reviews.myReview ? (
            <Card>
              <SectionHeader
                title="Your review"
                action={<StatusFor value={reviews.myReview.status} />}
              />
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
                <Star size={14} color={colorTokens.attention} />
                <span
                  style={{
                    fontFamily: fontTokens.display,
                    fontWeight: 800,
                    fontSize: 14,
                    color: colorTokens.ink,
                  }}
                >
                  {reviews.myReview.rating} / 5
                </span>
                <span style={{ fontSize: 11, color: colorTokens.mutedText }}>
                  {formatDateTime(reviews.myReview.createdAt)}
                </span>
              </div>
              {reviews.myReview.comment ? (
                <p style={{ fontSize: 13, color: colorTokens.bodySoft, lineHeight: 1.6 }}>
                  {reviews.myReview.comment}
                </p>
              ) : (
                <p style={{ fontSize: 12, color: colorTokens.mutedText }}>No comment.</p>
              )}
              {reviews.myReview.status === "SUBMITTED" ? (
                <p
                  style={{
                    fontSize: 11,
                    color: colorTokens.mutedText,
                    lineHeight: 1.5,
                    marginTop: 8,
                  }}
                >
                  Double-blind: this review stays hidden from the other party until both reviews are
                  submitted or the review window closes.
                </p>
              ) : null}
              {reviews.myReview.status === "MODERATED" ? (
                <p style={{ fontSize: 11, color: colorTokens.attention, marginTop: 8 }}>
                  Moderated:{" "}
                  {reviews.myReview.moderationReason ?? "moderation recorded by the server"}
                </p>
              ) : null}
              {reviews.myReview.response ? (
                <div
                  style={{
                    marginTop: 12,
                    background: colorTokens.surfaceSubtle,
                    borderRadius: 12,
                    padding: 12,
                  }}
                >
                  <p style={{ fontSize: 11, fontWeight: 700, color: colorTokens.mutedText }}>
                    RESPONSE FROM THE OTHER PARTY
                  </p>
                  <p
                    style={{
                      fontSize: 12,
                      color: colorTokens.bodySoft,
                      lineHeight: 1.55,
                      marginTop: 5,
                    }}
                  >
                    {reviews.myReview.response.body}
                  </p>
                </div>
              ) : null}
            </Card>
          ) : null}

          {counterparty ? (
            <Card>
              <SectionHeader
                title="Review from the other party"
                action={<StatusFor value={counterparty.status} />}
              />
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
                <Star size={14} color={colorTokens.attention} />
                <span
                  style={{
                    fontFamily: fontTokens.display,
                    fontWeight: 800,
                    fontSize: 14,
                    color: colorTokens.ink,
                  }}
                >
                  {counterparty.rating} / 5
                </span>
                <span style={{ fontSize: 11, color: colorTokens.mutedText }}>
                  Revealed{" "}
                  {counterparty.revealedAt
                    ? formatDateTime(counterparty.revealedAt)
                    : "by the server"}
                </span>
              </div>
              {counterparty.comment ? (
                <p style={{ fontSize: 13, color: colorTokens.bodySoft, lineHeight: 1.6 }}>
                  {counterparty.comment}
                </p>
              ) : (
                <p style={{ fontSize: 12, color: colorTokens.mutedText }}>No comment.</p>
              )}
              {counterparty.response ? (
                <div
                  style={{
                    marginTop: 12,
                    background: colorTokens.surfaceSubtle,
                    borderRadius: 12,
                    padding: 12,
                  }}
                >
                  <p style={{ fontSize: 11, fontWeight: 700, color: colorTokens.mutedText }}>
                    YOUR RESPONSE
                  </p>
                  <p
                    style={{
                      fontSize: 12,
                      color: colorTokens.bodySoft,
                      lineHeight: 1.55,
                      marginTop: 5,
                    }}
                  >
                    {counterparty.response.body}
                  </p>
                </div>
              ) : counterparty.status === "REVEALED" ? (
                <div
                  style={{
                    marginTop: 12,
                    paddingTop: 12,
                    borderTop: `1px solid ${colorTokens.border}`,
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                  }}
                >
                  {responseDenial ? <DenialNotice denial={responseDenial} /> : null}
                  <TextAreaField
                    label="Post a response"
                    value={responseBody}
                    onChange={setResponseBody}
                    placeholder="Write one response to this revealed review."
                    rows={3}
                    disabled={responseBusy}
                  />
                  <div>
                    <AccentButton
                      role={role}
                      variant="secondary"
                      onClick={() => void postResponse()}
                      disabled={responseBusy}
                      icon={<MessageSquare size={14} />}
                    >
                      {responseBusy ? "Posting…" : "Post response"}
                    </AccentButton>
                  </div>
                </div>
              ) : null}
            </Card>
          ) : reviews.myReview ? (
            <Card>
              <p style={{ fontSize: 12, color: colorTokens.gray, lineHeight: 1.6 }}>
                The other party's review is not visible yet. Under the double-blind rule it is
                revealed only when both parties submit or the review window closes.
              </p>
            </Card>
          ) : null}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Card>
            <SectionHeader title="Review window" />
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontSize: 12, color: colorTokens.gray }}>Window</span>
                <span style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                  {reviews.windowOpen ? "Open" : "Closed"}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontSize: 12, color: colorTokens.gray }}>Closes</span>
                <span style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                  {reviews.reviewWindowClosesAt
                    ? formatDateTime(reviews.reviewWindowClosesAt)
                    : "Not recorded"}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontSize: 12, color: colorTokens.gray }}>Completed</span>
                <span style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                  {reviews.completedAt ? formatDateTime(reviews.completedAt) : "Not recorded"}
                </span>
              </div>
            </div>
          </Card>

          <InfoNote tone="success" icon={<Star size={16} />} title="Server-enforced review rules">
            Ratings are 1–5, one review per party per completed engagement. Reveal timing,
            moderation and the one-response rule are decided by the server; this screen only
            displays the server's review state.
          </InfoNote>
        </div>
      </div>
    </div>
  )
}
