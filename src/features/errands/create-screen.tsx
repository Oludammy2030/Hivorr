import { useEffect, useRef, useState } from "react"

import { ChevronRight, Shield, Truck } from "lucide-react"
import { Link, useNavigate, useSearchParams } from "react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import {
  Button,
  Card,
  DenialNotice,
  InfoNote,
  LinkButton,
  Pill,
  StatusFor,
  TextAreaField,
  TextField,
  colorTokens,
  fontTokens,
  useBreakpoint,
} from "@hivorr/design"
import type { DenialCopy, ErrandRequest } from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { ErrandScreen } from "@/app/shells/errand-shell"

import {
  EMPTY_ERRAND_FORM,
  ErrandBackLink,
  ErrandPostalAddressFields,
  buildErrandPayload,
  errandFormFromRequest,
  type ErrandAddressFormState,
  type ErrandFormState,
} from "./ui"

const ERRAND_FORM_DENIAL: DenialCopy = {
  title: "Errand details need attention",
  explanation:
    "Enter a title (3+ characters), detailed instructions, a valid weight in kg, and complete pickup and drop-off addresses with two-letter country codes.",
}

export interface ErrandCreateViewProps {
  readonly session: SessionResponse
  readonly draftId?: string
  readonly draftLoading?: boolean
  readonly draftDenial?: DenialCopy
  readonly draftStatus?: string
  readonly form: ErrandFormState
  readonly onFieldChange: (field: "title" | "description" | "weightKg", value: string) => void
  readonly onPickupChange: (field: keyof ErrandAddressFormState, value: string) => void
  readonly onDropoffChange: (field: keyof ErrandAddressFormState, value: string) => void
  readonly onSubmit: () => void
  readonly saving?: boolean
  readonly submitDenial?: DenialCopy
}

export function ErrandCreateView({
  session,
  draftId,
  draftLoading = false,
  draftDenial,
  draftStatus,
  form,
  onFieldChange,
  onPickupChange,
  onDropoffChange,
  onSubmit,
  saving = false,
  submitDenial,
}: ErrandCreateViewProps) {
  const { isDesktop, isMobile } = useBreakpoint()
  const errandActivity = session.activities.find((activity) => activity.id === "errands.request")
  const isLockedDraft = Boolean(draftId && draftStatus && draftStatus !== "DRAFT")

  return (
    <main
      style={{
        maxWidth: 920,
        margin: "0 auto",
        padding: isMobile ? "22px 16px 90px" : "34px 32px",
      }}
    >
      <ErrandBackLink to="/explore/errands">Errand home</ErrandBackLink>
      <div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <Pill tone="attention">REQUESTER EXPERIENCE</Pill>
          {draftId ? <Pill tone="neutral">EDITING DRAFT</Pill> : null}
        </div>
        <h1
          style={{
            fontFamily: fontTokens.display,
            fontWeight: 800,
            fontSize: 27,
            color: colorTokens.ink,
            marginTop: 10,
          }}
        >
          Send an Errand
        </h1>
        <p style={{ fontSize: 13, lineHeight: 1.6, color: colorTokens.gray, marginTop: 5 }}>
          Tell an eligible logistics provider what needs to be collected and where it should go.
        </p>
      </div>

      {errandActivity && errandActivity.state !== "ACTIVE" ? (
        <div style={{ marginTop: 16 }}>
          <InfoNote tone="attention" title="Errand activity is not active">
            Activate Errand in{" "}
            <Link to="/activities" style={{ color: colorTokens.brand, fontWeight: 700 }}>
              Activities
            </Link>{" "}
            before saving or submitting errands. The server checks the capability on every write.
          </InfoNote>
        </div>
      ) : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "1.35fr 0.65fr" : "1fr",
          gap: 18,
          marginTop: 22,
          alignItems: "start",
        }}
      >
        <Card padding={isMobile ? 18 : 24}>
          {draftLoading ? (
            <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
              Loading errand draft…
            </p>
          ) : draftDenial ? (
            <div>
              <DenialNotice denial={draftDenial} />
              <LinkButton to="/explore/errands/history" size="sm" variant="secondary">
                My errands
              </LinkButton>
            </div>
          ) : isLockedDraft && draftStatus ? (
            <div>
              <StatusFor value={draftStatus} />
              <p style={{ fontSize: 13, color: colorTokens.gray, lineHeight: 1.6, marginTop: 10 }}>
                This errand is no longer a draft, so it cannot be edited here. Open tracking to
                review its server status and lifecycle.
              </p>
              <div style={{ marginTop: 12 }}>
                <LinkButton to={`/explore/errands/${draftId}/tracking`} size="sm">
                  Open tracking
                </LinkButton>
              </div>
            </div>
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault()
                onSubmit()
              }}
            >
              <h2
                style={{
                  fontFamily: fontTokens.display,
                  fontSize: 16,
                  fontWeight: 800,
                  color: colorTokens.ink,
                }}
              >
                Errand details
              </h2>
              <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 18 }}>
                <TextField
                  label="Errand title *"
                  placeholder="e.g. Prescription collection"
                  value={form.title}
                  disabled={saving}
                  onChange={(event) => onFieldChange("title", event.target.value)}
                />
                <TextAreaField
                  label="Detailed instructions *"
                  rows={4}
                  placeholder="e.g. Collect a prescription and deliver it to me"
                  value={form.description}
                  disabled={saving}
                  onChange={(value) => onFieldChange("description", value)}
                />
                <TextField
                  label="Weight (kg) *"
                  inputMode="decimal"
                  placeholder="e.g. 1.5"
                  value={form.weightKg}
                  disabled={saving}
                  onChange={(event) => onFieldChange("weightKg", event.target.value)}
                />
                <ErrandPostalAddressFields
                  legend="Pickup address"
                  value={form.pickup}
                  onChange={onPickupChange}
                  disabled={saving}
                />
                <ErrandPostalAddressFields
                  legend="Drop-off address"
                  value={form.dropoff}
                  onChange={onDropoffChange}
                  disabled={saving}
                />
              </div>
              {submitDenial ? (
                <div style={{ marginTop: 16 }}>
                  <DenialNotice denial={submitDenial} />
                </div>
              ) : null}
              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: 10,
                  marginTop: 22,
                  paddingTop: 18,
                  borderTop: `1px solid ${colorTokens.border}`,
                }}
              >
                <Button
                  type="submit"
                  disabled={saving}
                  icon={<ChevronRight size={14} color={colorTokens.surface} />}
                >
                  {saving
                    ? "Saving draft…"
                    : draftId
                      ? "Update & Review Request"
                      : "Review Request"}
                </Button>
              </div>
            </form>
          )}
        </Card>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Card>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 14,
                background: colorTokens.attentionTint,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Truck size={20} color={colorTokens.attention} />
            </div>
            <h3
              style={{
                fontFamily: fontTokens.display,
                fontSize: 14,
                fontWeight: 800,
                color: colorTokens.ink,
                marginTop: 12,
              }}
            >
              How matching works
            </h3>
            <p style={{ fontSize: 12, color: colorTokens.gray, lineHeight: 1.6, marginTop: 6 }}>
              After submission, your request becomes visible to eligible logistics providers. It
              remains pending until a provider accepts it.
            </p>
          </Card>
          <InfoNote tone="attention" icon={<Shield size={18} color={colorTokens.attention} />}>
            Identity and eligibility checks apply before restricted errand actions can be completed.
            Draft saving does not assign a provider.
          </InfoNote>
          <InfoNote tone="brand" title="Server-side pricing">
            Fees, distance and provider payout are calculated by the server at review from your
            addresses, weight and effective fee configuration. No fee, distance or weight is
            calculated in the browser.
          </InfoNote>
        </div>
      </div>
    </main>
  )
}

function ErrandCreateContainer({ session }: { readonly session: SessionResponse }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()
  const draftId = searchParams.get("draftId") ?? ""
  const [form, setForm] = useState<ErrandFormState>(EMPTY_ERRAND_FORM)
  const [saving, setSaving] = useState(false)
  const [submitDenial, setSubmitDenial] = useState<DenialCopy | undefined>()
  const hydrated = useRef(false)

  const draftQuery = useQuery({
    queryKey: ["errands", "detail", draftId],
    enabled: Boolean(draftId),
    queryFn: async () =>
      expectResult(await apiClient.getMyErrand({ id: draftId })) as unknown as ErrandRequest,
  })

  useEffect(() => {
    hydrated.current = false
    setForm(EMPTY_ERRAND_FORM)
    setSubmitDenial(undefined)
  }, [draftId])

  useEffect(() => {
    if (draftQuery.data && !hydrated.current) {
      setForm(errandFormFromRequest(draftQuery.data))
      hydrated.current = true
    }
  }, [draftQuery.data])

  async function submit() {
    const payload = buildErrandPayload(form)
    if (!payload) {
      setSubmitDenial(ERRAND_FORM_DENIAL)
      return
    }
    setSaving(true)
    setSubmitDenial(undefined)
    try {
      const errand = draftId
        ? (expectResult(
            await apiClient.updateErrandDraft({ id: draftId }, payload),
          ) as unknown as ErrandRequest)
        : (expectResult(await apiClient.createErrand(payload)) as unknown as ErrandRequest)
      void queryClient.invalidateQueries({ queryKey: ["errands"] })
      navigate(`/explore/errands/${errand.id}/review`)
    } catch (error) {
      setSubmitDenial(denialFrom(error))
    } finally {
      setSaving(false)
    }
  }

  return (
    <ErrandCreateView
      session={session}
      draftId={draftId || undefined}
      draftLoading={Boolean(draftId) && draftQuery.isPending}
      draftDenial={draftQuery.error ? denialFrom(draftQuery.error) : undefined}
      draftStatus={draftQuery.data?.status}
      form={form}
      onFieldChange={(field, value) => setForm((current) => ({ ...current, [field]: value }))}
      onPickupChange={(field, value) =>
        setForm((current) => ({ ...current, pickup: { ...current.pickup, [field]: value } }))
      }
      onDropoffChange={(field, value) =>
        setForm((current) => ({ ...current, dropoff: { ...current.dropoff, [field]: value } }))
      }
      onSubmit={() => void submit()}
      saving={saving}
      submitDenial={submitDenial}
    />
  )
}

export function ErrandCreateScreen() {
  return (
    <ErrandScreen active="errand-create">
      {(session) => <ErrandCreateContainer session={session} />}
    </ErrandScreen>
  )
}
