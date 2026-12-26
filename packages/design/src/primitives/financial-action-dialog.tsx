import { useEffect, useRef, type ReactNode } from "react"

import { Link } from "react-router"

import type { DenialCopy } from "@hivorr/shared"

import { colorTokens, fontTokens, radiusTokens, shadowTokens } from "../tokens"
import { Button } from "./button"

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
  const panel = useRef<HTMLElement | null>(null)
  const busyRef = useRef(busy)
  const onCloseRef = useRef(onClose)
  busyRef.current = busy
  onCloseRef.current = onClose

  // A dialog that opens without taking focus leaves a keyboard user behind the
  // overlay. Move focus in, keep Tab inside (even when all controls are
  // disabled during a request), pull any escaped focus back, and give focus
  // back to the opener on close.
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null
    panel.current?.focus()

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (busyRef.current) return
        event.preventDefault()
        onCloseRef.current()
        return
      }
      if (event.key !== "Tab" || !panel.current) return

      const focusable = Array.from(
        panel.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      )
      if (focusable.length === 0) {
        event.preventDefault()
        panel.current.focus()
        return
      }

      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement
      // The panel itself receives initial focus. Handle both directions from
      // the panel and from any escaped focus so Tab never leaves the dialog.
      if (active === panel.current || !panel.current.contains(active)) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
        return
      }
      if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      } else if (event.shiftKey && active === first) {
        event.preventDefault()
        last.focus()
      }
    }

    function onFocusIn(event: FocusEvent) {
      if (!panel.current) return
      const target = event.target
      if (target instanceof Node && !panel.current.contains(target)) {
        panel.current.focus()
      }
    }

    document.addEventListener("keydown", onKeyDown)
    document.addEventListener("focusin", onFocusIn)
    return () => {
      document.removeEventListener("keydown", onKeyDown)
      document.removeEventListener("focusin", onFocusIn)
      previouslyFocused?.focus?.()
    }
  }, [])

  // A refusal replaces the confirm button, so focus must follow it rather than
  // fall to the page behind the dialog.
  useEffect(() => {
    if (denial) panel.current?.focus()
  }, [denial])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      style={{
        position: "fixed",
        inset: 0,
        background: colorTokens.overlayDialog,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        zIndex: 50,
      }}
    >
      <section
        ref={panel}
        tabIndex={-1}
        style={{
          width: "100%",
          maxWidth: 460,
          background: colorTokens.surface,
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
