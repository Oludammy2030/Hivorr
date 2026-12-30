import type { DeploymentEnvironment, MailConfig } from "../../config"
import { CaptureEmailAdapter, type EmailAdapter, type EmailMessage } from "./email.adapter"

interface ZeptoMailSettings {
  readonly apiUrl: string
  readonly token: string
  readonly fromAddress: string
  readonly fromName: string
}

const AUTH_SCHEME = "Zoho-enczapikey"

/**
 * ZeptoMail shows the send-mail token already carrying the scheme, while the
 * API documentation shows the scheme in the header. Accept either form so a
 * copied token is never sent with the scheme twice.
 */
function authorizationHeader(token: string): string {
  const value = token.trim()
  return value.startsWith(AUTH_SCHEME) ? value : `${AUTH_SCHEME} ${value}`
}

/**
 * Sends through the ZeptoMail transactional API (Zoho).
 *
 * The token is a send-only Mail Agent credential. It is placed only in the
 * request header; recipients and message bodies are never logged here.
 */
export class ZeptoMailAdapter implements EmailAdapter {
  constructor(
    private readonly settings: ZeptoMailSettings,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async send(message: EmailMessage): Promise<void> {
    const response = await this.fetchImpl(this.settings.apiUrl, {
      method: "POST",
      headers: {
        authorization: authorizationHeader(this.settings.token),
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        from: {
          address: this.settings.fromAddress,
          name: this.settings.fromName,
        },
        to: [{ email_address: { address: message.to } }],
        subject: message.subject,
        textbody: message.text,
        ...(message.html ? { htmlbody: message.html } : {}),
        ...(message.images?.length
          ? {
              inline_images: message.images.map((image) => ({
                mime_type: image.mimeType,
                name: image.name,
                content: image.content,
                cid: image.cid,
              })),
            }
          : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    })

    if (!response.ok) {
      throw new Error(`zeptomail delivery failed with status ${response.status}`)
    }
  }
}

/**
 * Uses ZeptoMail when a token and sender are configured, and the capture
 * adapter otherwise so local and test runs never reach the network. In
 * production an incomplete mail configuration fails closed rather than
 * silently capturing messages. Boot configuration validation normally rejects
 * that case earlier; this guard keeps any direct construction honest too.
 */
export function createEmailAdapter(
  config: MailConfig | undefined,
  environment?: DeploymentEnvironment,
): EmailAdapter {
  if (!config?.token || !config.fromAddress) {
    if (environment === "production") {
      throw new Error(
        "Transactional email is not configured in production: ZEPTOMAIL_TOKEN and MAIL_FROM_ADDRESS are required.",
      )
    }
    return new CaptureEmailAdapter()
  }

  return new ZeptoMailAdapter({
    apiUrl: config.apiUrl,
    token: config.token,
    fromAddress: config.fromAddress,
    fromName: config.fromName,
  })
}
