import { afterEach, describe, expect, it, vi } from "vitest"

import { apiClient } from "../src/app/client"
import {
  isHttpsUrl,
  openDisputeEvidenceRead,
  putSignedUpload,
  sha256Hex,
  uploadDisputeEvidenceFile,
} from "../src/components/commerce"

const DISPUTE_ID = "01900000-0000-7000-8000-00000000b201"
const EVIDENCE_ID = "01900000-0000-7000-8000-00000000b203"
const AT = "2099-01-01T00:00:00.000Z"
const PAST = "2020-01-01T00:00:00.000Z"

function evidenceFile(size = 3, type = "image/png"): File {
  const body = new Uint8Array(size).fill(7)
  return {
    name: "evidence.png",
    type,
    size,
    arrayBuffer: async () => body.buffer,
  } as unknown as File
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe("shared commerce evidence helpers", () => {
  it("accepts only HTTPS signed storage URLs without embedded credentials", () => {
    expect(isHttpsUrl("https://storage.example.test/private/object?sig=1")).toBe(true)
    expect(isHttpsUrl("http://storage.example.test/private/object")).toBe(false)
    expect(isHttpsUrl("https://user:pass@storage.example.test/private/object")).toBe(false)
    expect(isHttpsUrl("javascript:alert(1)")).toBe(false)
    expect(isHttpsUrl("not a url")).toBe(false)
  })

  it("hashes file bytes with SHA-256 without exposing file content", async () => {
    const bytes = new TextEncoder().encode("abc")
    const fakeFile = {
      arrayBuffer: async () => bytes.buffer,
    } as unknown as File
    expect(await sha256Hex(fakeFile)).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    )
  })

  it("rejects an invalid signed upload URL before any network request", async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)
    const file = evidenceFile()
    const denial = await putSignedUpload("http://storage.example.test/upload", {}, file)
    expect(denial?.title).toBeTruthy()
    const credentialDenial = await putSignedUpload(
      "https://user:pass@storage.example.test/upload",
      {},
      file,
    )
    expect(credentialDenial?.title).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("PUTs to the server-issued signed URL with hardened headers and reports refusal", async () => {
    const file = evidenceFile()
    const fetchMock = vi.fn(async () => new Response(null, { status: 200 }))
    vi.stubGlobal("fetch", fetchMock)
    const accepted = await putSignedUpload(
      "https://storage.example.test/upload?sig=1",
      { "x-upload-token": "fixture-token" },
      file,
    )
    expect(accepted).toBeUndefined()
    expect(fetchMock).toHaveBeenCalledWith("https://storage.example.test/upload?sig=1", {
      method: "PUT",
      headers: { "x-upload-token": "fixture-token" },
      body: file,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      redirect: "error",
    })

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 403 })),
    )
    const refused = await putSignedUpload("https://storage.example.test/upload?sig=1", {}, file)
    expect(refused?.explanation).toContain("refused the upload (403)")
  })

  it("uploads private dispute evidence only through server-issued metadata and signed PUT", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 200 }))
    vi.stubGlobal("fetch", fetchMock)
    const begin = vi.spyOn(apiClient, "uploadCommerceDisputeEvidence").mockResolvedValue({
      evidenceId: EVIDENCE_ID,
      uploadUrl: "https://storage.example.test/upload/private-key",
      headers: { "content-type": "image/png", "x-upload-token": "synthetic-token" },
      expiresAt: AT,
      scanState: "PENDING",
    })

    const outcome = await uploadDisputeEvidenceFile(DISPUTE_ID, evidenceFile(3, "image/png"))
    expect(outcome.notice).toContain("private to the dispute parties")
    expect(outcome.denial).toBeUndefined()
    expect(begin).toHaveBeenCalledWith(
      { id: DISPUTE_ID },
      expect.objectContaining({
        contentType: "image/png",
        sizeBytes: 3,
        sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
      }),
    )
    expect(fetchMock).toHaveBeenCalledWith(
      "https://storage.example.test/upload/private-key",
      expect.objectContaining({
        method: "PUT",
        headers: { "content-type": "image/png", "x-upload-token": "synthetic-token" },
        credentials: "omit",
        referrerPolicy: "no-referrer",
        redirect: "error",
      }),
    )

    const empty = await uploadDisputeEvidenceFile(DISPUTE_ID, evidenceFile(0))
    expect(empty.denial?.explanation).toContain("non-empty file")
    const oversized = await uploadDisputeEvidenceFile(
      DISPUTE_ID,
      evidenceFile(25 * 1024 * 1024 + 1),
    )
    expect(oversized.denial?.explanation).toContain("25 MiB")
    expect(begin).toHaveBeenCalledTimes(1)

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 403 }))
    const refusedStorage = await uploadDisputeEvidenceFile(DISPUTE_ID, evidenceFile())
    expect(refusedStorage.denial?.explanation).toContain("403")

    begin.mockResolvedValueOnce({
      evidenceId: EVIDENCE_ID,
      uploadUrl: "http://storage.example.test/upload/insecure",
      headers: {},
      expiresAt: AT,
      scanState: "PENDING",
    })
    const insecure = await uploadDisputeEvidenceFile(DISPUTE_ID, evidenceFile())
    expect(insecure.denial?.explanation).toContain("invalid upload URL")
    expect(fetchMock).toHaveBeenCalledTimes(2)

    begin.mockResolvedValueOnce({
      evidenceId: EVIDENCE_ID,
      uploadUrl: "https://storage.example.test/upload/expired",
      headers: {},
      expiresAt: PAST,
      scanState: "PENDING",
    })
    const expired = await uploadDisputeEvidenceFile(DISPUTE_ID, evidenceFile())
    expect(expired.denial?.explanation).toContain("upload link has expired")
    expect(fetchMock).toHaveBeenCalledTimes(2)

    begin.mockResolvedValueOnce({
      evidenceId: EVIDENCE_ID,
      uploadUrl: "https://storage.example.test/upload/invalid-expiry",
      headers: {},
      expiresAt: "not-a-date",
      scanState: "PENDING",
    })
    const invalidExpiry = await uploadDisputeEvidenceFile(DISPUTE_ID, evidenceFile())
    expect(invalidExpiry.denial?.explanation).toContain("invalid upload link expiry")
    expect(fetchMock).toHaveBeenCalledTimes(2)

    begin.mockRejectedValueOnce(new Error("network"))
    const serverDenied = await uploadDisputeEvidenceFile(DISPUTE_ID, evidenceFile())
    expect(serverDenied.denial?.title).toBe("That did not go through")
  })

  it("opens CLEAN evidence only through a validated signed read placeholder and closes it on refusal", async () => {
    type PopupStub = {
      opener: Window | null
      location: { replace: ReturnType<typeof vi.fn> }
      close: ReturnType<typeof vi.fn>
    }
    const popups: PopupStub[] = []
    const open = vi.fn((): Window | null => {
      const popup: PopupStub = {
        opener: {} as Window,
        location: { replace: vi.fn() },
        close: vi.fn(),
      }
      popups.push(popup)
      return popup as unknown as Window
    })
    vi.stubGlobal("window", { open })
    const read = vi.spyOn(apiClient, "readCommerceDisputeEvidence").mockResolvedValue({
      url: "https://storage.example.test/read/private-key",
      expiresAt: AT,
    })

    const outcome = await openDisputeEvidenceRead(DISPUTE_ID, EVIDENCE_ID)
    expect(outcome.notice).toBe("Signed read link issued by the server for this evidence.")
    expect(open).toHaveBeenCalledWith("about:blank", "_blank")
    expect(popups[0].opener).toBeNull()
    expect(popups[0].location.replace).toHaveBeenCalledWith(
      "https://storage.example.test/read/private-key",
    )
    expect(popups[0].close).not.toHaveBeenCalled()

    read.mockResolvedValueOnce({
      url: "https://user:pass@storage.example.test/read",
      expiresAt: AT,
    })
    const credential = await openDisputeEvidenceRead(DISPUTE_ID, EVIDENCE_ID)
    expect(credential.denial?.explanation).toContain("invalid read URL")

    read.mockResolvedValueOnce({ url: "javascript:alert(1)", expiresAt: AT })
    const insecure = await openDisputeEvidenceRead(DISPUTE_ID, EVIDENCE_ID)
    expect(insecure.denial?.explanation).toContain("invalid read URL")

    read.mockResolvedValueOnce({
      url: "https://storage.example.test/read/expired",
      expiresAt: PAST,
    })
    const expired = await openDisputeEvidenceRead(DISPUTE_ID, EVIDENCE_ID)
    expect(expired.denial?.explanation).toContain("read link has expired")

    read.mockResolvedValueOnce({
      url: "https://storage.example.test/read/invalid-expiry",
      expiresAt: "not-a-date",
    })
    const invalidExpiry = await openDisputeEvidenceRead(DISPUTE_ID, EVIDENCE_ID)
    expect(invalidExpiry.denial?.explanation).toContain("invalid read link expiry")

    read.mockRejectedValueOnce(new Error("network"))
    const denied = await openDisputeEvidenceRead(DISPUTE_ID, EVIDENCE_ID)
    expect(denied.denial?.title).toBe("That did not go through")

    for (const refused of popups.slice(1)) {
      expect(refused.opener).toBeNull()
      expect(refused.location.replace).not.toHaveBeenCalled()
      expect(refused.close).toHaveBeenCalledTimes(1)
    }

    open.mockReturnValueOnce(null)
    const readCalls = read.mock.calls.length
    const blocked = await openDisputeEvidenceRead(DISPUTE_ID, EVIDENCE_ID)
    expect(blocked.denial?.explanation).toContain("blocked the private evidence tab")
    expect(read).toHaveBeenCalledTimes(readCalls)
  })
})
