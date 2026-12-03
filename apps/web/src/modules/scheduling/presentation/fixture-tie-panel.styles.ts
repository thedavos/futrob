import * as stylex from "@stylexjs/stylex";
import { colors, corner, space } from "@futrob/ui/styles/tokens.stylex";

export const styles = stylex.create({
  panel: {
    display: "flex",
    flexDirection: "column",
    gap: space.s3,
    padding: space.s4,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    borderInlineStartWidth: 3,
    borderInlineStartColor: colors.warning,
    borderRadius: corner.lg,
    backgroundColor: colors.card,
    minWidth: 0,
  },
  header: {
    display: "flex",
    flexDirection: "column",
    gap: space.s1,
  },
  list: {
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
    margin: 0,
    padding: 0,
    listStyle: "none",
  },
  item: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    rowGap: space.s2,
    columnGap: space.s3,
    paddingTop: space.s2,
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: colors.borderSubtle,
    minWidth: 0,
  },
  itemText: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    minWidth: 0,
  },
  icon: {
    flexShrink: 0,
    color: colors.warning,
  },
  dialogFields: {
    display: "flex",
    flexDirection: "column",
    gap: space.s4,
    marginTop: space.s4,
  },
  footer: {
    flexWrap: "wrap",
  },
});
