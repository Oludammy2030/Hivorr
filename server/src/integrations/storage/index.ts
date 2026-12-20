/**
 * Private object-storage integration (EP-02-012).
 *
 * `R2ObjectStorage` is the production adapter. `UnconfiguredObjectStorage` is
 * what the API holds when the bucket or keys are absent: every operation refuses
 * rather than pretending to have stored something.
 */
export const OBJECT_STORAGE = "HIVORR_OBJECT_STORAGE" as const

export { presignR2Request } from "./sigv4"
export type { PresignInput, PresignedUrl, PresignMethod } from "./sigv4"
export { R2ObjectStorage } from "./r2"
export type { R2StorageOptions, R2StorageDependencies } from "./r2"
export { UnconfiguredObjectStorage } from "./unconfigured"
export type {
  ObjectHead,
  ObjectRead,
  ObjectStorage,
  PresignDownloadInput,
  PresignedDownload,
  PresignedUpload,
} from "./types"
