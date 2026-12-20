import { presignR2Request, type PresignedUrl } from "./sigv4"
import type {
  ObjectHead,
  ObjectRead,
  ObjectStorage,
  PresignDownloadInput,
  PresignedDownload,
  PresignedUpload,
} from "./types"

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
  /** Optional public-media bucket; unset means public portfolio uploads fail closed. */
  readonly publicBucket?: string | undefined
  /** Optional CDN base URL for public media; no direct bucket URL is emitted. */
  readonly publicMediaBaseUrl?: string | undefined
  readonly accessKeyId: string
  readonly secretAccessKey: string
  readonly requestTimeoutMs: number
  /** Reads stream for longer than a head or a delete; default two minutes. */
  readonly readTimeoutMs?: number
}

export interface R2StorageDependencies {
  readonly fetchImpl?: typeof fetch
  readonly now?: () => Date
}

export class R2ObjectStorage implements ObjectStorage {
  readonly provider = "r2"
  readonly configured = true
  readonly publicMediaConfigured: boolean

  private readonly fetchImpl: typeof fetch
  private readonly now: () => Date
  private readonly readTimeoutMs: number

  constructor(
    private readonly options: R2StorageOptions,
    dependencies: R2StorageDependencies = {},
  ) {
    this.fetchImpl = dependencies.fetchImpl ?? fetch
    this.now = dependencies.now ?? (() => new Date())
    this.readTimeoutMs = options.readTimeoutMs ?? 120_000
    this.publicMediaConfigured = Boolean(options.publicBucket)
  }

  presignUpload(input: {
    readonly key: string
    readonly contentType: string
    readonly expiresIn: number
    readonly bucket?: "private" | "public"
  }): PresignedUpload {
    const publicUpload = input.bucket === "public"
    const bucket = publicUpload ? this.options.publicBucket : this.options.bucket
    if (!bucket) {
      throw new Error(
        publicUpload
          ? "Public media storage is not configured."
          : "Object storage is not configured.",
      )
    }
    const signed = this.sign(
      "PUT",
      input.key,
      input.expiresIn,
      input.contentType,
      undefined,
      undefined,
      bucket,
    )
    const publicUrl = publicUpload ? this.publicUrlFor(input.key) : null
    return {
      url: signed.url,
      expiresAt: signed.expiresAt,
      headers: signed.headers,
      ...(publicUpload ? { publicUrl } : {}),
    }
  }

  private publicUrlFor(key: string): string | null {
    const base = this.options.publicMediaBaseUrl
    if (!base) return null
    return `${base.replace(/\/+$/, "")}/${key.replace(/^\/+/, "")}`
  }

  presignDownload(input: PresignDownloadInput): PresignedDownload {
    const signed = this.sign(
      "GET",
      input.key,
      input.expiresIn,
      undefined,
      input.contentType,
      input.contentDisposition,
    )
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

  /**
   * Streams the object for the scanner. The bytes are never held in memory: the
   * response body is handed on in chunks and the running total is bounded.
   */
  async openRead(key: string, options: { readonly maxBytes: number }): Promise<ObjectRead> {
    const signed = this.sign("GET", key, 120)
    const response = await this.fetchImpl(signed.url, {
      method: "GET",
      signal: AbortSignal.timeout(this.readTimeoutMs),
    })
    if (response.status === 404) return { found: false }
    if (!response.ok || !response.body) {
      throw new Error(`Object storage refused a read (${response.status}).`)
    }

    const declared = numberOrUndefined(response.headers.get("content-length"))
    if (declared !== undefined && declared > options.maxBytes) {
      await response.body.cancel()
      throw new Error(`Object storage offered ${declared} bytes, beyond the declared size.`)
    }

    return { found: true, stream: bounded(response.body, options.maxBytes) }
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
    responseContentType?: string,
    responseContentDisposition?: string,
    bucket = this.options.bucket,
  ): PresignedUrl {
    return presignR2Request({
      method,
      endpoint: this.options.endpoint,
      bucket,
      key,
      accessKeyId: this.options.accessKeyId,
      secretAccessKey: this.options.secretAccessKey,
      expiresIn,
      ...(contentType === undefined ? {} : { contentType }),
      ...(responseContentType === undefined ? {} : { responseContentType }),
      ...(responseContentDisposition === undefined ? {} : { responseContentDisposition }),
      now: this.now(),
    })
  }
}

function numberOrUndefined(value: string | null): number | undefined {
  if (!value) return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

/**
 * Passes the body through while enforcing a ceiling. A response that lies about
 * its length is cut off mid-stream rather than buffered.
 */
async function* bounded(
  body: ReadableStream<Uint8Array>,
  maxBytes: number,
): AsyncGenerator<Uint8Array> {
  let total = 0
  // Node's web stream is async-iterable; the DOM type does not say so.
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    total += chunk.byteLength
    if (total > maxBytes) {
      throw new Error(`The object exceeded the declared ${maxBytes} bytes.`)
    }
    yield chunk
  }
}
