import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { PlayerStatisticsPage } from "@/modules/statistics/presentation/player-profile/player-statistics-page.tsx";
import {
  normalizePlayerStatisticsSearch,
  playerStatisticsSearchSchema,
} from "@/modules/statistics/presentation/player-profile/player-statistics-period.ts";

export const Route = createFileRoute("/_app/player_/statistics")({
  validateSearch: playerStatisticsSearchSchema,
  component: ProtectedPlayerStatistics,
});

function ProtectedPlayerStatistics() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const period = normalizePlayerStatisticsSearch(search);

  return (
    <PlayerStatisticsPage
      onPeriodChange={(next) => {
        void navigate({
          to: "/player/statistics",
          search: { ...next, club: search.club, plus: search.plus },
          replace: true,
        });
      }}
      showPlusFirst={!!search.plus}
      period={period}
    />
  );
}
