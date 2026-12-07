import { createFileRoute } from "@tanstack/react-router";
import { CaptainInvitationsPage } from "@/modules/teams/presentation/captain/captain-invitations-page.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute(
  "/_app/orgs/$orgId/competitions/$competitionId/team/invitations",
)({
  head: localizedHead("pages.captain.invitations.title"),
  component: OrganizationCaptainInvitationsPageRoute,
});

function OrganizationCaptainInvitationsPageRoute() {
  const { orgId, competitionId } = Route.useParams();
  return <CaptainInvitationsPage competitionId={competitionId} organizationId={orgId} />;
}
