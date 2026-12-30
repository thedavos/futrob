import * as stylex from "@stylexjs/stylex";

/**
 * Semantic colors. Values point at `tokens.css` so `.dark` / `[data-theme="dark"]`
 * keep working without `createTheme`. Do not hardcode OKLCH here.
 */
export const colors = stylex.defineVars({
  background: "var(--background)",
  foreground: "var(--foreground)",
  surface: "var(--surface)",
  surfaceRaised: "var(--surface-raised)",
  card: "var(--card)",
  popover: "var(--popover)",
  popoverForeground: "var(--popover-foreground)",
  primary: "var(--primary)",
  primaryHover: "var(--primary-hover)",
  primaryActive: "var(--primary-active)",
  primaryForeground: "var(--primary-foreground)",
  secondary: "var(--secondary)",
  secondaryForeground: "var(--secondary-foreground)",
  muted: "var(--muted)",
  mutedActive: "var(--muted-active)",
  mutedForeground: "var(--muted-foreground)",
  textTertiary: "var(--text-tertiary)",
  textDisabled: "var(--text-disabled)",
  accent: "var(--accent)",
  accentForeground: "var(--accent-foreground)",
  border: "var(--border)",
  borderSubtle: "var(--border-subtle)",
  borderStrong: "var(--border-strong)",
  input: "var(--input)",
  ring: "var(--ring)",
  success: "var(--success)",
  approved: "var(--approved)",
  approvedSubtle: "var(--approved-subtle)",
  approvedSubtleForeground: "var(--approved-subtle-foreground)",
  warning: "var(--warning)",
  danger: "var(--danger)",
  dangerForeground: "var(--danger-foreground)",
  destructive: "var(--destructive)",
  destructiveHover: "var(--destructive-hover)",
  destructiveActive: "var(--destructive-active)",
  info: "var(--info)",
  emphasis: "var(--emphasis)",
  sidebar: "var(--sidebar)",
  sidebarForeground: "var(--sidebar-foreground)",
  sidebarBorder: "var(--sidebar-border)",
  chart1: "var(--chart-1)",
  chart2: "var(--chart-2)",
  chart3: "var(--chart-3)",
  chart4: "var(--chart-4)",
  chart5: "var(--chart-5)",
  neutral950: "var(--neutral-950)",
});

/**
 * Spacing ramp from `tokens.css` (`--space-*`). Rhythm in design.md: 4 px label/value/hint,
 * 12 px icon to text, 16 px inside panels, 24 px between related panels, 32 px between groups.
 */
export const space = stylex.defineVars({
  s1: "var(--space-1)",
  s2: "var(--space-2)",
  s3: "var(--space-3)",
  s4: "var(--space-4)",
  s5: "var(--space-5)",
  s6: "var(--space-6)",
  s8: "var(--space-8)",
  s10: "var(--space-10)",
  s12: "var(--space-12)",
});

/** Corner radius ramp from `tokens.css` (`--corner-*`). */
export const corner = stylex.defineVars({
  sm: "var(--corner-sm)",
  md: "var(--corner-md)",
  lg: "var(--corner-lg)",
  xl: "var(--corner-xl)",
  full: "var(--corner-full)",
});

/** Motion timing tokens from `tokens.css` (`--duration-*`, `--ease-*`). */
export const timing = stylex.defineVars({
  fast: "var(--duration-fast)",
  easeEmphasized: "var(--ease-emphasized)",
});

/**
 * Layering scale mirroring `LAYERING_TOKENS` in `@futrob/ui-tokens`.
 * Defined as compile-time constants so StyleX `zIndex` stays strictly numeric.
 */
export const z = stylex.defineConsts({
  sticky: 20,
  dropdown: 40,
  overlay: 60,
  dialog: 80,
  popover: 90,
  tooltip: 95,
  toast: 100,
});
