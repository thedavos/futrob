import { createFileRoute } from "@tanstack/react-router";
import { CaptainRosterPage } from "@/modules/teams/presentation/captain/captain-roster-page.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/player_/competitions_/$competitionId_/team/")({
  head: localizedHead("pages.competitionPlayer.team.title"),
  component: PlayerTeamPage,
});

function PlayerTeamPage() {
  const { competitionId } = Route.useParams();
  return (
    <CaptainRosterPage
      competitionId={competitionId}
      organizationId={null}
      page="competitionPlayer.team"
    />
  );
}
