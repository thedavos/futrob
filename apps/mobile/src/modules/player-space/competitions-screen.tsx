import { isUnauthorized } from "@/modules/api/futrob-client";
import type { NextEncounterDto, CompetitionDto } from "@futrob/api-contracts";
import { contextTabs } from "@/modules/navigation/nav-registry";
import { useState } from "react";
import { InvitationCode } from "@/modules/team-organization/invitation-code";
import { competitionHref } from "@/modules/competition/competition-read-frame";
import { PlayerFixture, relativeFixtureDay } from "@/modules/competition/player-fixture";
import { TournamentTitle, useTournamentTable } from "@/modules/competition/tournament-header";
import { playerHomeCopy } from "@/modules/player-home/player-home-copy";
import { useMyTeams } from "@/modules/team-organization/team-organization-data";
import { Badge, ClubMark } from "@/ui/player-art";
import { theme } from "@/theme/theme";
import { View, Pressable } from "react-native";
import { useRouter } from "expo-router";
import { teamMembershipForCompetition } from "@futrob/sdk";
import { resultSourceCopy } from "@/modules/competition/result-source";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { nativeRoute } from "@/modules/identity/native-route";
import { Icon, Tabs, Button, EmptyState, ErrorState, Card, LoadingState, Screen, Text } from "@/ui";
import { playerSpaceCopy } from "./player-space-copy";
import { useMyCompetitions, useNextEncounter } from "./player-space-data";
import { LoginRedirect } from "@/modules/identity/login-redirect";

const EXPLORE_HREF = "/player/explore";

/**
 * Mis competiciones: the competitions the player takes part in through a team (captain, vice
 * captain or player). Staff access belongs to the organization's context, not to this list.
 */
export function CompetitionsScreen() {
  const router = useRouter();
  const { language } = useMobileCopy();
  const copy = playerSpaceCopy(language);
  const query = useMyCompetitions();
  const teams = useMyTeams();

  const [period, setPeriod] = useState<"active" | "past">("active");
  const es = language === "es";
  const items = query.data?.competitions.filter((item) => item.role !== "staff") ?? [];
  const next = useNextEncounter(items.length > 0 && period === "active");
  const encounter = next.data?.encounter;
  const visible = items.filter(
    ({ competition }) =>
      (competition.status === "archived" || competition.status === "finished") ===
      (period === "past"),
  );
  if (isUnauthorized(query.error) || isUnauthorized(next.error)) return <LoginRedirect />;

  const explore = () => router.push(nativeRoute(EXPLORE_HREF));

  function body() {
    if (query.isError) {
      return (
        <ErrorState
          title={copy.competitions.error}
          description={copy.matches.errorDescription}
          retryLabel={copy.retry}
          retrying={query.isFetching}
          onRetry={() => void query.refetch()}
        />
      );
    }
    if (!query.data) return <LoadingState label={copy.competitions.loading} />;

    if (items.length === 0) {
      return (
        <EmptyState
          title={copy.competitions.emptyTitle}
          description={copy.competitions.emptyDescription}
          action={
            <Button variant="secondary" label={copy.competitions.explore} onPress={explore} />
          }
        />
      );
    }
    return (
      <>
        <View style={{ marginTop: -2, marginBottom: 2 }}>
          <Tabs
            label={copy.competitions.title}
            value={period}
            onChange={setPeriod}
            items={[
              { id: "active", label: es ? "En curso" : "Current" },
              { id: "past", label: es ? "Finalizados" : "Finished" },
            ]}
          />
        </View>
        {visible.length === 0 ? (
          <EmptyState
            title={
              period === "past"
                ? es
                  ? "Sin torneos finalizados"
                  : "No finished tournaments"
                : es
                  ? "Sin torneos en curso"
                  : "No current tournaments"
            }
          />
        ) : (
          visible.map(({ competition, role }) => {
            const membership = teams.data
              ? teamMembershipForCompetition(teams.data, competition.id, competition.organizationId)
              : undefined;
            const upcoming =
              encounter?.competition.id === competition.id &&
              encounter.competition.organizationId === competition.organizationId
                ? encounter
                : undefined;
            const team =
              upcoming &&
              [upcoming.home, upcoming.away].find((side) => side.teamId === membership?.team.id);
            return (
              <TournamentCard
                key={competition.id}
                competition={competition}
                role={role}
                team={
                  membership
                    ? {
                        name: membership.team.name,
                        id: membership.team.id,
                        imageUrl: team?.externalClub?.imageUrl,
                      }
                    : undefined
                }
                upcoming={upcoming}
              />
            );
          })
        )}
        {encounter &&
        visible.some(({ competition }) => competition.id === encounter.competition.id) ? (
          <>
            <Text role="title" style={{ marginBottom: 2 }}>
              {es ? "Tu calendario" : "Your schedule"}
            </Text>
            <PlayerFixture encounter={encounter} />
          </>
        ) : null}
        {period === "active" && next.isError ? (
          <Button
            variant="outline"
            label={es ? "Reintentar cargar el calendario" : "Retry calendar"}
            onPress={() => void next.refetch()}
          />
        ) : null}
        <InvitationCode
          kind="competition"
          label={es ? "Usar un código de invitación" : "Use an invitation code"}
        />
      </>
    );
  }

  return (
    <Screen scroll edges={["left", "right"]} centered={false}>
      <View style={{ gap: 14, maxWidth: 520, width: "100%", alignSelf: "center" }}>
        <View
          style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}
        >
          <View style={{ flexDirection: "row", flex: 1, alignItems: "center" }}>
            <Text role="page" accessibilityRole="header" style={{ paddingTop: 4, flexShrink: 1 }}>
              {copy.competitions.title}
            </Text>
            {items.length ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={copy.competitions.explore}
                onPress={explore}
                style={{
                  minWidth: theme.controlHeight,
                  minHeight: theme.controlHeight,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="search" size={17} />
              </Pressable>
            ) : null}
          </View>
          <Button
            label={es ? "Invitaciones" : "Invitations"}
            variant="ghost"
            accent
            endIcon="chevron-right"
            onPress={() => router.push(nativeRoute("/player/invitations"))}
          />
        </View>
        {body()}
        {items.length === 0 ? (
          <InvitationCode
            kind="competition"
            label={es ? "Usar un código de invitación" : "Use an invitation code"}
          />
        ) : null}
      </View>
    </Screen>
  );
}

function TournamentCard({
  competition,
  team,
  role,
  upcoming,
}: {
  competition: CompetitionDto;
  role: keyof ReturnType<typeof playerSpaceCopy>["roles"];
  team?: { name: string; id: string; imageUrl?: string | null };
  upcoming?: NextEncounterDto;
}) {
  const scope = { organizationId: competition.organizationId, competitionId: competition.id };
  const router = useRouter();
  const { language } = useMobileCopy();
  const copy = playerSpaceCopy(language);
  const es = language === "es";
  const { access, table } = useTournamentTable(scope, upcoming ? "upcoming" : "inactive");
  // Resolve inactive competitions on demand, without a request per card at startup.
  async function openTournament() {
    const refreshed = access.data ? undefined : await access.refetch();
    const allowed = refreshed?.isSuccess ? refreshed.data : access.data;
    const tabs = contextTabs({ kind: "competition", ...scope }, allowed);
    const entry = tabs.find(
      (tab) => tab.allowed && (tab.id === "standings" || tab.id === "fixture"),
    );
    router.push(nativeRoute(entry?.href ?? competitionHref(scope)));
  }
  const position = table?.find((row) => row.teamId === team?.id)?.position;
  return (
    <Card style={{ backgroundColor: theme.colors.sidebar }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={competition.name}
        accessibilityHint={resultSourceCopy(language, competition.resultSource).line}
        onPress={() => router.push(nativeRoute(competitionHref(scope)))}
      >
        <TournamentTitle
          count={table?.length}
          name={competition.name}
          subtitle={[
            playerHomeCopy(language).format[competition.format],
            competition.resultSource === "manual"
              ? resultSourceCopy(language, competition.resultSource).line
              : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        />
      </Pressable>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {team ? <ClubMark club={team} size={26} /> : null}
        <Text role="strong" style={{ flex: 1 }}>
          {team?.name ?? copy.roles[role]}
        </Text>
        <Badge accent>
          {position
            ? es
              ? position + ".º puesto"
              : "#" + position
            : copy.status[competition.status]}
        </Badge>
      </View>
      <View
        style={{
          borderTopWidth: 1,
          borderColor: theme.colors.border,
          flexDirection: "row",
          alignItems: "center",
          marginBottom: -11,
        }}
      >
        <Text role="small" style={{ flex: 1 }} color="muted-foreground">
          {upcoming?.round
            ? [
                (es ? "Jornada " : "Matchday ") + upcoming.round.number,
                relativeFixtureDay(upcoming, language),
              ]
                .filter(Boolean)
                .join(" · ")
            : copy.roles[role]}
        </Text>
        <Button
          label={es ? "Ver torneo" : "View tournament"}
          variant="ghost"
          accent
          endIcon="chevron-right"
          onPress={openTournament}
        />
      </View>
    </Card>
  );
}
