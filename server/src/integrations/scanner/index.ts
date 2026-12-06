/**
 * Malware scanning integration (EP-02-012).
 *
 * `ClamAvScanner` is the production adapter and speaks clamd's INSTREAM
 * protocol. `UnconfiguredMalwareScanner` is what the worker holds when no engine
 * is configured: it fails transient, so evidence stays `PENDING` rather than
 * being wrongly decided either way.
 */
export const MALWARE_SCANNER = "HIVORR_MALWARE_SCANNER" as const

export { ClamAvScanner, parseClamAvResponse } from "./clamav"
export type { ClamAvOptions, ClamAvDependencies } from "./clamav"
export { UnconfiguredMalwareScanner } from "./unconfigured"
export {
  TerminalScanError,
  TransientScanError,
  type MalwareScanner,
  type ScanInput,
  type ScanOutcome,
} from "./types"
