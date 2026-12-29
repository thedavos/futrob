import {
  GEOMETRY_TOKENS,
  LIGHT_THEME,
  MOTION_TOKENS,
  TYPOGRAPHY_TOKENS,
  themeToHexColors,
  type TokenValue,
  type TypoRole,
} from "@futrob/ui-tokens";
import type { TextStyle } from "react-native";

/**
 * Mobile theme built from `@futrob/ui-tokens`.
 * Unit mapping: 1rem = 16dp (density-independent pixels on Android,
 * points on iOS). Colors resolve OKLCH → sRGB hex at module load.
 */

const REM = 16;

function lengthToDp(value: string): number {
  const trimmed = value.trim();
  if (trimmed === "0") return 0;
  if (trimmed.endsWith("rem")) {
    return Number.parseFloat(trimmed) * REM;
  }
  if (trimmed.endsWith("px")) {
    return Number.parseFloat(trimmed);
  }
  throw new Error(`Unsupported length unit in token value: ${value}`);
}

function rawValue(token: TokenValue): string {
  if (token.kind !== "raw") {
    throw new Error(`Expected a raw token, received ${token.kind}`);
  }
  return token.value;
}

function typographyValue(token: TokenValue): string {
  if (token.kind === "raw") return token.value;
  if (token.kind === "oklch") throw new Error("Typography token cannot be a color");
  const referenced = Object.entries(TYPOGRAPHY_TOKENS).find(([name]) => name === token.name)?.[1];
  if (!referenced) throw new Error(`Missing typography token ${token.name}`);
  return typographyValue(referenced);
}

export const themeColors = themeToHexColors(LIGHT_THEME);

export type ThemeColorName = keyof typeof themeColors;

const FONT_FAMILY = {
  regular: "Satoshi-Regular",
  medium: "Satoshi-Medium",
  // Fontshare distributes Satoshi static faces for 400, 500 and 700 (no static 600).
  // Mapping semibold to Satoshi-Bold keeps active tabs, titles and scores distinct from medium.
  semibold: "Satoshi-Bold",
  bold: "Satoshi-Bold",
} as const;

type FontKey = keyof typeof FONT_FAMILY;

/** Maps a `typo-<role>-weight` token (`ref("font-weight-bold")`) to a font key. */
function fontKeyForWeight(token: TokenValue): FontKey {
  switch (typographyValue(token)) {
    case "500":
      return "medium";
    case "600":
      return "semibold";
    case "700":
      return "bold";
    default:
      return "regular";
  }
}

const ROLE_CACHE = new Map<TypoRole, TextStyle>();

export function typoStyle(role: TypoRole): TextStyle {
  const cached = ROLE_CACHE.get(role);
  if (cached) {
    return cached;
  }

  const size = lengthToDp(typographyValue(TYPOGRAPHY_TOKENS[`typo-${role}-size`]));
  const fontKey = fontKeyForWeight(TYPOGRAPHY_TOKENS[`typo-${role}-weight`]);
  const leading = Number.parseFloat(typographyValue(TYPOGRAPHY_TOKENS[`typo-${role}-leading`]));
  const trackingEm = Number.parseFloat(typographyValue(TYPOGRAPHY_TOKENS[`typo-${role}-tracking`]));

  const style: TextStyle = {
    fontSize: size,
    // Each Satoshi face is loaded as its own family, so the family alone picks the weight.
    // A `fontWeight` on top makes Android look for a bold variant of that family, which
    // does not exist, and fall back to the system font.
    fontFamily: FONT_FAMILY[fontKey],
    lineHeight: Math.round(size * leading),
    letterSpacing: trackingEm === 0 ? undefined : Math.round(trackingEm * size * 100) / 100,
    fontVariant: role === "score" ? ["tabular-nums"] : undefined,
  };

  ROLE_CACHE.set(role, style);
  return style;
}

export interface FutrobTheme {
  readonly colors: typeof themeColors;
  readonly navigationDurationMs: number;
  readonly spacing: {
    0: number;
    1: number;
    2: number;
    3: number;
    4: number;
    5: number;
    6: number;
    8: number;
    10: number;
    12: number;
    16: number;
    20: number;
  };
  readonly corner: {
    xs: number;
    sm: number;
    md: number;
    lg: number;
    xl: number;
    "2xl": number;
    "3xl": number;
    full: number;
  };
  /** Universal control height: 44dp (tokens.css --control-height). */
  readonly controlHeight: number;
  readonly textSizes: {
    xs: number;
    sm: number;
    base: number;
    lg: number;
    xl: number;
  };
  readonly fontFamily: typeof FONT_FAMILY;
  readonly typo: typeof typoStyle;
}

export const theme: FutrobTheme = {
  colors: themeColors,
  navigationDurationMs: Number.parseFloat(rawValue(MOTION_TOKENS["duration-normal"])),

  spacing: {
    0: lengthToDp(rawValue(GEOMETRY_TOKENS["space-0"])),
    1: lengthToDp(rawValue(GEOMETRY_TOKENS["space-1"])),
    2: lengthToDp(rawValue(GEOMETRY_TOKENS["space-2"])),
    3: lengthToDp(rawValue(GEOMETRY_TOKENS["space-3"])),
    4: lengthToDp(rawValue(GEOMETRY_TOKENS["space-4"])),
    5: lengthToDp(rawValue(GEOMETRY_TOKENS["space-5"])),
    6: lengthToDp(rawValue(GEOMETRY_TOKENS["space-6"])),
    8: lengthToDp(rawValue(GEOMETRY_TOKENS["space-8"])),
    10: lengthToDp(rawValue(GEOMETRY_TOKENS["space-10"])),
    12: lengthToDp(rawValue(GEOMETRY_TOKENS["space-12"])),
    16: lengthToDp(rawValue(GEOMETRY_TOKENS["space-16"])),
    20: lengthToDp(rawValue(GEOMETRY_TOKENS["space-20"])),
  },

  corner: {
    xs: lengthToDp(rawValue(GEOMETRY_TOKENS["corner-xs"])),
    sm: lengthToDp(rawValue(GEOMETRY_TOKENS["corner-sm"])),
    md: lengthToDp(rawValue(GEOMETRY_TOKENS["corner-md"])),
    lg: lengthToDp(rawValue(GEOMETRY_TOKENS["corner-lg"])),
    xl: lengthToDp(rawValue(GEOMETRY_TOKENS["corner-xl"])),
    "2xl": lengthToDp(rawValue(GEOMETRY_TOKENS["corner-2xl"])),
    "3xl": lengthToDp(rawValue(GEOMETRY_TOKENS["corner-3xl"])),
    full: lengthToDp(rawValue(GEOMETRY_TOKENS["corner-full"])),
  },

  controlHeight: lengthToDp(rawValue(GEOMETRY_TOKENS["control-height"])),

  textSizes: {
    xs: lengthToDp(rawValue(TYPOGRAPHY_TOKENS["text-xs"])),
    sm: lengthToDp(rawValue(TYPOGRAPHY_TOKENS["text-sm"])),
    base: lengthToDp(rawValue(TYPOGRAPHY_TOKENS["text-base"])),
    lg: lengthToDp(rawValue(TYPOGRAPHY_TOKENS["text-lg"])),
    xl: lengthToDp(rawValue(TYPOGRAPHY_TOKENS["text-xl"])),
  },

  fontFamily: FONT_FAMILY,
  typo: typoStyle,
};
