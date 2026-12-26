export interface Ep04Capture {
  readonly name: string
  readonly role: "buyer" | "seller" | "errand" | "rider"
  readonly path: string
  readonly wait: string
  readonly waitAfter?: string | readonly string[]
  readonly actions?: readonly string[]
  readonly scrollTo?: string
}

export const EP04_WIDTHS: readonly number[]
export const EP04_CAPTURES: readonly Ep04Capture[]
export const EP04_SCREENS: readonly string[]
