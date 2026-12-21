import { useEffect, useRef, useState } from "react"

import { ApiClientError } from "@hivorr/api-client"

import { Button, Pill, colorTokens, fontTokens, radiusTokens, shadowTokens } from "@hivorr/design"

import { useSession } from "@hivorr/app-shell"

import { FinancialActionDialog } from "@hivorr/design"
import { denialFrom } from "@hivorr/app-shell"
import { type DenialCopy } from "@hivorr/shared"
import { requiredEvidenceKinds } from "@hivorr/shared"

import { apiClient } from "@hivorr/app-shell"
import { createRefreshLoop } from "./refresh-loop"

/**
 * Verification centre (`EP-02-060`).
 *
 * Six lanes, one attempt each. The screen shows the lane state, what evidence
 * exists and how far its scan has got, then lets the account start an attempt,
 * attach files and submit.
 *
 * Uploads never pass through the API: the reference is created, the API returns
 * a short-lived pre-signed URL, and the browser PUTs the bytes straight to
 * private storage. The API only learns the file's digest and size.
 */

const LANES = [
  { id: "identity", label: "Identity", blurb: "Your name, date of birth and government ID." },
  { id: "kyc", label: "KYC tier", blurb: "Raise your tier so limits and payouts open up." },
  { id: "trade", label: "Trade", blurb: "Proof that you may trade on the marketplace." },
  { id: "seller", label: "Seller", blurb: "Proof of the goods or services you sell." },
  { id: "logistics", label: "Logistics", blurb: "Vehicle, licence and dispatch details." },
  { id: "business", label: "Business", blurb: "Register your business against this account." },
] as const

const TIERS = ["tier_1", "tier_2", "tier_3"] as const

/** What the person sees, not the column value. */
const KIND_LABELS: Record<string, string> = {
  id_document: "Government ID",
  address_proof: "Proof of address",
  selfie: "A short selfie",
  supporting: "Supporting document",
}

/** Why each document is needed, so the request does not read as a demand. */
const KIND_PURPOSE: Record<string, string> = {
  id_document: "confirms your legal identity",
  address_proof: "confirms where you live",
  selfie: "matches your face to your ID so nobody else can use it",
  supporting: "supports this lane's requirement",
}

interface EvidenceKindCounts {
  readonly docKind: "id_document" | "address_proof" | "selfie" | "supporting"
  readonly total: number
  readonly clean: number
  readonly pending: number
  readonly infected: number
  readonly failed: number
}

interface EvidenceCounts {
  readonly total: number
  readonly clean: number
  readonly pending: number
  readonly infected: number
  readonly failed: number
  readonly kinds?: readonly EvidenceKindCounts[]
}

interface LaneStatus {
  readonly lane: string
  readonly state: string
  readonly reasonCode: string | null
  readonly hasActiveSubmission: boolean
  readonly updatedAt: string
  readonly evidence?: EvidenceCounts
}

const card = {
  background: "#fff",
  borderRadius: radiusTokens.control,
  boxShadow: shadowTokens.rest,
  padding: 20,
} as const

function messageFor(value: unknown): string {
  if (value instanceof ApiClientError) return value.message
  if (value instanceof Error) return value.message
  return "Something went wrong. Try again."
}

function stateLabel(state: string): string {
  return state.replace(/_/g, " ").toLowerCase()
}

/** SHA-256 of the file, as the 64 hex characters the API expects. */
async function digestOf(file: File): Promise<string> {
  const buffer = await file.arrayBuffer()
  const digest = await crypto.subtle.digest("SHA-256", buffer)
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")
}

export function VerificationScreen() {
  const session = useSession()
  const [statuses, setStatuses] = useState<readonly LaneStatus[]>([])
  const [tier, setTier] = useState<(typeof TIERS)[number]>("tier_1")
  const [error, setError] = useState<string | undefined>()
  const [notice, setNotice] = useState<string | undefined>()
  const [busyLane, setBusyLane] = useState<string | undefined>()
  const [confirmLane, setConfirmLane] = useState<string | undefined>()
  const [denial, setDenial] = useState<DenialCopy | undefined>()
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({})
  const refreshLoop = useRef<(() => Promise<void>) | null>(null)
  if (!refreshLoop.current) {
    refreshLoop.current = createRefreshLoop(async () => {
      const results = await Promise.all(
        LANES.map((lane) => apiClient.getVerificationLane({ lane: lane.id })),
      )
      setStatuses(results as never)
    })
  }
  const refresh = refreshLoop.current

  useEffect(() => {
    if (session.status !== "authenticated") return
    void refresh().catch((value: unknown) => setError(messageFor(value)))
  }, [refresh, session.status])

  // A scan is asynchronous, so poll only while something is still pending.
  useEffect(() => {
    const pending = statuses.some((status) => (status.evidence?.pending ?? 0) > 0)
    if (!pending) return
    const timer = setInterval(() => void refresh().catch(() => undefined), 5_000)
    return () => clearInterval(timer)
  }, [refresh, statuses])

  async function act(lane: string, work: () => Promise<unknown>, success: string) {
    setBusyLane(lane)
    setError(undefined)
    setNotice(undefined)
    try {
      await work()
      await refresh()
      setNotice(success)
    } catch (value) {
      setError(messageFor(value))
    } finally {
      setBusyLane(undefined)
    }
  }

  async function upload(
    lane: string,
    file: File,
    kind?: "id_document" | "address_proof" | "selfie" | "supporting",
  ) {
    await act(
      lane,
      async () => {
        const declared = await apiClient.createVerificationEvidence(
          { lane },
          {
            contentType: file.type,
            sizeBytes: file.size,
            sha256: await digestOf(file),
            // The required kinds name what a tier asks for; a lane without
            // requirements still defaults to supporting on the server.
            docKind: kind,
          },
        )
        const response = await fetch(declared.uploadUrl, {
          method: "PUT",
          headers: declared.headers,
          body: file,
        })
        if (!response.ok) {
          throw new Error(`Storage refused the upload (${response.status}).`)
        }
      },
      "File uploaded. It is scanned before a reviewer can see it.",
    )
    const input = fileInputs.current[`${lane}:${kind ?? ""}`]
    if (input) input.value = ""
  }

  async function submit(lane: string) {
    setBusyLane(lane)
    setError(undefined)
    setNotice(undefined)
    try {
      // Submit is idempotent by contract: the client now sends the required
      // `Idempotency-Key` header the server refuses to run without.
      await apiClient.submitVerificationLane({ lane }, { "Idempotency-Key": crypto.randomUUID() })
      await refresh()
      setConfirmLane(undefined)
      setDenial(undefined)
      setNotice("Submitted for review.")
    } catch (value) {
      // A refusal is explained in the dialog, not thrown away as a toast.
      setDenial(denialFrom(value))
    } finally {
      setBusyLane(undefined)
    }
  }

  return (
    <main
      style={{
        maxWidth: 1080,
        margin: "0 auto",
        padding: "32px 24px 80px",
        fontFamily: fontTokens.body,
        color: colorTokens.ink,
      }}
    >
      <header style={{ marginBottom: 22 }}>
        <p style={{ color: colorTokens.mutedText, fontSize: 12, letterSpacing: 1 }}>VERIFICATION</p>
        <h1 style={{ fontSize: 28, marginTop: 6 }}>Your verification</h1>
        <p style={{ color: colorTokens.mutedText, maxWidth: 640, marginTop: 8 }}>
          Each lane is checked separately. Files are private, scanned before a reviewer sees them,
          and never shared with anyone outside Hivorr. We ask only for what your tier needs — a
          document you have already had approved stays on file and is never requested again.
        </p>
      </header>

      {error ? (
        <p role="alert" style={{ ...card, color: colorTokens.danger, marginBottom: 16 }}>
          {error}
        </p>
      ) : null}
      {notice ? (
        <p style={{ ...card, color: colorTokens.success, marginBottom: 16 }}>{notice}</p>
      ) : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))",
          gap: 16,
        }}
      >
        {LANES.map((lane) => {
          const status = statuses.find((entry) => entry.lane === lane.id)
          const state = status?.state ?? "NOT_STARTED"
          const counts = status?.evidence
          const draft = state === "DRAFT"
          const canStart = state === "NOT_STARTED" || state === "REJECTED" || state === "EXPIRED"
          const busy = busyLane === lane.id
          // The kyc lane's requirements come from the tier being requested; the
          // others prove their own purpose (EP-02-014, standard ladder).
          const requiredKinds =
            lane.id === "kyc" ? requiredEvidenceKinds("kyc", tier) : requiredEvidenceKinds(lane.id)
          const kindCounts = (kind: string) =>
            counts?.kinds?.find((entry) => entry.docKind === kind)

          return (
            <section key={lane.id} style={card} aria-label={lane.label}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <h2 style={{ fontSize: 17 }}>{lane.label}</h2>
                <Pill tone={state === "APPROVED" ? "success" : "neutral"}>{stateLabel(state)}</Pill>
              </div>
              <p style={{ color: colorTokens.mutedText, fontSize: 13, marginTop: 8 }}>
                {lane.blurb}
              </p>

              {status?.reasonCode ? (
                <p style={{ fontSize: 12, marginTop: 8, color: colorTokens.danger }}>
                  Reason: {status.reasonCode.replace(/_/g, " ")}
                </p>
              ) : null}

              {counts ? (
                <p style={{ fontSize: 12, marginTop: 10, color: colorTokens.mutedText }}>
                  {counts.total} file{counts.total === 1 ? "" : "s"} · {counts.clean} clean
                  {counts.pending > 0 ? ` · ${counts.pending} scanning` : ""}
                  {counts.failed > 0 ? ` · ${counts.failed} failed` : ""}
                  {counts.infected > 0 ? ` · ${counts.infected} rejected` : ""}
                </p>
              ) : null}

              {/* What starting costs, before it costs it (EP-02-060). The same
                  ladder the draft checks against, so the two cannot drift. */}
              {canStart ? (
                <p style={{ fontSize: 12, marginTop: 10, color: colorTokens.mutedText }}>
                  <span style={{ fontWeight: 700, color: colorTokens.ink }}>
                    {lane.id === "kyc"
                      ? `${tier.replace(/_/g, " ").replace(/^\w/, (letter) => letter.toUpperCase())} requires:`
                      : "Requires:"}
                  </span>{" "}
                  {requiredKinds
                    .map((kind) => KIND_LABELS[kind] ?? kind.replace(/_/g, " "))
                    .join(", ")}
                  . Anything already approved is reused.
                </p>
              ) : null}

              {draft ? (
                <div style={{ marginTop: 10 }}>
                  {requiredKinds.map((kind) => {
                    const kindCount = kindCounts(kind)
                    const clean = kindCount?.clean ?? 0
                    const satisfied = clean > 0 || (kindCount?.pending ?? 0) > 0
                    const label = KIND_LABELS[kind] ?? kind.replace(/_/g, " ")
                    return (
                      <div
                        key={kind}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          padding: "6px 0",
                          fontSize: 12,
                        }}
                      >
                        <span>
                          <span
                            style={{
                              color: clean > 0 ? colorTokens.success : colorTokens.mutedText,
                              fontWeight: 700,
                            }}
                          >
                            {clean > 0 ? "✓" : "○"} {label}
                          </span>
                          {kindCount && kindCount.pending > 0 ? (
                            <span style={{ color: colorTokens.mutedText }}> (scanning)</span>
                          ) : null}
                          {clean > 0 ? (
                            <span style={{ color: colorTokens.mutedText }}>
                              {" "}
                              — {KIND_PURPOSE[kind] ?? "already on file"}
                            </span>
                          ) : null}
                        </span>
                        {satisfied ? (
                          // Carried or already attached: nothing to submit here.
                          <span style={{ fontSize: 11, color: colorTokens.success }}>
                            Already on file
                          </span>
                        ) : (
                          <>
                            <input
                              ref={(element) => {
                                fileInputs.current[`${lane.id}:${kind}`] = element
                              }}
                              type="file"
                              accept="application/pdf,image/jpeg,image/png"
                              style={{ display: "none" }}
                              onChange={(event) => {
                                const file = event.target.files?.[0]
                                if (file) void upload(lane.id, file, kind)
                              }}
                            />
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busy}
                              onClick={() => fileInputs.current[`${lane.id}:${kind}`]?.click()}
                            >
                              Attach
                            </Button>
                          </>
                        )}
                      </div>
                    )
                  })}
                  <p
                    style={{
                      fontSize: 11,
                      color: colorTokens.mutedText,
                      lineHeight: 1.5,
                      marginTop: 8,
                    }}
                  >
                    {requiredKinds.filter((kind) => (kindCounts(kind)?.clean ?? 0) === 0).length ===
                    0
                      ? "Every document this tier needs is already on file. Submit when you are ready."
                      : "Your documents are private: encrypted in transit, scanned for malware, and visible only to the reviewer assessing your tier — never to other users or the marketplace."}
                  </p>
                </div>
              ) : null}

              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 14 }}>
                {canStart ? (
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void act(
                        lane.id,
                        () =>
                          apiClient.startVerificationLane(
                            { lane: lane.id },
                            lane.id === "kyc" ? { requestedTier: tier } : {},
                          ),
                        "Attempt started. Attach your documents.",
                      )
                    }
                  >
                    Start
                  </Button>
                ) : null}

                {draft ? (
                  <>
                    <input
                      ref={(element) => {
                        fileInputs.current[`${lane.id}:supporting`] = element
                      }}
                      type="file"
                      accept="application/pdf,image/jpeg,image/png"
                      style={{ display: "none" }}
                      onChange={(event) => {
                        const file = event.target.files?.[0]
                        if (file) void upload(lane.id, file, "supporting")
                      }}
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => fileInputs.current[`${lane.id}:supporting`]?.click()}
                    >
                      Attach a file
                    </Button>
                    <Button
                      size="sm"
                      disabled={busy || !counts || counts.clean === 0}
                      onClick={() => {
                        setDenial(undefined)
                        setConfirmLane(lane.id)
                      }}
                    >
                      Submit
                    </Button>
                  </>
                ) : null}

                {state === "SUBMITTED" || state === "UNDER_REVIEW" ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() =>
                      void act(
                        lane.id,
                        () => apiClient.withdrawVerificationLane({ lane: lane.id }),
                        "Withdrawn. You can attach different files.",
                      )
                    }
                  >
                    Withdraw
                  </Button>
                ) : null}

                {lane.id === "kyc" && (state === "NOT_STARTED" || state === "REJECTED") ? (
                  <select
                    aria-label="Requested tier"
                    value={tier}
                    onChange={(event) => setTier(event.target.value as never)}
                    style={{ padding: "6px 8px", borderRadius: radiusTokens.control }}
                  >
                    {TIERS.map((value) => (
                      <option key={value} value={value}>
                        {value.replace("_", " ")}
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>
            </section>
          )
        })}
      </div>

      {confirmLane
        ? (() => {
            const lane = LANES.find((entry) => entry.id === confirmLane)
            const counts = statuses.find((entry) => entry.lane === confirmLane)?.evidence
            return (
              <FinancialActionDialog
                eyebrow="Verification"
                title={`Submit ${lane?.label ?? "this lane"} for review?`}
                confirmLabel="Submit for review"
                busy={busyLane === confirmLane}
                denial={denial}
                onConfirm={() => void submit(confirmLane)}
                onClose={() => {
                  setConfirmLane(undefined)
                  setDenial(undefined)
                }}
                summary={
                  <p style={{ fontSize: 13, lineHeight: 1.6, color: colorTokens.mutedText }}>
                    {counts?.clean ?? 0} scanned file{counts?.clean === 1 ? "" : "s"} will go to a
                    reviewer. You cannot change them while the review is open, but you can withdraw
                    the attempt if something is wrong.
                  </p>
                }
              />
            )
          })()
        : null}
    </main>
  )
}
