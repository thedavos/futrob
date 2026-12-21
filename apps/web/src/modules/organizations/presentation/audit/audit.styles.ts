import * as stylex from "@stylexjs/stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";

export const styles = stylex.create({
  body: {
    display: "grid",
    minWidth: 0,
    gap: "1rem",
  },
  organizationField: {
    minWidth: 0,
    flexBasis: { default: "100%", "@container (min-width: 40rem)": "0%" },
    flexGrow: { default: 1, ":first-child": 1.28 },
    maxWidth: { default: "100%", "@container (min-width: 40rem)": "16rem" },
  },
  dateTrigger: {
    width: {
      default: "100%",
      [media.sm]: "auto",
    },
    justifyContent: {
      default: "space-between",
      [media.sm]: "center",
    },
  },
  dateTriggerActive: {
    width: {
      default: "100%",
      [media.sm]: "auto",
    },
    justifyContent: {
      default: "space-between",
      [media.sm]: "center",
    },
    borderColor: colors.primary,
    backgroundColor: "color-mix(in oklab, var(--primary) 8%, transparent)",
    color: colors.foreground,
  },
  advancedPopover: {
    display: "grid",
    gap: "0.75rem",
  },
  dimmed: {
    opacity: 0.55,
    transitionProperty: "opacity",
    transitionDuration: "var(--duration-fast)",
  },
  badgeIcon: {
    width: "0.875rem",
    height: "0.875rem",
    flexShrink: 0,
  },
  actorCell: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.5rem",
    minWidth: 0,
  },
  avatar: {
    width: "2rem",
    height: "2rem",
    fontSize: "0.6875rem",
  },
  sheetLink: {
    overflowWrap: "anywhere",
    display: "inline-flex",
    alignItems: "center",
    minHeight: {
      default: null,
      [media.maxSm]: "var(--control-height-touch)",
      "@media (any-pointer: coarse)": "var(--control-height-touch)",
    },
    minWidth: 0,
  },
  objectCell: {
    flexWrap: "wrap",
    display: "inline-flex",
    alignItems: "center",
    gap: "0.375rem",
    minWidth: 0,
  },
  objectIcon: {
    width: "0.9375rem",
    height: "0.9375rem",
    color: colors.mutedForeground,
    flexShrink: 0,
  },
  advancedTrigger: {
    width: { default: "100%", [media.sm]: "auto" },
    justifyContent: { default: "space-between", [media.sm]: "center" },
  },
  advancedTriggerActive: {
    width: { default: "100%", [media.sm]: "auto" },
    justifyContent: { default: "space-between", [media.sm]: "center" },
    borderColor: colors.primary,
    backgroundColor: "color-mix(in oklab, var(--primary) 8%, transparent)",
    color: colors.foreground,
  },
  advancedForm: {
    display: "flex",
    alignItems: "flex-start",
    gap: "0.5rem",
  },
  advancedField: {
    flexGrow: 1,
    minWidth: 0,
  },
  /* Detail Sheet */
  // The title takes the sheet's initial focus programmatically; it is not a control.
  sheetTitle: {
    overflowWrap: "anywhere",
    outlineWidth: 0,
    outlineStyle: "none",
  },
  sheetHeaderMeta: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.5rem 0.75rem",
  },
  sheetLabel: {
    fontSize: "var(--text-xs)",
    fontWeight: 500,
    margin: 0,
    color: colors.mutedForeground,
  },
  filterRow: { gridTemplateColumns: "minmax(0,1fr) auto", alignItems: "center" },
  rowLabel: { display: "grid", minWidth: 0, gap: "0.25rem", overflowWrap: "anywhere" },
  inlineFilter: {
    fontSize: "var(--text-xs)",
    paddingInline: "0.5rem",
    color: colors.mutedForeground,
  },
  eventList: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: "0.25rem" },
  eventJump: {
    width: "100%",
    whiteSpace: "normal",
    textAlign: "left",
    justifyContent: "flex-start",
    paddingBlock: "0.5rem",
    backgroundColor: { default: null, ":is([aria-current=true])": colors.muted },
  },
  eventDot: {
    width: "0.5rem",
    height: "0.5rem",
    borderRadius: "var(--corner-full)",
    backgroundColor: colors.mutedForeground,
    flexShrink: 0,
  },
  currentDot: { backgroundColor: colors.primary },
  technicalTrigger: {
    fontWeight: 500,
  },
  technicalCaret: {
    width: "1rem",
    height: "1rem",
    flexShrink: 0,
    color: colors.mutedForeground,
    transitionProperty: "rotate",
    transitionDuration: "var(--duration-normal)",
    rotate: {
      default: "0deg",
      ":is([data-panel-open] *)": "180deg",
    },
  },
  technicalPanel: {
    display: "grid",
    gap: "0.75rem",
    paddingTop: "0.75rem",
    minWidth: 0,
  },
  referenceRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.5rem",
    paddingTop: "0.75rem",
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: colors.border,
  },
  sheetFooter: { paddingInline: { default: "0.625rem", [media.md]: "1rem" } },
  pagerAction: {
    paddingInline: { default: 0, [media.md]: "0.375rem" },
    gap: "0.25rem",
    color: { default: null, ":last-child": colors.primary },
  },
  sheetPager: {
    width: "100%",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.5rem",
    minWidth: 0,
  },
  sheetPosition: {
    fontVariantNumeric: "tabular-nums",
    textAlign: "center",
  },
  sheetBodyStack: {
    display: "grid",
    gridTemplateColumns: "minmax(0,1fr)",
    minWidth: 0,
    gap: "0.5rem",
  },
  sheetSection: {
    display: "grid",
    minWidth: 0,
    gap: "0.375rem",
    overflowWrap: "anywhere",
    alignItems: "center",
    paddingBlock: "0.375rem 0.75rem",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
  },
  reasonBlock: { whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
  copyValueRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.5rem",
    minWidth: 0,
  },
  monoValue: {
    fontFamily: "var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)",
    fontSize: "0.75rem",
    lineHeight: "1.125rem",
    color: colors.foreground,
    overflowWrap: "anywhere",
    minWidth: 0,
  },
});
