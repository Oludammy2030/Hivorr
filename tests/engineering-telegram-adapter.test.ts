import { describe, expect, it, vi } from "vitest"

import {
  HttpTelegramClient,
  MAX_TELEGRAM_MESSAGE_LENGTH,
  TelegramError,
  UnconfiguredTelegramClient,
} from "../server/src/integrations/telegram"

const TOKEN = "123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi"
const CHAT_ID = "-1001234567890"

describe("HttpTelegramClient", () => {
  it("posts bounded text to the fixed Telegram Bot API origin without exposing the token", async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      expect(String(input)).toBe(`https://api.telegram.org/bot${TOKEN}/sendMessage`)
      expect(init?.method).toBe("POST")
      expect(init?.redirect).toBe("error")
      expect(init?.signal).toBeInstanceOf(AbortSignal)
      expect(JSON.parse(String(init?.body))).toEqual({
        chat_id: CHAT_ID,
        text: "Alert title\n\nAlert body",
        disable_web_page_preview: true,
      })
      return new Response(JSON.stringify({ ok: true, result: { message_id: 42 } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    })
    const client = new HttpTelegramClient({
      token: TOKEN,
      chatId: CHAT_ID,
      timeoutMs: 5000,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })

    await expect(client.sendMessage("Alert title\n\nAlert body")).resolves.toEqual({
      messageId: "42",
    })
    expect(client.configured).toBe(true)
  })

  it("returns stable sanitised errors for HTTP, rate-limit, invalid-response and oversized failures", async () => {
    const cases: readonly {
      readonly response: () => Response
      readonly code: string
      readonly retryAfter?: number
    }[] = [
      {
        response: () => new Response("upstream failure", { status: 500 }),
        code: "telegram_http_failed",
      },
      {
        response: () =>
          new Response(JSON.stringify({ ok: false, parameters: { retry_after: 7 } }), {
            status: 429,
          }),
        code: "telegram_rate_limited",
        retryAfter: 7,
      },
      {
        response: () => new Response("not-json", { status: 200 }),
        code: "telegram_response_invalid",
      },
      {
        response: () => new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 }),
        code: "telegram_response_invalid",
      },
      {
        response: () => new Response("x".repeat(70_000), { status: 200 }),
        code: "telegram_response_too_large",
      },
    ]

    for (const testCase of cases) {
      const client = new HttpTelegramClient({
        token: TOKEN,
        chatId: CHAT_ID,
        timeoutMs: 5000,
        fetchImpl: (async () => testCase.response()) as unknown as typeof fetch,
      })
      let failure: unknown
      try {
        await client.sendMessage("Alert")
      } catch (error) {
        failure = error
      }
      expect(failure).toBeInstanceOf(TelegramError)
      expect(failure).toMatchObject({ code: testCase.code })
      if (testCase.retryAfter !== undefined) {
        expect(failure).toMatchObject({ retryAfterSeconds: testCase.retryAfter })
      }
      expect(String(failure)).not.toContain(TOKEN)
    }
  })

  it("maps network failures and timeouts to stable errors without leaking the token", async () => {
    const network = new HttpTelegramClient({
      token: TOKEN,
      chatId: CHAT_ID,
      timeoutMs: 5000,
      fetchImpl: (async () => {
        throw new TypeError("fetch failed")
      }) as unknown as typeof fetch,
    })
    await expect(network.sendMessage("Alert")).rejects.toMatchObject({
      code: "telegram_network_failed",
    })

    const timeout = new HttpTelegramClient({
      token: TOKEN,
      chatId: CHAT_ID,
      timeoutMs: 5000,
      fetchImpl: (async () => {
        throw new DOMException("timed out", "TimeoutError")
      }) as unknown as typeof fetch,
    })
    await expect(timeout.sendMessage("Alert")).rejects.toMatchObject({ code: "telegram_timeout" })

    const bodyTimeout = new HttpTelegramClient({
      token: TOKEN,
      chatId: CHAT_ID,
      timeoutMs: 5000,
      fetchImpl: (async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.error(new DOMException("body timed out", "TimeoutError"))
            },
          }),
          { status: 200 },
        )) as unknown as typeof fetch,
    })
    await expect(bodyTimeout.sendMessage("Alert")).rejects.toMatchObject({
      code: "telegram_timeout",
    })
  })

  it("rejects invalid configuration, empty text and overlong text", async () => {
    expect(
      () => new HttpTelegramClient({ token: "bad/token", chatId: CHAT_ID, timeoutMs: 5000 }),
    ).toThrow(TelegramError)
    expect(
      () => new HttpTelegramClient({ token: TOKEN, chatId: "bad chat", timeoutMs: 5000 }),
    ).toThrow(TelegramError)

    const client = new HttpTelegramClient({
      token: TOKEN,
      chatId: "@hivorr_founder",
      timeoutMs: 5000,
      fetchImpl: (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch,
    })
    await expect(client.sendMessage("   ")).rejects.toMatchObject({
      code: "telegram_message_invalid",
    })
    await expect(
      client.sendMessage("x".repeat(MAX_TELEGRAM_MESSAGE_LENGTH + 1)),
    ).rejects.toMatchObject({ code: "telegram_message_too_long" })
  })

  it("accepts the exact maximum message length", async () => {
    const fetchImpl = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { text: string }
      expect(body.text).toHaveLength(MAX_TELEGRAM_MESSAGE_LENGTH)
      return new Response(JSON.stringify({ ok: true, result: { message_id: 7 } }), {
        status: 200,
      })
    })
    const client = new HttpTelegramClient({
      token: TOKEN,
      chatId: CHAT_ID,
      timeoutMs: 5000,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    await expect(client.sendMessage("x".repeat(MAX_TELEGRAM_MESSAGE_LENGTH))).resolves.toEqual({
      messageId: "7",
    })
  })

  it("keeps the unconfigured client disabled and refuses to send", async () => {
    const client = new UnconfiguredTelegramClient()
    expect(client.configured).toBe(false)
    await expect(client.sendMessage()).rejects.toMatchObject({ code: "telegram_not_configured" })
  })
})
