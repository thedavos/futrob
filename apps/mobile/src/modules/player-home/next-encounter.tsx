import { ClubMark } from "@/ui/player-art";
import { playerRoute } from "@/modules/navigation/player-route";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import type { NextEncounterDto } from "@futrob/api-contracts";
import { usePreloadMatchCenter } from "@/modules/match-center/match-center-query";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { nativeRoute } from "@/modules/identity/native-route";
import { competitionHref } from "@/modules/competition/competition-read-frame";
import { Icon, Text } from "@/ui";
import { theme } from "@/theme/theme";
import { relativeFixtureDay } from "@/modules/competition/player-fixture";
import { formatEncounterWhen, playerHomeCopy } from "./player-home-copy";
export function NextEncounter({
  encounter,
  clubId,
}: {
  encounter: NextEncounterDto;
  clubId?: string;
}) {
  const { language } = useMobileCopy();
  const copy = playerHomeCopy(language);
  const router = useRouter();
  const preload = usePreloadMatchCenter();
  const route = competitionHref({
    organizationId: encounter.competition.organizationId,
    competitionId: encounter.competition.id,
  });
  const rival =
    clubId && encounter.home.externalClub?.externalClubId === clubId
      ? encounter.away
      : clubId && encounter.away.externalClub?.externalClubId === clubId
        ? encounter.home
        : undefined;
  const time = formatEncounterWhen(
    encounter.scheduledStartAt,
    encounter.competition.timeZone,
    language,
    relativeFixtureDay(encounter, language),
  );
  const title = language === "es" ? "Próximo partido" : "Next match";
  const round = encounter.round
    ? copy.round(encounter.competition.name, encounter.round.number)
    : encounter.competition.name;
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        backgroundColor: theme.colors.surface,
        borderColor: theme.colors.border,
        borderWidth: 1,
        borderRadius: theme.corner.lg,
        paddingVertical: 12,
        paddingHorizontal: 14,
      }}
    >
      {rival ? <ClubMark club={rival} size={34} /> : null}
      <View style={{ flex: 1, gap: 2, paddingRight: 46 }}>
        <Text role="strong" accessibilityRole="header" accessibilityLabel={copy.nextTitle}>
          {title}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.viewEncounter}
          accessibilityHint={round}
          hitSlop={{ top: 24, bottom: 10 }}
          onPressIn={() =>
            preload(
              {
                organizationId: encounter.competition.organizationId,
                competitionId: encounter.competition.id,
                encounterId: encounter.encounterId,
              },
              { home: encounter.home.name, away: encounter.away.name },
            )
          }
          onPress={() =>
            router.push(
              nativeRoute(
                playerRoute(route + "/encounters/" + encodeURIComponent(encounter.encounterId)),
              ),
            )
          }
          style={{ gap: 4 }}
        >
          {rival ? (
            <Text role="small" color="muted-foreground">
              {time} · {rival.name}
            </Text>
          ) : (
            <>
              <Text role="small" color="muted-foreground">
                {round}
              </Text>
              <Text role="small" color="muted-foreground">
                {time}
              </Text>
              <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                <Text role="label">{encounter.home.name}</Text>
                <Text role="caption">{copy.vs}</Text>
                <Text role="label">{encounter.away.name}</Text>
              </View>
            </>
          )}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.viewCompetition}
          onPress={() => router.push(nativeRoute(rival ? route + "/fixture" : route))}
          style={{
            width: 44,
            height: 44,
            justifyContent: "center",
            alignItems: "center",
            position: "absolute",
            right: 0,
            top: 0,
          }}
        >
          <Icon name="fixture" size={20} />
        </Pressable>
      </View>
    </View>
  );
}
