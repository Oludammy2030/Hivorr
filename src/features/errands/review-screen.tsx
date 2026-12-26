import { useState } from "react"

import { MapPin, Send } from "lucide-react"
import { useNavigate, useParams } from "react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import {
  Button,
  Card,
  DenialNotice,
  EmptyState,
  FinancialActionDialog,
  InfoNote,
  LinkButton,
  Pill,
  StatusFor,
  colorTokens,
  fontTokens,
  moneyLabel,
  useBreakpoint,
} from "@hivorr/design"
import type { DenialCopy, ErrandRequest, ErrandReview } from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { ErrandScreen } from "@/app/shells/errand-shell"

import { ErrandBackLink } from "./ui"

export interface ErrandReviewViewProps {
  readonly errand: ErrandRequest | null
  readonly review: ErrandReview | null
  readonly loading?: boolean
  readonly denial?: DenialCopy
  readonly reviewLoading?: boolean
  readonly reviewDenial?: DenialCopy
  readonly onRetryReview?: () => void
  readonly submitting?: boolean
  readonly submitDenial?: DenialCopy
  readonly confirmOpen?: boolean
  readonly onOpenConfirm?: () => void
  readonly onCloseConfirm?: () => void
  readonly onConfirmSubmit?: () => void
}

export function ErrandReviewView({
  errand,
  review,
  loading = false,
  denial,
  reviewLoading = false,
  reviewDenial,
  onRetryReview,
  submitting = false,
  submitDenial,
  confirmOpen = false,
  onOpenConfirm,
  onCloseConfirm,
  onConfirmSubmit,
}: ErrandReviewViewProps) {
  const { isDesktop, isMobile } = useBreakpoint()

  return (
    <main
      style={{
        maxWidth: 850,
        margin: "0 auto",
        padding: isMobile ? "22px 16px 90px" : "32px",
      }}
    >
      <ErrandBackLink
        to={errand ? `/explore/errands/new?draftId=${errand.id}` : "/explore/errands/new"}
      >
        Edit request
      </ErrandBackLink>
      <div>
        <Pill tone="attention">REVIEW BEFORE SUBMISSION</Pill>
        <h1
          style={{
            fontFamily: fontTokens.display,
            fontSize: 27,
            fontWeight: 800,
            color: colorTokens.ink,
            marginTop: 10,
          }}
        >
          Review your errand
        </h1>
      </div>

      {loading && !errand ? (
        <Card style={{ marginTop: 20 }}>
          <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
            Loading errand review…
          </p>
        </Card>
      ) : !errand ? (
        <Card style={{ marginTop: 20 }}>
          {denial ? <DenialNotice denial={denial} /> : null}
          <EmptyState
            icon={<Send size={22} color={colorTokens.attention} />}
            title="Errand review unavailable"
            description="This errand could not be loaded for review. It may belong to another account or no longer exist."
            action={
              <LinkButton to="/explore/errands/history" size="sm">
                My errands
              </LinkButton>
            }
          />
        </Card>
      ) : errand.status !== "DRAFT" ? (
        <Card style={{ marginTop: 20 }}>
          <StatusFor value={errand.status} />
          <p style={{ fontSize: 13, color: colorTokens.gray, lineHeight: 1.6, marginTop: 10 }}>
            This errand has already been submitted and can no longer be edited or reviewed as a
            draft. Open tracking to follow its server lifecycle.
          </p>
          <div style={{ marginTop: 12 }}>
            <LinkButton to={`/explore/errands/${errand.id}/tracking`} size="sm">
              Open tracking
            </LinkButton>
          </div>
        </Card>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isDesktop ? "1.2fr 0.8fr" : "1fr",
            gap: 18,
            marginTop: 20,
            alignItems: "start",
          }}
        >
          <Card>
            <h2
              style={{
                fontFamily: fontTokens.display,
                fontSize: 16,
                fontWeight: 800,
                color: colorTokens.ink,
              }}
            >
              {errand.title}
            </h2>
            <p style={{ fontSize: 12, color: colorTokens.gray, lineHeight: 1.6, marginTop: 8 }}>
              {errand.description}
            </p>
            <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                <MapPin size={16} color={colorTokens.success} />
                <div
                  style={{
                    height: 44,
                    width: 2,
                    background: colorTokens.border,
                    margin: "3px auto",
                  }}
                />
                <MapPin size={16} color={colorTokens.danger} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div>
                  <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                    {errand.pickupAddress.recipientName} · {errand.pickupAddress.phone}
                  </p>
                  <p style={{ fontSize: 12, color: colorTokens.gray, marginTop: 2 }}>
                    {errand.pickupAddress.addressLine1}
                    {errand.pickupAddress.addressLine2
                      ? `, ${errand.pickupAddress.addressLine2}`
                      : ""}
                    , {errand.pickupAddress.city}, {errand.pickupAddress.state},{" "}
                    {errand.pickupAddress.country}
                  </p>
                </div>
                <div style={{ marginTop: 26 }}>
                  <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                    {errand.dropoffAddress.recipientName} · {errand.dropoffAddress.phone}
                  </p>
                  <p style={{ fontSize: 12, color: colorTokens.gray, marginTop: 2 }}>
                    {errand.dropoffAddress.addressLine1}
                    {errand.dropoffAddress.addressLine2
                      ? `, ${errand.dropoffAddress.addressLine2}`
                      : ""}
                    , {errand.dropoffAddress.city}, {errand.dropoffAddress.state},{" "}
                    {errand.dropoffAddress.country}
                  </p>
                </div>
              </div>
            </div>
            <div
              style={{
                borderTop: `1px solid ${colorTokens.border}`,
                marginTop: 18,
                paddingTop: 14,
              }}
            >
              <p style={{ fontSize: 11, color: colorTokens.mutedText }}>Package weight</p>
              <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink, marginTop: 3 }}>
                {errand.weightKg} kg (server-recorded)
              </p>
            </div>
          </Card>

          <Card>
            <h2
              style={{
                fontFamily: fontTokens.display,
                fontSize: 15,
                fontWeight: 800,
                color: colorTokens.ink,
              }}
            >
              Estimated charges
            </h2>
            {reviewLoading ? (
              <p role="status" style={{ fontSize: 12, color: colorTokens.gray, marginTop: 12 }}>
                Calculating server quote…
              </p>
            ) : reviewDenial ? (
              <div style={{ marginTop: 12 }}>
                <DenialNotice denial={reviewDenial} />
                {onRetryReview ? (
                  <div style={{ marginTop: 10 }}>
                    <Button variant="secondary" size="sm" onClick={onRetryReview}>
                      Retry quote
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : review ? (
              <div style={{ marginTop: 12 }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 12,
                    fontSize: 12,
                    color: colorTokens.gray,
                  }}
                >
                  <span>Quoted errand fee</span>
                  <strong style={{ color: colorTokens.ink }}>
                    {moneyLabel(review.quotedFeeAmount, review.currency)}
                  </strong>
                </div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 12,
                    fontSize: 12,
                    color: colorTokens.gray,
                    marginTop: 12,
                  }}
                >
                  <span>Quoted provider payout</span>
                  <strong style={{ color: colorTokens.ink }}>
                    {moneyLabel(review.quotedRiderPayout, review.currency)}
                  </strong>
                </div>
                <div
                  style={{
                    borderTop: `1px solid ${colorTokens.border}`,
                    marginTop: 14,
                    paddingTop: 12,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 12,
                      fontSize: 12,
                      color: colorTokens.gray,
                    }}
                  >
                    <span>Server distance</span>
                    <strong style={{ color: colorTokens.ink }}>{review.distanceKm} km</strong>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 12,
                      fontSize: 12,
                      color: colorTokens.gray,
                      marginTop: 9,
                    }}
                  >
                    <span>Route areas</span>
                    <strong style={{ color: colorTokens.ink, textAlign: "right" }}>
                      {review.pickupArea} → {review.dropoffArea}
                    </strong>
                  </div>
                </div>
                <div style={{ marginTop: 14 }}>
                  <InfoNote tone="brand">
                    Fees and distance are calculated by the server from the addresses, weight and
                    effective fee configuration. No fee, distance or weight is calculated in the
                    browser.
                  </InfoNote>
                </div>
                <div
                  style={{
                    background: colorTokens.brandTint,
                    borderRadius: 12,
                    padding: 12,
                    marginTop: 14,
                  }}
                >
                  <p style={{ fontSize: 11, fontWeight: 700, color: colorTokens.brand }}>
                    Hivorr Wallet
                  </p>
                  <p
                    style={{ fontSize: 11, color: colorTokens.gray, lineHeight: 1.5, marginTop: 3 }}
                  >
                    Funding and provider payout are handled by the server after submission from your
                    shared Hivorr wallet.
                  </p>
                </div>
                <div style={{ marginTop: 16 }}>
                  <Button
                    type="button"
                    size="lg"
                    onClick={onOpenConfirm}
                    disabled={submitting}
                    icon={<Send size={14} color={colorTokens.surface} />}
                  >
                    {submitting ? "Submitting…" : "Submit Request"}
                  </Button>
                </div>
              </div>
            ) : (
              <p style={{ fontSize: 12, color: colorTokens.gray, marginTop: 12 }}>
                No server quote has been returned yet.
              </p>
            )}
            <p
              style={{
                fontSize: 10,
                color: colorTokens.mutedText,
                lineHeight: 1.5,
                textAlign: "center",
                marginTop: 8,
              }}
            >
              Submission creates a pending request in the shared provider pool; it does not assign a
              provider.
            </p>
          </Card>
        </div>
      )}

      {confirmOpen && errand && review ? (
        <FinancialActionDialog
          eyebrow="Send errand request"
          title="Submit this errand?"
          summary={
            <div>
              <p style={{ fontSize: 13, color: colorTokens.gray, lineHeight: 1.6 }}>
                The server will add{" "}
                <strong style={{ color: colorTokens.ink }}>{errand.title}</strong> to the shared
                provider pool for eligible logistics providers.
              </p>
              <div
                style={{
                  background: colorTokens.surfaceMuted,
                  borderRadius: 12,
                  padding: 13,
                  marginTop: 12,
                }}
              >
                <p style={{ fontSize: 11, color: colorTokens.mutedText }}>Quoted errand fee</p>
                <p
                  style={{
                    fontSize: 17,
                    fontWeight: 800,
                    color: colorTokens.attention,
                    marginTop: 2,
                  }}
                >
                  {moneyLabel(review.quotedFeeAmount, review.currency)}
                </p>
                <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 8 }}>
                  Quoted provider payout
                </p>
                <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink, marginTop: 2 }}>
                  {moneyLabel(review.quotedRiderPayout, review.currency)}
                </p>
              </div>
              <p
                style={{
                  fontSize: 11,
                  color: colorTokens.mutedText,
                  marginTop: 10,
                  lineHeight: 1.5,
                }}
              >
                Cancellation is only available before a provider accepts the request.
              </p>
            </div>
          }
          confirmLabel="Submit request"
          busyLabel="Submitting…"
          busy={submitting}
          denial={submitDenial}
          onConfirm={() => onConfirmSubmit?.()}
          onClose={() => onCloseConfirm?.()}
        />
      ) : null}
    </main>
  )
}

function ErrandReviewContainer() {
  const params = useParams<{ errandId: string }>()
  const errandId = params.errandId ?? ""
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitDenial, setSubmitDenial] = useState<DenialCopy | undefined>()

  const errandQuery = useQuery({
    queryKey: ["errands", "detail", errandId],
    enabled: Boolean(errandId),
    queryFn: async () =>
      expectResult(await apiClient.getMyErrand({ id: errandId })) as unknown as ErrandRequest,
  })
  const errand = errandQuery.data ?? null
  const reviewQuery = useQuery({
    queryKey: ["errands", "review", errandId],
    enabled: Boolean(errandId) && errand?.status === "DRAFT",
    queryFn: async () =>
      expectResult(await apiClient.reviewMyErrand({ id: errandId })) as unknown as ErrandReview,
  })

  async function submit() {
    setSubmitting(true)
    setSubmitDenial(undefined)
    try {
      expectResult(await apiClient.submitErrand({ id: errandId }, {}))
      setConfirmOpen(false)
      void queryClient.invalidateQueries({ queryKey: ["errands"] })
      await queryClient.invalidateQueries({ queryKey: ["errands", "lifecycle", errandId] })
      navigate(`/explore/errands/${errandId}/tracking`, { replace: true })
    } catch (error) {
      setSubmitDenial(denialFrom(error))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <ErrandReviewView
      errand={errand}
      review={reviewQuery.data ?? null}
      loading={errandQuery.isPending}
      denial={errandQuery.error ? denialFrom(errandQuery.error) : undefined}
      reviewLoading={reviewQuery.isPending && errand?.status === "DRAFT"}
      reviewDenial={reviewQuery.error ? denialFrom(reviewQuery.error) : undefined}
      onRetryReview={() => void reviewQuery.refetch()}
      submitting={submitting}
      submitDenial={submitDenial}
      confirmOpen={confirmOpen}
      onOpenConfirm={() => {
        setSubmitDenial(undefined)
        setConfirmOpen(true)
      }}
      onCloseConfirm={() => {
        if (submitting) return
        setConfirmOpen(false)
        setSubmitDenial(undefined)
      }}
      onConfirmSubmit={() => void submit()}
    />
  )
}

export function ErrandReviewScreen() {
  return <ErrandScreen active="errand-review">{() => <ErrandReviewContainer />}</ErrandScreen>
}
