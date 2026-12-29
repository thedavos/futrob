import { View, Pressable } from "react-native";
import { useRouter } from "expo-router";
import type { EncounterViewDto } from "@futrob/api-contracts";
import { teamMembershipForCompetition } from "@futrob/sdk";
import { useMyCompetition } from "@/modules/player-space/player-space-data";
import { useMyTeams } from "@/modules/team-organization/team-organization-data";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { playerRoute } from "@/modules/navigation/player-route";
import { nativeRoute } from "@/modules/identity/native-route";
import { competitionHref } from "@/modules/competition/competition-read-frame";
import { ClubMark, Illustration } from "@/ui/player-art";
import { Icon, List, ListItem, Text } from "@/ui";
import { matchCenterCopy } from "./match-center-copy";
export function PlayerMatchHeader({
  upcoming,
  goBack,
}: {
  upcoming: EncounterViewDto | null;
  goBack: () => void;
}) {
  const { language } = useMobileCopy();
  const copy = matchCenterCopy(language);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 2 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={copy.back}
        onPress={goBack}
        style={{ width: 44, marginRight: -5, height: 44, justifyContent: "center" }}
      >
        <Icon name="back" size={23} color="foreground" />
      </Pressable>
      <Text
        role="title"
        accessibilityRole="header"
        accessibilityLabel={
          upcoming ? `${upcoming.home.name} ${copy.vs} ${upcoming.away.name}` : undefined
        }
      >
        {upcoming
          ? language === "es"
            ? "Próximo partido"
            : "Next match"
          : language === "es"
            ? "Partido"
            : "Match"}
      </Text>
    </View>
  );
}
export function PlayerMatchDetails({ view }: { view: EncounterViewDto }) {
  const { language } = useMobileCopy();
  const es = language === "es";
  const teams = useMyTeams().data;
  const scope = {
    competitionId: view.competition.id,
    organizationId: view.competition.organizationId,
  };
  const isLeague = useMyCompetition(scope)?.format === "league";
  const singleMatch = isLeague
    ? es
      ? "Un partido de liga"
      : "One league match"
    : es
      ? "Un partido"
      : "One match";
  const membership =
    teams && teamMembershipForCompetition(teams, scope.competitionId, scope.organizationId);
  const side = [view.home, view.away].find((item) => item.teamId === membership?.team.id);
  const router = useRouter();
  const roster = es ? "Ver mi plantilla" : "View my roster";
  return (
    <>
      <Text role="title">{es ? "Detalles" : "Details"}</Text>
      <List>
        <ListItem
          leading={<Illustration name="trophy" size={46} />}
          title={view.competition.name}
          description={es ? "Ver calendario" : "View schedule"}
          onPress={() => router.push(nativeRoute(competitionHref(scope, "/fixture")))}
        />
        <ListItem
          leading={<Icon name="gamepad" size={22} />}
          title="FC Clubs"
          description={
            view.officialMatchCount === 1 ? singleMatch : es ? "Dos partidos" : "Two matches"
          }
        />
      </List>
      <Text role="title">{es ? "Mi equipo" : "My team"}</Text>
      <List>
        <ListItem
          leading={side ? <ClubMark club={side} size={26} /> : <Icon name="shield" />}
          title={side?.name ?? roster}
          description={side ? (es ? "Ver plantilla" : "View roster") : undefined}
          accessibilityLabel={roster}
          onPress={() => router.push(nativeRoute(playerRoute(competitionHref(scope, "/team"))))}
        />
      </List>
    </>
  );
}
