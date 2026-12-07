import { createFileRoute } from "@tanstack/react-router";
import { CaptainRosterPage } from "@/modules/teams/presentation/captain/captain-roster-page.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/orgs/$orgId/competitions/$competitionId/team/")({
  head: localizedHead("pages.competitionPlayer.team.title"),
  component: OrganizationTeamPage,
});

function OrganizationTeamPage() {
  const { orgId, competitionId } = Route.useParams();
  return (
    <CaptainRosterPage
      competitionId={competitionId}
      organizationId={orgId}
      page="competitionPlayer.team"
    />
  );
}
