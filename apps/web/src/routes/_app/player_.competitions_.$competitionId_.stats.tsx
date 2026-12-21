import { useWorkspaceSelection } from "@/shared/presentation/shell/use-workspace-selection.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { Link, createFileRoute } from "@tanstack/react-router";
import { PlayerCompetitionStatsPage } from "@/modules/statistics/presentation/player-competition-stats-page.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/player_/competitions_/$competitionId_/stats")({
  head: localizedHead("pages.competitionPlayer.stats.title"),
  component: PlayerCompetitionStatsRoute,
});

function PlayerCompetitionStatsRoute() {
  const { competitionId } = Route.useParams();
  const { t } = useI18n();
  const { competitions } = useWorkspaceSelection();
  const competition = competitions.find((option) => option.competitionId === competitionId);
  return (
    <PlayerCompetitionStatsPage
      competitionId={competitionId}
      breadcrumb={[
        {
          label: t("player.competitions.explore.breadcrumb.competitions"),
          link: <Link to="/player/competitions" />,
        },
        ...(competition
          ? [
              {
                label: competition.name,
                link: <Link to="/player/competitions/$competitionId" params={{ competitionId }} />,
              },
            ]
          : []),
        {
          label: t("pages.competitionPlayer.matches.title"),
          link: (
            <Link to="/player/competitions/$competitionId/matches" params={{ competitionId }} />
          ),
        },
        { label: t("pages.competitionPlayer.stats.title") },
      ]}
    />
  );
}
