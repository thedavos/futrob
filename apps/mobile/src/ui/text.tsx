import { forwardRef } from "react";
import { Platform, StyleSheet, Text as RNText, type TextProps as RNTextProps } from "react-native";
import { theme, type ThemeColorName } from "@/theme/theme";
import type { TypoRole } from "@futrob/ui-tokens";

// Native player layouts share the same Satoshi faces as the base token roles.
// Keep the leading explicit so a size change cannot inherit the tracking of a label.
const playerType = {
  tiny: { fontFamily: theme.fontFamily.medium, fontSize: 12, lineHeight: 17.4 },
  page: { ...theme.typo("heading"), fontSize: 24, lineHeight: 30, letterSpacing: -0.55 },
  strong: { fontFamily: theme.fontFamily.bold, fontSize: 15, lineHeight: 21 },
  description: { fontFamily: theme.fontFamily.regular, fontSize: 15, lineHeight: 22.5 },
  link: { fontFamily: theme.fontFamily.bold, fontSize: 14, lineHeight: 20 },
  fieldLabel: {
    fontFamily: theme.fontFamily.bold,
    fontSize: 13,
    lineHeight: 18,
    letterSpacing: 0.25,
  },
  small: { fontFamily: theme.fontFamily.medium, fontSize: 13, lineHeight: 18 },
  hint: { fontFamily: theme.fontFamily.regular, fontSize: 13, lineHeight: 18.5 },
  smallStrong: { fontFamily: theme.fontFamily.bold, fontSize: 13, lineHeight: 18 },
  heading: { ...theme.typo("heading"), letterSpacing: -0.45 },
  title: { ...theme.typo("title"), letterSpacing: -0.3, lineHeight: 23.4 },
  score: { ...theme.typo("score"), letterSpacing: -0.8, lineHeight: 33 },
};

function isPlayerRole(role: TypoRole | keyof typeof playerType): role is keyof typeof playerType {
  return Object.hasOwn(playerType, role);
}

export interface TextProps extends Omit<RNTextProps, "role"> {
  /** Typography role from the design system (default: body). */
  role?: TypoRole | keyof typeof playerType;
  /** Keep digit widths stable in counts, dates and scores. */
  tabular?: boolean;
  /** Semantic color token name (default: foreground). */
  color?: ThemeColorName;
}

export const Text = forwardRef<RNText, TextProps>(function Text(
  { role = "body", color = "foreground", tabular, style, ...props },
  ref,
) {
  const typography = isPlayerRole(role) ? playerType[role] : theme.typo(role);
  const ink = theme.colors[color];
  // Core Text renders the static Satoshi faces lighter. Keep a sharp one-pixel
  // stroke on display type and preserve the smaller labels’ advance widths.
  const size = StyleSheet.flatten(style)?.fontSize ?? typography.fontSize ?? 0;
  const display = size >= 18;
  const treatment =
    Platform.OS === "ios"
      ? {
          textShadowColor: ink,
          textShadowOffset: {
            width: display ? StyleSheet.hairlineWidth : 0,
            height: display ? StyleSheet.hairlineWidth : 0,
          },
          textShadowRadius: display ? 0 : 0.35,
        }
      : undefined;
  return (
    <RNText
      ref={ref}
      style={[
        typography,
        { color: ink },
        treatment,
        Platform.OS === "ios" && role === "score" && { top: size >= 30 ? 2 : size >= 24 ? 1 : 0 },
        Platform.OS === "ios" && role === "description" && { top: -1 },
        tabular && { fontVariant: ["tabular-nums"] },
        style,
      ]}
      {...props}
    />
  );
});

// On iOS the SVG renderer lightens Satoshi. Scale the outline in viewBox
// units so the same lettering is used in charts and exported cards.
export function svgTextStyle(face: "bold" | "medium" | "display", fontSize: number, fill: string) {
  const type = { fontFamily: theme.fontFamily[face === "display" ? "bold" : face], fontSize, fill };
  if (Platform.OS !== "ios") return type;
  return {
    ...type,
    stroke: fill,
    strokeWidth: fontSize * { display: 0.072, bold: 0.06, medium: 0.042 }[face],
    strokeLinejoin: "round" as const,
  };
}
