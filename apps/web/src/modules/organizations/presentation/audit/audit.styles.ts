import * as stylex from "@stylexjs/stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";

export const styles = stylex.create({
  body: {
    display: "grid",
    minWidth: 0,
    gap: "1rem",
  },
  selectContent: {
    maxHeight: "20rem",
    overflowY: "auto",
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
    width: "min(22rem, calc(100vw - 2rem))",
    display: "grid",
    gap: "0.75rem",
  },
  datePopover: {
    width: "min(20rem, calc(100vw - 2rem))",
    display: "grid",
    gap: "0.75rem",
  },
  presetRow: {
    display: "flex",
    flexWrap: "wrap",
    gap: "0.375rem",
  },
  dateFields: {
    display: "grid",
    gap: "0.75rem",
  },
  datePopoverActions: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.5rem",
  },
  desktopOnly: {
    display: {
      default: "none",
      [media.md]: "block",
    },
    minWidth: 0,
  },
  mobileOnly: {
    display: {
      default: "block",
      [media.md]: "none",
    },
    minWidth: 0,
  },
  table: {
    minWidth: "46rem",
  },
  dimmed: {
    opacity: 0.55,
    transitionProperty: "opacity",
    transitionDuration: "var(--duration-fast)",
  },
  clickableRow: {
    cursor: "pointer",
  },
  timeCell: {
    whiteSpace: "nowrap",
    color: colors.mutedForeground,
    fontVariantNumeric: "tabular-nums",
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
    width: "1.5rem",
    height: "1.5rem",
    fontSize: "0.6875rem",
  },
  actorName: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    maxWidth: "12rem",
  },
  /** Text links in the sheet reach the 44 px touch target on phones and on any touch screen. */
  sheetLink: {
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
  reasonCell: {
    display: "-webkit-box",
    WebkitLineClamp: 2,
    WebkitBoxOrient: "vertical",
    overflow: "hidden",
    maxWidth: "22rem",
    overflowWrap: "anywhere",
  },
  emptyDash: {
    color: colors.textTertiary,
  },
  detailActionCell: {
    width: "2.75rem",
    paddingInline: "0.25rem",
  },
  /* Mobile stacked editorial list (zero horizontal scroll at 360px) */
  mobileList: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "grid",
  },
  mobileItem: {
    display: "grid",
    gap: "0.5rem",
    paddingBlock: "0.875rem",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: "color-mix(in oklab, var(--border-subtle) 65%, transparent)",
    minWidth: 0,
  },
  mobileRowTop: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.5rem",
    flexWrap: "wrap",
  },
  mobileRowMeta: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.75rem",
    flexWrap: "wrap",
    minWidth: 0,
  },
  mobileReason: {
    color: colors.mutedForeground,
    overflowWrap: "anywhere",
  },
  mobileFooter: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.5rem",
  },
  /* Pagination */
  pagination: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.75rem",
    paddingTop: "0.25rem",
  },
  paginationActions: {
    display: "flex",
    gap: "0.5rem",
  },
  relativeTime: {
    borderRadius: "var(--corner-sm)",
    textDecorationLine: "underline",
    textDecorationStyle: "dotted",
    textDecorationColor: "color-mix(in oklab, currentColor 45%, transparent)",
    textUnderlineOffset: "0.2em",
    cursor: "default",
    outlineWidth: 0,
    outlineStyle: "none",
    boxShadow: {
      default: null,
      ":focus-visible": "0 0 0 2px color-mix(in oklab, var(--ring) 45%, transparent)",
    },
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
    outlineWidth: 0,
    outlineStyle: "none",
  },
  sheetHeaderMeta: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.5rem 0.75rem",
  },
  quickActions: {
    display: "flex",
    flexWrap: "wrap",
    gap: "0.5rem",
  },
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
  // The sheet is at most 28rem wide: the pager and «Abrir recurso» never share a row.
  sheetFooter: {
    flexDirection: { default: "column", [media.sm]: "column" },
    alignItems: "stretch",
    justifyContent: "flex-start",
  },
  sheetPager: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.5rem",
    minWidth: 0,
  },
  sheetPosition: {
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
    textAlign: "center",
  },
  sheetBodyStack: {
    display: "grid",
    gap: "1.25rem",
    minWidth: 0,
  },
  sheetSection: {
    display: "grid",
    gap: "0.5rem",
    minWidth: 0,
  },
  reasonBlock: {
    borderRadius: "var(--corner-lg)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: "0.75rem 0.875rem",
    overflowWrap: "anywhere",
  },
  actorDetailRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.75rem",
    flexWrap: "wrap",
  },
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
  /* Loading skeleton */
  skeletonTableFrame: {
    minWidth: 0,
  },
  skeletonDate: { width: "7rem", maxWidth: "100%", height: "0.875rem" },
  skeletonBadge: { width: "8.5rem", maxWidth: "100%", height: "1.5rem", borderRadius: "999px" },
  skeletonActor: { width: "7.5rem", maxWidth: "100%", height: "0.875rem" },
  skeletonObject: { width: "8.5rem", maxWidth: "100%", height: "0.875rem" },
  skeletonReason: { width: "12rem", maxWidth: "100%", height: "0.875rem" },
  skeletonPageButton: { width: "6rem", height: "var(--control-height-dense)" },
});
