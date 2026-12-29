import { useEffect, useRef, useState, type FormEvent } from "react"

import {
  api,
  errorMessage,
  type EngineeringAdvisoryView,
  type EngineeringComponentView,
  type EngineeringDecisionView,
  type EngineeringOverview,
  type EngineeringReleaseEvidenceView,
} from "./api"
import { formatTime } from "./format"

type EngineeringTab = "overview" | "inventory" | "advisories" | "decisions" | "evidence" | "health"

const TABS: readonly { readonly id: EngineeringTab; readonly label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "inventory", label: "Software inventory" },
  { id: "advisories", label: "Security advisories" },
  { id: "decisions", label: "Decisions & risk" },
  { id: "evidence", label: "Release evidence" },
  { id: "health", label: "Monitoring health" },
]

const TAB_HEADING_IDS: Readonly<Record<EngineeringTab, string>> = {
  overview: "engineering-update-title",
  inventory: "engineering-inventory-title",
  advisories: "engineering-advisories-title",
  decisions: "engineering-decisions-title",
  evidence: "engineering-release-evidence-title",
  health: "engineering-source-health-title",
}

const RELEASE_EVIDENCE_LABELS: Readonly<Record<string, string>> = {
  staging_verification: "Staging verification",
  release_candidate: "Release candidate",
  founder_approval: "Founder approval",
  production_deployment: "Production deployment",
}

const DECISION_ACTION_LABELS: Readonly<Record<string, string>> = {
  "engineering.update_decision": "Update decision",
  "engineering.risk_acceptance": "Risk acceptance",
}

const LABELS: Readonly<Record<string, string>> = {
  approaching_eol: "Approaching end of life",
  end_of_life: "End of life",
  unsupported: "Unsupported",
  never_synced: "Never synced",
  internet_facing: "Internet-facing",
  release: "Release",
}

function displayValue(value: string): string {
  return LABELS[value] ?? value.split("_").join(" ")
}

function updateLabel(value: boolean | null): string {
  if (value === true) return "Update observed"
  if (value === false) return "Up to date"
  return "Update state unknown"
}

function updateTone(value: boolean | null): string {
  if (value === true) return "chip chip-danger"
  if (value === false) return "chip chip-ok"
  return "chip"
}

function severityTone(severity: string): string {
  return severity === "critical" || severity === "high" ? "chip chip-danger" : "chip"
}

function statusTone(status: string): string {
  if (status === "healthy" || status === "succeeded") return "chip chip-ok"
  if (status === "failed" || status === "degraded") return "chip chip-danger"
  return "chip"
}

function timeOrDash(value: string | null): string {
  return value ? formatTime(value) : "-"
}

function textOrDash(value: string | null): string {
  return value ?? "-"
}

function decisionStatusTone(status: string): string {
  if (status === "approved") return "chip chip-ok"
  if (status === "rejected") return "chip chip-danger"
  return "chip"
}

export function releaseEvidenceStatusTone(evidence: EngineeringReleaseEvidenceView): string {
  if (evidence.evidenceType === "founder_approval") return "chip chip-ok"
  if (
    evidence.evidenceType === "staging_verification" ||
    evidence.evidenceType === "production_deployment"
  ) {
    if (evidence.status === "success") return "chip chip-ok"
    if (
      ["failure", "cancelled", "timed_out", "startup_failure", "stale"].includes(evidence.status)
    ) {
      return "chip chip-danger"
    }
    return "chip"
  }
  return "chip"
}

function releaseEvidenceLabel(evidenceType: string): string {
  return RELEASE_EVIDENCE_LABELS[evidenceType] ?? evidenceType.split("_").join(" ")
}

export function activeDecisionAdvisories(
  advisories: readonly EngineeringAdvisoryView[],
  target: Pick<EngineeringComponentView, "name" | "installedVersion"> | null,
): EngineeringAdvisoryView[] {
  if (!target || target.installedVersion === null) return []
  return Array.from(
    new Map(
      advisories
        .filter(
          (advisory) =>
            advisory.withdrawnAt === null &&
            advisory.matchStatus === "affected" &&
            advisory.componentName === target.name &&
            advisory.installedVersion === target.installedVersion,
        )
        .map((advisory) => [advisory.advisoryId, advisory]),
    ).values(),
  )
}

export function decisionConfirmLabel(outcome: "approve" | "reject", reference: string): string {
  return `${outcome === "approve" ? "Confirm approval" : "Confirm rejection"} ${reference}`
}

export interface EngineeringUpdatePageProps {
  readonly initialData?: EngineeringOverview
  readonly initialTab?: EngineeringTab
  readonly capabilities?: readonly string[]
  readonly permissions?: readonly string[]
  readonly currentUserId?: string
}

export function EngineeringUpdatePage({
  initialData,
  initialTab = "overview",
  capabilities = [],
  permissions = [],
  currentUserId,
}: EngineeringUpdatePageProps = {}) {
  const [tab, setTab] = useState<EngineeringTab>(initialTab)
  const [data, setData] = useState<EngineeringOverview | null>(initialData ?? null)
  const [loading, setLoading] = useState(!initialData)
  const [error, setError] = useState<string | undefined>()
  const [inventoryQuery, setInventoryQuery] = useState("")
  const [updateFilter, setUpdateFilter] = useState("all")
  const [criticalityFilter, setCriticalityFilter] = useState("all")
  const [environmentFilter, setEnvironmentFilter] = useState("all")
  const [decisionAction, setDecisionAction] = useState<
    "engineering.update_decision" | "engineering.risk_acceptance"
  >("engineering.update_decision")
  const [decisionTarget, setDecisionTarget] = useState("")
  const [decisionTargetVersion, setDecisionTargetVersion] = useState("")
  const [decisionAdvisory, setDecisionAdvisory] = useState("")
  const [decisionRationale, setDecisionRationale] = useState("")
  const [decisionNotice, setDecisionNotice] = useState<string | undefined>()
  const [decisionError, setDecisionError] = useState<string | undefined>()
  const [decisionRequestBusy, setDecisionRequestBusy] = useState(false)
  const [decideTarget, setDecideTarget] = useState<{
    readonly decisionId: string
    readonly outcome: "approve" | "reject"
  } | null>(null)
  const [decideReason, setDecideReason] = useState("")
  const [decideError, setDecideError] = useState<string | undefined>()
  const [decisionActingId, setDecisionActingId] = useState<string | null>(null)
  const focusTabHeading = useRef(false)
  const decideReasonRef = useRef<HTMLTextAreaElement | null>(null)
  const decideReturnFocusRef = useRef<HTMLElement | null>(null)
  const decideReturnFocusIdRef = useRef<string | null>(null)
  const restoreDecideFocusRef = useRef(false)
  const canRequestDecision = capabilities.includes("admin.engineering.request")
  const canDecideDecision =
    capabilities.includes("admin.engineering.decide") &&
    permissions.includes("admin.approval.decide")

  useEffect(() => {
    if (!focusTabHeading.current) return
    focusTabHeading.current = false
    document.getElementById(TAB_HEADING_IDS[tab])?.focus()
  }, [tab])

  useEffect(() => {
    if (decideTarget) {
      decideReasonRef.current?.focus()
      return
    }
    if (!restoreDecideFocusRef.current) return
    restoreDecideFocusRef.current = false
    const reconnectedTrigger = decideReturnFocusIdRef.current
      ? document.getElementById(decideReturnFocusIdRef.current)
      : null
    const target = decideReturnFocusRef.current
    if (reconnectedTrigger) reconnectedTrigger.focus()
    else if (target?.isConnected) target.focus()
    else document.getElementById("engineering-decisions-title")?.focus()
  }, [decideTarget])

  function changeTab(next: EngineeringTab, moveFocus = false) {
    if (moveFocus) focusTabHeading.current = true
    setTab(next)
  }

  function clearFilters() {
    setInventoryQuery("")
    setUpdateFilter("all")
    setCriticalityFilter("all")
    setEnvironmentFilter("all")
  }

  async function submitDecisionRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setDecisionError(undefined)
    setDecisionNotice(undefined)
    const component = decisionTargets.find(
      (item) => `${item.componentId}|${item.installedVersion}` === decisionTarget,
    )
    if (!component || !component.installedVersion) {
      setDecisionError("Choose a current component installation.")
      return
    }
    if (decisionRationale.trim().length < 5) {
      setDecisionError("A rationale of at least five characters is required.")
      return
    }
    if (decisionAction === "engineering.update_decision" && !decisionTargetVersion.trim()) {
      setDecisionError("A target version is required for an update decision.")
      return
    }
    if (decisionAction === "engineering.risk_acceptance" && !decisionAdvisory) {
      setDecisionError("An advisory is required for a risk acceptance.")
      return
    }
    if (decisionAction === "engineering.risk_acceptance") {
      if (decisionAdvisories.length === 0) {
        setDecisionError(
          "No active advisory is observed for this component and version, so a risk acceptance cannot be requested.",
        )
        return
      }
      if (
        !decisionAdvisory ||
        !decisionAdvisories.some((item) => item.advisoryId === decisionAdvisory)
      ) {
        setDecisionError("Choose an active advisory for this component and version.")
        return
      }
    }
    setDecisionRequestBusy(true)
    try {
      const created = await api.requestEngineeringDecision({
        actionType: decisionAction,
        componentId: component.componentId,
        installedVersion: component.installedVersion,
        targetVersion:
          decisionAction === "engineering.update_decision"
            ? decisionTargetVersion.trim()
            : undefined,
        advisoryCode:
          decisionAction === "engineering.risk_acceptance" ? decisionAdvisory : undefined,
        rationale: decisionRationale.trim(),
      })
      setDecisionNotice(
        `Decision request ${created.reference} recorded as pending. It does not install or deploy anything.`,
      )
      setDecisionRationale("")
      setDecisionAdvisory("")
      load()
    } catch (value) {
      setDecisionError(errorMessage(value))
    } finally {
      setDecisionRequestBusy(false)
    }
  }

  function beginDecide(
    decision: EngineeringDecisionView,
    outcome: "approve" | "reject",
    trigger: HTMLElement,
  ) {
    decideReturnFocusRef.current = trigger
    decideReturnFocusIdRef.current = `decision-${outcome}-${decision.id}`
    restoreDecideFocusRef.current = false
    setDecideTarget({ decisionId: decision.id, outcome })
    setDecideReason("")
    setDecideError(undefined)
    setDecisionNotice(undefined)
  }

  function closeDecide(focusTarget: "trigger" | "heading" | "none" = "trigger") {
    restoreDecideFocusRef.current = focusTarget !== "none"
    if (focusTarget === "heading") {
      decideReturnFocusRef.current = null
      decideReturnFocusIdRef.current = null
    }
    setDecideTarget(null)
    setDecideReason("")
    setDecideError(undefined)
  }

  async function submitDecision(
    event: FormEvent<HTMLFormElement>,
    decision: EngineeringDecisionView,
    outcome: "approve" | "reject",
  ) {
    event.preventDefault()
    if (decideReason.trim().length < 5) {
      setDecideError("A decision reason of at least five characters is required.")
      return
    }
    setDecisionActingId(decision.id)
    setDecideError(undefined)
    setDecisionNotice(undefined)
    try {
      const updated = await api.decideEngineeringDecision(
        decision.approvalRequestId,
        outcome,
        decideReason.trim(),
      )
      setDecisionNotice(
        `Decision ${updated.reference} is ${updated.status}. This is a governance record only; no installation or deployment is performed.`,
      )
      closeDecide("heading")
      load()
    } catch (value) {
      setDecideError(errorMessage(value))
    } finally {
      setDecisionActingId(null)
    }
  }

  function load() {
    setLoading(true)
    setError(undefined)
    api
      .engineeringOverview()
      .then(setData)
      .catch((value: unknown) => setError(errorMessage(value)))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    if (initialData) return
    let active = true
    setLoading(true)
    api
      .engineeringOverview()
      .then((value) => {
        if (active) setData(value)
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
  }, [initialData])

  const components = data?.components ?? []
  const query = inventoryQuery.trim().toLowerCase()
  const environments = [...new Set(components.map((item) => item.environment).filter(Boolean))]
  const filteredComponents = components.filter((component) => {
    if (query && !`${component.name} ${component.componentKey}`.toLowerCase().includes(query)) {
      return false
    }
    if (updateFilter === "available" && component.updateAvailable !== true) {
      return false
    }
    if (updateFilter === "up_to_date" && component.updateAvailable !== false) return false
    if (
      updateFilter === "unknown" &&
      !(component.installedVersion !== null && component.updateAvailable === null)
    ) {
      return false
    }
    if (criticalityFilter !== "all" && component.criticality !== criticalityFilter) return false
    if (environmentFilter !== "all" && component.environment !== environmentFilter) return false
    return true
  })
  const hasCompletedAdvisorySync =
    data?.sources.some((source) => source.source === "osv" && source.lastSuccessAt !== null) ??
    false
  const decisionTargets = Array.from(
    new Map(
      components
        .filter((component) => component.installedVersion !== null)
        .map((component) => [`${component.componentId}|${component.installedVersion}`, component]),
    ).values(),
  )
  const selectedDecisionTarget =
    decisionTargets.find(
      (item) => `${item.componentId}|${item.installedVersion}` === decisionTarget,
    ) ?? null
  const decisionAdvisories = activeDecisionAdvisories(
    data?.advisories ?? [],
    selectedDecisionTarget,
  )
  const decisions = data?.decisions ?? []
  function targetEnvironments(component: EngineeringComponentView): string {
    const values = Array.from(
      new Set(
        components
          .filter(
            (item) =>
              item.componentId === component.componentId &&
              item.installedVersion === component.installedVersion,
          )
          .map((item) => item.environment)
          .filter((environment): environment is string => environment !== null),
      ),
    )
    return values.length > 0 ? ` (${values.join(", ")})` : ""
  }
  const decisionRequestReady = Boolean(
    decisionTarget &&
    selectedDecisionTarget &&
    decisionRationale.trim().length >= 5 &&
    (decisionAction === "engineering.update_decision"
      ? decisionTargetVersion.trim().length > 0
      : decisionAdvisory &&
        decisionAdvisories.some((advisory) => advisory.advisoryId === decisionAdvisory)),
  )

  return (
    <div className="dash-stack">
      <section className="panel" aria-labelledby="engineering-update-title">
        <div className="panel-head">
          <div>
            <p className="eyebrow">Engineering governance - Phases 1-4</p>
            <h2 id="engineering-update-title" tabIndex={-1}>
              Engineering Update Management
            </h2>
          </div>
          <button
            type="button"
            className="button button-quiet button-small engineering-touch"
            onClick={load}
            disabled={loading}
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>
        <p className="muted">
          Read-only inventory and source observations plus governance decision records and read-only
          GitHub release evidence. Decisions and evidence do not install updates or deploy anything;
          GitHub remains the release and deployment authority. Unknown update states are never shown
          as up to date.
        </p>
        <div className="access-tabs" role="group" aria-label="Engineering update sections">
          {TABS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              aria-pressed={tab === entry.id}
              disabled={!data}
              className={
                tab === entry.id
                  ? "access-tab engineering-tab is-active"
                  : "access-tab engineering-tab"
              }
              onClick={() => changeTab(entry.id)}
            >
              {entry.label}
            </button>
          ))}
        </div>
        <p className="muted" role="status">
          {loading
            ? "Loading the latest snapshot..."
            : data
              ? `Latest snapshot loaded ${formatTime(data.generatedAt)}${error ? " (previous snapshot retained after refresh failure)" : ""}`
              : ""}
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
            {data ? " Showing the previous snapshot; refresh again before relying on it." : ""}
          </p>
        )}
        {loading && !data && <p className="muted">Loading engineering inventory...</p>}
      </section>

      {data && tab === "overview" && (
        <>
          <section className="panel" aria-label="Engineering monitoring summary">
            <div className="ops-grid">
              <button
                type="button"
                className="ops-card"
                style={{ textAlign: "left", font: "inherit" }}
                onClick={() => changeTab("inventory", true)}
              >
                <span className="ops-label">Components monitored</span>
                <strong className="ops-value">{data.summary.totalComponents}</strong>
                <span className="muted">
                  {data.summary.installedComponents} with an SBOM installation
                </span>
              </button>
              <button
                type="button"
                className="ops-card"
                style={{ textAlign: "left", font: "inherit" }}
                onClick={() => changeTab("inventory", true)}
              >
                <span className="ops-label">Updates observed</span>
                <strong className="ops-value">{data.summary.componentsWithUpdates}</strong>
                <span className="muted">
                  {data.summary.componentsWithUnknownUpdateState} unknown update state
                </span>
              </button>
              <button
                type="button"
                className="ops-card"
                style={{ textAlign: "left", font: "inherit" }}
                onClick={() => changeTab("advisories", true)}
              >
                <span className="ops-label">Components with advisories</span>
                <strong className="ops-value">{data.summary.componentsWithAdvisories}</strong>
                <span className="muted">
                  {data.summary.criticalOrHighAdvisories} critical/high active observations
                </span>
              </button>
              <button
                type="button"
                className="ops-card"
                style={{ textAlign: "left", font: "inherit" }}
                onClick={() => changeTab("health", true)}
              >
                <span className="ops-label">Unhealthy sources</span>
                <strong className="ops-value">{data.summary.unhealthySources}</strong>
                <span className="muted">Source health is separate from update state</span>
              </button>
            </div>
            <p className="muted">Snapshot generated {formatTime(data.generatedAt)}.</p>
          </section>

          <section className="panel">
            <h2>Source status</h2>
            {data.sources.length === 0 ? (
              <p className="muted">No source sync has run yet. Update state is unknown.</p>
            ) : (
              <div className="chip-list">
                {data.sources.map((source) => (
                  <span key={source.source} className={statusTone(source.status)}>
                    {source.source}: {displayValue(source.status)}
                  </span>
                ))}
              </div>
            )}
            <p className="muted">
              No components or advisories are shown as safe merely because a source has not reported
              them.
            </p>
          </section>
        </>
      )}

      {data && tab === "inventory" && (
        <section className="panel" aria-labelledby="engineering-inventory-title">
          <h2 id="engineering-inventory-title" tabIndex={-1}>
            Software inventory
          </h2>
          {components.length === 0 ? (
            <p className="muted">
              No SBOM has been imported yet. Import a CycloneDX SBOM to populate inventory.
            </p>
          ) : (
            <>
              <div className="user-toolbar engineering-toolbar">
                <label className="filter-field">
                  <span>Search</span>
                  <input
                    className="search-input"
                    placeholder="Search name or component key"
                    value={inventoryQuery}
                    onChange={(event) => setInventoryQuery(event.target.value)}
                  />
                </label>
                <label className="filter-field">
                  <span>Update state</span>
                  <select
                    className="filter-select"
                    value={updateFilter}
                    onChange={(event) => setUpdateFilter(event.target.value)}
                  >
                    <option value="all">All update states</option>
                    <option value="available">Update observed</option>
                    <option value="up_to_date">Up to date</option>
                    <option value="unknown">Unknown</option>
                  </select>
                </label>
                <label className="filter-field">
                  <span>Criticality</span>
                  <select
                    className="filter-select"
                    value={criticalityFilter}
                    onChange={(event) => setCriticalityFilter(event.target.value)}
                  >
                    <option value="all">All criticality</option>
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                    <option value="unknown">Unknown</option>
                  </select>
                </label>
                <label className="filter-field">
                  <span>Environment</span>
                  <select
                    className="filter-select"
                    value={environmentFilter}
                    onChange={(event) => setEnvironmentFilter(event.target.value)}
                  >
                    <option value="all">All environments</option>
                    {environments.map((environment) => (
                      <option key={environment} value={environment ?? ""}>
                        {environment}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="button button-quiet button-small engineering-touch"
                  onClick={clearFilters}
                >
                  Clear filters
                </button>
              </div>
              <p className="muted" role="status">
                Showing {filteredComponents.length} of {components.length} inventory rows.
              </p>
              {filteredComponents.length === 0 ? (
                <p className="muted" role="status">
                  No components match these filters.
                </p>
              ) : (
                <div
                  className="table-wrap"
                  role="region"
                  aria-label="Software inventory table"
                  tabIndex={0}
                >
                  <table
                    className="table table-readonly"
                    aria-labelledby="engineering-inventory-title"
                  >
                    <thead>
                      <tr>
                        <th scope="col">Component</th>
                        <th scope="col">Owner / criticality</th>
                        <th scope="col">Environment</th>
                        <th scope="col">Installed</th>
                        <th scope="col">Latest observed</th>
                        <th scope="col">Update state</th>
                        <th scope="col">Advisories</th>
                        <th scope="col">Lifecycle</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredComponents.map((component, index) => (
                        <tr
                          key={`${component.componentId}:${component.environment ?? "none"}:${component.installedVersion ?? "none"}:${index}`}
                        >
                          <td>
                            <div>{component.name}</div>
                            <div className="muted mono">{component.componentKey}</div>
                          </td>
                          <td>
                            <div>{component.ownerName}</div>
                            <span
                              className={
                                component.criticality === "critical" ||
                                component.criticality === "high"
                                  ? "chip chip-danger"
                                  : "chip"
                              }
                            >
                              {displayValue(component.criticality)}
                            </span>
                          </td>
                          <td>{textOrDash(component.environment)}</td>
                          <td className="mono">{textOrDash(component.installedVersion)}</td>
                          <td className="mono">{textOrDash(component.latestVersion)}</td>
                          <td>
                            <span className={updateTone(component.updateAvailable)}>
                              {updateLabel(component.updateAvailable)}
                            </span>
                          </td>
                          <td>{component.advisoryCount}</td>
                          <td>{displayValue(component.lifecycleStatus)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {data && tab === "advisories" && (
        <section className="panel" aria-labelledby="engineering-advisories-title">
          <h2 id="engineering-advisories-title" tabIndex={-1}>
            Security advisory observations
          </h2>
          <p className="muted">
            Raw official-source matches, not a prioritised risk finding. Withdrawn advisories remain
            visible so source lag is not mistaken for an active vulnerability.
          </p>
          {data.advisories.length === 0 ? (
            <p className="muted">
              {hasCompletedAdvisorySync
                ? "No advisory observations are recorded in the current snapshot. This is not a security assurance."
                : "No advisory sync has completed yet, so no conclusion can be drawn."}
            </p>
          ) : (
            <>
              {data.advisories.length < data.advisoryTotal && (
                <p className="muted">
                  Showing {data.advisories.length} of {data.advisoryTotal} current advisory
                  observations.
                </p>
              )}
              <div
                className="table-wrap"
                role="region"
                aria-label="Security advisory observations table"
                tabIndex={0}
              >
                <table
                  className="table table-readonly"
                  aria-labelledby="engineering-advisories-title"
                >
                  <thead>
                    <tr>
                      <th scope="col">Advisory</th>
                      <th scope="col">Component</th>
                      <th scope="col">Environment</th>
                      <th scope="col">Installed</th>
                      <th scope="col">Severity</th>
                      <th scope="col">Match</th>
                      <th scope="col">Fixed</th>
                      <th scope="col">Summary</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.advisories.map((advisory) => (
                      <tr key={advisory.id}>
                        <td className="mono">{advisory.advisoryId}</td>
                        <td>{advisory.componentName}</td>
                        <td>{textOrDash(advisory.environment)}</td>
                        <td className="mono">{advisory.installedVersion}</td>
                        <td>
                          <span className={severityTone(advisory.severity)}>
                            {advisory.severity}
                          </span>
                        </td>
                        <td>
                          <span
                            className={
                              advisory.matchStatus === "affected" ? "chip chip-danger" : "chip"
                            }
                          >
                            {displayValue(advisory.matchStatus)}
                          </span>
                        </td>
                        <td className="mono">{textOrDash(advisory.fixedVersion)}</td>
                        <td>{advisory.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {data && tab === "decisions" && (
        <section className="panel" aria-labelledby="engineering-decisions-title">
          <h2 id="engineering-decisions-title" tabIndex={-1}>
            Decisions & risk acceptance
          </h2>
          <p className="muted">
            Governance records only. A recorded decision never installs an update, approves a
            deployment or changes GitHub release authority; production promotion remains a separate
            founder-controlled workflow.
          </p>
          <p className="muted" role="status">
            {decisionNotice ?? ""}
          </p>
          {decisionError && (
            <p className="error" role="alert">
              {decisionError}
            </p>
          )}

          {canRequestDecision ? (
            decisionTargets.length === 0 ? (
              <p className="muted">
                No current SBOM installations are available to request a decision. Import a SBOM
                before requesting an engineering decision or risk acceptance.
              </p>
            ) : (
              <form
                className="ops-card"
                onSubmit={submitDecisionRequest}
                aria-label="Request an engineering decision"
              >
                <h3>Request a decision</h3>
                <div className="user-toolbar">
                  <label className="filter-field">
                    <span>Decision type (required)</span>
                    <select
                      className="filter-select"
                      required
                      value={decisionAction}
                      onChange={(event) => {
                        setDecisionAction(
                          event.target.value as
                            | "engineering.update_decision"
                            | "engineering.risk_acceptance",
                        )
                        setDecisionAdvisory("")
                      }}
                    >
                      <option value="engineering.update_decision">Update decision</option>
                      <option value="engineering.risk_acceptance">Risk acceptance</option>
                    </select>
                  </label>
                  <label className="filter-field">
                    <span>Current installation (required)</span>
                    <select
                      className="filter-select"
                      required
                      value={decisionTarget}
                      aria-describedby="decision-installation-hint"
                      onChange={(event) => {
                        const value = event.target.value
                        setDecisionTarget(value)
                        setDecisionAdvisory("")
                        const selected = decisionTargets.find(
                          (item) => `${item.componentId}|${item.installedVersion}` === value,
                        )
                        setDecisionTargetVersion(selected?.latestVersion ?? "")
                      }}
                    >
                      <option value="">Choose component and version</option>
                      {decisionTargets.map((component) => (
                        <option
                          key={`${component.componentId}|${component.installedVersion}`}
                          value={`${component.componentId}|${component.installedVersion}`}
                        >
                          {component.name} {component.installedVersion}
                          {targetEnvironments(component)}
                        </option>
                      ))}
                    </select>
                    <span id="decision-installation-hint" className="muted">
                      Only current SBOM installations are listed.
                    </span>
                  </label>
                  {decisionAction === "engineering.update_decision" ? (
                    <label className="filter-field">
                      <span>Target version (required)</span>
                      <input
                        className="search-input"
                        required
                        minLength={1}
                        maxLength={200}
                        value={decisionTargetVersion}
                        onChange={(event) => setDecisionTargetVersion(event.target.value)}
                        placeholder="Version being considered"
                      />
                    </label>
                  ) : (
                    <label className="filter-field">
                      <span>Advisory (required)</span>
                      <select
                        className="filter-select"
                        required
                        disabled={decisionAdvisories.length === 0}
                        value={decisionAdvisory}
                        aria-describedby="decision-advisory-hint"
                        onChange={(event) => setDecisionAdvisory(event.target.value)}
                      >
                        <option value="">
                          {decisionAdvisories.length === 0
                            ? "No active advisories for this installation"
                            : "Choose active advisory"}
                        </option>
                        {decisionAdvisories.map((advisory) => (
                          <option key={advisory.advisoryId} value={advisory.advisoryId}>
                            {advisory.advisoryId} ({advisory.severity})
                          </option>
                        ))}
                      </select>
                      <span id="decision-advisory-hint" className="muted">
                        {!selectedDecisionTarget
                          ? "Choose a current installation first."
                          : decisionAdvisories.length === 0
                            ? "No active advisory is observed for this component and version; a risk acceptance cannot be requested."
                            : "Withdrawn and unknown-match advisories are excluded. The advisory must be affected and match the current installed version."}
                      </span>
                    </label>
                  )}
                </div>
                <label className="filter-field">
                  <span>Rationale (required)</span>
                  <textarea
                    className="search-input"
                    rows={3}
                    required
                    minLength={5}
                    maxLength={2000}
                    aria-describedby="decision-rationale-hint"
                    value={decisionRationale}
                    onChange={(event) => setDecisionRationale(event.target.value)}
                    placeholder="Why this update decision or risk acceptance is proposed"
                  />
                  <span id="decision-rationale-hint" className="muted">
                    5 to 2000 characters. Explain why the decision or risk acceptance is proposed.
                  </span>
                </label>
                <div>
                  <button
                    type="submit"
                    className="button engineering-touch"
                    disabled={!decisionRequestReady || decisionRequestBusy}
                  >
                    {decisionRequestBusy ? "Recording..." : "Request decision"}
                  </button>
                  {!decisionRequestReady && (
                    <p className="muted" role="status">
                      Complete the required fields to enable the request. The server also checks
                      that the installation is current and that any advisory is active and linked.
                    </p>
                  )}
                </div>
              </form>
            )
          ) : (
            <p className="muted">
              Your role can read decisions but does not include engineering decision request
              permission.
            </p>
          )}

          {!canDecideDecision && (
            <p className="muted">
              Deciding a request requires both approval and engineering decision permissions; you
              cannot approve or reject requests.
            </p>
          )}

          <p className="muted">
            Shows up to 200 decisions, pending first; older decisions beyond 200 are not listed.
            Decision records and their evidence snapshots are retained with the engineering records.
          </p>

          {decisions.length === 0 ? (
            <p className="muted">No engineering decisions or risk acceptances are recorded.</p>
          ) : (
            <div
              className="table-wrap"
              role="region"
              aria-label="Engineering decisions table"
              tabIndex={0}
            >
              <table className="table table-readonly" aria-labelledby="engineering-decisions-title">
                <thead>
                  <tr>
                    <th scope="col">Decision</th>
                    <th scope="col">Component</th>
                    <th scope="col">Versions</th>
                    <th scope="col">Status</th>
                    <th scope="col">Requester</th>
                    <th scope="col">Rationale / evidence</th>
                    {canDecideDecision && <th scope="col">Action</th>}
                  </tr>
                </thead>
                <tbody>
                  {decisions.map((decision) => (
                    <tr key={decision.id} aria-busy={decisionActingId === decision.id}>
                      <td>
                        <div className="mono">{decision.reference}</div>
                        <div>
                          {DECISION_ACTION_LABELS[decision.actionType] ?? decision.actionType}
                        </div>
                      </td>
                      <td>
                        <div>{decision.componentName}</div>
                        <div className="muted mono">{decision.componentKey}</div>
                      </td>
                      <td className="mono">
                        <div>installed {decision.installedVersion}</div>
                        {decision.targetVersion && <div>target {decision.targetVersion}</div>}
                        {decision.advisoryCode && <div>advisory {decision.advisoryCode}</div>}
                      </td>
                      <td>
                        <span className={decisionStatusTone(decision.status)}>
                          {decision.status}
                        </span>
                        {decision.decidedAt && (
                          <div className="muted">{formatTime(decision.decidedAt)}</div>
                        )}
                      </td>
                      <td>
                        <div>{decision.requesterName ?? decision.requesterEmail ?? "Unknown"}</div>
                        <div className="muted">{formatTime(decision.requestedAt)}</div>
                        {decision.deciderName && (
                          <div className="muted">decided by {decision.deciderName}</div>
                        )}
                      </td>
                      <td>
                        <div>{decision.rationale}</div>
                        {decision.decisionReason && (
                          <div className="muted">Decision reason: {decision.decisionReason}</div>
                        )}
                        <details>
                          <summary>Evidence snapshot for {decision.reference}</summary>
                          <dl className="decision-evidence">
                            <dt>Component</dt>
                            <dd>
                              {decision.evidence.component.name} ({decision.evidence.component.key})
                            </dd>
                            <dt>Installed version</dt>
                            <dd className="mono">{decision.evidence.installed.version}</dd>
                            <dt>Environments</dt>
                            <dd>
                              {decision.evidence.installed.environments.length > 0
                                ? decision.evidence.installed.environments.join(", ")
                                : "None recorded"}
                            </dd>
                            <dt>Latest release observed</dt>
                            <dd>
                              {decision.evidence.latestRelease
                                ? `${decision.evidence.latestRelease.version} (${decision.evidence.latestRelease.channel})`
                                : "No latest release recorded"}
                            </dd>
                            <dt>Advisory</dt>
                            <dd>
                              {decision.evidence.advisory
                                ? `${decision.evidence.advisory.id} (${decision.evidence.advisory.severity}${
                                    decision.evidence.advisory.withdrawnAt
                                      ? `, withdrawn ${formatTime(decision.evidence.advisory.withdrawnAt)}`
                                      : ", active"
                                  }; fixed version ${
                                    decision.evidence.advisory.fixedVersion ?? "not recorded"
                                  })`
                                : "No advisory recorded"}
                            </dd>
                            <dt>Captured at</dt>
                            <dd>{formatTime(decision.evidence.capturedAt)}</dd>
                          </dl>
                          <details>
                            <summary>Raw evidence JSON for {decision.reference}</summary>
                            <pre className="mono">{JSON.stringify(decision.evidence, null, 2)}</pre>
                          </details>
                        </details>
                      </td>
                      {canDecideDecision && (
                        <td>
                          {decision.status !== "pending" ? (
                            <span className="muted">Closed</span>
                          ) : decision.requesterUserId === currentUserId ? (
                            <span className="muted">
                              Your request - another approver must decide
                            </span>
                          ) : decideTarget?.decisionId === decision.id ? (
                            <form
                              className="decision-confirm"
                              aria-label={`${decideTarget.outcome === "approve" ? "Approve" : "Reject"} ${decision.reference}`}
                              onSubmit={(event) =>
                                submitDecision(event, decision, decideTarget.outcome)
                              }
                            >
                              <p className="muted">
                                Confirm{" "}
                                {decideTarget.outcome === "approve" ? "approval" : "rejection"} of{" "}
                                {decision.reference}. This records a governance decision only; it
                                does not install, deploy or approve a release. The requester cannot
                                be the approver.
                              </p>
                              <label className="filter-field">
                                <span>Decision reason (required)</span>
                                <textarea
                                  ref={decideReasonRef}
                                  className="search-input"
                                  rows={2}
                                  required
                                  minLength={5}
                                  maxLength={2000}
                                  value={decideReason}
                                  aria-label={`Decision reason (required) for ${decision.reference}`}
                                  aria-invalid={decideError ? true : undefined}
                                  aria-describedby={
                                    decideError
                                      ? `decision-confirm-error-${decision.id}`
                                      : undefined
                                  }
                                  onChange={(event) => setDecideReason(event.target.value)}
                                />
                              </label>
                              {decideError && (
                                <p
                                  id={`decision-confirm-error-${decision.id}`}
                                  className="error"
                                  role="alert"
                                >
                                  {decideError}
                                </p>
                              )}
                              <div>
                                <button
                                  type="submit"
                                  className="button button-small engineering-touch"
                                  disabled={
                                    decisionActingId !== null || decideReason.trim().length < 5
                                  }
                                  aria-label={decisionConfirmLabel(
                                    decideTarget.outcome,
                                    decision.reference,
                                  )}
                                >
                                  {decisionActingId === decision.id
                                    ? "Recording..."
                                    : decideTarget.outcome === "approve"
                                      ? "Confirm approval"
                                      : "Confirm rejection"}
                                </button>{" "}
                                <button
                                  type="button"
                                  className="button button-quiet button-small engineering-touch"
                                  disabled={decisionActingId !== null}
                                  onClick={() => closeDecide()}
                                >
                                  Cancel
                                </button>
                              </div>
                            </form>
                          ) : (
                            <>
                              <button
                                id={`decision-approve-${decision.id}`}
                                type="button"
                                className="button button-small engineering-touch"
                                disabled={decisionActingId !== null}
                                aria-label={`Approve ${decision.reference}`}
                                onClick={(event) =>
                                  beginDecide(decision, "approve", event.currentTarget)
                                }
                              >
                                Approve
                              </button>{" "}
                              <button
                                id={`decision-reject-${decision.id}`}
                                type="button"
                                className="button button-quiet button-small engineering-touch"
                                disabled={decisionActingId !== null}
                                aria-label={`Reject ${decision.reference}`}
                                onClick={(event) =>
                                  beginDecide(decision, "reject", event.currentTarget)
                                }
                              >
                                Reject
                              </button>
                            </>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {data && tab === "evidence" && (
        <section className="panel" aria-labelledby="engineering-release-evidence-title">
          <h2 id="engineering-release-evidence-title" tabIndex={-1}>
            Release evidence
          </h2>
          <p className="muted">
            Read-only snapshots captured from GitHub release and deployment activity. GitHub remains
            the deployment authority; these rows are informational correlation only and this page
            cannot approve, promote, dispatch or deploy a release.
          </p>
          <p className="muted">
            Rows are point-in-time snapshots captured when observed; later edits or superseding
            comments on GitHub do not change existing rows. Production workflow runs are keyed to
            the observed workflow ref commit because GitHub does not expose workflow_dispatch inputs
            to this read-only client. Verify current approval and release input state on GitHub.
          </p>
          <p className="muted">
            Shows up to 200 most recently captured evidence rows; older rows are not listed. GitHub
            remains the authoritative source for any run, issue or approval comment.
          </p>
          {(data.releaseEvidence ?? []).length === 0 ? (
            <p className="muted">
              No GitHub release evidence has been captured yet. Capture requires the worker to be
              configured with a repository, read-only token and founder login; an empty list may
              also mean no qualifying GitHub release activity has been observed yet or polls have
              not succeeded. Check the evidence job lease and worker logs.
            </p>
          ) : (
            <div
              className="table-wrap"
              role="region"
              aria-label="Release evidence table"
              tabIndex={0}
            >
              <table
                className="table table-readonly"
                aria-labelledby="engineering-release-evidence-title"
              >
                <thead>
                  <tr>
                    <th scope="col">Evidence</th>
                    <th scope="col">Release</th>
                    <th scope="col">Environment</th>
                    <th scope="col">Status</th>
                    <th scope="col">Occurred</th>
                    <th scope="col">Captured</th>
                    <th scope="col">GitHub source</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.releaseEvidence ?? []).map((evidence) => (
                    <tr key={evidence.id}>
                      <td>
                        <div>{evidence.title}</div>
                        <div className="muted">{releaseEvidenceLabel(evidence.evidenceType)}</div>
                        <div className="muted">{evidence.summary}</div>
                      </td>
                      <td>
                        <div className="mono" title={evidence.releaseSha}>
                          {evidence.releaseSha.slice(0, 12)}
                        </div>
                        <div className="muted mono">{evidence.repository}</div>
                      </td>
                      <td>{displayValue(evidence.environment)}</td>
                      <td>
                        <span className={releaseEvidenceStatusTone(evidence)}>
                          {evidence.status}
                        </span>
                      </td>
                      <td>{formatTime(evidence.occurredAt)}</td>
                      <td>{formatTime(evidence.capturedAt)}</td>
                      <td>
                        {evidence.url ? (
                          <a
                            href={evidence.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open GitHub source for ${evidence.title}`}
                          >
                            Open on GitHub
                          </a>
                        ) : (
                          "-"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {data && tab === "health" && (
        <>
          <section className="panel" aria-labelledby="engineering-source-health-title">
            <h2 id="engineering-source-health-title" tabIndex={-1}>
              Source health
            </h2>
            {data.sources.length === 0 ? (
              <p className="muted">No source sync has run yet.</p>
            ) : (
              <div
                className="table-wrap"
                role="region"
                aria-label="Source health table"
                tabIndex={0}
              >
                <table
                  className="table table-readonly"
                  aria-labelledby="engineering-source-health-title"
                >
                  <thead>
                    <tr>
                      <th scope="col">Source</th>
                      <th scope="col">Status</th>
                      <th scope="col">Last attempt</th>
                      <th scope="col">Last success</th>
                      <th scope="col">Failures</th>
                      <th scope="col">Error code</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.sources.map((source) => (
                      <tr key={source.source}>
                        <td className="mono">{source.source}</td>
                        <td>
                          <span className={statusTone(source.status)}>
                            {displayValue(source.status)}
                          </span>
                        </td>
                        <td>{timeOrDash(source.lastAttemptAt)}</td>
                        <td>{timeOrDash(source.lastSuccessAt)}</td>
                        <td>{source.consecutiveFailures}</td>
                        <td className="mono">{textOrDash(source.lastErrorCode)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="panel" aria-labelledby="engineering-runs-title">
            <h2 id="engineering-runs-title">Recent source runs</h2>
            {data.recentRuns.length === 0 ? (
              <p className="muted">No source sync runs are recorded.</p>
            ) : (
              <div
                className="table-wrap"
                role="region"
                aria-label="Recent source runs table"
                tabIndex={0}
              >
                <table className="table table-readonly" aria-labelledby="engineering-runs-title">
                  <thead>
                    <tr>
                      <th scope="col">Source</th>
                      <th scope="col">Status</th>
                      <th scope="col">Started</th>
                      <th scope="col">Finished</th>
                      <th scope="col">Records</th>
                      <th scope="col">Error code</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentRuns.map((run) => (
                      <tr key={run.id}>
                        <td className="mono">{run.source}</td>
                        <td>
                          <span className={statusTone(run.status)}>{displayValue(run.status)}</span>
                        </td>
                        <td>{formatTime(run.startedAt)}</td>
                        <td>{timeOrDash(run.finishedAt)}</td>
                        <td>{run.recordsObserved}</td>
                        <td className="mono">{textOrDash(run.errorCode)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="panel" aria-labelledby="engineering-leases-title">
            <h2 id="engineering-leases-title">Job leases</h2>
            {data.leases.length === 0 ? (
              <p className="muted">No monitoring job has run yet.</p>
            ) : (
              <div className="table-wrap" role="region" aria-label="Job leases table" tabIndex={0}>
                <table className="table table-readonly" aria-labelledby="engineering-leases-title">
                  <thead>
                    <tr>
                      <th scope="col">Job</th>
                      <th scope="col">Last run</th>
                      <th scope="col">Last status</th>
                      <th scope="col">Next run</th>
                      <th scope="col">Lease until</th>
                      <th scope="col">Error code</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.leases.map((lease) => (
                      <tr key={lease.jobKey}>
                        <td className="mono">{lease.jobKey}</td>
                        <td>{timeOrDash(lease.lastRunAt)}</td>
                        <td>{lease.lastStatus ? displayValue(lease.lastStatus) : "Not yet run"}</td>
                        <td>{formatTime(lease.nextRunAt)}</td>
                        <td>{timeOrDash(lease.leaseUntil)}</td>
                        <td className="mono">{textOrDash(lease.lastErrorCode)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}
