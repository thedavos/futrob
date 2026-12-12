import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { Card, CardContent } from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";

export const homeStyles = stylex.create({
  fill: { flexGrow: 1, display: "flex", flexDirection: "column", justifyContent: "center" },
  panel: {
    minWidth: 0,
    overflow: "hidden",
    containerType: "inline-size",
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
  },
  panelContent: {
    flexGrow: 1,
    display: "flex",
    flexDirection: "column",
    paddingInline: { default: "1rem", "@container (min-width: 28rem)": "1.375rem" },
    paddingTop: "0.75rem",
    minWidth: 0,
  },
  panelBody: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    justifyContent: "center",
    minHeight: "10.75rem",
    paddingBlock: "1rem",
    gap: "0.75rem",
    minWidth: 0,
  },
  panelFooter: {
    display: "flex",
    alignItems: "center",
    gap: "0.75rem",
    flexWrap: "wrap",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: colors.border,
    minHeight: "5.5rem",
    paddingBlock: "0.875rem",
  },
  panelButton: {
    minHeight: "var(--control-height-touch)",
    width: { default: "100%", "@container (min-width: 28rem)": "auto" },
  },
  crestFallback: {
    backgroundColor: colors.muted,
    borderRadius: "var(--corner-full)",
    color: colors.foreground,
    fontWeight: 600,
  },
  content: { paddingTop: "1rem", paddingBottom: "1rem", paddingInline: "1rem" },
  inline: { display: "inline-flex", alignItems: "center", gap: "0.375rem" },
  sectionHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: "0.25rem",
    minHeight: "var(--control-height-touch)",
  },
  link: {
    display: "inline-flex",
    alignItems: "center",
    minHeight: "var(--control-height-touch)",
    gap: "0.25rem",
    textDecorationLine: "none",
    fontWeight: 600,
  },
  linkPanel: {
    borderRadius: "var(--corner-xl)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: { default: colors.border, ":hover": colors.mutedForeground },
    color: colors.foreground,
    backgroundColor: colors.surface,
    textDecorationLine: "none",
    minWidth: 0,
    outlineColor: { default: null, ":focus-visible": colors.primary },
    outlineOffset: 3,
  },
  row: {
    borderBottomWidth: { default: null, [media.lg]: 1 },
    borderBottomColor: colors.border,
    borderBottomStyle: { default: null, [media.lg]: "solid" },
    display: "flex",
    alignItems: "center",
    gap: "0.625rem",
    minHeight: "3rem",
    paddingBlock: "0.5rem",
    color: { default: colors.foreground, ":hover": colors.primary },
    textDecorationLine: "none",
    outlineColor: { default: null, ":focus-visible": colors.primary },
    outlineOffset: 2,
  },
  label: { flexGrow: 1, minWidth: 0, fontWeight: 600, overflowWrap: "anywhere" },
  icon: { color: colors.mutedForeground, flexShrink: 0 },
  meta: { textAlign: "end", minWidth: 0, overflowWrap: "anywhere" },
});

export function HomeCard({
  children,
  fill,
}: {
  readonly children: ReactNode;
  readonly fill?: boolean;
}) {
  return (
    <Card className={fill && homeStyles.fill}>
      <CardContent className={homeStyles.content}>{children}</CardContent>
    </Card>
  );
}
