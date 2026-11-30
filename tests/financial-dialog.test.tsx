import { renderToStaticMarkup } from "react-dom/server"
import { StaticRouter } from "react-router"
import { describe, expect, it } from "vitest"

import { FinancialActionDialog } from "../src/features/finance/action-dialog"
import { DENIALS } from "../src/features/finance/denials"

function render(props: Partial<Parameters<typeof FinancialActionDialog>[0]> = {}): string {
  return renderToStaticMarkup(
    <StaticRouter location="/verification">
      <FinancialActionDialog
        eyebrow="Verification"
        title="Submit identity for review?"
        summary={<p>2 scanned files will go to a reviewer.</p>}
        confirmLabel="Submit for review"
        onConfirm={() => undefined}
        onClose={() => undefined}
        {...props}
      />
    </StaticRouter>,
  )
}

describe("financial action dialog", () => {
  it("states what is about to happen before asking", () => {
    const html = render()

    expect(html).toContain("VERIFICATION")
    expect(html).toContain("Submit identity for review?")
    expect(html).toContain("2 scanned files will go to a reviewer.")
    expect(html).toContain("Submit for review")
    expect(html).toContain("Cancel")
  })

  it("replaces the confirmation with the refusal, not both", () => {
    const html = render({ denial: DENIALS.KYC_REQUIRED })

    expect(html).toContain("Raise your tier first")
    expect(html).toContain("Tier 0 has no financial limits")
    expect(html).toContain("Verify your identity")
    // Offering the same action again after it was refused is a loop.
    expect(html).not.toContain("Submit for review")
  })

  it("marks the refusal as an alert for assistive technology", () => {
    const html = render({ denial: DENIALS.INSUFFICIENT_FUNDS })

    expect(html).toMatch(/role="alert"/)
    expect(html).toContain("Not enough withdrawable money")
  })

  it("disables both buttons while the request is in flight", () => {
    const html = render({ busy: true })

    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Cancel<\/button>/)
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Working\.<\/button>/)
  })
})
