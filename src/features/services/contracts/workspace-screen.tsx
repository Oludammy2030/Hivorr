import { useEffect, useState } from "react"

import { Link, useSearchParams } from "react-router"
import { FileText } from "lucide-react"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import { colorTokens, fontTokens } from "@hivorr/design"
import type {
  Appointment,
  Engagement,
  EngagementReviews,
  EscrowStatement,
  MilestoneWorkflow,
  ServiceDispute,
} from "@hivorr/shared"

import { denialFrom } from "@hivorr/app-shell"
import { apiClient } from "@hivorr/app-shell"
import { expectResult } from "@hivorr/app-shell"
import {
  Card,
  DenialNotice,
  EmptyState,
  LinkButton,
  PageHeader,
  SelectField,
  StatusFor,
  moneyLabel,
  useBreakpoint,
} from "@hivorr/design"
import { ClientScreen } from "../../../app/shells/client-shell"
import { ProfessionalScreen } from "../../../app/shells/professional-shell"
import { ContractOverviewPanel } from "./overview-panel"
import { MilestonesPanel } from "./milestones-panel"
import { EscrowPanel } from "./escrow-panel"
import { SchedulingPanel } from "./scheduling-panel"
import { ReviewsPanel } from "./reviews-panel"
import { DisputesPanel } from "./disputes-panel"
import { AccentTabs, RolePill, jobsPath, messagesPath, type ContractRole } from "./ui"

type ContractTab = "overview" | "milestones" | "escrow" | "scheduling" | "reviews" | "disputes"

const TABS: readonly { readonly value: ContractTab; readonly label: string }[] = [
  { value: "overview", label: "Overview" },
  { value: "milestones", label: "Milestones" },
  { value: "escrow", label: "Escrow" },
  { value: "scheduling", label: "Scheduling" },
  { value: "reviews", label: "Reviews" },
  { value: "disputes", label: "Disputes" },
]

function ContractWorkspace({
  role,
  session,
}: {
  readonly role: ContractRole
  readonly session: SessionResponse
}) {
  const { isMobile } = useBreakpoint()
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()
  const requestedEngagementId = searchParams.get("engagementId") ?? ""
  const [selectedId, setSelectedId] = useState(requestedEngagementId)
  const [tab, setTab] = useState<ContractTab>("overview")

  const engagementsQuery = useQuery({
    queryKey: ["contracts", "engagements"],
    queryFn: async () =>
      expectResult(await apiClient.listMyEngagements()) as unknown as readonly Engagement[],
  })

  const ownEngagements = (engagementsQuery.data ?? []).filter((engagement) =>
    role === "client"
      ? engagement.clientAccountId === session.accountId
      : engagement.professionalAccountId === session.accountId,
  )

  useEffect(() => {
    if (ownEngagements.length === 0) return
    if (
      requestedEngagementId &&
      ownEngagements.some((engagement) => engagement.id === requestedEngagementId)
    ) {
      if (requestedEngagementId !== selectedId) setSelectedId(requestedEngagementId)
      return
    }
    if (!ownEngagements.some((engagement) => engagement.id === selectedId)) {
      setSelectedId(ownEngagements[0]?.id ?? "")
    }
  }, [ownEngagements, requestedEngagementId, selectedId])

  const hasSelection = selectedId.length > 0
  const engagementQuery = useQuery({
    queryKey: ["contracts", selectedId, "engagement"],
    queryFn: async () =>
      expectResult(await apiClient.getEngagement({ id: selectedId })) as unknown as Engagement,
    enabled: hasSelection,
  })
  const milestonesQuery = useQuery({
    queryKey: ["contracts", selectedId, "milestones"],
    queryFn: async () =>
      expectResult(
        await apiClient.listMilestones({ id: selectedId }),
      ) as unknown as readonly MilestoneWorkflow[],
    enabled: hasSelection,
  })
  const escrowQuery = useQuery({
    queryKey: ["contracts", selectedId, "escrow"],
    queryFn: async () =>
      expectResult(
        await apiClient.getEscrowStatement({ id: selectedId }),
      ) as unknown as EscrowStatement,
    enabled: hasSelection,
  })
  const appointmentsQuery = useQuery({
    queryKey: ["contracts", selectedId, "appointments"],
    queryFn: async () =>
      expectResult(
        await apiClient.listEngagementAppointments({ id: selectedId }),
      ) as unknown as readonly Appointment[],
    enabled: hasSelection,
  })
  const reviewsQuery = useQuery({
    queryKey: ["contracts", selectedId, "reviews"],
    queryFn: async () =>
      expectResult(
        await apiClient.listEngagementReviews({ id: selectedId }),
      ) as unknown as EngagementReviews,
    enabled: hasSelection,
  })
  const disputesQuery = useQuery({
    queryKey: ["contracts", selectedId, "disputes"],
    queryFn: async () =>
      expectResult(
        await apiClient.listServiceDisputes({ id: selectedId }),
      ) as unknown as readonly ServiceDispute[],
    enabled: hasSelection,
  })

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ["contracts"] })
  }

  const engagement = engagementQuery.data
  const milestones = milestonesQuery.data ?? []
  const headerError = engagementsQuery.error ?? engagementQuery.error ?? milestonesQuery.error
  const tone = role === "professional" ? "success" : "brand"
  const accent = role === "professional" ? colorTokens.success : colorTokens.brand
  const tint = role === "professional" ? colorTokens.successTint : colorTokens.brandTint

  return (
    <div style={{ maxWidth: 1120, margin: "0 auto" }}>
      <PageHeader
        eyebrow={
          role === "professional" ? "Professional contract workspace" : "Client contract workspace"
        }
        title="Contracts"
        description="Milestones, deliverables, escrow, scheduling, reviews and disputes for your two-party engagements. Every action is checked by the server."
        tone={tone}
        action={
          <LinkButton to={jobsPath(role)} tone={tone} variant="secondary">
            My Jobs
          </LinkButton>
        }
      />

      {headerError ? <DenialNotice denial={denialFrom(headerError)} /> : null}

      {engagementsQuery.isPending ? (
        <p role="status" style={{ color: colorTokens.gray, fontSize: 13 }}>
          Loading contracts…
        </p>
      ) : ownEngagements.length === 0 ? (
        <Card>
          <EmptyState
            icon={<FileText size={22} color={accent} />}
            title="No contracts yet"
            description={
              role === "client"
                ? "Contracts are created when you hire a professional from an accepted application. Your engagements will appear here."
                : "Contracts are created when a client hires you from an accepted application. Your engagements will appear here."
            }
            action={
              <LinkButton
                to={role === "client" ? "/explore/hire/post-job" : "/earn/services/find-work"}
                tone={tone}
                size="sm"
              >
                {role === "client" ? "Post a Job" : "Find Work"}
              </LinkButton>
            }
          />
        </Card>
      ) : (
        <>
          <Card style={{ marginBottom: 16 }}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: isMobile ? "1fr" : "minmax(0, 1fr) minmax(0, 1.2fr)",
                gap: 16,
                alignItems: "end",
              }}
            >
              <SelectField
                label="Engagement"
                value={selectedId}
                onChange={setSelectedId}
                options={ownEngagements.map((item) => ({
                  value: item.id,
                  label: `${item.title} · ${item.status}`,
                }))}
                emptyLabel="Select an engagement"
              />
              {engagement ? (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    <StatusFor value={engagement.status} />
                    <RolePill role={role} />
                    <span style={{ fontSize: 12, color: colorTokens.mutedText }}>
                      {engagement.termsReference} ·{" "}
                      {moneyLabel(engagement.totalAmount, engagement.currency)}
                    </span>
                  </div>
                  <LinkButton
                    to={messagesPath(role, engagement.id)}
                    tone={tone}
                    size="sm"
                    variant="secondary"
                  >
                    Messages
                  </LinkButton>
                </div>
              ) : null}
            </div>
          </Card>

          {engagementQuery.isPending || milestonesQuery.isPending ? (
            <p role="status" style={{ color: colorTokens.gray, fontSize: 13 }}>
              Loading contract details…
            </p>
          ) : !engagement ? (
            <Card>
              <EmptyState
                icon={<FileText size={22} color={accent} />}
                title="Contract could not be loaded"
                description="The server did not return this engagement. It may belong to another account or no longer be available."
              />
            </Card>
          ) : (
            <>
              <section
                style={{
                  background: colorTokens.surface,
                  borderRadius: 18,
                  padding: 18,
                  border: `1px solid ${colorTokens.border}`,
                  marginBottom: 18,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 12,
                    alignItems: "flex-start",
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <p
                      style={{
                        fontFamily: fontTokens.display,
                        fontWeight: 800,
                        fontSize: 18,
                        color: colorTokens.ink,
                        lineHeight: 1.25,
                      }}
                    >
                      {engagement.title}
                    </p>
                    <p style={{ fontSize: 12, color: colorTokens.mutedText, marginTop: 4 }}>
                      {engagement.releaseArrangement} · Terms v{engagement.termsVersion} ·{" "}
                      {engagement.termsReference}
                    </p>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    <span
                      style={{
                        display: "inline-block",
                        padding: "3px 9px",
                        borderRadius: 20,
                        background: tint,
                        color: accent,
                        fontSize: 11,
                        fontWeight: 700,
                      }}
                    >
                      {role === "client" ? "Client view" : "Professional view"}
                    </span>
                    <Link
                      to={`${messagesPath(role, engagement.id)}`}
                      style={{
                        color: accent,
                        fontSize: 12,
                        fontWeight: 700,
                        textDecoration: "none",
                      }}
                    >
                      Open Messages
                    </Link>
                  </div>
                </div>
              </section>

              <AccentTabs
                tabs={TABS}
                value={tab}
                onChange={setTab}
                role={role}
                label="Contract sections"
              />

              {tab === "overview" ? (
                <ContractOverviewPanel
                  role={role}
                  session={session}
                  engagement={engagement}
                  onRefresh={refresh}
                />
              ) : null}
              {tab === "milestones" ? (
                <MilestonesPanel
                  role={role}
                  session={session}
                  engagement={engagement}
                  milestones={milestones}
                  loading={milestonesQuery.isPending}
                  denial={milestonesQuery.error ? denialFrom(milestonesQuery.error) : undefined}
                  onRefresh={refresh}
                />
              ) : null}
              {tab === "escrow" ? (
                <EscrowPanel
                  role={role}
                  session={session}
                  engagement={engagement}
                  milestones={milestones}
                  escrow={escrowQuery.data}
                  loading={escrowQuery.isPending}
                  denial={escrowQuery.error ? denialFrom(escrowQuery.error) : undefined}
                  onRefresh={refresh}
                />
              ) : null}
              {tab === "scheduling" ? (
                <SchedulingPanel
                  role={role}
                  engagement={engagement}
                  appointments={appointmentsQuery.data}
                  loading={appointmentsQuery.isPending}
                  denial={appointmentsQuery.error ? denialFrom(appointmentsQuery.error) : undefined}
                  onRefresh={refresh}
                />
              ) : null}
              {tab === "reviews" ? (
                <ReviewsPanel
                  role={role}
                  engagement={engagement}
                  reviews={reviewsQuery.data}
                  loading={reviewsQuery.isPending}
                  denial={reviewsQuery.error ? denialFrom(reviewsQuery.error) : undefined}
                  onRefresh={refresh}
                />
              ) : null}
              {tab === "disputes" ? (
                <DisputesPanel
                  role={role}
                  engagement={engagement}
                  milestones={milestones}
                  disputes={disputesQuery.data}
                  loading={disputesQuery.isPending}
                  denial={disputesQuery.error ? denialFrom(disputesQuery.error) : undefined}
                  onRefresh={refresh}
                />
              ) : null}
            </>
          )}
        </>
      )}
    </div>
  )
}

export function ClientContractsScreen() {
  return (
    <ClientScreen active="client-contracts">
      {(session) => <ContractWorkspace role="client" session={session} />}
    </ClientScreen>
  )
}

export function ProfessionalContractsScreen() {
  return (
    <ProfessionalScreen active="pro-contracts">
      {(session) => <ContractWorkspace role="professional" session={session} />}
    </ProfessionalScreen>
  )
}
