import { presignR2Request, type PresignedUrl } from "./sigv4"
import type { ObjectHead, ObjectStorage, PresignedDownload, PresignedUpload } from "./types"

/**
 * Cloudflare R2 adapter (EP-02-012).
 *
 * The bucket is private; every access is a short-lived signed URL. The adapter
 * holds no database knowledge and never logs a key's bytes, only outcomes.
 */
export interface R2StorageOptions {
  /** `https://<account>.r2.cloudflarestorage.com` */
  readonly endpoint: string
  readonly bucket: string
  readonly accessKeyId: string
  readonly secretAccessKey: string
  readonly requestTimeoutMs: number
}

export interface R2StorageDependencies {
  readonly fetchImpl?: typeof fetch
  readonly now?: () => Date
}

export class R2ObjectStorage implements ObjectStorage {
  readonly provider = "r2"
  readonly configured = true

  private readonly fetchImpl: typeof fetch
  private readonly now: () => Date

  constructor(
    private readonly options: R2StorageOptions,
    dependencies: R2StorageDependencies = {},
  ) {
    this.fetchImpl = dependencies.fetchImpl ?? fetch
    this.now = dependencies.now ?? (() => new Date())
  }

  presignUpload(input: {
    readonly key: string
    readonly contentType: string
    readonly expiresIn: number
  }): PresignedUpload {
    const signed = this.sign("PUT", input.key, input.expiresIn, input.contentType)
    return {
      url: signed.url,
      expiresAt: signed.expiresAt,
      headers: signed.headers,
    }
  }

  presignDownload(input: { readonly key: string; readonly expiresIn: number }): PresignedDownload {
    const signed = this.sign("GET", input.key, input.expiresIn)
    return { url: signed.url, expiresAt: signed.expiresAt }
  }

  async head(key: string): Promise<ObjectHead> {
    const signed = this.sign("HEAD", key, 60)
    const response = await this.fetchImpl(signed.url, {
      method: "HEAD",
      signal: AbortSignal.timeout(this.options.requestTimeoutMs),
    })
    if (response.status === 404) return { exists: false }
    if (!response.ok) {
      throw new Error(`Object storage refused a head request (${response.status}).`)
    }
    return {
      exists: true,
      sizeBytes: numberOrUndefined(response.headers.get("content-length")),
      contentType: response.headers.get("content-type") ?? undefined,
    }
  }

  async remove(key: string): Promise<void> {
    const signed = this.sign("DELETE", key, 60)
    const response = await this.fetchImpl(signed.url, {
      method: "DELETE",
      signal: AbortSignal.timeout(this.options.requestTimeoutMs),
    })
    if (response.ok || response.status === 404) return
    throw new Error(`Object storage refused a delete (${response.status}).`)
  }

  private sign(
    method: "PUT" | "GET" | "HEAD" | "DELETE",
    key: string,
    expiresIn: number,
    contentType?: string,
  ): PresignedUrl {
    return presignR2Request({
      method,
      endpoint: this.options.endpoint,
      bucket: this.options.bucket,
      key,
      accessKeyId: this.options.accessKeyId,
      secretAccessKey: this.options.secretAccessKey,
      expiresIn,
      ...(contentType === undefined ? {} : { contentType }),
      now: this.now(),
    })
  }
}

function numberOrUndefined(value: string | null): number | undefined {
  if (!value) return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}
