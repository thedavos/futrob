import { createFileRoute } from "@tanstack/react-router";
import { CaptainRosterPage } from "@/modules/teams/presentation/captain/captain-roster-page.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/player_/competitions_/$competitionId_/team/roster")({
  head: localizedHead("pages.captain.roster.title"),
  component: PlayerCaptainRosterPageRoute,
});

function PlayerCaptainRosterPageRoute() {
  const { competitionId } = Route.useParams();
  return <CaptainRosterPage competitionId={competitionId} organizationId={null} />;
}
