import * as stylex from "@stylexjs/stylex";

export const styles = stylex.create({
  teamPage: { width: "100%", minWidth: 0, containerType: "inline-size" },
  dot: {
    width: "0.375rem",
    height: "0.375rem",
    borderRadius: "50%",
    backgroundColor: "currentColor",
  },
  rosterActions: {
    display: "grid",
    gap: "0.5rem",
    width: { default: "auto", "@container (max-width: 28rem)": "100%" },
    gridTemplateColumns: {
      default: "auto auto",
      "@container (max-width: 28rem)": "repeat(auto-fit,minmax(min(100%,8.125rem),1fr))",
    },
  },
  content: {
    marginTop: "1rem",
    display: "grid",
    minWidth: 0,
    gap: "1rem",
    gridTemplateColumns: "minmax(0,1fr)",
  },
  errorBlock: {
    display: "grid",
    justifyItems: "start",
    gap: "0.75rem",
  },
  loading: {
    display: "grid",
    gap: "1rem",
  },
  skeletonCover: {
    height: { default: "15rem", "@container (max-width: 38rem)": "17.5rem" },
    borderRadius: "var(--corner-xl)",
  },
  skeletonStats: {
    height: "7rem",
  },
  skeletonTable: {
    height: "16rem",
  },
});
