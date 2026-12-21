import * as stylex from "@stylexjs/stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";

export const styles = stylex.create({
  root: {
    display: "grid",
    width: "100%",
    gap: "1.5rem",
  },
  search: {
    display: "grid",
    gap: "0.75rem",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [media.sm]: "minmax(0, 1fr) auto",
    },
    alignItems: {
      default: null,
      [media.sm]: "end",
    },
  },
  fieldGap: {
    gap: "0.75rem",
  },
  actions: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    width: {
      default: "100%",
      [media.sm]: null,
    },
  },
  platformTrigger: {
    width: {
      default: "var(--control-height)",
      [media.maxSm]: "var(--control-height-touch)",
    },
    height: {
      default: "var(--control-height)",
      [media.maxSm]: "var(--control-height-touch)",
    },
    flexShrink: 0,
    cursor: "pointer",
    justifyContent: "center",
    gap: 0,
    borderColor: colors.borderStrong,
    padding: 0,
  },
  logo: {
    width: "1rem",
    height: "1rem",
  },
  platformMenu: {
    minWidth: "13rem",
  },
  platformOption: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.5rem",
  },
  searchButton: {
    minWidth: 0,
    flexGrow: {
      default: 1,
      [media.sm]: 0,
    },
    flexShrink: {
      default: 1,
      [media.sm]: 0,
    },
    flexBasis: {
      default: "0%",
      [media.sm]: "auto",
    },
  },
  dialogRoot: { gap: 0, gridTemplateColumns: "minmax(0, 1fr)" },
  errorGap: { marginBlockStart: "0.75rem" },
  dialogSearch: {
    display: "grid",
    gridTemplateColumns: { default: "minmax(0, 1fr)", [media.md]: "minmax(0, 1fr) auto" },
    alignItems: "center",
    gap: { default: "0.5rem", [media.md]: 0 },
    backgroundColor: { default: null, [media.md]: colors.background },
    borderRadius: "var(--corner-lg)",
    borderWidth: { default: 0, [media.md]: 1 },
    borderStyle: "solid",
    borderColor: { default: colors.input, ":focus-within": colors.ring },
    padding: { default: 0, [media.md]: "0.25rem" },
  },
  query: { position: "relative", display: "flex", alignItems: "center", minWidth: 0 },
  dialogInput: {
    paddingInlineStart: "2.25rem",
    paddingInlineEnd: "2.75rem",
    backgroundColor: colors.background,
    borderWidth: { default: 1, [media.md]: 0 },
    boxShadow: { default: null, [media.md]: { default: null, ":focus-visible": "none" } },
  },
  glass: {
    position: "absolute",
    insetInlineStart: "0.65rem",
    pointerEvents: "none",
    color: colors.mutedForeground,
  },
  clear: { position: "absolute", insetInlineEnd: 0, color: colors.mutedForeground },
  dialogActions: { width: "100%", minWidth: 0 },
  dialogPlatform: {
    flex: 1,
    minWidth: 0,
    fontSize: "var(--text-sm)",
    backgroundColor: colors.background,
    borderWidth: { default: 1, [media.md]: 0 },
    borderRadius: { default: "var(--corner-lg)", [media.md]: 0 },
    borderInlineStartWidth: 1,
    paddingInline: { default: "0.625rem", [media.md]: "0.75rem" },
    height: { default: "var(--control-height-touch)", [media.md]: "var(--control-height-dense)" },
    whiteSpace: "nowrap",
  },
  dialogSubmit: { flexShrink: 0 },
  dialogStatus: {
    minHeight: 0,
    overflowWrap: "anywhere",
    paddingBlockStart: { default: "1rem", ":empty": 0 },
    paddingBlockEnd: { default: "0.5rem", ":empty": 0 },
  },
  status: {
    minHeight: "1.25rem",
    color: colors.mutedForeground,
  },
});
