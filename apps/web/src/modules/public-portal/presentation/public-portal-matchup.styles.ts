import * as stylex from "@stylexjs/stylex";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";

const narrowMatch = "@container (max-width: 19.5rem)";
const wide = "@container (min-width: 48rem)";

export const matchupStyles = stylex.create({
  roundClocks: {
    columnGap: { default: space.s2, [narrowMatch]: space.s1 },
  },
  scheduledBadge: {
    paddingInline: { default: space.s2, [narrowMatch]: space.s1 },
  },
  scheduledIcon: {
    display: { default: "block", [narrowMatch]: "none" },
  },
  roundTime: {
    display: "flex",
    alignItems: "baseline",
    flexGrow: 1,
    flexBasis: "10.5rem",
    minWidth: 0,
    gap: space.s1,
  },
  roundTag: {
    flexShrink: 0,
    minWidth: "1.5rem",
    paddingBlock: "0.125rem",
    paddingInline: space.s1,
    borderRadius: "var(--corner-sm)",
    backgroundColor: colors.surfaceRaised,
    color: colors.foreground,
    fontWeight: "var(--font-weight-semibold)",
    fontVariantNumeric: "tabular-nums",
    textAlign: "center",
    textDecorationLine: "none",
  },
  agendaRow: {
    // Make room for a three-digit round and a 12-hour clock while keeping the score centered.
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [wide]: "minmax(11rem, 23%) minmax(0, 1fr) minmax(11rem, 23%)",
    },
  },
  // On narrow Agenda rows the viewer's date can use the space below the status.
  // Keep both hours aligned with the tournament clock, after the round tag.
  agendaMeta: {
    display: { default: "grid", [wide]: "contents" },
    gridTemplateColumns: "max-content minmax(min-content, 1fr) auto",
    rowGap: 0,
  },
  agendaRoundTime: {
    display: { default: "contents", [wide]: "flex" },
  },
  agendaClocks: {
    display: { default: "contents", [wide]: "grid" },
  },
  agendaClock: {
    gridColumn: { default: "2", [wide]: "1 / -1" },
    gridTemplateColumns: { default: "max-content minmax(0, 1fr)", [wide]: "subgrid" },
    columnGap: space.s2,
  },
  agendaViewerClock: {
    gridColumn: { default: "2 / -1", [wide]: "1 / -1" },
  },
});
