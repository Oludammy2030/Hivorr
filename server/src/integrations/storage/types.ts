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
  /** CDN URL when the adapter has a configured public media base URL. */
  readonly publicUrl?: string | null
}

export interface PresignedDownload {
  readonly url: string
  readonly expiresAt: string
}

export interface PresignDownloadInput {
  readonly key: string
  readonly expiresIn: number
  /**
   * Response header overrides signed into the URL query. They bind the
   * download to an explicit media type and disposition, so untrusted evidence
   * is downloaded rather than rendered inline (AFS-FILE-04).
   */
  readonly contentType?: string
  readonly contentDisposition?: string
}

export interface ObjectHead {
  readonly exists: boolean
  readonly sizeBytes?: number
  readonly contentType?: string
}

/**
 * A private read for the scanner. `found: false` is a normal answer — the client
 * may not have uploaded yet — while a transport failure throws.
 */
export type ObjectRead =
  | { readonly found: true; readonly stream: AsyncIterable<Uint8Array> }
  | { readonly found: false }

export interface ObjectStorage {
  readonly provider: string
  readonly configured: boolean
  /** True when a public-media bucket is configured for public portfolio uploads. */
  readonly publicMediaConfigured?: boolean
  presignUpload(input: {
    readonly key: string
    readonly contentType: string
    readonly expiresIn: number
    /** Defaults to the private bucket; `public` uses the public-media bucket. */
    readonly bucket?: "private" | "public"
  }): PresignedUpload
  presignDownload(input: PresignDownloadInput): PresignedDownload
  head(key: string): Promise<ObjectHead>
  /** Streams the object to the scanner; the API never reads objects. */
  openRead(key: string, options: { readonly maxBytes: number }): Promise<ObjectRead>
  remove(key: string): Promise<void>
}
