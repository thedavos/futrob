import { createFileRoute } from "@tanstack/react-router";
import { CaptainRosterPage } from "@/modules/teams/presentation/captain/captain-roster-page.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/orgs/$orgId/competitions/$competitionId/team/roster")({
  head: localizedHead("pages.captain.roster.title"),
  component: OrganizationCaptainRosterPageRoute,
});

function OrganizationCaptainRosterPageRoute() {
  const { orgId, competitionId } = Route.useParams();
  return <CaptainRosterPage competitionId={competitionId} organizationId={orgId} />;
}
