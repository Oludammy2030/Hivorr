/**
 * Design-system boundary for the four portal bundles.
 *
 * `src/styles/theme.css` is the source of the design language; this package
 * carries the approved tokens and primitives, guarded by visual regression.
 * The Figma prototype (`src/app/App.tsx`) was removed on 2026-12-26.
 *
 * Only primitives the slice uses belong here. The shadcn kit is not a source,
 * and a second palette, icon set, CSS-in-JS layer or component library is
 * forbidden.
 */

export const DESIGN_PACKAGE_NAME = "@hivorr/design" as const

export {
  colorTokens,
  fontTokens,
  gradientTokens,
  radiusTokens,
  shadowTokens,
  tokenReferences,
  type ColorToken,
  type PillTone,
} from "./tokens"
export { Button, type ButtonProps, type ButtonSize, type ButtonVariant } from "./primitives/button"
export { TextField, type TextFieldProps } from "./primitives/text-field"
export { Pill, type PillProps } from "./primitives/pill"
export {
  Card,
  DenialNotice,
  EmptyState,
  InfoNote,
  LinkButton,
  PageHeader,
  SearchField,
  SectionHeader,
  SelectField,
  StatusFor,
  StatusPill,
  TextAreaField,
  formatDate,
  formatDateTime,
  initialsOf,
  moneyLabel,
  statusLabel,
  useBreakpoint,
} from "./primitives/app-ui"
export {
  FinancialActionDialog,
  type FinancialActionDialogProps,
} from "./primitives/financial-action-dialog"
