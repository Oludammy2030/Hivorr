import { Link } from "react-router"
import { useQuery } from "@tanstack/react-query"
import { Award, CheckCircle, Clock, MessageCircle, Navigation, Plus, Truck } from "lucide-react"

import type { SessionResponse } from "@hivorr/api-client"
import {
  Card,
  DenialNotice,
  EmptyState,
  InfoNote,
  LinkButton,
  SectionHeader,
  StatusFor,
  colorTokens,
  fontTokens,
  gradientTokens,
  moneyLabel,
  useBreakpoint,
} from "@hivorr/design"
import type { DenialCopy, ErrandPage, ErrandStatus, ErrandSummary } from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { ErrandScreen } from "@/app/shells/errand-shell"

import { ErrandStatTile } from "./ui"

const ACTIVE_STATUSES: readonly ErrandStatus[] = [
  "DRAFT",
  "SUBMITTED",
  "ASSIGNED",
  "IN_PROGRESS",
  "DELIVERED",
]

export interface ErrandHomeViewProps {
  readonly session: SessionResponse
  readonly errands: readonly ErrandSummary[]
  readonly loading?: boolean
  readonly denial?: DenialCopy
}

export function ErrandHomeView({ session, errands, loading = false, denial }: ErrandHomeViewProps) {
  const { isDesktop, isMobile } = useBreakpoint()
  const displayName = session.account.displayName?.trim() || session.account.email
  const errandActivity = session.activities.find((activity) => activity.id === "errands.request")
  const activeErrands = errands
    .filter((errand) => ACTIVE_STATUSES.includes(errand.status))
    .slice(0, 3)
  const counts = {
    awaiting: errands.filter((errand) => errand.status === "SUBMITTED").length,
    assigned: errands.filter((errand) => errand.status === "ASSIGNED").length,
    inProgress: errands.filter((errand) => errand.status === "IN_PROGRESS").length,
    completed: errands.filter((errand) => errand.status === "COMPLETED").length,
  }

  return (
    <main
      style={{
        maxWidth: 1100,
        margin: "0 auto",
        padding: isMobile ? "22px 16px 90px" : "30px 32px",
      }}
    >
      <section
        style={{
          background: gradientTokens.errand,
          borderRadius: 24,
          padding: isMobile ? 18 : 28,
          color: colorTokens.surface,
          display: "grid",
          gridTemplateColumns: isDesktop ? "minmax(0, 1.3fr) minmax(260px, 0.7fr)" : "1fr",
          gap: isMobile ? 18 : 24,
          alignItems: "center",
          overflow: "hidden",
          position: "relative",
        }}
      >
        <div style={{ position: "relative", zIndex: 1, minWidth: 0 }}>
          <span
            style={{
              display: "inline-block",
              maxWidth: "100%",
              padding: "5px 10px",
              borderRadius: 20,
              background: colorTokens.onBrandSurface,
              border: `1px solid ${colorTokens.onBrandBorder}`,
              color: colorTokens.onBrandStrong,
              fontSize: 10,
              fontWeight: 800,
              letterSpacing: 0.8,
            }}
          >
            SEND AN ERRAND
          </span>
          <h1
            style={{
              fontFamily: fontTokens.display,
              fontWeight: 800,
              fontSize: isMobile ? 25 : 31,
              lineHeight: 1.18,
              letterSpacing: -0.5,
              marginTop: 11,
            }}
          >
            Welcome back, {displayName}.
          </h1>
          <p
            style={{
              color: colorTokens.onBrand,
              fontSize: 13,
              lineHeight: 1.6,
              marginTop: 8,
              maxWidth: 620,
            }}
          >
            Get everyday tasks handled by eligible providers, with clear updates from request to
            delivery.
          </p>
          <div style={{ marginTop: 16 }}>
            <LinkButton
              to="/explore/errands/new"
              icon={<Plus size={14} color={colorTokens.surface} />}
            >
              Create New Errand
            </LinkButton>
          </div>
        </div>
        <div
          aria-hidden="true"
          style={{
            height: isDesktop ? 220 : isMobile ? 150 : 190,
            minWidth: 0,
            position: "relative",
          }}
        >
          <div
            style={{
              position: "absolute",
              inset: 8,
              borderRadius: 22,
              background: colorTokens.onBrandSurface,
              transform: "rotate(3deg)",
            }}
          />
          <div
            style={{
              position: "relative",
              width: "100%",
              height: "100%",
              borderRadius: 20,
              border: `4px solid ${colorTokens.onBrandBorder}`,
              background: colorTokens.onBrandSurface,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            <Navigation size={36} color={colorTokens.surface} />
            <span style={{ fontFamily: fontTokens.display, fontWeight: 800, fontSize: 15 }}>
              Errand Dashboard
            </span>
            <span style={{ fontSize: 11, color: colorTokens.onBrand }}>
              Request · match · track · complete
            </span>
          </div>
        </div>
      </section>

      {errandActivity && errandActivity.state !== "ACTIVE" ? (
        <div style={{ marginTop: 16 }}>
          <InfoNote
            tone="attention"
            title="Errand activity is not active"
            icon={<Clock size={17} />}
          >
            Your Errand activity state is {errandActivity.state}. Activate it in{" "}
            <Link to="/activities" style={{ color: colorTokens.brand, fontWeight: 700 }}>
              Activities
            </Link>{" "}
            before creating or submitting errands. The server checks the capability on every write.
          </InfoNote>
        </div>
      ) : null}

      {denial ? (
        <div style={{ marginTop: 16 }}>
          <DenialNotice denial={denial} />
        </div>
      ) : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "repeat(2, minmax(0, 1fr))" : "repeat(4, minmax(0, 1fr))",
          gap: 12,
          marginTop: 18,
        }}
      >
        <ErrandStatTile
          label="Awaiting acceptance"
          value={String(counts.awaiting)}
          icon={<Clock size={18} />}
          color={colorTokens.attention}
          background={colorTokens.attentionTint}
        />
        <ErrandStatTile
          label="Accepted"
          value={String(counts.assigned)}
          icon={<CheckCircle size={18} />}
          color={colorTokens.brand}
          background={colorTokens.brandTint}
        />
        <ErrandStatTile
          label="In progress"
          value={String(counts.inProgress)}
          icon={<Truck size={18} />}
          color={colorTokens.seller}
          background={colorTokens.sellerTint}
        />
        <ErrandStatTile
          label="Completed"
          value={String(counts.completed)}
          icon={<Award size={18} />}
          color={colorTokens.success}
          background={colorTokens.successTint}
        />
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "1.25fr 0.75fr" : "1fr",
          gap: 18,
          marginTop: 18,
          alignItems: "start",
        }}
      >
        <Card>
          <SectionHeader
            title="Active errands"
            description="Server-returned requests loaded for your account"
            action={
              <Link
                to="/explore/errands/history"
                style={{
                  color: colorTokens.brand,
                  fontSize: 11,
                  fontWeight: 700,
                  textDecoration: "none",
                }}
              >
                View all
              </Link>
            }
          />
          {loading && errands.length === 0 ? (
            <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
              Loading your errands…
            </p>
          ) : activeErrands.length === 0 ? (
            <EmptyState
              icon={<Navigation size={22} color={colorTokens.attention} />}
              title="No active errands"
              description="Send an errand request and follow it here from submission to provider assignment and delivery."
              action={
                <LinkButton to="/explore/errands/new" size="sm">
                  Create New Errand
                </LinkButton>
              }
            />
          ) : (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {activeErrands.map((errand, index) => (
                <div
                  key={errand.id}
                  style={{
                    display: "flex",
                    gap: 12,
                    paddingTop: index === 0 ? 0 : 14,
                    marginTop: index === 0 ? 0 : 14,
                    borderTop: index === 0 ? "none" : `1px solid ${colorTokens.border}`,
                    alignItems: "center",
                    flexWrap: isMobile ? "wrap" : "nowrap",
                  }}
                >
                  <span
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 12,
                      background: colorTokens.attentionTint,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <Navigation size={18} color={colorTokens.attention} />
                  </span>
                  <div style={{ flex: 1, minWidth: isMobile ? 160 : 0 }}>
                    <p style={{ fontSize: 13, fontWeight: 800, color: colorTokens.ink }}>
                      {errand.title}
                    </p>
                    <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 3 }}>
                      {errand.pickupArea} → {errand.dropoffArea} · {errand.weightKg} kg
                    </p>
                    <p style={{ fontSize: 11, color: colorTokens.gray, marginTop: 3 }}>
                      {errand.quotedFeeAmount
                        ? moneyLabel(errand.quotedFeeAmount, errand.currency)
                        : "Quote pending server review"}
                    </p>
                  </div>
                  <StatusFor value={errand.status} />
                  <LinkButton
                    to={
                      errand.status === "DRAFT"
                        ? `/explore/errands/${errand.id}/review`
                        : `/explore/errands/${errand.id}/tracking`
                    }
                    size="sm"
                    variant="ghost"
                  >
                    {errand.status === "DRAFT" ? "Review" : "Track"}
                  </LinkButton>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <SectionHeader title="Need help?" />
          <p style={{ fontSize: 11, color: colorTokens.gray, lineHeight: 1.55, marginTop: 4 }}>
            Coordinate with an assigned provider through Messages, or open My Errands to review each
            request&apos;s server-recorded lifecycle.
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
            <LinkButton
              to="/messages"
              size="sm"
              variant="secondary"
              icon={<MessageCircle size={12} color={colorTokens.brand} />}
            >
              Messages
            </LinkButton>
            <LinkButton to="/explore/errands/history" size="sm" variant="ghost">
              My Errands
            </LinkButton>
          </div>
          <p style={{ fontSize: 10, color: colorTokens.mutedText, lineHeight: 1.5, marginTop: 12 }}>
            Live support forms are not part of this release. Use the approved Messages screen for
            errand conversations once a provider is assigned.
          </p>
        </Card>
      </div>
    </main>
  )
}

function ErrandHomeContainer({ session }: { readonly session: SessionResponse }) {
  const errandsQuery = useQuery({
    queryKey: ["errands", "home", "list"],
    queryFn: async () =>
      expectResult(await apiClient.listMyErrands({ limit: "50" })) as unknown as ErrandPage,
  })

  return (
    <ErrandHomeView
      session={session}
      errands={errandsQuery.data?.data ?? []}
      loading={errandsQuery.isPending}
      denial={errandsQuery.error ? denialFrom(errandsQuery.error) : undefined}
    />
  )
}

export function ErrandHomeScreen() {
  return (
    <ErrandScreen active="errand-home">
      {(session) => <ErrandHomeContainer session={session} />}
    </ErrandScreen>
  )
}
