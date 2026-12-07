import { createFileRoute } from "@tanstack/react-router";
import { PlayerCompetitionStatsPage } from "@/modules/statistics/presentation/player-competition-stats-page.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/player_/competitions_/$competitionId_/stats")({
  head: localizedHead("pages.competitionPlayer.stats.title"),
  component: PlayerCompetitionStatsRoute,
});

function PlayerCompetitionStatsRoute() {
  const { competitionId } = Route.useParams();
  return <PlayerCompetitionStatsPage competitionId={competitionId} />;
}
