import * as stylex from "@stylexjs/stylex";

export const styles = stylex.create({
  main: {
    width: "100%",
    maxWidth: "62rem",
    containerType: "inline-size",
    minWidth: 0,
  },
  titleRow: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: "0.5rem",
  },
  body: {
    marginTop: "1.125rem",
    gridTemplateColumns: "minmax(0,1fr)",
    display: "grid",
    gap: "1rem",
  },
});
