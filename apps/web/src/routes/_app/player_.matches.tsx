import { Outlet, createFileRoute } from "@tanstack/react-router";
import { useWorkspaceSelectedClubId } from "@/shared/presentation/shell/use-workspace-selection.tsx";
import { PlayerMatchesContext } from "@/modules/statistics/presentation/player-matches-context.ts";
import {
  normalizePlayerMatchesSearch,
  playerMatchesSearchSchema,
} from "@/modules/statistics/presentation/player-matches-search.ts";

export const Route = createFileRoute("/_app/player_/matches")({
  validateSearch: playerMatchesSearchSchema,
  component: PlayerMatchesLayout,
});

function PlayerMatchesLayout() {
  const { externalClubId } = useWorkspaceSelectedClubId();
  const { club, from, to } = normalizePlayerMatchesSearch(Route.useSearch());
  return (
    <PlayerMatchesContext value={{ club: club ? externalClubId : undefined, from, to }}>
      <Outlet />
    </PlayerMatchesContext>
  );
}
