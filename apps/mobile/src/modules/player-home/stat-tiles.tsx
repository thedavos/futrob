import { periodAverage } from "@/modules/player-space/profile-metrics";
import { View } from "react-native";
import type { PlayerGameProfileDto } from "@futrob/api-contracts";
import type { MobileLanguage } from "@/modules/identity/mobile-copy";
import { theme } from "@/theme/theme";
import { Icon, Text } from "@/ui";
import type { playerHomeCopy } from "./player-home-copy";
type Copy = ReturnType<typeof playerHomeCopy>;
export function StatTiles({
  profile,
  copy,
  language,
}: {
  profile: PlayerGameProfileDto;
  copy: Copy;
  language: MobileLanguage;
}) {
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
  const { summary } = profile;
  const rating = periodAverage(summary, "rating");
  const stats = [
    [copy.matches, number.format(summary.matchesPlayed), "matches"],
    [copy.wins, number.format(summary.wins), "competitions"],
    [copy.rating, rating === null ? "—" : number.format(rating), "star"],
    [language === "es" ? "Goles" : "Goals", number.format(summary.totals.goals), "target"],
  ] as const;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] }}>
      {stats.map(([label, value, icon]) => (
        <View
          key={label}
          accessible
          accessibilityLabel={`${label}: ${value}`}
          style={{
            backgroundColor: theme.colors.surface,
            borderWidth: 1,
            borderColor: theme.colors.border,
            borderRadius: theme.corner.lg,
            paddingHorizontal: 14,
            paddingVertical: 10,
            overflow: "hidden",
            flexGrow: 1,
            flexBasis: "46%",
            gap: 0,
          }}
        >
          {[65, 35].map((size, i) => (
            <View
              key={size}
              pointerEvents="none"
              style={{
                position: "absolute",
                width: size,
                height: size,
                right: i ? 2 : -15,
                bottom: i ? -9 : -20,
                transform: [{ rotate: "-32deg" }],
                borderWidth: 1,
                borderColor: theme.colors.border,
              }}
            />
          ))}
          <Text role="tiny" color="muted-foreground">
            {icon === "star" ? (language === "es" ? "Rating medio" : "Average rating") : label}
          </Text>
          <View
            style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
          >
            <Text role="score">{value}</Text>
            <View style={{ backgroundColor: theme.colors.accent, borderRadius: 8, padding: 5 }}>
              <Icon name={icon} color="primary" size={18} />
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}
