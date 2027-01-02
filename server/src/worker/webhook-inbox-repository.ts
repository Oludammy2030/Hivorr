import type { Pool } from "pg"

/**
 * Worker/API SQL port for the durable webhook inbox (EP-02-044).
 *
 * The API only calls `finance.enqueue_webhook_event` through the service; the
 * worker claims, completes, reschedules and requeues through worker-only
 * security-definer functions. Neither role has direct table privileges.
 */
export interface WebhookInboxEvent {
  readonly id: string
  readonly provider: string
  readonly eventKey: string
  readonly rawBody: Buffer
  readonly payloadSha256: string
  readonly attempts: number
  readonly receivedAt: string
}

export interface WebhookInboxHealth {
  readonly pending: number
  readonly processing: number
  readonly ignored: number
  readonly deadLettered: number
  readonly oldestPendingAt: string | null
}

export interface ActivePaymentProviderSetting {
  readonly provider: "vfd" | "paystack"
  readonly mode: "test" | "live"
}

interface ClaimRow {
  id: string
  provider: string
  event_key: string
  raw_body: Buffer | Uint8Array | string
  payload_sha256: string
  attempts: number
  received_at: string | Date
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

function toBuffer(value: ClaimRow["raw_body"]): Buffer {
  if (Buffer.isBuffer(value)) return value
  if (typeof value === "string") return Buffer.from(value, "utf8")
  return Buffer.from(value)
}

export class WebhookInboxRepository {
  constructor(private readonly pool: Pool) {}

  async activeProvider(): Promise<ActivePaymentProviderSetting> {
    const result = await this.pool.query<{
      active_provider: string
      active_mode: string
    }>("select active_provider, active_mode from platform.active_payment_provider()")
    const row = result.rows[0]
    return {
      provider: row?.active_provider === "vfd" ? "vfd" : "paystack",
      mode: row?.active_mode === "live" ? "live" : "test",
    }
  }

  async claim(limit: number, leaseMs: number, workerId: string): Promise<WebhookInboxEvent[]> {
    const result = await this.pool.query<ClaimRow>(
      `select id, provider, event_key, raw_body, payload_sha256, attempts, received_at
         from finance.claim_webhook_events($1, $2, $3)`,
      [limit, leaseMs, workerId],
    )
    return result.rows.map((row) => ({
      id: row.id,
      provider: row.provider,
      eventKey: row.event_key,
      rawBody: toBuffer(row.raw_body),
      payloadSha256: row.payload_sha256,
      attempts: Number(row.attempts),
      receivedAt: toIso(row.received_at),
    }))
  }

  async complete(
    id: string,
    workerId: string,
    status: "completed" | "ignored",
    resultCode: string,
    eventType: string | null,
  ): Promise<boolean> {
    const result = await this.pool.query<{ completed: boolean }>(
      "select finance.complete_webhook_event($1, $2, $3, $4, $5) as completed",
      [id, workerId, status, resultCode, eventType],
    )
    return result.rows[0]?.completed === true
  }

  async reschedule(
    id: string,
    workerId: string,
    availableAt: string,
    deadLetter: boolean,
    lastError: string,
    resultCode: string,
  ): Promise<boolean> {
    const result = await this.pool.query<{ rescheduled: boolean }>(
      `select finance.reschedule_webhook_event($1, $2, $3::timestamptz, $4, $5, $6) as rescheduled`,
      [id, workerId, availableAt, deadLetter, lastError.slice(0, 2_000), resultCode.slice(0, 100)],
    )
    return result.rows[0]?.rescheduled === true
  }

  async requeue(id: string): Promise<boolean> {
    const result = await this.pool.query<{ requeued: boolean }>(
      "select finance.requeue_webhook_event($1) as requeued",
      [id],
    )
    return result.rows[0]?.requeued === true
  }

  async health(): Promise<WebhookInboxHealth> {
    const result = await this.pool.query<{
      pending: string | number
      processing: string | number
      ignored: string | number
      dead_lettered: string | number
      oldest_pending_at: string | Date | null
    }>(
      "select pending, processing, ignored, dead_lettered, oldest_pending_at from finance.webhook_inbox_health()",
    )
    const row = result.rows[0]
    return {
      pending: Number(row?.pending ?? 0),
      processing: Number(row?.processing ?? 0),
      ignored: Number(row?.ignored ?? 0),
      deadLettered: Number(row?.dead_lettered ?? 0),
      oldestPendingAt:
        row?.oldest_pending_at === null || row?.oldest_pending_at === undefined
          ? null
          : toIso(row.oldest_pending_at),
    }
  }
}
