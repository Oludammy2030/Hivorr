import { describe, expect, it, vi } from "vitest"

import { R2ObjectStorage } from "../server/src/integrations/storage"
import { presignR2Request } from "../server/src/integrations/storage/sigv4"

const NOW = new Date("2026-11-29T10:00:00.000Z")

const options = {
  endpoint: "https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com",
  bucket: "hivorr-staging-private-documents",
  accessKeyId: "AKIAEXAMPLE",
  secretAccessKey: "secret-example",
  requestTimeoutMs: 1_000,
}

function storage(fetchImpl: typeof fetch = vi.fn() as unknown as typeof fetch) {
  return new R2ObjectStorage(options, { fetchImpl, now: () => NOW })
}

describe("R2 presigning", () => {
  it("signs a GET for one object and one expiry", () => {
    const signed = presignR2Request({
      method: "GET",
      endpoint: options.endpoint,
      bucket: options.bucket,
      key: "verification/account/submission/id.pdf",
      accessKeyId: options.accessKeyId,
      secretAccessKey: options.secretAccessKey,
      expiresIn: 600,
      now: NOW,
    })

    expect(signed.url).toContain(
      `${options.endpoint}/${options.bucket}/verification/account/submission/id.pdf?`,
    )
    expect(signed.url).toContain("X-Amz-Algorithm=AWS4-HMAC-SHA256")
    expect(signed.url).toContain("X-Amz-Expires=600")
    expect(signed.url).toContain("X-Amz-SignedHeaders=host")
    expect(signed.url).toContain(
      "X-Amz-Credential=AKIAEXAMPLE%2F20261129%2Fauto%2Fs3%2Faws4_request",
    )
    expect(signed.url).toMatch(/X-Amz-Signature=[0-9a-f]{64}$/)
    expect(signed.expiresAt).toBe("2026-11-29T10:10:00.000Z")
    expect(signed.headers).toEqual({})
  })

  it("is deterministic for the same request", () => {
    const input = {
      method: "GET" as const,
      endpoint: options.endpoint,
      bucket: options.bucket,
      key: "verification/a/b/c.pdf",
      accessKeyId: options.accessKeyId,
      secretAccessKey: options.secretAccessKey,
      expiresIn: 600,
      now: NOW,
    }

    expect(presignR2Request(input).url).toBe(presignR2Request(input).url)
  })

  it("binds an upload to its content type", () => {
    const put = presignR2Request({
      method: "PUT",
      endpoint: options.endpoint,
      bucket: options.bucket,
      key: "verification/a/b/c.pdf",
      accessKeyId: options.accessKeyId,
      secretAccessKey: options.secretAccessKey,
      expiresIn: 600,
      contentType: "application/pdf",
      now: NOW,
    })

    expect(put.url).toContain("X-Amz-SignedHeaders=content-type%3Bhost")
    expect(put.headers).toEqual({ "content-type": "application/pdf" })

    const changed = presignR2Request({
      method: "PUT",
      endpoint: options.endpoint,
      bucket: options.bucket,
      key: "verification/a/b/c.pdf",
      accessKeyId: options.accessKeyId,
      secretAccessKey: options.secretAccessKey,
      expiresIn: 600,
      contentType: "image/png",
      now: NOW,
    })

    expect(changed.url).not.toBe(put.url)
  })

  it("signs attachment response headers into a download URL", () => {
    const plain = presignR2Request({
      method: "GET",
      endpoint: options.endpoint,
      bucket: options.bucket,
      key: "verification/a/b/c.pdf",
      accessKeyId: options.accessKeyId,
      secretAccessKey: options.secretAccessKey,
      expiresIn: 300,
      now: NOW,
    })
    const signed = presignR2Request({
      method: "GET",
      endpoint: options.endpoint,
      bucket: options.bucket,
      key: "verification/a/b/c.pdf",
      accessKeyId: options.accessKeyId,
      secretAccessKey: options.secretAccessKey,
      expiresIn: 300,
      responseContentType: "application/pdf",
      responseContentDisposition: 'attachment; filename="id document (1).pdf"',
      now: NOW,
    })

    expect(signed.url).toContain("response-content-type=application%2Fpdf")
    expect(signed.url).toContain(
      "response-content-disposition=attachment%3B%20filename%3D%22id%20document%20%281%29.pdf%22",
    )
    expect(signed.url).not.toContain("+")
    // SigV4 canonical query order: X-Amz-* keys sort before response-* keys.
    expect(signed.url.indexOf("X-Amz-SignedHeaders=")).toBeLessThan(
      signed.url.indexOf("response-content-disposition="),
    )
    expect(signed.url.indexOf("response-content-disposition=")).toBeLessThan(
      signed.url.indexOf("response-content-type="),
    )
    expect(signed.url.indexOf("response-content-type=")).toBeLessThan(
      signed.url.indexOf("&X-Amz-Signature="),
    )
    expect(signed.url).toMatch(/X-Amz-Signature=[0-9a-f]{64}$/)
    expect(signed.url).not.toBe(plain.url)
  })

  it("encodes each path segment but keeps the separators", () => {
    const signed = presignR2Request({
      method: "GET",
      endpoint: options.endpoint,
      bucket: options.bucket,
      key: "verification/a b/c#d.pdf",
      accessKeyId: options.accessKeyId,
      secretAccessKey: options.secretAccessKey,
      expiresIn: 60,
      now: NOW,
    })

    expect(signed.url).toContain("/verification/a%20b/c%23d.pdf?")
  })

  it("uses the injected clock for the credential date and expiry", () => {
    const signed = presignR2Request({
      method: "GET",
      endpoint: options.endpoint,
      bucket: options.bucket,
      key: "k",
      accessKeyId: options.accessKeyId,
      secretAccessKey: options.secretAccessKey,
      expiresIn: 60,
      now: new Date("2026-01-02T03:04:05.000Z"),
    })

    expect(signed.url).toContain("X-Amz-Date=20260102T030405Z")
    expect(signed.url).toContain("%2F20260102%2Fauto%2F")
    expect(signed.expiresAt).toBe("2026-01-02T03:05:05.000Z")
  })
})

describe("R2 storage adapter", () => {
  it("exposes the signed upload URL and its headers", () => {
    const adapter = storage()

    const upload = adapter.presignUpload({
      key: "verification/a/b/c.pdf",
      contentType: "application/pdf",
      expiresIn: 600,
    })

    expect(upload.url).toContain("X-Amz-Signature=")
    expect(upload.headers).toEqual({ "content-type": "application/pdf" })
    expect(upload.expiresAt).toBe("2026-11-29T10:10:00.000Z")
  })

  it("passes download response headers through the adapter", () => {
    const adapter = storage()

    const download = adapter.presignDownload({
      key: "verification/a/b/c.pdf",
      expiresIn: 300,
      contentType: "application/pdf",
      contentDisposition: 'attachment; filename="id_document-evidence.pdf"',
    })

    expect(download.url).toContain("X-Amz-Expires=300")
    expect(download.url).toContain("response-content-type=application%2Fpdf")
    expect(download.url).toContain(
      "response-content-disposition=attachment%3B%20filename%3D%22id_document-evidence.pdf%22",
    )
    expect(download.url).toMatch(/X-Amz-Signature=[0-9a-f]{64}$/)
    expect(download.expiresAt).toBe("2026-11-29T10:05:00.000Z")
  })

  it("keeps a plain download free of response overrides", () => {
    const adapter = storage()

    const download = adapter.presignDownload({
      key: "verification/a/b/c.pdf",
      expiresIn: 300,
    })

    expect(download.url).not.toContain("response-content-type=")
    expect(download.url).not.toContain("response-content-disposition=")
    expect(download.expiresAt).toBe("2026-11-29T10:05:00.000Z")
  })

  it("reports a missing object without throwing", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 404 }))
    const adapter = storage(fetchImpl as unknown as typeof fetch)

    await expect(adapter.head("verification/a/b/c.pdf")).resolves.toEqual({
      exists: false,
    })
  })

  it("reports size and type when the object exists", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(null, {
          status: 200,
          headers: { "content-length": "2048", "content-type": "application/pdf" },
        }),
    )
    const adapter = storage(fetchImpl as unknown as typeof fetch)

    await expect(adapter.head("verification/a/b/c.pdf")).resolves.toEqual({
      exists: true,
      sizeBytes: 2048,
      contentType: "application/pdf",
    })
  })

  it("refuses to guess when the provider errors", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 503 }))
    const adapter = storage(fetchImpl as unknown as typeof fetch)

    await expect(adapter.head("verification/a/b/c.pdf")).rejects.toThrow("refused a head request")
  })

  it("reports a missing object to the scanner without throwing", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 404 }))
    const adapter = storage(fetchImpl as unknown as typeof fetch)

    await expect(adapter.openRead("verification/a/b/c.pdf", { maxBytes: 10 })).resolves.toEqual({
      found: false,
    })
  })

  it("hands the body on in chunks", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(new Uint8Array([1, 2, 3, 4]), {
          status: 200,
          headers: { "content-length": "4" },
        }),
    )
    const adapter = storage(fetchImpl as unknown as typeof fetch)

    const read = await adapter.openRead("verification/a/b/c.pdf", { maxBytes: 10 })

    expect(read.found).toBe(true)
    if (!read.found) return
    const chunks: Uint8Array[] = []
    for await (const chunk of read.stream) chunks.push(chunk)
    expect(Buffer.concat(chunks).toString("hex")).toBe("01020304")
  })

  it("refuses an object bigger than the declared size without reading it", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(new Uint8Array(64), {
          status: 200,
          headers: { "content-length": "64" },
        }),
    )
    const adapter = storage(fetchImpl as unknown as typeof fetch)

    await expect(adapter.openRead("verification/a/b/c.pdf", { maxBytes: 8 })).rejects.toThrow(
      "beyond the declared size",
    )
  })

  it("stops a stream that grows past the ceiling", async () => {
    // A chunked response carries no length, so the ceiling has to be enforced
    // while reading.
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(6))
        controller.enqueue(new Uint8Array(6))
        controller.close()
      },
    })
    const fetchImpl = vi.fn(async () => new Response(body, { status: 200 }))
    const adapter = storage(fetchImpl as unknown as typeof fetch)

    const read = await adapter.openRead("verification/a/b/c.pdf", { maxBytes: 8 })
    expect(read.found).toBe(true)
    if (!read.found) return

    const consume = async (): Promise<number> => {
      let total = 0
      for await (const chunk of read.stream) total += chunk.byteLength
      return total
    }
    await expect(consume()).rejects.toThrow("exceeded the declared")
  })

  it("throws when a read is refused", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 500 }))
    const adapter = storage(fetchImpl as unknown as typeof fetch)

    await expect(adapter.openRead("verification/a/b/c.pdf", { maxBytes: 10 })).rejects.toThrow(
      "refused a read",
    )
  })

  it("treats a delete of a missing object as done", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 404 }))
    const adapter = storage(fetchImpl as unknown as typeof fetch)

    await expect(adapter.remove("verification/a/b/c.pdf")).resolves.toBeUndefined()
  })

  it("throws when a delete is refused", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 403 }))
    const adapter = storage(fetchImpl as unknown as typeof fetch)

    await expect(adapter.remove("verification/a/b/c.pdf")).rejects.toThrow("refused a delete")
  })

  it("signs public-media uploads in the public bucket and returns the CDN URL", () => {
    const adapter = new R2ObjectStorage(
      {
        ...options,
        publicBucket: "hivorr-staging-media",
        publicMediaBaseUrl: "https://media.staging.hivorr.test",
      },
      { now: () => NOW },
    )
    expect(adapter.publicMediaConfigured).toBe(true)

    const upload = adapter.presignUpload({
      key: "portfolio/account/upload.jpg",
      contentType: "image/jpeg",
      expiresIn: 600,
      bucket: "public",
    })

    expect(upload.url).toContain(
      `${options.endpoint}/hivorr-staging-media/portfolio/account/upload.jpg?`,
    )
    expect(upload.url).toContain("X-Amz-Signature=")
    expect(upload.headers).toEqual({ "content-type": "image/jpeg" })
    expect(upload.publicUrl).toBe("https://media.staging.hivorr.test/portfolio/account/upload.jpg")
  })

  it("refuses public-media uploads when no public bucket is configured", () => {
    const adapter = storage()
    expect(adapter.publicMediaConfigured).toBe(false)
    expect(() =>
      adapter.presignUpload({
        key: "portfolio/account/upload.jpg",
        contentType: "image/jpeg",
        expiresIn: 600,
        bucket: "public",
      }),
    ).toThrow("Public media storage is not configured.")
  })
})
