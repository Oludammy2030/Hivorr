import { useState } from "react"

import { MessageSquare, Star } from "lucide-react"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import {
  Button,
  Card,
  DenialNotice,
  EmptyState,
  InfoNote,
  Pill,
  SectionHeader,
  SelectField,
  StatusFor,
  TextAreaField,
  colorTokens,
  fontTokens,
  formatDateTime,
  useBreakpoint,
} from "@hivorr/design"
import {
  COMMERCE_RATING_COMMENT_MAX_LENGTH,
  COMMERCE_RATING_RESPONSE_MAX_LENGTH,
  denialFor,
  type CommerceRatingDetail,
  type CommerceRatingRole,
  type CommerceRatingsView,
  type DenialCopy,
} from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"

import {
  CommerceBodyText,
  CommerceDetailRow,
  commercePalette,
  ratingRoleLabel,
  type CommerceTone,
} from "./ui"

const RATING_OPTIONS = [5, 4, 3, 2, 1] as const

export interface CommerceRatingSubmission {
  readonly targetRole: CommerceRatingRole
  readonly rating: number
  readonly comment?: string
}

export interface CommerceRatingsPanelProps {
  readonly view?: CommerceRatingsView
  readonly loading?: boolean
  readonly denial?: DenialCopy
  readonly tone?: CommerceTone
  readonly onRetry?: () => void
  readonly onSubmit: (input: CommerceRatingSubmission) => Promise<DenialCopy | undefined>
  readonly onRespond: (ratingId: string, body: string) => Promise<DenialCopy | undefined>
}

function RatingDetail({
  rating,
  direction,
  responseDraft,
  responseBusy,
  responseDenial,
  onResponseDraftChange,
  onRespond,
}: {
  readonly rating: CommerceRatingDetail
  readonly direction: "mine" | "received"
  readonly responseDraft: string
  readonly responseBusy: boolean
  readonly responseDenial?: DenialCopy
  readonly onResponseDraftChange: (value: string) => void
  readonly onRespond: () => void
}) {
  const counterpartyRole = direction === "mine" ? rating.targetRole : rating.raterRole
  const canRespond =
    direction === "received" && rating.status === "REVEALED" && rating.response === null
  return (
    <article
      aria-label={
        direction === "mine"
          ? `Your rating of the ${ratingRoleLabel(counterpartyRole)}`
          : `Rating from the ${ratingRoleLabel(counterpartyRole)}`
      }
      style={{
        background: colorTokens.surfaceSubtle,
        borderRadius: 14,
        padding: 14,
        border: `1px solid ${colorTokens.border}`,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: 10,
          alignItems: "flex-start",
          flexWrap: "wrap",
        }}
      >
        <div style={{ minWidth: 0 }}>
          <p style={{ fontSize: 12, fontWeight: 800, color: colorTokens.ink }}>
            {direction === "mine"
              ? `Your rating of the ${ratingRoleLabel(counterpartyRole).toLowerCase()}`
              : `Rating from the ${ratingRoleLabel(counterpartyRole).toLowerCase()}`}
          </p>
          <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 3 }}>
            Submitted {formatDateTime(rating.createdAt)}
            {rating.revealedAt ? ` · Revealed ${formatDateTime(rating.revealedAt)}` : ""}
          </p>
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              padding: "4px 8px",
              borderRadius: 9,
              background: colorTokens.attentionTint,
              color: colorTokens.attention,
              fontFamily: fontTokens.display,
              fontSize: 12,
              fontWeight: 800,
            }}
          >
            <Star size={12} />
            {String(rating.rating)} / 5
          </span>
          <StatusFor value={rating.status} />
        </div>
      </div>

      {rating.comment ? (
        <div style={{ marginTop: 10 }}>
          <CommerceBodyText>{rating.comment}</CommerceBodyText>
        </div>
      ) : (
        <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 8 }}>No comment.</p>
      )}

      {rating.status === "SUBMITTED" ? (
        <p
          style={{
            fontSize: 11,
            color: colorTokens.mutedText,
            lineHeight: 1.55,
            marginTop: 8,
          }}
        >
          Double-blind: this rating stays hidden from the other party until both sides submit or the
          review window closes.
        </p>
      ) : null}
      {rating.status === "MODERATED" ? (
        <p style={{ fontSize: 11, color: colorTokens.attention, marginTop: 8, lineHeight: 1.5 }}>
          Moderated: {rating.moderationReason ?? "moderation recorded by the server"}
        </p>
      ) : null}

      {rating.response ? (
        <div
          style={{
            marginTop: 12,
            paddingTop: 12,
            borderTop: `1px solid ${colorTokens.border}`,
          }}
        >
          <p style={{ fontSize: 10, fontWeight: 800, color: colorTokens.mutedText }}>
            {direction === "received" ? "YOUR RESPONSE" : "RESPONSE FROM THE REVIEWED PARTY"}
          </p>
          <div style={{ marginTop: 5 }}>
            <CommerceBodyText>{rating.response.body}</CommerceBodyText>
          </div>
          <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 4 }}>
            Posted {formatDateTime(rating.response.createdAt)}
          </p>
        </div>
      ) : null}

      {canRespond ? (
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
            label="Post one response"
            value={responseDraft}
            onChange={onResponseDraftChange}
            placeholder="Respond once to this revealed rating."
            rows={3}
            disabled={responseBusy}
          />
          <div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onRespond}
              disabled={responseBusy}
              icon={<MessageSquare size={13} />}
            >
              {responseBusy ? "Posting…" : "Post response"}
            </Button>
          </div>
          <p style={{ fontSize: 10, color: colorTokens.mutedText, lineHeight: 1.5 }}>
            One immutable response is allowed per revealed rating. Uploaded responses cannot be
            edited or deleted.
          </p>
        </div>
      ) : null}
    </article>
  )
}

export function CommerceRatingsPanel({
  view,
  loading = false,
  denial,
  tone = "brand",
  onRetry,
  onSubmit,
  onRespond,
}: CommerceRatingsPanelProps) {
  const { isDesktop } = useBreakpoint()
  const palette = commercePalette(tone)
  const [selectedRole, setSelectedRole] = useState<CommerceRatingRole | "">("")
  const [rating, setRating] = useState(5)
  const [comment, setComment] = useState("")
  const [submitBusy, setSubmitBusy] = useState(false)
  const [submitDenial, setSubmitDenial] = useState<DenialCopy | undefined>()
  const [submitNotice, setSubmitNotice] = useState<string | undefined>()
  const [responseDrafts, setResponseDrafts] = useState<Readonly<Record<string, string>>>({})
  const [responseBusyId, setResponseBusyId] = useState<string | undefined>()
  const [responseDenial, setResponseDenial] = useState<
    { readonly ratingId: string; readonly denial: DenialCopy } | undefined
  >()
  const [responseNotice, setResponseNotice] = useState<string | undefined>()

  if (loading && !view) {
    return (
      <Card>
        <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
          Loading ratings…
        </p>
      </Card>
    )
  }

  if (!view) {
    return (
      <div>
        {denial ? (
          <div style={{ marginBottom: 12 }}>
            <DenialNotice denial={denial} />
          </div>
        ) : null}
        <Card>
          <EmptyState
            icon={<Star size={22} color={palette.accent} />}
            title="Rating state not available"
            description="The server returns the double-blind rating window and permitted rating targets for completed orders and errands."
            action={
              onRetry ? (
                <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
                  Retry
                </Button>
              ) : undefined
            }
          />
        </Card>
      </div>
    )
  }

  const availableRoles = view.availableTargetRoles
  const effectiveRole =
    selectedRole && availableRoles.includes(selectedRole) ? selectedRole : (availableRoles[0] ?? "")
  const visibleReceivedRatings = view.receivedRatings.filter((item) => item.status === "REVEALED")

  async function submitRating() {
    if (!view?.windowOpen || !view.canSubmit || !effectiveRole || submitBusy) return
    setSubmitBusy(true)
    setSubmitDenial(undefined)
    setSubmitNotice(undefined)
    try {
      const trimmed = comment.trim()
      if (trimmed.length > COMMERCE_RATING_COMMENT_MAX_LENGTH) {
        setSubmitDenial(
          denialFor(
            "VALIDATION_FAILED",
            `Keep the comment within ${COMMERCE_RATING_COMMENT_MAX_LENGTH} characters.`,
          ),
        )
        return
      }
      const denialResult = await onSubmit({
        targetRole: effectiveRole,
        rating,
        ...(trimmed ? { comment: trimmed } : {}),
      })
      if (denialResult) {
        setSubmitDenial(denialResult)
      } else {
        setComment("")
        setRating(5)
        setSubmitNotice(
          "Rating submitted. Double-blind reveal timing and moderation are applied by the server.",
        )
      }
    } finally {
      setSubmitBusy(false)
    }
  }

  async function postResponse(ratingId: string) {
    if (responseBusyId) return
    const body = (responseDrafts[ratingId] ?? "").trim()
    if (!body) {
      setResponseDenial({
        ratingId,
        denial: denialFor("VALIDATION_FAILED", "Write a response before posting."),
      })
      return
    }
    if (body.length > COMMERCE_RATING_RESPONSE_MAX_LENGTH) {
      setResponseDenial({
        ratingId,
        denial: denialFor(
          "VALIDATION_FAILED",
          `Keep the response within ${COMMERCE_RATING_RESPONSE_MAX_LENGTH} characters.`,
        ),
      })
      return
    }
    setResponseBusyId(ratingId)
    setResponseDenial(undefined)
    setResponseNotice(undefined)
    try {
      const denialResult = await onRespond(ratingId, body)
      if (denialResult) {
        setResponseDenial({ ratingId, denial: denialResult })
      } else {
        setResponseDrafts((current) => ({ ...current, [ratingId]: "" }))
        setResponseNotice("Response posted. Responses are immutable.")
      }
    } finally {
      setResponseBusyId(undefined)
    }
  }

  return (
    <div>
      {denial ? (
        <div style={{ marginBottom: 12 }}>
          <DenialNotice denial={denial} />
          {onRetry ? (
            <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
              Retry
            </Button>
          ) : null}
        </div>
      ) : null}
      {submitNotice ? (
        <p role="status" style={{ fontSize: 12, color: colorTokens.success, marginBottom: 10 }}>
          {submitNotice}
        </p>
      ) : null}
      {responseNotice ? (
        <p role="status" style={{ fontSize: 12, color: colorTokens.success, marginBottom: 10 }}>
          {responseNotice}
        </p>
      ) : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "minmax(0, 1fr) 290px" : "1fr",
          gap: 16,
          alignItems: "start",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
          {view.windowOpen && view.canSubmit && availableRoles.length > 0 ? (
            <div
              style={{
                background: colorTokens.surfaceMuted,
                borderRadius: 14,
                padding: 14,
              }}
            >
              <SectionHeader
                title="Submit a rating"
                description="Completed transactions only · one rating per target role · 14-day window"
              />
              {submitDenial ? <DenialNotice denial={submitDenial} /> : null}
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <SelectField
                  label="Rate which party?"
                  value={effectiveRole}
                  onChange={(value) => setSelectedRole(value as CommerceRatingRole)}
                  options={availableRoles.map((role) => ({
                    value: role,
                    label: ratingRoleLabel(role),
                  }))}
                  emptyLabel="Select a party"
                  disabled={submitBusy}
                />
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
                          disabled={submitBusy}
                          onClick={() => setRating(value)}
                          style={{
                            padding: "7px 12px",
                            borderRadius: 10,
                            border: `1.5px solid ${active ? palette.accent : colorTokens.border}`,
                            background: active ? palette.tint : colorTokens.surface,
                            color: active ? palette.accent : colorTokens.gray,
                            fontWeight: 700,
                            fontSize: 12,
                            cursor: submitBusy ? "default" : "pointer",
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
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <Button
                    type="button"
                    onClick={() => void submitRating()}
                    disabled={submitBusy || !effectiveRole}
                    icon={<Star size={14} color={colorTokens.surface} />}
                  >
                    {submitBusy ? "Submitting…" : "Submit rating"}
                  </Button>
                  <p style={{ fontSize: 10, color: colorTokens.mutedText, lineHeight: 1.5 }}>
                    Ratings are immutable. Never include addresses, contacts, private evidence
                    references or personal data.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <InfoNote tone="attention" icon={<Star size={16} />} title="No rating can be submitted">
              {view.completedAt === null
                ? "Ratings open only after the order or errand is completed. The server returns the rating window for completed transactions."
                : view.windowOpen
                  ? "You have already rated every permitted party for this transaction, or no permitted rating target remains."
                  : "The review window for this transaction is closed. Existing ratings remain visible when the server reveals them."}
            </InfoNote>
          )}

          {view.myRatings.length > 0 ? (
            <div>
              <p
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  color: colorTokens.ink,
                  marginBottom: 8,
                }}
              >
                Your ratings
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {view.myRatings.map((item) => (
                  <RatingDetail
                    key={item.id}
                    rating={item}
                    direction="mine"
                    responseDraft=""
                    responseBusy={false}
                    onResponseDraftChange={() => undefined}
                    onRespond={() => undefined}
                  />
                ))}
              </div>
            </div>
          ) : null}

          <div>
            <p
              style={{
                fontSize: 12,
                fontWeight: 800,
                color: colorTokens.ink,
                marginBottom: 8,
              }}
            >
              Ratings received
            </p>
            {visibleReceivedRatings.length > 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {visibleReceivedRatings.map((item) => (
                  <RatingDetail
                    key={item.id}
                    rating={item}
                    direction="received"
                    responseDraft={responseDrafts[item.id] ?? ""}
                    responseBusy={responseBusyId === item.id}
                    responseDenial={
                      responseDenial?.ratingId === item.id ? responseDenial.denial : undefined
                    }
                    onResponseDraftChange={(value) => {
                      setResponseDrafts((current) => ({ ...current, [item.id]: value }))
                      setResponseDenial(undefined)
                    }}
                    onRespond={() => void postResponse(item.id)}
                  />
                ))}
              </div>
            ) : (
              <p style={{ fontSize: 12, color: colorTokens.gray, lineHeight: 1.55 }}>
                {view.myRatings.length > 0
                  ? "The other party's rating is not visible yet. Under the double-blind rule it is revealed only when both sides submit or the review window closes."
                  : "No revealed ratings have been returned for this transaction yet."}
              </p>
            )}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div
            style={{
              background: colorTokens.surfaceMuted,
              borderRadius: 14,
              padding: 14,
            }}
          >
            <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
              <Pill tone={palette.pillTone}>SERVER RATING STATE</Pill>
              <StatusFor value={view.contextStatus} />
            </div>
            <div style={{ marginTop: 8 }}>
              <CommerceDetailRow
                label="Window"
                value={view.windowOpen ? "Open" : "Closed"}
                strong
              />
              <CommerceDetailRow
                label="Closes"
                value={
                  view.ratingWindowClosesAt
                    ? formatDateTime(view.ratingWindowClosesAt)
                    : "Not recorded"
                }
              />
              <CommerceDetailRow
                label="Completed"
                value={view.completedAt ? formatDateTime(view.completedAt) : "Not completed"}
              />
              <CommerceDetailRow label="Can submit" value={view.canSubmit ? "Yes" : "No"} />
              <CommerceDetailRow
                label="Received visible"
                value={String(visibleReceivedRatings.length)}
              />
              <CommerceDetailRow
                label="Permitted targets"
                value={
                  availableRoles.length > 0
                    ? availableRoles.map((role) => ratingRoleLabel(role)).join(", ")
                    : "None"
                }
              />
            </div>
          </div>
          <InfoNote tone="success" icon={<Star size={16} />} title="Server-enforced review rules">
            Ratings are integers 1–5, one per rater per target role per completed transaction within
            the 14-day window. Reveal timing, moderation, the one-response rule and aggregate
            displays are server-owned; this panel never computes or estimates a rating.
          </InfoNote>
        </div>
      </div>
    </div>
  )
}

export interface CommerceRatingsSectionProps {
  readonly contextType: "order" | "errand"
  readonly contextId: string
  readonly accountId: string
  readonly tone?: CommerceTone
}

export function CommerceRatingsSection({
  contextType,
  contextId,
  accountId,
  tone = "brand",
}: CommerceRatingsSectionProps) {
  const queryClient = useQueryClient()
  const queryKey = ["commerce", accountId, "ratings", contextType, contextId] as const
  const query = useQuery({
    queryKey,
    enabled: Boolean(contextId),
    queryFn: async () =>
      expectResult(
        contextType === "order"
          ? await apiClient.listOrderRatings({ id: contextId })
          : await apiClient.listErrandRatings({ id: contextId }),
      ) as unknown as CommerceRatingsView,
  })

  async function submit(input: CommerceRatingSubmission): Promise<DenialCopy | undefined> {
    try {
      const body = {
        targetRole: input.targetRole,
        rating: input.rating,
        ...(input.comment ? { comment: input.comment } : {}),
      }
      expectResult(
        contextType === "order"
          ? await apiClient.submitOrderRating({ id: contextId }, body)
          : await apiClient.submitErrandRating({ id: contextId }, body),
      )
      await queryClient.invalidateQueries({ queryKey })
      return undefined
    } catch (error) {
      return denialFrom(error)
    }
  }

  async function respond(ratingId: string, body: string): Promise<DenialCopy | undefined> {
    try {
      expectResult(
        contextType === "order"
          ? await apiClient.respondToOrderRating({ ratingId }, { body })
          : await apiClient.respondToErrandRating({ ratingId }, { body }),
      )
      await queryClient.invalidateQueries({ queryKey })
      return undefined
    } catch (error) {
      return denialFrom(error)
    }
  }

  return (
    <CommerceRatingsPanel
      view={query.data}
      loading={query.isPending}
      denial={query.error ? denialFrom(query.error) : undefined}
      tone={tone}
      onRetry={() => void query.refetch()}
      onSubmit={submit}
      onRespond={respond}
    />
  )
}
