import { type ReactNode } from "react"

import { Link } from "react-router"

import { ApiClientError } from "@hivorr/api-client"

import { Button, colorTokens, fontTokens, radiusTokens, shadowTokens } from "@hivorr/design"

import { denialFor, type DenialCopy } from "./denials"

/**
 * The financial-action dialog (`EP-02-062`).
 *
 * One shape for every money action: say what is about to happen, ask once, and
 * if it is refused, explain the refusal in words rather than a code. It never
 * calculates anything — the summary is what the server already said, and the
 * confirm handler calls the service, which remains the authority.
 */
export interface FinancialActionDialogProps {
  readonly eyebrow: string
  readonly title: string
  readonly summary: ReactNode
  readonly confirmLabel: string
  readonly busyLabel?: string
  readonly busy?: boolean
  readonly denial?: DenialCopy
  readonly onConfirm: () => void
  readonly onClose: () => void
}

/** The refusal behind an error, in words a person can act on. */
export function denialFrom(error: unknown): DenialCopy {
  if (error instanceof ApiClientError) return denialFor(error.code, error.message)
  return denialFor(undefined)
}

export function FinancialActionDialog({
  eyebrow,
  title,
  summary,
  confirmLabel,
  busyLabel = "Working.",
  busy = false,
  denial,
  onConfirm,
  onClose,
}: FinancialActionDialogProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15,23,42,0.45)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        zIndex: 50,
      }}
    >
      <section
        style={{
          width: "100%",
          maxWidth: 460,
          background: "#fff",
          borderRadius: radiusTokens.control,
          boxShadow: shadowTokens.rest,
          padding: 22,
          fontFamily: fontTokens.body,
          color: colorTokens.ink,
        }}
      >
        <p style={{ fontSize: 11, letterSpacing: 1, color: colorTokens.mutedText }}>
          {eyebrow.toUpperCase()}
        </p>
        <h2 style={{ fontSize: 19, fontWeight: 800, marginTop: 6 }}>{title}</h2>

        {denial ? (
          <div
            role="alert"
            style={{
              marginTop: 14,
              padding: 14,
              borderRadius: radiusTokens.control,
              background: colorTokens.dangerTint,
            }}
          >
            <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.danger }}>
              {denial.title}
            </p>
            <p
              style={{ fontSize: 12, color: colorTokens.mutedText, marginTop: 5, lineHeight: 1.5 }}
            >
              {denial.explanation}
            </p>
            {denial.action ? (
              <Link
                to={denial.action.to}
                style={{
                  display: "inline-block",
                  marginTop: 8,
                  fontSize: 12,
                  fontWeight: 700,
                  color: colorTokens.brand,
                  textDecoration: "none",
                }}
              >
                {denial.action.label}
              </Link>
            ) : null}
          </div>
        ) : (
          <div style={{ marginTop: 14 }}>{summary}</div>
        )}

        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            gap: 8,
            marginTop: 18,
          }}
        >
          <Button variant="secondary" size="sm" onClick={onClose} disabled={busy}>
            {denial ? "Close" : "Cancel"}
          </Button>
          {denial ? null : (
            <Button size="sm" onClick={onConfirm} disabled={busy}>
              {busy ? busyLabel : confirmLabel}
            </Button>
          )}
        </div>
      </section>
    </div>
  )
}
