import { Controller, Get, Inject, Param, Req, Res } from "@nestjs/common"
import type { FastifyReply, FastifyRequest } from "fastify"
import {
  TRACKING_STREAM_CONNECTED_FRAME,
  TRACKING_STREAM_EVENT_NAME,
  TRACKING_STREAM_HEARTBEAT_FRAME,
  TRACKING_STREAM_LAST_EVENT_ID_HEADER,
  TRACKING_STREAM_MAX_FRAME_BYTES,
  trackingStreamContextTypeSchema,
  trackingStreamEventSchema,
  trackingStreamQuerySchema,
} from "@hivorr/shared"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { parseQuery } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { LogisticsTrackingStreamService, type TrackingStreamItem } from "../modules/logistics"

/**
 * Participant-only realtime tracking stream API (EP-04-022).
 *
 * Server-Sent Events over the existing app-audience API and host-only session.
 * Participant authorisation completes before the response is hijacked, so a
 * non-participant receives the normal not-found envelope and never opens an
 * event stream. Event payloads use the strict allowlisted TrackingEvent
 * schema (status/event/stop-sequence/timestamps only; no labels, addresses,
 * contacts or coordinates). `Last-Event-ID` (or `?cursor=`) is validated
 * against the same context and replayed from the append-only database store.
 */
export const TRACKING_STREAM_ERROR_FRAME = `event: error\ndata: ${JSON.stringify({
  error: { code: "INTERNAL_ERROR", message: "The tracking stream ended unexpectedly." },
})}\n\n`

export function formatTrackingStreamItem(item: TrackingStreamItem): string {
  if (item.kind === "heartbeat") return TRACKING_STREAM_HEARTBEAT_FRAME
  const event = trackingStreamEventSchema.parse(item.event)
  const frame = `id: ${event.id}\nevent: ${TRACKING_STREAM_EVENT_NAME}\ndata: ${JSON.stringify(event)}\n\n`
  if (Buffer.byteLength(frame, "utf8") > TRACKING_STREAM_MAX_FRAME_BYTES) {
    throw new Error("tracking_stream_frame_too_large")
  }
  return frame
}

function lastEventIdHeader(request: FastifyRequest): string | undefined {
  const value = request.headers[TRACKING_STREAM_LAST_EVENT_ID_HEADER.toLowerCase()]
  if (Array.isArray(value)) return value[0]
  return typeof value === "string" ? value : undefined
}

@Controller("logistics/tracking")
@Audience("app")
export class LogisticsTrackingStreamController {
  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(LogisticsTrackingStreamService)
    private readonly streams: LogisticsTrackingStreamService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get("stream/:contextType/:contextId")
  async stream(
    @Param("contextType") contextType: string,
    @Param("contextId") contextId: string,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const context = requestContext(this.config, request)
    const session = await this.identity.getSession(accessToken(request, context), context)
    const parsedType = trackingStreamContextTypeSchema.safeParse(contextType)
    if (!parsedType.success) {
      throw new ApiError("VALIDATION_FAILED", "The tracking stream context type is invalid.", 400)
    }
    const query = parseQuery(trackingStreamQuerySchema, request.query)

    const opened = await this.streams.open({
      accountId: session.accountId,
      userId: session.userId,
      context,
      contextType: parsedType.data,
      contextId,
      cursor: query.cursor,
      lastEventId: lastEventIdHeader(request),
    })

    reply.hijack()
    const raw = reply.raw
    const abort = new AbortController()
    const onClose = () => abort.abort()
    raw.on("close", onClose)
    try {
      raw.writeHead(200, {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        connection: "keep-alive",
        "x-accel-buffering": "no",
        "x-content-type-options": "nosniff",
        ...(context.correlationId ? { "x-correlation-id": context.correlationId } : {}),
      })
      raw.flushHeaders?.()
      raw.write(TRACKING_STREAM_CONNECTED_FRAME)
      for await (const item of opened.items(abort.signal)) {
        if (abort.signal.aborted || raw.destroyed || raw.writableEnded) break
        raw.write(formatTrackingStreamItem(item))
      }
    } catch {
      if (!abort.signal.aborted && !raw.destroyed && !raw.writableEnded) {
        try {
          raw.write(TRACKING_STREAM_ERROR_FRAME)
        } catch {
          // The client has disconnected; nothing else can be written.
        }
      }
    } finally {
      raw.off("close", onClose)
      opened.close()
      if (!raw.destroyed && !raw.writableEnded) raw.end()
    }
  }
}
