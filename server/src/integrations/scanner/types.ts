/**
 * Malware scanning port (EP-02-012).
 *
 * The architecture requires an asynchronous scan before a document is usable,
 * and the worker owns media scanning. The port takes a stream, because the object
 * is read from private storage and handed straight to the engine: nothing is
 * written to local disk and no document is copied anywhere.
 *
 * A verdict is data, not an exception. Transport trouble is not a verdict: it
 * throws `TransientScanError`, so the worker can release the file and retry
 * instead of burning a permanent `FAILED` on a scanner restart. A file that the
 * engine will never accept throws `TerminalScanError`.
 */
export type ScanOutcome =
  | { readonly kind: "clean"; readonly detail: string }
  | { readonly kind: "infected"; readonly detail: string }
  | { readonly kind: "error"; readonly detail: string }

export interface ScanInput {
  readonly stream: AsyncIterable<Uint8Array>
  /** The declared size; reading more than this is a terminal fault. */
  readonly maxBytes: number
}

export interface MalwareScanner {
  readonly provider: string
  readonly configured: boolean
  scan(input: ScanInput): Promise<ScanOutcome>
}

/** The engine could not be reached or did not answer in time. Retry. */
export class TransientScanError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "TransientScanError"
  }
}

/** The engine answered, and the answer means this file will never pass. */
export class TerminalScanError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "TerminalScanError"
  }
}
