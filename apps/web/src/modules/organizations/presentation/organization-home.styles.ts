import * as stylex from "@stylexjs/stylex";

/** Shared geometry for organization home data layout and its loading skeleton. */
const mobile = "@container (max-width: 41rem)";
export const organizationHomeLayout = stylex.create({
  stack: {
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
    gap: "1rem",
  },
  tabs: {
    marginTop: "0.5rem",
    width: { default: "fit-content", "@container (max-width: 24rem)": "100%" },
  },
  panel: { paddingTop: 0, minWidth: 0 },
  empty: { paddingBlock: "1rem" },
  desktop: { display: { default: "block", [mobile]: "none" } },
  list: {
    display: { default: "none", [mobile]: "block" },
    margin: 0,
    padding: 0,
    listStyle: "none",
  },
  card: {
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
  },
  bodyCell: {
    height: "auto",
    paddingBlock: "0.625rem",
    paddingInline: "0.5rem",
  },
  alignCenter: {
    textAlign: "center",
    width: "3rem",
  },
  identity: {
    display: "flex",
    alignItems: "center",
    minWidth: 0,
    gap: "0.75rem",
  },
  cover: {
    display: "block",
    width: { default: "2.5rem", [mobile]: "2.125rem" },
    height: { default: "2.5rem", [mobile]: "2.125rem" },
    flexShrink: 0,
    objectFit: "contain",
  },
  copy: {
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
    gap: "0.125rem",
  },
});
