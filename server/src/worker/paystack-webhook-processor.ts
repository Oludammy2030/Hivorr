import type { DepositPostingService } from "../modules/finance/deposit-posting.service"
import type { WebhookInboxEvent, WebhookInboxRepository } from "./webhook-inbox-repository"
import type { WebhookProcessOutcome, WebhookProcessor } from "./webhook-processing-worker"

function extractEventType(rawBody: Buffer): string | null {
  try {
    const parsed: unknown = JSON.parse(rawBody.toString("utf8"))
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const event = (parsed as { event?: unknown }).event
      if (typeof event === "string" && event.trim().length > 0) {
        return event.trim().slice(0, 200)
      }
    }
  } catch {
    // Malformed signed bodies are stored and then ignored by processing.
  }
  return null
}

/**
 * Adapts a stored Paystack webhook event to the existing deposit posting path.
 * The active provider setting is read for every event so a provider switch
 * stops processing at the next attempt; the original raw body is passed
 * unchanged to the normaliser and provider verification.
 */
export class PaystackWebhookProcessor implements WebhookProcessor {
  constructor(
    private readonly repository: WebhookInboxRepository,
    private readonly deposits: DepositPostingService,
  ) {}

  async process(event: WebhookInboxEvent): Promise<WebhookProcessOutcome> {
    const active = await this.repository.activeProvider()
    const result = await this.deposits.processPaystackWebhook(event.rawBody, active)
    const eventType = extractEventType(event.rawBody)
    if (result.posted) {
      return { status: "completed", resultCode: "posted", eventType }
    }
    return {
      status: "ignored",
      resultCode: result.reason ?? (result.accepted ? "ignored" : "rejected"),
      eventType,
    }
  }
}
