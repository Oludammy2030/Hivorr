import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { PaymentsPage } from "../apps/control/src/PaymentsPage"

describe("control payments page", () => {
  it("offers only Paystack and states that VFD is retired", () => {
    const html = renderToStaticMarkup(<PaymentsPage canManage />)

    expect(html).toContain("Paystack is the only active payment provider; VFD is retired.")
    expect(html).toContain("Switch Paystack mode")
    expect(html).toContain("Paystack")
    expect(html).not.toContain("VFD (paused)")
    expect(html).not.toContain('<option value="vfd"')
    expect(html).not.toContain("Switch provider")
  })
})
