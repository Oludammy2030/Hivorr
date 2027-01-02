import { randomUUID } from "node:crypto"

import { Inject, Injectable, Optional } from "@nestjs/common"
import {
  trackingEventSchema,
  trackingStreamContextTypeSchema,
  type AssignmentContextType,
  type TrackingEvent,
  type TrackingStreamContextType,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { FixedWindowRateLimiter } from "../../common/rate-limiter"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { getErrandDispatchContext } from "../errands"
import { getOrderDispatchContext } from "../market"
import { appendAudit } from "../platform"
import type { LogisticsActor } from "./actor"
import { isUuid } from "./domain/logistics"
import { mapLogisticsError } from "./errors"
import { resolveTrackingStreamCursor } from "./tracking-cursor"

/**
 * Participant-only realtime tracking stream (EP-04-022).
 *
 * The stream is delivered as SSE over the existing app-audience API. The
 * append-only `logistics.delivery_events` table is always the source of truth:
 * every poll and every reconnect replays from the stored event cursor, so a
 * process restart, dropped connection or multiple API instances cannot create
 * gaps or duplicates. The in-memory hub is deliberately bounded to active
 * connection wake callbacks (no event buffer): it only wakes subscribed stream
 * pollers when an in-process delivery mutation advises them; a missed wake is
 * still observed by the bounded poll interval.
 *
 * Participant derivation mirrors EP-04-021: buyer/requester and assigned
 * rider/provider only, from the owning order/errand/delivery records. Delivery
 * sellers/other providers/outsiders receive not-found before a response stream
 * opens. Payloads use the strict allowlisted TrackingEvent vocabulary; no
 * address, contact, label, note, coordinate, file or PII is added.
 */
export interface TrackingStreamOptions {
  readonly pollIntervalMs: number
  readonly heartbeatIntervalMs: number
  readonly maxDurationMs: number
  readonly maxEventsPerConnection: number
  readonly replayBatchSize: number
  readonly maxConnectionsPerAccount: number
  readonly maxConnectionsPerIp: number
  readonly maxConnectionsGlobal: number
  readonly openRateWindowMs: number
  readonly maxOpensPerAccount: number
  readonly maxOpensPerIp: number
}

export const TRACKING_STREAM_DEFAULTS: TrackingStreamOptions = {
  pollIntervalMs: 500,
  heartbeatIntervalMs: 15_000,
  maxDurationMs: 300_000,
  maxEventsPerConnection: 500,
  replayBatchSize: 100,
  maxConnectionsPerAccount: 3,
  maxConnectionsPerIp: 10,
  maxConnectionsGlobal: 100,
  openRateWindowMs: 60_000,
  maxOpensPerAccount: 20,
  maxOpensPerIp: 60,
}

export const TRACKING_STREAM_OPTIONS = "HIVORR_TRACKING_STREAM_OPTIONS" as const
export const TRACKING_STREAM_NOTIFIER = "HIVORR_TRACKING_STREAM_NOTIFIER" as const

export const TRACKING_STREAM_AUDIT_ACTIONS = {
  opened: "logistics.tracking_stream_opened",
} as const

export interface TrackingStreamNotifier {
  notify(contextType: AssignmentContextType, contextId: string): void
}

export interface OpenTrackingStreamInput extends LogisticsActor {
  readonly contextType: TrackingStreamContextType
  readonly contextId: string
  readonly cursor?: string | undefined
  readonly lastEventId?: string | undefined
}

export interface TrackingStreamScope {
  readonly scopeKind: "context" | "delivery"
  readonly contextType: AssignmentContextType
  readonly contextId: string
  readonly deliveryId: string | null
}

export type TrackingStreamItem =
  | { readonly kind: "event"; readonly event: TrackingEvent }
  | { readonly kind: "heartbeat" }

export interface TrackingStreamConnection {
  readonly id: string
  readonly accountKey: string
  readonly ipKey: string
  contextKey: string | null
  closed: boolean
  wake: (() => void) | null
}

const EVENT_COLUMNS = `id, delivery_id, context_type, context_id, sequence,
  event_type, delivery_status, stop_sequence, occurred_at`

interface TrackingEventRow {
  id: string
  delivery_id: string
  context_type: AssignmentContextType
  context_id: string
  sequence: number
  event_type: TrackingEvent["eventType"]
  delivery_status: TrackingEvent["deliveryStatus"]
  stop_sequence: number | null
  occurred_at: string | Date
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function toTrackingEvent(row: TrackingEventRow): TrackingEvent {
  return trackingEventSchema.parse({
    id: row.id,
    contextType: row.context_type,
    contextId: row.context_id,
    deliveryId: row.delivery_id,
    sequence: row.sequence,
    eventType: row.event_type,
    deliveryStatus: row.delivery_status,
    stopSequence: row.stop_sequence,
    occurredAt: toIso(row.occurred_at),
  })
}

function trackingStreamNotFound(): never {
  throw new ApiError("NOT_FOUND", "The tracking stream was not found.", 404)
}

@Injectable()
export class LogisticsTrackingStreamService implements TrackingStreamNotifier {
  private readonly options: TrackingStreamOptions
  private readonly openLimiter = new FixedWindowRateLimiter("rate:logistics.tracking-stream")
  private readonly activeConnections = new Map<string, TrackingStreamConnection>()
  private readonly accountCounts = new Map<string, number>()
  private readonly ipCounts = new Map<string, number>()
  private readonly subscribers = new Map<string, Set<TrackingStreamConnection>>()

  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Optional() @Inject(TRACKING_STREAM_OPTIONS) options?: Partial<TrackingStreamOptions>,
  ) {
    this.options = { ...TRACKING_STREAM_DEFAULTS, ...(options ?? {}) }
  }

  get activeConnectionCount(): number {
    return this.activeConnections.size
  }

  /**
   * Authorises the participant against the owning order/errand/delivery rows,
   * validates the optional resume cursor in the same scope, audits the stream
   * open, and reserves bounded connection/rate capacity before any SSE headers
   * are written.
   */
  async open(input: OpenTrackingStreamInput): Promise<TrackingStreamSession> {
    try {
      const contextType = trackingStreamContextTypeSchema.safeParse(input.contextType)
      if (!contextType.success) {
        throw new ApiError("VALIDATION_FAILED", "The tracking stream context type is invalid.", 400)
      }
      const contextId = input.contextId.trim()
      const ipKey = (input.context.ip ?? "").trim() || "unknown"
      await this.checkOpenRateLimits(input.accountId, ipKey)
      const cursorEventId = resolveTrackingStreamCursor(input.cursor, input.lastEventId)
      if (!isUuid(contextId)) trackingStreamNotFound()

      const connection = this.reserveConnection(input.accountId, ipKey)
      try {
        const scope = await this.database.withTransaction(
          { identity: { accountId: input.accountId, userId: input.userId } },
          async (transaction) => {
            const resolved = await this.resolveScope(
              transaction,
              input.accountId,
              contextType.data,
              contextId,
            )
            if (!resolved) trackingStreamNotFound()
            if (
              cursorEventId !== null &&
              !(await this.cursorExistsInScope(transaction, resolved, cursorEventId))
            ) {
              throw new ApiError("VALIDATION_FAILED", "The tracking stream cursor is invalid.", 400)
            }
            await appendAudit(transaction.client, {
              actorType: "user",
              actorId: input.userId,
              actorAudience: input.context.audience,
              environment: input.context.environment,
              action: TRACKING_STREAM_AUDIT_ACTIONS.opened,
              targetType: "logistics_tracking_context",
              targetId: resolved.contextId,
              afterSummary: {
                requestedContextType: contextType.data,
                contextType: resolved.contextType,
                contextId: resolved.contextId,
                ...(resolved.deliveryId === null ? {} : { deliveryId: resolved.deliveryId }),
                resumed: cursorEventId !== null,
              },
              ip: input.context.ip,
              userAgent: input.context.userAgent,
              correlationId: input.context.correlationId,
            })
            return resolved
          },
        )
        connection.contextKey = `${scope.contextType}:${scope.contextId}`
        this.subscribe(connection)
        return new TrackingStreamSession(
          this,
          connection,
          scope,
          cursorEventId,
          input,
          this.options,
        )
      } catch (error) {
        this.releaseConnection(connection)
        throw error
      }
    } catch (error) {
      mapLogisticsError(error)
    }
  }

  /**
   * In-process fan-out hint: wakes active subscribers for one request context
   * so their next database poll runs immediately. It carries no event payload;
   * the database remains authoritative and a missed hint is still caught by
   * the bounded poll interval.
   */
  notify(contextType: AssignmentContextType, contextId: string): void {
    const key = `${contextType}:${contextId}`
    const connections = this.subscribers.get(key)
    if (!connections || connections.size === 0) return
    for (const connection of [...connections]) {
      if (connection.closed) continue
      try {
        connection.wake?.()
      } catch {
        // A wake callback is only a scheduling hint; polling still recovers.
      }
    }
  }

  async loadEventsAfter(
    scope: TrackingStreamScope,
    cursorEventId: string | null,
    limit: number,
    actor: LogisticsActor,
  ): Promise<readonly TrackingEvent[]> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: actor.accountId, userId: actor.userId } },
        async (transaction) => {
          const result =
            scope.scopeKind === "delivery"
              ? await transaction.query<TrackingEventRow>(
                  `select ${EVENT_COLUMNS}
                     from logistics.delivery_events e
                    where e.delivery_id = $1
                      and (
                        $2::uuid is null
                        or (e.occurred_at, e.delivery_id, e.sequence) > (
                          select c.occurred_at, c.delivery_id, c.sequence
                            from logistics.delivery_events c
                           where c.id = $2::uuid and c.delivery_id = $1
                        )
                      )
                    order by e.occurred_at asc, e.delivery_id asc, e.sequence asc
                    limit $3`,
                  [scope.deliveryId, cursorEventId, limit],
                )
              : await transaction.query<TrackingEventRow>(
                  `select ${EVENT_COLUMNS}
                     from logistics.delivery_events e
                    where e.context_type = $1
                      and e.context_id = $2
                      and (
                        $3::uuid is null
                        or (e.occurred_at, e.delivery_id, e.sequence) > (
                          select c.occurred_at, c.delivery_id, c.sequence
                            from logistics.delivery_events c
                           where c.id = $3::uuid
                             and c.context_type = $1
                             and c.context_id = $2
                        )
                      )
                    order by e.occurred_at asc, e.delivery_id asc, e.sequence asc
                    limit $4`,
                  [scope.contextType, scope.contextId, cursorEventId, limit],
                )
          return result.rows.map(toTrackingEvent)
        },
      )
    } catch (error) {
      mapLogisticsError(error)
    }
  }

  waitForWake(
    connection: TrackingStreamConnection,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<"woke" | "timeout" | "aborted"> {
    if (connection.closed || signal?.aborted) {
      return Promise.resolve("aborted")
    }
    if (timeoutMs <= 0) return Promise.resolve("timeout")
    return new Promise((resolve) => {
      let settled = false
      let timer: ReturnType<typeof setTimeout> | undefined
      const finish = (outcome: "woke" | "timeout" | "aborted") => {
        if (settled) return
        settled = true
        if (timer !== undefined) clearTimeout(timer)
        signal?.removeEventListener("abort", onAbort)
        if (connection.wake === wake) connection.wake = null
        resolve(outcome)
      }
      const wake = () => finish("woke")
      const onAbort = () => finish("aborted")
      connection.wake = wake
      timer = setTimeout(() => finish("timeout"), timeoutMs)
      if (typeof timer.unref === "function") timer.unref()
      signal?.addEventListener("abort", onAbort, { once: true })
    })
  }

  releaseConnection(connection: TrackingStreamConnection): void {
    if (connection.closed) return
    connection.closed = true
    this.activeConnections.delete(connection.id)
    this.decrement(this.accountCounts, connection.accountKey)
    this.decrement(this.ipCounts, connection.ipKey)
    if (connection.contextKey !== null) {
      const set = this.subscribers.get(connection.contextKey)
      set?.delete(connection)
      if (set && set.size === 0) this.subscribers.delete(connection.contextKey)
    }
    const wake = connection.wake
    connection.wake = null
    wake?.()
  }

  private async checkOpenRateLimits(accountId: string, ipKey: string): Promise<void> {
    const account = await this.openLimiter.check(`account:${accountId}`, {
      windowMs: this.options.openRateWindowMs,
      max: this.options.maxOpensPerAccount,
    })
    if (!account.allowed) {
      throw new ApiError(
        "RATE_LIMITED",
        "Too many tracking stream requests. Try again later.",
        429,
        { "retry-after": String(account.retryAfterSeconds) },
      )
    }
    const ip = await this.openLimiter.check(`ip:${ipKey}`, {
      windowMs: this.options.openRateWindowMs,
      max: this.options.maxOpensPerIp,
    })
    if (!ip.allowed) {
      throw new ApiError(
        "RATE_LIMITED",
        "Too many tracking stream requests. Try again later.",
        429,
        { "retry-after": String(ip.retryAfterSeconds) },
      )
    }
  }

  private reserveConnection(accountId: string, ipKey: string): TrackingStreamConnection {
    if (
      this.activeConnections.size >= this.options.maxConnectionsGlobal ||
      (this.accountCounts.get(accountId) ?? 0) >= this.options.maxConnectionsPerAccount ||
      (this.ipCounts.get(ipKey) ?? 0) >= this.options.maxConnectionsPerIp
    ) {
      throw new ApiError(
        "RATE_LIMITED",
        "Too many active tracking streams. Try again later.",
        429,
        { "retry-after": "5" },
      )
    }
    const connection: TrackingStreamConnection = {
      id: randomUUID(),
      accountKey: accountId,
      ipKey,
      contextKey: null,
      closed: false,
      wake: null,
    }
    this.activeConnections.set(connection.id, connection)
    this.accountCounts.set(accountId, (this.accountCounts.get(accountId) ?? 0) + 1)
    this.ipCounts.set(ipKey, (this.ipCounts.get(ipKey) ?? 0) + 1)
    return connection
  }

  private subscribe(connection: TrackingStreamConnection): void {
    if (connection.contextKey === null) return
    const existing = this.subscribers.get(connection.contextKey) ?? new Set()
    existing.add(connection)
    this.subscribers.set(connection.contextKey, existing)
  }

  private decrement(counts: Map<string, number>, key: string): void {
    const next = (counts.get(key) ?? 0) - 1
    if (next <= 0) counts.delete(key)
    else counts.set(key, next)
  }

  private async resolveScope(
    transaction: TransactionContext,
    accountId: string,
    contextType: TrackingStreamContextType,
    contextId: string,
  ): Promise<TrackingStreamScope | null> {
    switch (contextType) {
      case "order": {
        const order = await getOrderDispatchContext(transaction, { orderId: contextId })
        if (!order) return null
        if (order.ownerAccountId !== accountId && order.assignedProviderAccountId !== accountId) {
          return null
        }
        return {
          scopeKind: "context",
          contextType: "order",
          contextId: order.id,
          deliveryId: null,
        }
      }
      case "errand": {
        const errand = await getErrandDispatchContext(transaction, { errandId: contextId })
        if (!errand) return null
        if (errand.ownerAccountId !== accountId && errand.assignedProviderAccountId !== accountId) {
          return null
        }
        return {
          scopeKind: "context",
          contextType: "errand",
          contextId: errand.id,
          deliveryId: null,
        }
      }
      case "delivery": {
        const result = await transaction.query<{
          id: string
          context_type: AssignmentContextType
          context_id: string
        }>(
          `select id, context_type, context_id
             from logistics.deliveries
            where id = $1 and (requester_account_id = $2 or provider_account_id = $2)`,
          [contextId, accountId],
        )
        const delivery = result.rows[0]
        if (!delivery) return null
        return {
          scopeKind: "delivery",
          contextType: delivery.context_type,
          contextId: delivery.context_id,
          deliveryId: delivery.id,
        }
      }
      default:
        return null
    }
  }

  private async cursorExistsInScope(
    transaction: TransactionContext,
    scope: TrackingStreamScope,
    cursorEventId: string,
  ): Promise<boolean> {
    const result =
      scope.scopeKind === "delivery"
        ? await transaction.query<{ present: number }>(
            `select 1 as present
               from logistics.delivery_events
              where id = $1 and delivery_id = $2`,
            [cursorEventId, scope.deliveryId],
          )
        : await transaction.query<{ present: number }>(
            `select 1 as present
               from logistics.delivery_events
              where id = $1 and context_type = $2 and context_id = $3`,
            [cursorEventId, scope.contextType, scope.contextId],
          )
    return (result.rowCount ?? result.rows.length) > 0
  }
}

export class TrackingStreamSession {
  private closed = false

  constructor(
    private readonly service: LogisticsTrackingStreamService,
    private readonly connection: TrackingStreamConnection,
    readonly scope: TrackingStreamScope,
    private readonly cursorEventId: string | null,
    private readonly actor: OpenTrackingStreamInput,
    private readonly options: TrackingStreamOptions,
  ) {}

  get isClosed(): boolean {
    return this.closed || this.connection.closed
  }

  close(): void {
    if (this.closed) return
    this.closed = true
    this.service.releaseConnection(this.connection)
  }

  async *items(signal?: AbortSignal): AsyncGenerator<TrackingStreamItem> {
    const startedAt = Date.now()
    let cursorEventId = this.cursorEventId
    let emitted = 0
    let lastHeartbeatAt = startedAt
    try {
      while (this.isOpen(signal)) {
        if (Date.now() - startedAt >= this.options.maxDurationMs) return

        while (this.isOpen(signal)) {
          const events = await this.service.loadEventsAfter(
            this.scope,
            cursorEventId,
            this.options.replayBatchSize,
            this.actor,
          )
          if (events.length === 0) break
          for (const event of events) {
            if (!this.isOpen(signal)) return
            if (emitted >= this.options.maxEventsPerConnection) return
            cursorEventId = event.id
            emitted += 1
            yield { kind: "event", event }
            if (emitted >= this.options.maxEventsPerConnection) return
          }
          if (events.length < this.options.replayBatchSize) break
        }

        if (!this.isOpen(signal)) return
        const now = Date.now()
        if (now - startedAt >= this.options.maxDurationMs) return
        if (now - lastHeartbeatAt >= this.options.heartbeatIntervalMs) {
          lastHeartbeatAt = now
          yield { kind: "heartbeat" }
          if (!this.isOpen(signal)) return
        }

        const waitNow = Date.now()
        const untilHeartbeat = Math.max(
          0,
          this.options.heartbeatIntervalMs - (waitNow - lastHeartbeatAt),
        )
        const untilTimeout = Math.max(0, this.options.maxDurationMs - (waitNow - startedAt))
        const waitMs = Math.min(this.options.pollIntervalMs, untilHeartbeat, untilTimeout)
        if (waitMs <= 0) continue
        const outcome = await this.service.waitForWake(this.connection, waitMs, signal)
        if (outcome === "aborted") return
      }
    } catch (error) {
      mapLogisticsError(error)
    } finally {
      this.close()
    }
  }

  private isOpen(signal?: AbortSignal): boolean {
    return !this.closed && !this.connection.closed && !signal?.aborted
  }
}
