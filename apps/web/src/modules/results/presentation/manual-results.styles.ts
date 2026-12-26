import * as stylex from "@stylexjs/stylex";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";

export const styles = stylex.create({
  form: { display: "flex", flexDirection: "column", gap: space.s5, minWidth: 0 },
  fieldset: {
    borderWidth: 0,
    margin: 0,
    padding: 0,
    minWidth: 0,
    display: "flex",
    flexDirection: "column",
    gap: space.s3,
  },
  legend: { display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: space.s2 },
  scores: {
    display: "grid",
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    alignItems: "end",
    gap: space.s3,
  },
  players: { display: "flex", flexDirection: "column", gap: space.s2, paddingTop: space.s2 },
  player: {
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
    borderTopWidth: { default: 1, ":first-child": 0 },
    borderTopStyle: "solid",
    borderTopColor: colors.border,
    paddingBottom: space.s2,
    minWidth: 0,
  },
  stats: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(6rem, 1fr))",
    alignItems: "end",
    gap: space.s2,
  },
  all: { alignSelf: "flex-start" },
  submit: { alignSelf: "flex-start" },
  detail: { display: "flex", flexDirection: "column", gap: space.s1, minWidth: 0 },
  lines: {
    display: "flex",
    flexDirection: "column",
    gap: "0.125rem",
    margin: 0,
    padding: 0,
    listStyle: "none",
    overflowWrap: "anywhere",
  },
  operator: { display: "flex", flexDirection: "column", gap: space.s3, paddingTop: space.s3 },
});
