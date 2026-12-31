import { useMyPlayerProfileQuery } from "@/modules/teams/presentation/player-queries.ts";
import { competitionApplySearchSchema } from "@/modules/competitions/presentation/explore/competition-apply-search.ts";
import { useMyCompetitionApplicationQuery } from "@/modules/competitions/presentation/competition-queries.ts";
import { configureCompetitionsStory } from "@/modules/competitions/presentation/competitions-story-client.ts";
import { useState } from "react";
import { PlayerHomePage } from "@/modules/player-home/presentation/player-home-page.tsx";
import { defaultStringifySearch, useLocation, useRouter } from "@tanstack/react-router";
import { PlayerActivityPageView } from "@/modules/notifications/presentation/player-activity-page.tsx";
import type { ActivityFilter } from "@/modules/notifications/presentation/activity-filters.ts";
import {
  ACTIVITY_STORY_NOW,
  personalTimelineFixture,
} from "@/modules/notifications/presentation/activity.fixtures.ts";
import { PlayerGameAccountsPage } from "@/modules/teams/presentation/player-game-accounts-page.tsx";
import { PlayerInvitationsPage } from "@/modules/teams/presentation/player-invitations-page.tsx";
import { AcceptRosterInvitationForm } from "@/modules/teams/presentation/accept-roster-invitation-form.tsx";
import { AcceptInvitationForm } from "@/modules/organizations/presentation/accept-invitation-form.tsx";
import { PlayerCompetitionsExplorePage } from "@/modules/competitions/presentation/explore/explore-competitions-page.tsx";
import { ExploreCompetitionDetailPage } from "@/modules/competitions/presentation/explore/explore-competition-detail-page.tsx";
import {
  exploreCompetitionsSearchSchema,
  toExploreSearchParams,
} from "@/modules/competitions/presentation/explore/explore-search.ts";
import { publicRulesFixture } from "@/modules/public-portal/presentation/public-portal.fixtures.ts";
import { PlayerStatisticsPage } from "@/modules/statistics/presentation/player-profile/player-statistics-page.tsx";
import { PlayerCompetitionStatsPageView } from "@/modules/statistics/presentation/player-competition-stats-page.tsx";
import { playerCompetitionStatsFixture } from "@/modules/statistics/presentation/player-competition-stats.fixtures.ts";
import { PlayerMatchesPage } from "@/modules/statistics/presentation/player-matches-page.tsx";
import {
  PlayerMatchesContext,
  PlayerMatchWindowContext,
  useMatchWindow,
} from "@/modules/statistics/presentation/player-matches-context.ts";
import {
  normalizePlayerMatchesSearch,
  playerMatchesSearchSchema,
} from "@/modules/statistics/presentation/player-matches-search.ts";
import { ProviderMatchDetailView } from "@/modules/statistics/presentation/provider-match-detail-page.tsx";
import {
  PLAYER_MATCHES_PAGE_NOW,
  recentMatchesReadyFixture,
  withRoster,
} from "@/modules/statistics/presentation/player-matches-page.fixtures.ts";
import { Action, Actions, Menu, Panel, Row } from "./controls.tsx";
import { useFlow, portal } from "./session.tsx";

export function localMatches() {
  return recentMatchesReadyFixture(
    recentMatchesReadyFixture().matches.map((row) => ({
      ...row,
      match: {
        ...row.match,
        home: { ...row.match.home, imageUrl: null },
        away: { ...row.match.away, imageUrl: null },
      },
    })),
  );
}
function Matches({ path }: { path: string }) {
  const router = useRouter();
  const search = normalizePlayerMatchesSearch(
    playerMatchesSearchSchema.parse(useLocation({ select: (loc) => loc.search })),
  );
  const { club, from, to, view, sort } = search;
  const matchWindow = useMatchWindow(JSON.stringify([club, from, to, view, sort]));
  const recent = localMatches();
  const row =
    recent.status === "ready"
      ? recent.matches.find(
          (item) => item.match.provider.externalMatchId === path.split("/").at(-1),
        )
      : undefined;
  return (
    <PlayerMatchWindowContext value={matchWindow}>
      <PlayerMatchesContext value={{ club, from, to }}>
        {path === "/player/matches" ? (
          <PlayerMatchesPage
            externalClubId="10754"
            now={PLAYER_MATCHES_PAGE_NOW}
            view={view}
            sortOrder={sort}
            onViewChange={(next) =>
              router.history.replace(path + defaultStringifySearch({ ...search, view: next }))
            }
            onSortChange={(next) =>
              router.history.replace(path + defaultStringifySearch({ ...search, sort: next }))
            }
          />
        ) : (
          <ProviderMatchDetailView
            view={view}
            sort={sort}
            state={row ? { kind: "ready", detail: withRoster(row, []) } : { kind: "not_found" }}
          />
        )}
      </PlayerMatchesContext>
    </PlayerMatchWindowContext>
  );
}
export function Player({ path }: { path: string }) {
  const { go, league: l } = useFlow();
  const { data: profile } = useMyPlayerProfileQuery();
  const activeClub = profile?.externalClubs[0];
  const clubName = profile ? (activeClub?.externalClubName ?? "") : l.club;
  const identifier = profile ? (profile.gameAccounts[0]?.identifier ?? "") : l.player;
  const router = useRouter();
  const search = useLocation({ select: (loc) => loc.search });
  const [period, setPeriod] = useState({ from: "2026-07-20", to: "2026-08-31" });
  const [filter, onFilterChange] = useState<ActivityFilter>("all");
  if (path === "/player/game-accounts")
    return (
      <>
        <PlayerGameAccountsPage />
        <Action onClick={() => go("/player/statistics")}>Ver estadísticas personales</Action>
      </>
    );
  if (path === "/invitations") return <PlayerInvitationsPage />;
  if (path.startsWith("/roster-invitations/"))
    return (
      <Panel title="Unirme a una plantilla">
        <AcceptRosterInvitationForm />
      </Panel>
    );
  if (path.startsWith("/invitations/"))
    return (
      <Panel title="Aceptar invitación">
        <AcceptInvitationForm />
      </Panel>
    );
  if (path === "/player/activity")
    return (
      <PlayerActivityPageView
        player={{ filter, onFilterChange }}
        now={ACTIVITY_STORY_NOW}
        state={{
          status: "success",
          activities: personalTimelineFixture,
          hasMore: false,
          loadingMore: false,
          loadMore: () => undefined,
        }}
      />
    );
  if (path === "/player/competitions/explore")
    return (
      <PlayerCompetitionsExplorePage
        search={toExploreSearchParams(exploreCompetitionsSearchSchema.parse(search))}
        onSearchChange={(next) => router.history.replace(path + defaultStringifySearch(next))}
      />
    );
  if (path.endsWith("/stats"))
    return (
      <PlayerCompetitionStatsPageView
        view={{ kind: "ready", stats: playerCompetitionStatsFixture(), refreshFailed: null }}
      />
    );
  if (path.endsWith("/team") || path.endsWith("/team/roster"))
    return (
      <Panel title={l.home} kicker="Mi equipo">
        <Row label="Capitán">Alex</Row>
        <Row label="Jugador">{l.player}</Row>
        <Action onClick={() => go("/player/competitions")}>Mis competiciones</Action>
      </Panel>
    );
  if (path.startsWith("/player/competitions/") && !path.endsWith("/matches"))
    return <Application competitionId={path.split("/")[3]} />;
  if (path === "/player/statistics")
    return (
      <PlayerStatisticsPage
        showPlusFirst={search.plus === "manage"}
        externalClubId={activeClub?.externalClubId ?? "10754"}
        identity={{ clubName, imageUrl: null, identifier }}
        period={period}
        onPeriodChange={setPeriod}
      />
    );
  if (path.startsWith("/player/matches")) return <Matches path={path} />;
  if (path === "/player/competitions" || path.endsWith("/matches"))
    return (
      <Panel title="Mis competiciones" kicker={l.name || "Jugador"}>
        <Menu
          items={[
            ["Mi equipo", "/player/competitions/league/team"],
            ["Mis estadísticas oficiales", "/player/competitions/league/stats"],
            ["Calendario", portal + "/calendar"],
            ["Clasificación", portal + "/standings"],
            ["Explorar competiciones", "/player/competitions/explore"],
            ["Usar código de invitación", "/invitations/accept"],
          ]}
        />
      </Panel>
    );
  return (
    <>
      <PlayerHomePage
        profileReady
        viewerName={l.player || "Alex"}
        externalClubId={activeClub?.externalClubId}
        clock={{ now: () => PLAYER_MATCHES_PAGE_NOW }}
      />
      <Panel title="Mi espacio" kicker={l.player || "Jugador"}>
        {clubName && <Row label="Club EA">{clubName}</Row>}
        <Menu
          items={[
            ["Datos de juego", "/player/game-accounts"],
            ["Mis estadísticas", "/player/statistics"],
            ["Mis partidos", "/player/matches"],
            ["Mis competiciones", "/player/competitions"],
            ["Explorar competiciones", "/player/competitions/explore"],
            ["Invitaciones", "/invitations"],
            ["Actividad", "/player/activity"],
            ["Cuenta", "/account"],
            ["Cerrar sesión", "/login"],
          ]}
        />
      </Panel>
    </>
  );
}

function Application({ competitionId }: { competitionId: string }) {
  const { update } = useFlow();
  const query = useMyCompetitionApplicationQuery(competitionId);
  const application = query.data?.application;
  const { apply, teamName } = competitionApplySearchSchema.parse(
    useLocation({ select: (loc) => loc.search }),
  );
  async function resolve(status: "approved" | "rejected") {
    if (!application) return;
    configureCompetitionsStory({ application: { application: { ...application, status } } });
    update(
      status === "approved"
        ? {
            home: application.teamName,
            name: "Liga Nocturna",
            organization: "Liga Cuervos",
            format: "league",
            stage: "published",
            decision: "open",
            proposal: [],
          }
        : {},
      (status === "approved" ? "Inscripción aprobada · " : "Inscripción rechazada · ") +
        application.teamName,
    );
    await query.refetch();
  }
  return (
    <>
      <ExploreCompetitionDetailPage
        competitionId={competitionId}
        application={apply ? { teamName: teamName ?? "" } : null}
        readRules={async () => ({ status: "ready", data: { rules: publicRulesFixture } })}
      />
      {application?.status === "pending" && (
        <Panel title="Revisar inscripción" kicker="Organizador">
          <Row label="Equipo">{application.teamName}</Row>
          <Actions>
            <Action onClick={() => void resolve("approved")}>Aprobar inscripción</Action>
            <Action secondary onClick={() => void resolve("rejected")}>
              Rechazar inscripción
            </Action>
          </Actions>
        </Panel>
      )}
    </>
  );
}
