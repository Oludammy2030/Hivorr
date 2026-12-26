import { useEffect, useState } from "react"

import { api, errorMessage, type EngineeringOverview } from "./api"
import { formatTime } from "./format"

type EngineeringTab = "overview" | "inventory" | "advisories" | "health"

const TABS: readonly { readonly id: EngineeringTab; readonly label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "inventory", label: "Software inventory" },
  { id: "advisories", label: "Security advisories" },
  { id: "health", label: "Monitoring health" },
]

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

function sourceTone(status: string): string {
  if (status === "healthy") return "chip chip-ok"
  if (status === "failed") return "chip chip-danger"
  return "chip"
}

function timeOrDash(value: string | null): string {
  return value ? formatTime(value) : "Not yet"
}

function textOrDash(value: string | null): string {
  return value ?? "-"
}

export function EngineeringUpdatePage() {
  const [tab, setTab] = useState<EngineeringTab>("overview")
  const [data, setData] = useState<EngineeringOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | undefined>()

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
  }, [])

  return (
    <div className="dash-stack">
      <section className="panel" aria-labelledby="engineering-update-title">
        <div className="panel-head">
          <div>
            <p className="eyebrow">Engineering governance - Phase 1</p>
            <h2 id="engineering-update-title">Engineering Update Management</h2>
          </div>
          <button
            type="button"
            className="button button-quiet button-small"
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
        <div className="chip-list" role="tablist" aria-label="Engineering update sections">
          {TABS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={tab === entry.id}
              className={
                tab === entry.id ? "button button-small" : "button button-quiet button-small"
              }
              onClick={() => setTab(entry.id)}
            >
              {entry.label}
            </button>
          ))}
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {loading && !data && (
          <p className="muted" role="status">
            Loading engineering inventory...
          </p>
        )}
      </section>

      {data && tab === "overview" && (
        <>
          <section className="panel" aria-label="Engineering monitoring summary">
            <div className="ops-grid">
              <div className="ops-card">
                <span className="ops-label">Components monitored</span>
                <strong className="ops-value">{data.summary.totalComponents}</strong>
                <span className="muted">
                  {data.summary.installedComponents} with an SBOM installation
                </span>
              </div>
              <div className="ops-card">
                <span className="ops-label">Updates observed</span>
                <strong className="ops-value">{data.summary.componentsWithUpdates}</strong>
                <span className="muted">
                  {data.summary.componentsWithUnknownUpdateState} unknown update state
                </span>
              </div>
              <div className="ops-card">
                <span className="ops-label">Components with advisories</span>
                <strong className="ops-value">{data.summary.componentsWithAdvisories}</strong>
                <span className="muted">
                  {data.summary.criticalOrHighAdvisories} critical/high active observations
                </span>
              </div>
              <div className="ops-card">
                <span className="ops-label">Unhealthy sources</span>
                <strong className="ops-value">{data.summary.unhealthySources}</strong>
                <span className="muted">Source health is separate from update state</span>
              </div>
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
                  <span key={source.source} className={sourceTone(source.status)}>
                    {source.source}: {source.status}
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
        <section className="panel">
          <h2>Software inventory</h2>
          {data.components.length === 0 ? (
            <p className="muted">
              No SBOM has been imported yet. Import a CycloneDX SBOM to populate inventory.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Component</th>
                    <th>Owner / criticality</th>
                    <th>Environment</th>
                    <th>Installed</th>
                    <th>Latest observed</th>
                    <th>Update state</th>
                    <th>Advisories</th>
                    <th>Lifecycle</th>
                  </tr>
                </thead>
                <tbody>
                  {data.components.map((component, index) => (
                    <tr
                      key={`${component.componentId}:${component.environment ?? "none"}:${index}`}
                    >
                      <td>
                        <div>{component.name}</div>
                        <div className="muted mono">{component.componentKey}</div>
                      </td>
                      <td>
                        <div>{component.ownerName}</div>
                        <span
                          className={
                            component.criticality === "critical" || component.criticality === "high"
                              ? "chip chip-danger"
                              : "chip"
                          }
                        >
                          {component.criticality}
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
                      <td>{component.lifecycleStatus}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {data && tab === "advisories" && (
        <section className="panel">
          <h2>Security advisory observations</h2>
          <p className="muted">
            Raw official-source matches, not a prioritised risk finding. Withdrawn advisories remain
            visible so source lag is not mistaken for an active vulnerability.
          </p>
          {data.advisories.length === 0 ? (
            <p className="muted">No advisory observations are recorded.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Advisory</th>
                    <th>Component</th>
                    <th>Environment</th>
                    <th>Installed</th>
                    <th>Severity</th>
                    <th>Match</th>
                    <th>Fixed</th>
                    <th>Summary</th>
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
                        <span className={severityTone(advisory.severity)}>{advisory.severity}</span>
                      </td>
                      <td>
                        <span
                          className={
                            advisory.matchStatus === "withdrawn" ? "chip" : "chip chip-danger"
                          }
                        >
                          {advisory.matchStatus}
                        </span>
                      </td>
                      <td className="mono">{textOrDash(advisory.fixedVersion)}</td>
                      <td>{advisory.summary}</td>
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
          <section className="panel">
            <h2>Source health</h2>
            {data.sources.length === 0 ? (
              <p className="muted">No source sync has run yet.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Source</th>
                      <th>Status</th>
                      <th>Last attempt</th>
                      <th>Last success</th>
                      <th>Failures</th>
                      <th>Error code</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.sources.map((source) => (
                      <tr key={source.source}>
                        <td className="mono">{source.source}</td>
                        <td>
                          <span className={sourceTone(source.status)}>{source.status}</span>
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

          <section className="panel">
            <h2>Recent source runs</h2>
            {data.recentRuns.length === 0 ? (
              <p className="muted">No source sync runs are recorded.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Source</th>
                      <th>Status</th>
                      <th>Started</th>
                      <th>Finished</th>
                      <th>Records</th>
                      <th>Error code</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentRuns.map((run) => (
                      <tr key={run.id}>
                        <td className="mono">{run.source}</td>
                        <td>
                          <span className={sourceTone(run.status)}>{run.status}</span>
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

          <section className="panel">
            <h2>Job leases</h2>
            {data.leases.length === 0 ? (
              <p className="muted">No monitoring job has run yet.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Job</th>
                      <th>Last run</th>
                      <th>Last status</th>
                      <th>Next run</th>
                      <th>Lease owner</th>
                      <th>Lease until</th>
                      <th>Error code</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.leases.map((lease) => (
                      <tr key={lease.jobKey}>
                        <td className="mono">{lease.jobKey}</td>
                        <td>{timeOrDash(lease.lastRunAt)}</td>
                        <td>{lease.lastStatus ?? "Not yet run"}</td>
                        <td>{formatTime(lease.nextRunAt)}</td>
                        <td className="mono">{textOrDash(lease.leaseOwner)}</td>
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
