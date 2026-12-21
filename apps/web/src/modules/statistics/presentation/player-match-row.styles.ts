import * as stylex from "@stylexjs/stylex";
import { typography } from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";
export const styles = stylex.create({
  item: {
    position: "relative",
  },
  card: {
    containerType: "inline-size",
    position: "relative",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    borderRadius: "var(--corner-xl)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  body: {
    position: "relative",
    display: "grid",
    gridTemplateColumns: "minmax(0,1fr) auto",
    alignItems: "center",
    paddingInline: { default: "0.875rem", "@container (min-width: 36rem)": "1.25rem" },
    paddingTop: "0.75rem",
    paddingBottom: "1.125rem",
    gap: "0.75rem",
    backgroundColor: "color-mix(in oklab, var(--surface) 32%, transparent)",
  },
  header: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "0.5rem",
    minWidth: 0,
  },
  badges: { display: "flex", alignItems: "center", gap: "0.375rem", flexWrap: "wrap" },
  onPitchSurface: {
    backgroundColor: colors.surface,
  },
  outcome: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.25rem",
    fontWeight: 600,
    color: colors.foreground,
  },
  outcomeIcon: {
    width: "0.875rem",
    height: "0.875rem",
    flexShrink: 0,
  },
  muted: {
    color: colors.mutedForeground,
  },
  medium: {
    fontWeight: 500,
  },
  dnf: {
    display: "inline-flex",
    color: colors.mutedForeground,
  },
  dnfIcon: {
    width: "0.875rem",
    height: "0.875rem",
  },
  status: {
    gridRowStart: 1,
    gridColumnStart: -2,
    justifySelf: "end",
    fontWeight: 600,
    color: colors.foreground,
    backgroundColor: colors.muted,
    borderRadius: "var(--corner-full)",
    paddingInline: "0.5rem",
    paddingBlock: "0.125rem",
  },
  when: {
    fontVariantNumeric: "tabular-nums",
    color: colors.mutedForeground,
  },
  alignScore: { alignItems: "center" },
  scoreRow: {
    display: "grid",
    gridTemplateColumns: "minmax(0,1fr) auto minmax(0,1fr)",
    gridColumn: "1 / -1",
    justifySelf: "center",
    width: "100%",
    maxWidth: "42rem",
    gap: { default: "0.5rem", "@container (min-width: 36rem)": "1.25rem" },
  },
  meta: { minWidth: 0, textWrap: "pretty", color: colors.mutedForeground, order: -1 },
  club: { display: "flex", minWidth: 0, alignItems: "center" },
  detailClub: {
    flexDirection: "column",
    gap: "0.375rem",
  },
  crest: { flexShrink: 0 },
  detailCrest: {
    width: { default: "2.75rem", "@container (min-width: 49rem)": "3.5rem" },
    height: { default: "2.75rem", "@container (min-width: 49rem)": "3.5rem" },
  },
  detailName: {
    fontSize: {
      default: "var(--text-sm)",
      "@container (max-width: 19rem)": "var(--text-xs)",
      "@container (min-width: 60rem)": "var(--text-base)",
    },
  },
  clubMeta: {
    maxWidth: "100%",
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
    alignItems: "center",
    gap: "0.125rem",
    textAlign: "center",
  },
  clubName: {
    minWidth: 0,
    width: "100%",
    maxWidth: "100%",
    overflow: "hidden",
    fontWeight: 600,
    whiteSpace: "normal",
    overflowWrap: "anywhere",
    textWrap: "pretty",
    textAlign: "center",
    color: colors.foreground,
  },
  red: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.125rem",
    fontVariantNumeric: "tabular-nums",
    color: colors.danger,
  },
  redIcon: {
    width: "0.75rem",
    height: "0.75rem",
    transform: "rotate(84deg)",
    color: colors.danger,
  },
  featTrigger: {
    cursor: "help",
    alignItems: "center",
    minHeight: {
      default: "var(--control-height-dense)",
      [media.denseTouch]: "var(--control-height-touch)",
    },
    borderRadius: "var(--corner-md)",
    display: "inline-flex",
    maxWidth: "100%",
  },
});

export const rowTypography = {
  caption: typography.caption,
  subtitle: typography.subtitle,
};
