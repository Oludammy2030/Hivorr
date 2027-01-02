/**
 * Worker /queue health policy (G4-009 EP-02-044 P-4).
 *
 * Evaluates the private worker health payload returned by /health/queue:
 * release identity, environment, webhook inbox depth/dead letters and the age of
 * the oldest pending event. It never reads or reports raw payloads.
 */
export function evaluateWorkerHealth(health, options = {}) {
  const issues = []
  if (!health || typeof health !== "object" || Array.isArray(health)) {
    return { ok: false, issues: ["worker health payload must be a JSON object"], summary: null }
  }

  if (health.status !== "ok") issues.push("worker status is not ok")
  if (
    options.environment !== undefined &&
    options.environment !== null &&
    health.environment !== options.environment
  ) {
    issues.push(
      `worker environment is ${String(health.environment)}; expected ${options.environment}`,
    )
  }
  if (
    options.expectReleaseSha !== undefined &&
    options.expectReleaseSha !== null &&
    health.releaseSha !== options.expectReleaseSha
  ) {
    issues.push(
      `worker releaseSha is ${String(health.releaseSha)}; expected ${options.expectReleaseSha}`,
    )
  }
  if (
    health.releaseSha !== undefined &&
    health.releaseSha !== null &&
    typeof health.releaseSha !== "string"
  ) {
    issues.push("worker releaseSha must be a string or null")
  }

  const inbox = health.webhookInbox
  if (!inbox || typeof inbox !== "object" || Array.isArray(inbox)) {
    issues.push("worker health payload is missing webhookInbox")
  } else {
    for (const field of ["pending", "processing", "ignored", "deadLettered"]) {
      const value = inbox[field]
      if (!Number.isInteger(value) || value < 0) {
        issues.push(`webhookInbox.${field} must be a non-negative integer`)
      }
    }
    const maxDeadLettered = options.maxDeadLettered ?? 0
    if (Number.isInteger(inbox.deadLettered) && inbox.deadLettered > maxDeadLettered) {
      issues.push(
        `webhookInbox.deadLettered is ${inbox.deadLettered}; allowed maximum is ${maxDeadLettered}`,
      )
    }
    const maxPending = options.maxPending
    if (maxPending !== undefined && Number.isInteger(inbox.pending) && inbox.pending > maxPending) {
      issues.push(`webhookInbox.pending is ${inbox.pending}; allowed maximum is ${maxPending}`)
    }
    const oldest = inbox.oldestPendingAt
    let parsedOldest = null
    if (oldest === undefined) {
      issues.push("webhookInbox.oldestPendingAt must be an ISO timestamp or null")
    } else if (oldest !== null) {
      parsedOldest = Date.parse(String(oldest))
      if (Number.isNaN(parsedOldest)) {
        issues.push("webhookInbox.oldestPendingAt must be an ISO timestamp or null")
        parsedOldest = null
      }
    }
    if (Number.isInteger(inbox.pending) && inbox.pending > 0 && oldest === null) {
      issues.push(
        `webhookInbox.pending is ${inbox.pending} but webhookInbox.oldestPendingAt is null`,
      )
    }
    if (options.maxOldestPendingMinutes !== undefined) {
      if (
        !Number.isFinite(options.maxOldestPendingMinutes) ||
        options.maxOldestPendingMinutes <= 0
      ) {
        issues.push("maxOldestPendingMinutes must be a positive number")
      } else if (options.now === undefined || options.now === null) {
        issues.push("now is required when maxOldestPendingMinutes is set")
      } else if (Number.isNaN(Date.parse(String(options.now)))) {
        issues.push("now must be an ISO timestamp when maxOldestPendingMinutes is set")
      } else if (parsedOldest !== null) {
        const ageMinutes = (Date.parse(String(options.now)) - parsedOldest) / 60_000
        if (ageMinutes > options.maxOldestPendingMinutes) {
          issues.push(
            `webhookInbox oldest pending event is ${Math.round(ageMinutes)} minute(s) old; allowed is ${options.maxOldestPendingMinutes}`,
          )
        }
      }
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    summary: {
      status: health.status ?? null,
      environment: health.environment ?? null,
      workerId: typeof health.workerId === "string" ? health.workerId : null,
      releaseSha: typeof health.releaseSha === "string" ? health.releaseSha : null,
      webhookInbox: inbox
        ? {
            pending: inbox.pending ?? null,
            processing: inbox.processing ?? null,
            ignored: inbox.ignored ?? null,
            deadLettered: inbox.deadLettered ?? null,
            oldestPendingAt: inbox.oldestPendingAt ?? null,
          }
        : null,
    },
  }
}
