import * as stylex from "@stylexjs/stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";

export const styles = stylex.create({
  form: {
    display: "flex",
    flexDirection: "column",
    gap: "1.25rem",
    minWidth: 0,
  },
  card: {
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
  },
  cardHeader: {
    paddingInline: "1.25rem",
    paddingTop: "1.25rem",
    paddingBottom: "0.75rem",
    gap: "0.25rem",
  },
  cardContent: {
    paddingInline: "1.25rem",
    paddingBottom: "1.25rem",
    display: "flex",
    flexDirection: "column",
    gap: "1.25rem",
    minWidth: 0,
  },
  suggestion: {
    justifySelf: "start",
  },
  slugPreview: {
    display: "flex",
    flexDirection: "column",
    gap: "0.25rem",
    paddingInline: "0.875rem",
    paddingBlock: "0.625rem",
    borderRadius: "var(--corner-lg)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.borderSubtle,
    backgroundColor: colors.background,
    minWidth: 0,
  },
  slugPreviewUrl: {
    fontFamily: "var(--font-mono)",
    fontSize: "var(--text-xs)",
    lineHeight: "var(--leading-normal)",
    color: colors.foreground,
    overflowWrap: "anywhere",
  },
  actions: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.75rem",
  },
  readOnlyLogo: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.625rem",
  },
});
