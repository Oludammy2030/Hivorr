/**
 * Dedicated founder Telegram bot adapter (Phase 3).
 *
 * Only the fixed Telegram Bot API origin is contacted. The bot token is part of
 * the request path and is never included in an error, log or thrown message. The
 * response is read with a byte cap and the message text is bounded before send.
 */

export const TELEGRAM_API_ORIGIN = "https://api.telegram.org"
export const MAX_TELEGRAM_MESSAGE_LENGTH = 4096
export const MAX_TELEGRAM_RESPONSE_BYTES = 64_000

const TOKEN_PATTERN = /^[0-9]{1,20}:[A-Za-z0-9_-]{1,200}$/
const CHAT_ID_PATTERN = /^(?:-?[0-9]{1,20}|@[A-Za-z][A-Za-z0-9_]{4,31})$/

export class TelegramError extends Error {
  constructor(
    readonly code: string,
    readonly retryAfterSeconds?: number,
  ) {
    super("Telegram delivery failed.")
    this.name = "TelegramError"
  }
}

export interface TelegramSendResult {
  readonly messageId: string
}

export interface TelegramClient {
  readonly configured: boolean
  sendMessage(text: string): Promise<TelegramSendResult>
}

export interface HttpTelegramClientOptions {
  readonly token: string
  readonly chatId: string
  readonly timeoutMs: number
  readonly fetchImpl?: typeof fetch
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return ""
  const reader = response.body.getReader()
  const chunks: Buffer[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined)
        throw new TelegramError("telegram_response_too_large")
      }
      chunks.push(Buffer.from(value))
    }
  } finally {
    reader.releaseLock()
  }
  return Buffer.concat(chunks).toString("utf8")
}

export class HttpTelegramClient implements TelegramClient {
  readonly configured = true
  private readonly token: string
  private readonly chatId: string
  private readonly timeoutMs: number
  private readonly fetchImpl: typeof fetch

  constructor(options: HttpTelegramClientOptions) {
    if (!TOKEN_PATTERN.test(options.token)) throw new TelegramError("telegram_token_invalid")
    if (!CHAT_ID_PATTERN.test(options.chatId)) throw new TelegramError("telegram_chat_invalid")
    this.token = options.token
    this.chatId = options.chatId
    this.timeoutMs = options.timeoutMs
    this.fetchImpl = options.fetchImpl ?? fetch
  }

  async sendMessage(text: string): Promise<TelegramSendResult> {
    if (typeof text !== "string" || text.trim().length === 0) {
      throw new TelegramError("telegram_message_invalid")
    }
    if (text.length > MAX_TELEGRAM_MESSAGE_LENGTH) {
      throw new TelegramError("telegram_message_too_long")
    }

    let response: Response
    try {
      response = await this.fetchImpl(`${TELEGRAM_API_ORIGIN}/bot${this.token}/sendMessage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chat_id: this.chatId,
          text,
          disable_web_page_preview: true,
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
        redirect: "error",
      })
    } catch (error) {
      const name = error instanceof Error ? error.name : ""
      throw new TelegramError(
        name === "TimeoutError" || name === "AbortError"
          ? "telegram_timeout"
          : "telegram_network_failed",
      )
    }

    let raw: string
    try {
      raw = await readBoundedText(response, MAX_TELEGRAM_RESPONSE_BYTES)
    } catch (error) {
      if (error instanceof TelegramError) throw error
      const name = error instanceof Error ? error.name : ""
      throw new TelegramError(
        name === "TimeoutError" || name === "AbortError"
          ? "telegram_timeout"
          : "telegram_response_invalid",
      )
    }

    let body: unknown
    try {
      body = JSON.parse(raw)
    } catch {
      body = undefined
    }

    if (!response.ok) {
      let retryAfterSeconds: number | undefined
      if (response.status === 429 && isRecord(body) && isRecord(body.parameters)) {
        const retryAfter = body.parameters.retry_after
        if (typeof retryAfter === "number" && Number.isFinite(retryAfter)) {
          retryAfterSeconds = Math.max(1, Math.min(3_600, Math.trunc(retryAfter)))
        }
      }
      throw new TelegramError(
        response.status === 429 ? "telegram_rate_limited" : "telegram_http_failed",
        retryAfterSeconds,
      )
    }

    if (
      !isRecord(body) ||
      body.ok !== true ||
      !isRecord(body.result) ||
      (typeof body.result.message_id !== "number" && typeof body.result.message_id !== "string")
    ) {
      throw new TelegramError("telegram_response_invalid")
    }

    return { messageId: String(body.result.message_id) }
  }
}

export class UnconfiguredTelegramClient implements TelegramClient {
  readonly configured = false

  async sendMessage(): Promise<TelegramSendResult> {
    throw new TelegramError("telegram_not_configured")
  }
}
