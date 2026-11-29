import { createFileRoute } from "@tanstack/react-router";
import {
  PortalSectionError,
  rejectDegradedPreload,
  sectionData,
} from "@/modules/public-portal/presentation/public-portal-route.tsx";
import { PortalTeamsLoading } from "@/modules/public-portal/presentation/public-portal-skeleton.tsx";
import { PortalTeamsView } from "@/modules/public-portal/presentation/public-portal-teams.tsx";
import {
  getPublicPortalStandings,
  getPublicPortalTeams,
} from "@/modules/public-portal/server/public-portal.functions.ts";

export const Route = createFileRoute("/$organizationSlug/$competitionKey/teams")({
  staleTime: 30_000,
  loader: async ({ params, preload }) => {
    const [teamsRead, standingsRead] = await Promise.all([
      getPublicPortalTeams({ data: params }),
      getPublicPortalStandings({ data: params }),
    ]);
    const { teams } = sectionData(teamsRead);
    // The standings only enrich the cards, so a failed read degrades here; a preload drops it.
    rejectDegradedPreload(preload, [standingsRead]);
    return {
      teams,
      standings: standingsRead.status === "ready" ? standingsRead.data.standings : null,
    };
  },
  pendingComponent: PortalTeamsLoading,
  errorComponent: PortalSectionError,
  component: PortalTeamsRoute,
});

function PortalTeamsRoute() {
  const { standings, teams } = Route.useLoaderData();
  const portalRef = Route.useParams();
  return <PortalTeamsView portalRef={portalRef} standings={standings} teams={teams} />;
}
