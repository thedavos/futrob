import { Outlet, createFileRoute } from "@tanstack/react-router";
import { useWorkspaceSelectedClubId } from "@/shared/presentation/shell/use-workspace-selection.tsx";
import {
  PlayerMatchesContext,
  PlayerMatchWindowContext,
  useMatchWindow,
} from "@/modules/statistics/presentation/player-matches-context.ts";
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
  const { club, from, to, view, sort } = normalizePlayerMatchesSearch(Route.useSearch());
  const matchWindow = useMatchWindow(JSON.stringify([externalClubId, from, to, view, sort]));
  return (
    <PlayerMatchesContext value={{ club: club ? externalClubId : undefined, from, to }}>
      <PlayerMatchWindowContext value={matchWindow}>
        <Outlet />
      </PlayerMatchWindowContext>
    </PlayerMatchesContext>
  );
}
