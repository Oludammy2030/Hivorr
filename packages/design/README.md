# Hivorr design system

The single design-system boundary for the four application bundles.

**Current state:** tokens plus the primitives the extracted screens use — the EP-01 slice
(`Button`, `TextField`, `Pill`) and the shared presentation primitives (`Card`, `PageHeader`,
`SectionHeader`, `LinkButton`, `StatusPill`, `StatusFor`, `DenialNotice`, `EmptyState`,
`TextAreaField`, `SelectField`, `InfoNote`, `SearchField`, `FinancialActionDialog`, formatting
helpers and `useBreakpoint`). The approved design tokens in `src/styles/theme.css` and this
package are the visual authority. The Figma prototype (`src/app/App.tsx`) was removed on
2026-12-26.

## Rules

- `src/styles/theme.css` is the only place that defines a colour value. Tokens here are
  `var(--hivorr-*)` references; this package must contain no hex, `rgb()`, `hsl()` or second palette.
- Only primitives the slice actually uses belong here. Add one when a screen needs it, not before.
- A primitive is extracted from the prototype as-is: same paddings, sizes, radii, weights and
  colours. Literals become token references; nothing is restyled.
- The shadcn kit under `src/app/components/ui` stays dormant. It is not a design source, and this
  package must not import it.
- No dark mode, no second icon set, no CSS-in-JS library, no component library.

## Evidence

| Check            | Command                                                                                                                     | What it proves                                           |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Token discipline | `pnpm test -- tests/design-primitives.test.tsx`                                                                             | No raw colour; every `var(--…)` exists in `theme.css`    |
| Screen baseline  | `pnpm test:slice` and `pnpm visual:check -- --baseline visual/slice-baseline --current visual/slice-current --fail-on-diff` | Real app screens do not move the approved slice baseline |
