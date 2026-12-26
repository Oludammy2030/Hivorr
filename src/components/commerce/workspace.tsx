import { useEffect, useRef, useState } from "react"

import { MessageCircle } from "lucide-react"

import { Card, LinkButton, SectionHeader } from "@hivorr/design"
import type { Delivery } from "@hivorr/shared"

import { CommerceDisputesSection } from "./disputes-panel"
import { CommerceRatingsSection } from "./ratings-panel"
import { CommerceTrackingSection } from "./tracking-panel"
import type { TrackingStreamState } from "./use-tracking-stream"
import { CommerceTabs, type CommerceTab, type CommerceTone } from "./ui"

export type CommerceWorkspaceTab = "tracking" | "ratings" | "disputes"

const WORKSPACE_TABS: readonly CommerceTab[] = [
  { id: "tracking", label: "Tracking & delivery" },
  { id: "ratings", label: "Ratings & reviews" },
  { id: "disputes", label: "Disputes" },
]

export interface CommerceWorkspaceSectionProps {
  readonly contextType: "order" | "errand"
  readonly contextId: string
  readonly viewer: "recipient" | "rider" | "seller"
  readonly accountId: string
  readonly tone?: CommerceTone
  readonly initialDeliveryId?: string
  readonly initialDelivery?: Delivery
  readonly trackingStream?: TrackingStreamState
  readonly trackingAvailable?: boolean
  readonly canOpenDispute?: boolean
  readonly showDeliverySummary?: boolean
  readonly defaultTab?: CommerceWorkspaceTab
}

/**
 * Shared order/errand/delivery workspace (EP-04-054).
 *
 * Composes the server-driven tracking, ratings and party-only dispute panels
 * for every party shell. Only the active tab mounts, so no unneeded request or
 * stream is opened. Every action and value remains server-owned.
 */
export function CommerceWorkspaceSection({
  contextType,
  contextId,
  viewer,
  accountId,
  tone = "brand",
  initialDeliveryId,
  initialDelivery,
  trackingStream,
  trackingAvailable = true,
  canOpenDispute = false,
  showDeliverySummary = true,
  defaultTab = "tracking",
}: CommerceWorkspaceSectionProps) {
  const [tab, setTab] = useState<CommerceWorkspaceTab>(defaultTab)
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const idPrefix = `commerce-workspace-${contextType}-${contextId}`
  const contextKey = `${contextType}:${contextId}`

  useEffect(() => {
    setTab(defaultTab)
  }, [contextKey, defaultTab])

  function changeTab(next: string) {
    const resolved = next as CommerceWorkspaceTab
    setTab(resolved)
    tabRefs.current[resolved]?.focus()
  }

  return (
    <Card padding={20}>
      <SectionHeader
        title={contextType === "order" ? "Order workspace" : "Errand workspace"}
        description="Shared tracking, rating and dispute surfaces. Values, events and permitted actions come from the server."
        action={
          <LinkButton
            to={`/messages?contextType=${contextType}&contextId=${contextId}`}
            size="sm"
            variant="secondary"
            icon={<MessageCircle size={12} />}
          >
            Open messages
          </LinkButton>
        }
      />
      <CommerceTabs
        tabs={WORKSPACE_TABS}
        value={tab}
        onChange={changeTab}
        tone={tone}
        label="Shared workspace sections"
        idPrefix={idPrefix}
        tabRefs={(id, element) => {
          tabRefs.current[id] = element
        }}
      />
      <div
        role="tabpanel"
        id={`${idPrefix}-panel-${tab}`}
        aria-labelledby={`${idPrefix}-tab-${tab}`}
      >
        {tab === "tracking" ? (
          <CommerceTrackingSection
            key={contextKey}
            contextType={contextType}
            contextId={contextId}
            viewer={viewer}
            accountId={accountId}
            initialDeliveryId={initialDeliveryId}
            initialDelivery={initialDelivery}
            externalStream={trackingStream}
            trackingAvailable={trackingAvailable}
            showDeliverySummary={showDeliverySummary}
            tone={tone}
          />
        ) : null}
        {tab === "ratings" ? (
          <CommerceRatingsSection
            key={contextKey}
            contextType={contextType}
            contextId={contextId}
            accountId={accountId}
            tone={tone}
          />
        ) : null}
        {tab === "disputes" ? (
          <CommerceDisputesSection
            key={contextKey}
            contextType={contextType}
            contextId={contextId}
            accountId={accountId}
            tone={tone}
            canOpenDispute={canOpenDispute}
          />
        ) : null}
      </div>
    </Card>
  )
}
