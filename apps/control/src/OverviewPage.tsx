import { useEffect, useState } from "react"
import { Link } from "react-router"

import {
  api,
  errorMessage,
  type ApprovalRequest,
  type CaseSummary,
  type PartnerOrganisation,
  type VerificationReview,
} from "./api"

interface OverviewPageProps {
  readonly capabilities: readonly string[]
}

interface AttentionItem {
  readonly key: string
  readonly kind: "Case" | "Approval" | "Verification"
  readonly reference: string
  readonly title: string
  readonly status: string
  readonly createdAt: string
  readonly to: string
}

interface OverviewData {
  readonly cases: readonly CaseSummary[] | null
  readonly approvals: readonly ApprovalRequest[] | null
  readonly verification: readonly VerificationReview[] | null
  readonly partners: readonly PartnerOrganisation[] | null
}

const CLOSED_CASE_STATUSES = new Set(["CLOSED", "ARCHIVED"])

function statusTone(kind: AttentionItem["kind"], status: string): string {
  const normalized = status.toLowerCase()
  if (kind === "Approval") {
    return normalized === "pending" ? "chip" : "chip chip-ok"
  }
  if (kind === "Verification") {
    return normalized === "pending" ? "chip" : "chip chip-ok"
  }
  if (normalized === "escalated" || normalized === "decided") return "chip chip-danger"
  return "chip"
}

/**
 * Operational overview for the control portal.
 *
 * Every figure is derived from the existing capability-gated control APIs, so
 * it reflects the live database and the viewer's own authorised scope. A
 * section whose capability is absent is not requested and is not shown.
 */
export function OverviewPage({ capabilities }: OverviewPageProps) {
  const canReadCases =
    capabilities.includes("admin.case.read") || capabilities.includes("admin.case.assign")
  const canReadApprovals =
    capabilities.includes("admin.approval.read") || capabilities.includes("admin.approval.decide")
  const canReadVerification = capabilities.includes("admin.verification.review")
  const canReadPartners =
    capabilities.includes("admin.partner.read") || capabilities.includes("admin.partner.manage")
  const anyQueue = canReadCases || canReadApprovals || canReadVerification
  const anyData = anyQueue || canReadPartners

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | undefined>()
  const [data, setData] = useState<OverviewData>({
    cases: null,
    approvals: null,
    verification: null,
    partners: null,
  })

  useEffect(() => {
    if (!anyData) {
      setLoading(false)
      return
    }
    let active = true
    setLoading(true)
    setError(undefined)
    Promise.all([
      canReadCases ? api.listCases("", "", "") : Promise.resolve(null),
      canReadApprovals ? api.listApprovals() : Promise.resolve(null),
      canReadVerification ? api.listVerification("") : Promise.resolve(null),
      canReadPartners ? api.listPartners() : Promise.resolve(null),
    ])
      .then(([cases, approvals, verification, partners]) => {
        if (!active) return
        setData({ cases, approvals, verification, partners })
      })
      .catch((value: unknown) => {
        if (active) setError(errorMessage(value))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [canReadCases, canReadApprovals, canReadVerification, canReadPartners, anyData])

  if (!anyData) return null

  const openCases =
    data.cases?.filter(
      (entry) =>
        !CLOSED_CASE_STATUSES.has(entry.status) &&
        !(canReadVerification && entry.caseType === "verification_review"),
    ) ?? []
  const pendingApprovals = data.approvals?.filter((entry) => entry.status === "pending") ?? []
  const pendingVerification =
    data.verification?.filter((entry) => entry.reviewStatus === "pending") ?? []
  const activePartners = data.partners?.filter((entry) => entry.status === "active") ?? []

  const allAttention: readonly AttentionItem[] = [
    ...openCases.map((entry) => ({
      key: `case-${entry.id}`,
      kind: "Case" as const,
      reference: entry.reference,
      title: entry.title,
      status: entry.status,
      createdAt: entry.createdAt,
      to: "/cases",
    })),
    ...pendingApprovals.map((entry) => ({
      key: `approval-${entry.id}`,
      kind: "Approval" as const,
      reference: entry.reference,
      title: `${entry.actionType} · ${entry.targetType}`,
      status: entry.status,
      createdAt: entry.createdAt,
      to: "/approvals",
    })),
    ...pendingVerification.map((entry) => ({
      key: `verification-${entry.caseId}`,
      kind: "Verification" as const,
      reference: entry.reference,
      title: entry.title,
      status: entry.reviewStatus,
      createdAt: entry.createdAt,
      to: "/verification",
    })),
  ].sort((left, right) => right.createdAt.localeCompare(left.createdAt))
  const attention = allAttention.slice(0, 6)

  return (
    <div className="dash-stack">
      <section className="panel" aria-labelledby="operations-overview-title">
        <div className="panel-head">
          <div>
            <p className="eyebrow">Live operations</p>
            <h2 id="operations-overview-title">Operations overview</h2>
          </div>
          {loading && (
            <span className="muted" role="status">
              Loading…
            </span>
          )}
        </div>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        <div className="ops-grid">
          {canReadCases && data.cases && (
            <Link className="ops-card" to="/cases">
              <span className="ops-label">Open cases</span>
              <strong className="ops-value">{openCases.length}</strong>
              <span className="muted">{data.cases.length} visible in your scope</span>
            </Link>
          )}
          {canReadApprovals && data.approvals && (
            <Link className="ops-card" to="/approvals">
              <span className="ops-label">Pending approvals</span>
              <strong className="ops-value">{pendingApprovals.length}</strong>
              <span className="muted">{data.approvals.length} total requests</span>
            </Link>
          )}
          {canReadVerification && data.verification && (
            <Link className="ops-card" to="/verification">
              <span className="ops-label">Verification reviews</span>
              <strong className="ops-value">{pendingVerification.length}</strong>
              <span className="muted">{data.verification.length} in the queue</span>
            </Link>
          )}
          {canReadPartners && data.partners && (
            <Link className="ops-card" to="/partners">
              <span className="ops-label">Active partners</span>
              <strong className="ops-value">{activePartners.length}</strong>
              <span className="muted">{data.partners.length} organisations</span>
            </Link>
          )}
        </div>
      </section>

      {anyQueue && (
        <section className="panel" aria-labelledby="needs-attention-title">
          <div className="panel-head">
            <h2 id="needs-attention-title">Needs attention</h2>
            <span className="muted">
              {attention.length === allAttention.length
                ? allAttention.length
                : `${attention.length} of ${allAttention.length}`}
            </span>
          </div>
          {loading && (
            <p className="muted" role="status">
              Loading your queues…
            </p>
          )}
          {!loading && !error && attention.length === 0 && (
            <p className="muted">Nothing needs attention in your permitted queues.</p>
          )}
          {!loading && !error && attention.length > 0 && (
            <ul className="attention-list">
              {attention.map((item) => (
                <li className="attention-item" key={item.key}>
                  <div className="attention-copy">
                    <span className="chip">{item.kind}</span>
                    <span className="attention-title">{item.title}</span>
                    <span className="muted mono">{item.reference}</span>
                  </div>
                  <div className="attention-meta">
                    <span className={statusTone(item.kind, item.status)}>{item.status}</span>
                    <Link
                      className="button button-quiet button-small button-link"
                      to={item.to}
                      aria-label={`Open ${item.kind} ${item.reference}`}
                    >
                      Open
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}
