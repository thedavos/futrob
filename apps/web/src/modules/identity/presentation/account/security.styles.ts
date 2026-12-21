import * as stylex from "@stylexjs/stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";

const narrow = "@container (max-width: 26rem)";
export const styles = stylex.create({
  choices: { marginTop: "0.75rem", marginBottom: { default: "1.25rem", [narrow]: "1rem" } },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: { default: "0.875rem", [narrow]: "0.625rem" },
    minWidth: 0,
  },
  heading: {
    flexDirection: { default: "row", [narrow]: "column" },
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: "0.375rem",
    flexWrap: "wrap",
  },
  title: { fontSize: "0.9375rem", fontWeight: 600, letterSpacing: "normal" },
  email: { overflowWrap: "anywhere" },
  fields: {
    display: "grid",
    gridTemplateColumns: { default: "repeat(2,minmax(0,1fr))", [narrow]: "minmax(0,1fr)" },
    gap: { default: "0.875rem", [narrow]: "0.625rem" },
  },
  full: { gridColumn: "1/-1" },
  field: { gap: "0.375rem", minWidth: 0 },
  label: { letterSpacing: "normal", fontSize: "0.8125rem" },
  input: { minHeight: "var(--control-height-touch)", backgroundColor: colors.surface },
  toggle: {
    color: colors.mutedForeground,
    minWidth: "var(--control-height-touch)",
    minHeight: "var(--control-height-touch)",
  },
  requirements: { display: "flex", gap: "0.375rem", columnGap: "1rem", flexWrap: "wrap" },
  line: { display: "flex", alignItems: "flex-start", gap: "0.375rem" },
  icon: { flexShrink: 0, marginTop: "0.0625rem" },
  met: { color: colors.approved },
  invalid: { color: colors.danger },
  submit: {
    alignSelf: { default: "flex-end", [narrow]: "stretch" },
    minHeight: "var(--control-height-touch)",
  },
  success: {
    display: "flex",
    alignItems: "center",
    gap: "0.625rem",
    backgroundColor: colors.approvedSubtle,
    color: colors.approvedSubtleForeground,
    padding: "0.75rem",
    borderRadius: "var(--corner-lg)",
    overflowWrap: "anywhere",
  },
  message: { flexGrow: 1, minWidth: 0 },
});
