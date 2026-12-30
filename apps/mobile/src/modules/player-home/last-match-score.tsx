import { theme } from "@/theme/theme";
import { View } from "react-native";
import { useRouter } from "expo-router";
import type { PlayerRecentProviderMatchDto } from "@futrob/api-contracts";
import { ClubMark, MatchScore, Scene, MvpBadge } from "@/ui/player-art";
import { Text, Button } from "@/ui";
import { AppearanceStats } from "./appearance-stats";
import { matchRoute } from "@/modules/player-space/match-route";
import { formatMatchDate } from "./player-home-copy";
import type { SlotProps } from "./player-home-sections";
export function LastMatchScore({
  last,
  copy,
  language,
}: SlotProps & { last: PlayerRecentProviderMatchDto }) {
  const router = useRouter();
  const { home, away, occurredAt } = last.match;
  const es = language === "es";
  const player = last.kind === "played" ? last.appearance : null;
  return (
    <Scene>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Text
          role="smallStrong"
          accessibilityRole="header"
          accessibilityLabel={copy.lastMatchTitle}
        >
          {player ? (es ? "Última actuación · EA" : "Last appearance · EA") : copy.lastMatchTitle}
        </Text>
        <Text role="tiny">{formatMatchDate(occurredAt, language)}</Text>
      </View>
      {player ? (
        <>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <Text role="heading" style={{ flexShrink: 1 }}>
              {player.displayName}
            </Text>
            {player.isMvp ? <MvpBadge /> : null}
          </View>
          <AppearanceStats appearance={player} language={language} />
        </>
      ) : (
        <Text>{copy.didNotPlay}</Text>
      )}
      <View
        style={{
          flexDirection: "row",
          gap: 8,
          alignItems: "center",
          flexWrap: "wrap",
          backgroundColor: `${theme.colors.background}bd`,
          paddingHorizontal: 16,
          paddingVertical: 3,
          marginHorizontal: -16,
          marginBottom: -16,
        }}
      >
        <ClubMark club={home} size={26} />
        <MatchScore home={home.goals} away={away.goals} />
        <ClubMark club={away} size={26} />
        <Button
          style={{ marginLeft: "auto" }}
          variant="ghost"
          accent
          endIcon="chevron-right"
          label={es ? (player ? "Ver mi partido" : "Ver partido") : "View match"}
          onPress={() => router.push(matchRoute(last))}
        />
      </View>
    </Scene>
  );
}
