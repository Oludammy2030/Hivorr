import { createHash, createHmac } from "node:crypto"

/**
 * SigV4 query-string signing for R2 (EP-02-012).
 *
 * R2 is S3-compatible. A pre-signed URL carries the signature in the query, so
 * the browser can PUT or GET the object directly without an API credential and
 * without the API handling the bytes.
 *
 * Only what the evidence flow needs is implemented: one method, a fixed payload
 * hash (`UNSIGNED-PAYLOAD`, which R2 accepts for pre-signed requests), and the
 * `host` header plus an optional `content-type`, which the client must send
 * exactly as signed.
 *
 * No chunked upload, no multipart, no session tokens.
 */

const ALGORITHM = "AWS4-HMAC-SHA256"
const SERVICE = "s3"
const REGION = "auto"
const UNSIGNED_PAYLOAD = "UNSIGNED-PAYLOAD"

export type PresignMethod = "PUT" | "GET" | "HEAD" | "DELETE"

export interface PresignInput {
  readonly method: PresignMethod
  /** `https://<account>.r2.cloudflarestorage.com`, no trailing slash. */
  readonly endpoint: string
  readonly bucket: string
  readonly key: string
  readonly accessKeyId: string
  readonly secretAccessKey: string
  readonly expiresIn: number
  /** Signed into the URL when present; the client must send the same value. */
  readonly contentType?: string
  readonly now?: Date
}

export interface PresignedUrl {
  readonly url: string
  readonly expiresAt: string
  /** Headers the client must send verbatim. */
  readonly headers: Readonly<Record<string, string>>
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data).digest()
}

function sha256Hex(data: string): string {
  return createHash("sha256").update(data).digest("hex")
}

/** `20261129T101010Z`, and `20261129` for the scope. */
function amzDates(now: Date): { timestamp: string; date: string } {
  const timestamp = now
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "")
  return { timestamp, date: timestamp.slice(0, 8) }
}

function canonicalUri(bucket: string, key: string): string {
  const encoded = key
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/")
  return `/${encodeURIComponent(bucket)}/${encoded}`
}

function signingKey(secretAccessKey: string, date: string, region: string): Buffer {
  const kDate = hmac(`AWS4${secretAccessKey}`, date)
  const kRegion = hmac(kDate, region)
  const kService = hmac(kRegion, SERVICE)
  return hmac(kService, "aws4_request")
}

export function presignR2Request(input: PresignInput): PresignedUrl {
  const now = input.now ?? new Date()
  const { timestamp, date } = amzDates(now)
  const endpoint = input.endpoint.replace(/\/+$/, "")
  const host = new URL(endpoint).host
  const uri = canonicalUri(input.bucket, input.key)

  const signedHeaders = input.contentType ? "content-type;host" : "host"
  const canonicalHeaders = input.contentType
    ? `content-type:${input.contentType.trim()}\nhost:${host}\n`
    : `host:${host}\n`

  const credential = `${input.accessKeyId}/${date}/${REGION}/${SERVICE}/aws4_request`
  const query = new URLSearchParams({
    "X-Amz-Algorithm": ALGORITHM,
    "X-Amz-Credential": credential,
    "X-Amz-Date": timestamp,
    "X-Amz-Expires": String(input.expiresIn),
    "X-Amz-SignedHeaders": signedHeaders,
  })
  // URLSearchParams serialises in insertion order; SigV4 needs byte-order sort.
  query.sort()
  const canonicalQuery = query.toString()

  const canonicalRequest = [
    input.method,
    uri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    UNSIGNED_PAYLOAD,
  ].join("\n")

  const scope = `${date}/${REGION}/${SERVICE}/aws4_request`
  const stringToSign = [ALGORITHM, timestamp, scope, sha256Hex(canonicalRequest)].join("\n")

  const signature = hmac(signingKey(input.secretAccessKey, date, REGION), stringToSign).toString(
    "hex",
  )

  return {
    url: `${endpoint}${uri}?${canonicalQuery}&X-Amz-Signature=${signature}`,
    expiresAt: new Date(now.getTime() + input.expiresIn * 1_000).toISOString(),
    headers: input.contentType ? { "content-type": input.contentType } : {},
  }
}
