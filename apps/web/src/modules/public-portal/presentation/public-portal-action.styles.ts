import * as stylex from "@stylexjs/stylex";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";

// A compact outline inside the full touch target for buttons and native disclosures.
export const portalAction = stylex.create({
  action: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    minHeight: "var(--control-height-touch)",
    paddingLeft: 0,
    paddingRight: 0,
    borderWidth: 0,
    backgroundColor: "transparent",
    borderRadius: "var(--corner-md)",
  },
  summary: {
    listStyle: "none",
    cursor: "pointer",
    "::-webkit-details-marker": { display: "none" },
  },
  label: {
    display: "inline-flex",
    alignItems: "center",
    whiteSpace: "nowrap",
    gap: space.s1,
    minHeight: "2.125rem",
    paddingInline: "0.625rem",
    borderRadius: "var(--corner-md)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.borderStrong,
    color: colors.foreground,
    backgroundColor: { default: colors.surface, ":hover": colors.muted },
    fontWeight: "var(--font-weight-semibold)",
  },
});
