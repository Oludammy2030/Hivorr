import { useEffect, useState } from "react"

import { ShieldCheck, Truck } from "lucide-react"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import {
  Card,
  DenialNotice,
  InfoNote,
  Pill,
  SectionHeader,
  SelectField,
  TextField,
  colorTokens,
  fontTokens,
  initialsOf,
  statusLabel,
  useBreakpoint,
} from "@hivorr/design"
import {
  PROVIDER_AVAILABILITY_STATES,
  PROVIDER_TRANSPORT_TYPES,
  denialFor,
  type DenialCopy,
  type ProviderAvailabilityState,
  type ProviderProfile,
  type ProviderTransportType,
} from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { LogisticsScreen } from "@/app/shells/logistics-shell"

import { logisticsQueryKey, useLogisticsAccessData } from "./hooks"
import {
  PROVIDER_AVAILABILITY_LABELS,
  PROVIDER_TRANSPORT_LABELS,
  type LogisticsAccess,
} from "./shared"
import {
  LogisticsAccessNotice,
  LogisticsButton,
  LogisticsFieldNote,
  LogisticsPageHeader,
} from "./ui"

export interface LogisticsProviderDetailsViewProps {
  readonly session: SessionResponse
  readonly access: LogisticsAccess
  readonly profile: ProviderProfile | null
  readonly displayName: string
  readonly serviceAreaText: string
  readonly transportType: ProviderTransportType
  readonly availability: ProviderAvailabilityState
  readonly loading?: boolean
  readonly laneLoading?: boolean
  readonly payoutLoading?: boolean
  readonly accessDenial?: DenialCopy
  readonly denial?: DenialCopy
  readonly saving?: boolean
  readonly saveDenial?: DenialCopy
  readonly notice?: string
  readonly onDisplayNameChange: (value: string) => void
  readonly onServiceAreaChange: (value: string) => void
  readonly onTransportChange: (value: ProviderTransportType) => void
  readonly onAvailabilityChange: (value: ProviderAvailabilityState) => void
  readonly onSave: () => void
}

export function LogisticsProviderDetailsView({
  session,
  access,
  profile,
  displayName,
  serviceAreaText,
  transportType,
  availability,
  loading = false,
  laneLoading = false,
  payoutLoading = false,
  accessDenial,
  denial,
  saving = false,
  saveDenial,
  notice,
  onDisplayNameChange,
  onServiceAreaChange,
  onTransportChange,
  onAvailabilityChange,
  onSave,
}: LogisticsProviderDetailsViewProps) {
  const { isDesktop } = useBreakpoint()
  const name = displayName.trim() || session.account.displayName?.trim() || session.account.email
  const initials = initialsOf(displayName || session.account.displayName, session.account.email)
  const canEdit = access.activityActive && !saving

  return (
    <main style={{ maxWidth: 920, margin: "0 auto" }}>
      <LogisticsPageHeader
        eyebrow="Provider details"
        title="Provider profile"
        description="Availability, service coverage, transport and verification. These owner-managed fields never grant eligibility; the server checks every gate on dispatch and acceptance."
      />

      <LogisticsAccessNotice
        access={access}
        purpose="provider"
        laneLoading={laneLoading}
        payoutLoading={payoutLoading}
      />
      {accessDenial ? <DenialNotice denial={accessDenial} /> : null}
      {denial ? <DenialNotice denial={denial} /> : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "0.75fr 1.25fr" : "1fr",
          gap: 18,
          marginTop: 20,
          alignItems: "start",
        }}
      >
        <Card>
          <div style={{ textAlign: "center" }}>
            <span
              style={{
                width: 70,
                height: 70,
                borderRadius: "50%",
                background: colorTokens.successTint,
                color: colorTokens.success,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: fontTokens.display,
                fontWeight: 800,
                fontSize: 24,
              }}
            >
              {initials}
            </span>
            <h2
              style={{
                fontFamily: fontTokens.display,
                fontSize: 16,
                fontWeight: 800,
                color: colorTokens.ink,
                marginTop: 10,
                overflowWrap: "anywhere",
              }}
            >
              {name}
            </h2>
            <p style={{ fontSize: 12, color: colorTokens.gray, marginTop: 3 }}>
              {profile
                ? `${PROVIDER_TRANSPORT_LABELS[profile.transportType]} · ${PROVIDER_AVAILABILITY_LABELS[profile.availability]} · ${profile.serviceAreaText}`
                : "No provider profile created yet"}
            </p>
            <div
              style={{
                marginTop: 10,
                display: "flex",
                justifyContent: "center",
                gap: 6,
                flexWrap: "wrap",
              }}
            >
              <Pill tone={access.identityApproved ? "success" : "attention"}>
                {access.identityLaneState
                  ? `IDENTITY ${statusLabel(access.identityLaneState).toUpperCase()}`
                  : "IDENTITY NOT LOADED"}
              </Pill>
              <Pill tone={access.logisticsApproved ? "success" : "attention"}>
                {access.logisticsLaneState
                  ? `LOGISTICS ${statusLabel(access.logisticsLaneState).toUpperCase()}`
                  : "LOGISTICS NOT LOADED"}
              </Pill>
              <Pill tone={access.kycEligible ? "success" : "attention"}>
                {statusLabel(session.kycTier).toUpperCase()}
              </Pill>
              <Pill tone={access.hasVerifiedPayout ? "success" : "attention"}>
                {access.hasVerifiedPayout
                  ? "PAYOUT DESTINATION VERIFIED"
                  : "PAYOUT DESTINATION REQUIRED"}
              </Pill>
            </div>
            <div style={{ marginTop: 12 }}>
              <Truck size={18} color={colorTokens.success} />
            </div>
          </div>
        </Card>

        <Card>
          <SectionHeader
            title={profile ? "Provider settings" : "Create provider profile"}
            description="Display name, service area label, transport type and availability only. Account, lanes, KYC, active status and payout are server-owned."
          />
          {notice ? (
            <p role="status" style={{ fontSize: 12, color: colorTokens.success, marginBottom: 10 }}>
              {notice}
            </p>
          ) : null}
          {saveDenial ? <DenialNotice denial={saveDenial} /> : null}
          {loading ? (
            <p role="status" style={{ fontSize: 12, color: colorTokens.gray }}>
              Loading provider profile…
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <TextField
                label="Display name *"
                value={displayName}
                onChange={(event) => onDisplayNameChange(event.target.value)}
                placeholder="e.g. Kemi Adisa"
                disabled={!canEdit}
                required
              />
              <TextField
                label="Service area *"
                value={serviceAreaText}
                onChange={(event) => onServiceAreaChange(event.target.value)}
                placeholder="e.g. Lagos · 30 km radius"
                disabled={!canEdit}
                required
              />
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: isDesktop ? "1fr 1fr" : "1fr",
                  gap: 12,
                }}
              >
                <SelectField
                  label="Transport *"
                  value={transportType}
                  onChange={(value) => onTransportChange(value as ProviderTransportType)}
                  options={PROVIDER_TRANSPORT_TYPES.map((value) => ({
                    value,
                    label: PROVIDER_TRANSPORT_LABELS[value],
                  }))}
                  disabled={!canEdit}
                />
                <SelectField
                  label="Availability *"
                  value={availability}
                  onChange={(value) => onAvailabilityChange(value as ProviderAvailabilityState)}
                  options={PROVIDER_AVAILABILITY_STATES.map((value) => ({
                    value,
                    label: PROVIDER_AVAILABILITY_LABELS[value],
                  }))}
                  disabled={!canEdit}
                />
              </div>
              <InfoNote tone="attention" title="Verification gates stay server-owned">
                Additional document checks may apply to specific request types. No unsupported
                licence requirement is implied. Dispatch details and accept controls stay hidden
                until active Provide logistics, approved identity and logistics lanes, KYC tier 1+
                and a verified payout destination are all present. Contact details are intentionally
                not collected on this surface.
              </InfoNote>
              {!access.activityActive ? (
                <LogisticsFieldNote>
                  Provide logistics must be active before saving provider details.
                </LogisticsFieldNote>
              ) : null}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <LogisticsButton size="sm" onClick={onSave} disabled={!canEdit}>
                  <ShieldCheck size={14} color={colorTokens.surface} />
                  {saving ? "Saving…" : profile ? "Save settings" : "Create provider profile"}
                </LogisticsButton>
                {profile ? (
                  <LogisticsFieldNote>
                    Updates send the profile ETag in If-Match so stale edits are refused.
                  </LogisticsFieldNote>
                ) : null}
              </div>
            </div>
          )}
        </Card>
      </div>
    </main>
  )
}

function LogisticsProviderDetailsContainer({ session }: { readonly session: SessionResponse }) {
  const gate = useLogisticsAccessData(session)
  const queryClient = useQueryClient()
  const [displayName, setDisplayName] = useState("")
  const [serviceAreaText, setServiceAreaText] = useState("")
  const [transportType, setTransportType] = useState<ProviderTransportType>("MOTORCYCLE")
  const [availability, setAvailability] = useState<ProviderAvailabilityState>("OFFLINE")
  const [saving, setSaving] = useState(false)
  const [saveDenial, setSaveDenial] = useState<DenialCopy | undefined>()
  const [notice, setNotice] = useState<string | undefined>()

  const profileQuery = useQuery({
    queryKey: logisticsQueryKey(session.accountId, "provider-profile"),
    queryFn: async () =>
      expectResult(await apiClient.getMyProviderProfile()) as unknown as ProviderProfile | null,
    enabled: gate.access.activityActive,
  })
  const profile = profileQuery.data ?? null

  useEffect(() => {
    if (!profileQuery.data) return
    const current = profileQuery.data
    setDisplayName(current.displayName)
    setServiceAreaText(current.serviceAreaText)
    setTransportType(current.transportType)
    setAvailability(current.availability)
  }, [profileQuery.data])

  async function save() {
    setSaveDenial(undefined)
    setNotice(undefined)
    if (!gate.access.activityActive) {
      setSaveDenial(
        denialFor(
          "ACTIVITY_INACTIVE",
          "Activate Provide logistics before saving provider details.",
        ),
      )
      return
    }
    if (displayName.trim().length < 2) {
      setSaveDenial(
        denialFor("VALIDATION_FAILED", "Enter a display name of at least 2 characters."),
      )
      return
    }
    if (serviceAreaText.trim().length < 2) {
      setSaveDenial(
        denialFor("VALIDATION_FAILED", "Enter a service area of at least 2 characters."),
      )
      return
    }
    setSaving(true)
    try {
      const input = {
        displayName: displayName.trim(),
        serviceAreaText: serviceAreaText.trim(),
        transportType,
        availability,
      }
      if (profile) {
        expectResult(
          await apiClient.updateProviderProfile(input, {
            "If-Match": `"${profile.updatedAt}"`,
          }),
        )
      } else {
        expectResult(await apiClient.createProviderProfile(input))
      }
      setNotice("Provider profile saved.")
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: logisticsQueryKey(session.accountId, "provider-profile"),
        }),
        queryClient.invalidateQueries({
          queryKey: logisticsQueryKey(session.accountId, "lanes"),
        }),
      ])
    } catch (error) {
      setSaveDenial(denialFrom(error))
    } finally {
      setSaving(false)
    }
  }

  return (
    <LogisticsProviderDetailsView
      session={session}
      access={gate.access}
      profile={profile}
      displayName={displayName}
      serviceAreaText={serviceAreaText}
      transportType={transportType}
      availability={availability}
      loading={profileQuery.isPending && gate.access.activityActive}
      laneLoading={gate.lanesLoading}
      payoutLoading={gate.payoutAccountsLoading}
      accessDenial={gate.accessDenial}
      denial={profileQuery.error ? denialFrom(profileQuery.error) : undefined}
      saving={saving}
      saveDenial={saveDenial}
      notice={notice}
      onDisplayNameChange={(value) => {
        setDisplayName(value)
        setSaveDenial(undefined)
        setNotice(undefined)
      }}
      onServiceAreaChange={(value) => {
        setServiceAreaText(value)
        setSaveDenial(undefined)
        setNotice(undefined)
      }}
      onTransportChange={(value) => {
        setTransportType(value)
        setSaveDenial(undefined)
        setNotice(undefined)
      }}
      onAvailabilityChange={(value) => {
        setAvailability(value)
        setSaveDenial(undefined)
        setNotice(undefined)
      }}
      onSave={() => void save()}
    />
  )
}

export function LogisticsProviderDetailsScreen() {
  return (
    <LogisticsScreen active="logistics-provider">
      {(session) => <LogisticsProviderDetailsContainer session={session} />}
    </LogisticsScreen>
  )
}
