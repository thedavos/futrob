import { createFileRoute } from "@tanstack/react-router";
import { CaptainInvitationsPage } from "@/modules/teams/presentation/captain/captain-invitations-page.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute(
  "/_app/player_/competitions_/$competitionId_/team/invitations",
)({
  head: localizedHead("pages.captain.invitations.title"),
  component: PlayerCaptainInvitationsPageRoute,
});

function PlayerCaptainInvitationsPageRoute() {
  const { competitionId } = Route.useParams();
  return <CaptainInvitationsPage competitionId={competitionId} organizationId={null} />;
}
