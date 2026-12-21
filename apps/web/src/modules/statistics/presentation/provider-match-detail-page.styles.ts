import * as stylex from "@stylexjs/stylex";
import { vis } from "@futrob/ui";

export const styles = stylex.create({
  main: {
    width: "100%",
    display: "flex",
    flexDirection: "column",
    containerType: "inline-size",
    gap: "0.875rem",
  },
  header: {
    display: "flex",
    flexDirection: "column",
    gap: "0.375rem",
  },
  scoreboard: {
    margin: 0,
    listStyle: "none",
    padding: 0,
  },
  skeletonBoard: {
    minHeight: { default: "8.5rem", "@container (min-width: 49rem)": "6rem" },
    width: "100%",
    borderRadius: "var(--corner-xl)",
  },
  tabs: { width: { default: "100%", "@container (min-width: 32rem)": "fit-content" } },
  tab: { paddingInline: { default: "0.25rem", "@container (min-width: 24rem)": "0.75rem" } },
  tabIcon: { display: { default: "none", "@container (min-width: 24rem)": "block" } },
  panel: { paddingTop: "0.375rem" },
  loading: {
    display: "flex",
    flexDirection: "column",
    gap: "1rem",
  },
  loadingSection: {
    display: "flex",
    flexDirection: "column",
    gap: "0.75rem",
  },
  skeletonTitle: {
    height: "2.5rem",
    width: "12rem",
    maxWidth: "100%",
  },
  skeletonBody: {
    height: { default: "8.5rem", "@container (min-width: 49rem)": "5.5rem" },
    width: "100%",
  },
  empty: {
    minHeight: 0,
  },
});

export const detailVis = {
  srOnly: vis.srOnly,
};
