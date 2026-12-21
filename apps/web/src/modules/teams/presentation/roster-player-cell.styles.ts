import * as stylex from "@stylexjs/stylex";

import { colors } from "@futrob/ui/styles/tokens.stylex";
export const styles = stylex.create({
  player: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: { default: "0.5rem", "@container (max-width: 22rem)": "0.375rem" },
  },
  avatar: {
    width: { default: "1.75rem", "@container (max-width: 22rem)": "1.5rem" },
    height: { default: "1.75rem", "@container (max-width: 22rem)": "1.5rem" },
    fontSize: "var(--typo-caption-size)",
    flexShrink: 0,
  },
  responsiveAvatar: { display: { default: null, "@container (max-width: 18rem)": "none" } },
  copy: { minWidth: 0, display: "flex", flexDirection: "column", gap: "0.125rem" },
  nameRow: { minWidth: 0, display: "flex", alignItems: "baseline", gap: "0.25rem" },
  multiline: { display: "block" },
  wrapName: { whiteSpace: "normal", overflowWrap: "anywhere" },
  highlight: { color: colors.primary },
  highlightAvatar: { color: colors.primary, backgroundColor: colors.accent },
  label: { fontSize: "var(--typo-caption-size)", whiteSpace: "nowrap", flexShrink: 0 },
  playerName: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontWeight: 600,
  },
});
