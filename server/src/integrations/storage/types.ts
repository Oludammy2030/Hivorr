/**
 * Private object-storage port (EP-02-012).
 *
 * The API issues a pre-signed URL and never handles the bytes. The port is small
 * on purpose: presign an upload, presign a read, check an object, remove one.
 *
 * A missing configuration is not an error at construction: `configured` is false
 * and the caller must refuse the operation. That keeps the API bootable without
 * storage while still failing closed.
 */
export interface PresignedUpload {
  readonly url: string
  readonly expiresAt: string
  /** Headers the client must send exactly as signed. */
  readonly headers: Readonly<Record<string, string>>
}

export interface PresignedDownload {
  readonly url: string
  readonly expiresAt: string
}

export interface ObjectHead {
  readonly exists: boolean
  readonly sizeBytes?: number
  readonly contentType?: string
}

export interface ObjectStorage {
  readonly provider: string
  readonly configured: boolean
  presignUpload(input: {
    readonly key: string
    readonly contentType: string
    readonly expiresIn: number
  }): PresignedUpload
  presignDownload(input: { readonly key: string; readonly expiresIn: number }): PresignedDownload
  head(key: string): Promise<ObjectHead>
  remove(key: string): Promise<void>
}
