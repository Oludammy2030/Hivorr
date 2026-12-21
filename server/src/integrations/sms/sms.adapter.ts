/**
 * SMS delivery seam (EP-03-041).
 *
 * No SMS vendor or credential is approved yet. This seam exists so the
 * notification dispatcher can invoke SMS delivery when a configured adapter
 * is supplied, while production wiring uses the unconfigured adapter: no
 * network call, no secret and no vendor-specific code is introduced here.
 */
export interface SmsMessage {
  readonly to: string
  readonly body: string
}

export interface SmsAdapter {
  /** False means the channel is not configured and must not create attempts. */
  readonly configured: boolean
  send(message: SmsMessage): Promise<void>
}

export const SMS_ADAPTER = "HIVORR_SMS_ADAPTER" as const

export class SmsNotConfiguredError extends Error {
  constructor() {
    super("SMS delivery is not configured.")
    this.name = "SmsNotConfiguredError"
  }
}

export class UnconfiguredSmsAdapter implements SmsAdapter {
  readonly configured = false

  async send(_message: SmsMessage): Promise<void> {
    throw new SmsNotConfiguredError()
  }
}
