import type {
  ObjectHead,
  ObjectRead,
  ObjectStorage,
  PresignDownloadInput,
  PresignedDownload,
  PresignedUpload,
} from "./types"

/**
 * The absent-storage adapter (EP-02-012).
 *
 * The API stays bootable without R2 credentials, but nothing is silently
 * accepted: every call throws, so an upload endpoint fails closed with a clear
 * cause instead of returning a URL that cannot work.
 */
export class UnconfiguredObjectStorage implements ObjectStorage {
  readonly provider = "none"
  readonly configured = false
  readonly publicMediaConfigured = false

  presignUpload(_input: {
    readonly key: string
    readonly contentType: string
    readonly expiresIn: number
    readonly bucket?: "private" | "public"
  }): PresignedUpload {
    throw new Error("Object storage is not configured.")
  }

  presignDownload(_input: PresignDownloadInput): PresignedDownload {
    throw new Error("Object storage is not configured.")
  }

  async head(_key: string): Promise<ObjectHead> {
    throw new Error("Object storage is not configured.")
  }

  async openRead(_key: string, _options: { readonly maxBytes: number }): Promise<ObjectRead> {
    throw new Error("Object storage is not configured.")
  }

  async remove(_key: string): Promise<void> {
    throw new Error("Object storage is not configured.")
  }
}
