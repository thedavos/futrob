import { createFileRoute } from "@tanstack/react-router";
import { PlayerCompetitionsPage } from "@/modules/teams/presentation/player-competitions-page.tsx";
import { playerCompetitionsSearchSchema } from "@/modules/teams/presentation/player-competitions-model.ts";

export const Route = createFileRoute("/_app/player_/competitions")({
  validateSearch: playerCompetitionsSearchSchema,
  component: ProtectedPlayerCompetitions,
});

function ProtectedPlayerCompetitions() {
  const navigate = Route.useNavigate();
  return (
    <PlayerCompetitionsPage
      search={Route.useSearch()}
      onSearchChange={(search) => {
        void navigate({ search, replace: true, resetScroll: false });
      }}
    />
  );
}
