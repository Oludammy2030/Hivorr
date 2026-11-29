import { type MalwareScanner, type ScanInput, type ScanOutcome, TransientScanError } from "./types"

/**
 * The absent-scanner adapter (EP-02-012).
 *
 * Without a scanner the worker must not pretend a file is clean, and must not
 * decide it is bad either: evidence stays `PENDING`, which is already an
 * unusable state. Every call fails as transient so a misconfiguration is visible
 * in the worker log without destroying a user's submission.
 */
export class UnconfiguredMalwareScanner implements MalwareScanner {
  readonly provider = "none"
  readonly configured = false

  async scan(_input: ScanInput): Promise<ScanOutcome> {
    throw new TransientScanError("No malware scanner is configured.")
  }
}
