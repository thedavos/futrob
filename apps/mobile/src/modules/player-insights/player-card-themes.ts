import type { ThemeColorName } from "@/theme/theme";

export const PLAYER_CARD_THEME_IDS = ["graphite", "lime", "olive"] as const;
export type PlayerCardThemeId = (typeof PLAYER_CARD_THEME_IDS)[number];

interface PlayerCardTheme {
  readonly background: ThemeColorName;
  readonly text: ThemeColorName;
  readonly secondaryText: ThemeColorName;
  readonly accent: ThemeColorName;
  readonly track: ThemeColorName;
}

/** Every preset pairs existing semantic tokens, so contrast matches the rest of the app. */
export const PLAYER_CARD_THEMES = {
  graphite: {
    background: "sidebar",
    text: "foreground",
    secondaryText: "muted-foreground",
    accent: "primary",
    track: "border",
  },
  lime: {
    background: "primary",
    text: "primary-foreground",
    secondaryText: "primary-foreground",
    accent: "primary-foreground",
    track: "primary-hover",
  },
  olive: {
    background: "accent",
    text: "foreground",
    secondaryText: "muted-foreground",
    accent: "primary",
    track: "border",
  },
} satisfies Record<PlayerCardThemeId, PlayerCardTheme>;
