import { useEffect, useRef, useState } from "react"

import { api, errorMessage, type EngineeringOverview } from "./api"
import { formatTime } from "./format"

type EngineeringTab = "overview" | "inventory" | "advisories" | "health"

const TABS: readonly { readonly id: EngineeringTab; readonly label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "inventory", label: "Software inventory" },
  { id: "advisories", label: "Security advisories" },
  { id: "health", label: "Monitoring health" },
]

const TAB_HEADING_IDS: Readonly<Record<EngineeringTab, string>> = {
  overview: "engineering-update-title",
  inventory: "engineering-inventory-title",
  advisories: "engineering-advisories-title",
  health: "engineering-source-health-title",
}

const LABELS: Readonly<Record<string, string>> = {
  approaching_eol: "Approaching end of life",
  end_of_life: "End of life",
  unsupported: "Unsupported",
  never_synced: "Never synced",
  internet_facing: "Internet-facing",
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

export interface EngineeringUpdatePageProps {
  readonly initialData?: EngineeringOverview
  readonly initialTab?: EngineeringTab
}

export function EngineeringUpdatePage({
  initialData,
  initialTab = "overview",
}: EngineeringUpdatePageProps = {}) {
  const [tab, setTab] = useState<EngineeringTab>(initialTab)
  const [data, setData] = useState<EngineeringOverview | null>(initialData ?? null)
  const [loading, setLoading] = useState(!initialData)
  const [error, setError] = useState<string | undefined>()
  const [inventoryQuery, setInventoryQuery] = useState("")
  const [updateFilter, setUpdateFilter] = useState("all")
  const [criticalityFilter, setCriticalityFilter] = useState("all")
  const [environmentFilter, setEnvironmentFilter] = useState("all")
  const focusTabHeading = useRef(false)

  useEffect(() => {
    if (!focusTabHeading.current) return
    focusTabHeading.current = false
    document.getElementById(TAB_HEADING_IDS[tab])?.focus()
  }, [tab])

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
  const filtersActive =
    inventoryQuery.trim() !== "" ||
    updateFilter !== "all" ||
    criticalityFilter !== "all" ||
    environmentFilter !== "all"

  return (
    <div className="dash-stack">
      <section className="panel" aria-labelledby="engineering-update-title">
        <div className="panel-head">
          <div>
            <p className="eyebrow">Engineering governance - Phase 1</p>
            <h2 id="engineering-update-title" tabIndex={-1}>
              Phase 1 monitoring snapshot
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
          Read-only inventory and source observations. This view does not install updates, approve
          changes or deploy anything. Unknown update states are never shown as up to date.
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
                {filtersActive && (
                  <button
                    type="button"
                    className="button button-quiet button-small engineering-touch"
                    onClick={clearFilters}
                  >
                    Clear filters
                  </button>
                )}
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
