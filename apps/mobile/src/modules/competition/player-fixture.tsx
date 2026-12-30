import { calendarDayKind } from "@futrob/sdk";
import { theme } from "@/theme/theme";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import type { NextEncounterDto, CompetitionEncounterDto } from "@futrob/api-contracts";
import { nativeRoute } from "@/modules/identity/native-route";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { playerRoute } from "@/modules/navigation/player-route";
import { Badge, ClubMark, MatchScore, Scene, Scoreline } from "@/ui/player-art";
import { Button, Icon, List, ListItem, Text } from "@/ui";
import { competitionHref } from "./competition-read-frame";
import type { CompetitionScope } from "./competition-queries";

export function relativeFixtureDay(encounter: NextEncounterDto, language: string) {
  if (new Intl.DateTimeFormat().resolvedOptions().timeZone !== encounter.competition.timeZone)
    return null;
  const relative = calendarDayKind(new Date(), new Date(encounter.scheduledStartAt));
  if (relative === "other") return null;
  const es = language === "es";
  return relative === "today" ? (es ? "Hoy" : "Today") : es ? "Mañana" : "Tomorrow";
}

export function PlayerFixture({
  encounter,
  detail = false,
  schedule,
}: {
  encounter: NextEncounterDto;
  detail?: boolean;
  schedule?: { expanded: boolean; toggle: () => void };
}) {
  const { language } = useMobileCopy();
  const es = language === "es";
  const router = useRouter();
  const { competition, round, scheduledStartAt, home, away } = encounter;
  const { timeZone } = competition;
  const start = new Date(scheduledStartAt);
  const time = new Intl.DateTimeFormat(language, {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(start);
  const date = new Intl.DateTimeFormat(language, {
    weekday: detail ? "long" : "short",
    day: "numeric",
    month: detail ? "long" : "short",
    timeZone,
  }).format(start);
  const relative = relativeFixtureDay(encounter, language);
  const city = timeZone.split("/").at(-1)?.replaceAll("_", " ");
  const shortDate = relative ? [relative, city].filter(Boolean).join(" · ") : date;
  const day = round ? (es ? "Jornada " : "Matchday ") + round.number : competition.name;
  const title = es ? "Próximo partido" : "Next match";
  const href = competitionHref(
    { organizationId: competition.organizationId, competitionId: competition.id },
    "/encounters/" + encodeURIComponent(encounter.encounterId),
  );
  return (
    <Scene variant="match" teams={[home, away]}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text role="strong" style={{ flexShrink: 1 }}>
          {detail ? day : title}
        </Text>
        {detail ? (
          <Badge accent>{es ? "Programado" : "Scheduled"}</Badge>
        ) : schedule ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              schedule.expanded
                ? es
                  ? "Ocultar calendario"
                  : "Hide schedule"
                : es
                  ? "Ver calendario completo"
                  : "Full schedule"
            }
            accessibilityState={{ expanded: schedule.expanded }}
            style={{
              minHeight: theme.controlHeight,
              minWidth: theme.controlHeight,
              marginVertical: -12,
              marginRight: -12,
              flexDirection: "row",
              gap: 4,
              alignItems: "center",
              justifyContent: "flex-end",
            }}
            onPress={schedule.toggle}
          >
            <Text role="small" color="muted-foreground">
              {day}
            </Text>
            <Icon name={schedule.expanded ? "close" : "chevron-down"} size={13} />
          </Pressable>
        ) : (
          <Text role="small" color="muted-foreground">
            {day}
          </Text>
        )}
      </View>
      <View style={{ paddingTop: 4, paddingBottom: detail ? 6 : schedule ? 1 : 4 }}>
        <Scoreline
          home={home}
          away={away}
          markSize={detail ? 60 : 58}
          score={
            <Text role="heading" tabular>
              {time}
            </Text>
          }
          subtitle={detail ? (es ? "Hora de " : "Time in ") + city : shortDate}
        />
      </View>
      {detail ? (
        <Text
          tabular
          style={{
            textAlign: "center",
            fontFamily: theme.fontFamily.medium,
            fontSize: 15,
            lineHeight: 21,
          }}
        >
          {date.charAt(0).toUpperCase() + date.slice(1)}
        </Text>
      ) : (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            marginVertical: -10,
          }}
        >
          <Text role="small" color="muted-foreground" style={{ flex: 1 }}>
            {competition.name}
          </Text>
          <Button
            variant="ghost"
            accent
            endIcon="chevron-right"
            label={es ? "Ver partido" : "View match"}
            onPress={() => router.push(nativeRoute(playerRoute(href)))}
          />
        </View>
      )}
    </Scene>
  );
}

export function OfficialResults({
  scope,
  matches,
  timeZone,
  next,
}: {
  scope: CompetitionScope;
  matches: readonly CompetitionEncounterDto[];
  timeZone: string;
  next?: NextEncounterDto;
}) {
  const { language } = useMobileCopy();
  const router = useRouter();
  const es = language === "es";
  const day = new Intl.DateTimeFormat(language, { day: "numeric", month: "short", timeZone });
  const rows = [...matches]
    .sort((a, b) => b.scheduledStartAt.localeCompare(a.scheduledStartAt))
    .flatMap((match) => {
      if (match.status !== "official" || !match.score?.length) return [];
      const score = match.score.map((slot) => slot.homeGoals + " – " + slot.awayGoals).join(" · ");
      const name = match.home.name + " · " + match.away.name;
      const team = next && [next.home, next.away].find((side) => side.teamId === match.home.teamId);
      return [
        <ListItem
          key={match.encounterId}
          title={name}
          accessibilityLabel={name + ", " + score}
          leading={<ClubMark club={team ?? match.home} size={26} />}
          description={
            (es ? "Jornada " : "Matchday ") +
            match.round.number +
            " · " +
            day.format(new Date(match.scheduledStartAt))
          }
          trailing={
            <View>
              {match.score.map((slot, index) => (
                <MatchScore key={index} home={slot.homeGoals} away={slot.awayGoals} size={18} />
              ))}
            </View>
          }
          onPress={() =>
            router.push(
              nativeRoute(
                playerRoute(
                  competitionHref(scope, "/encounters/" + encodeURIComponent(match.encounterId)),
                ),
              ),
            )
          }
        />,
      ];
    });
  if (!rows.length) return null;
  return (
    <>
      <Text role="title">{es ? "Resultados oficiales" : "Official results"}</Text>
      <List>{rows}</List>
    </>
  );
}
