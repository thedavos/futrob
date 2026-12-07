import { createFileRoute } from "@tanstack/react-router";
import {
  PortalSectionError,
  sectionData,
} from "@/modules/public-portal/presentation/public-portal-route.tsx";
import { PortalStandingsLoading } from "@/modules/public-portal/presentation/public-portal-skeleton.tsx";
import { PortalStandingsView } from "@/modules/public-portal/presentation/public-portal-standings.tsx";
import { getPublicPortalStandings } from "@/modules/public-portal/server/public-portal.functions.ts";

export const Route = createFileRoute("/$organizationSlug/$competitionKey/standings")({
  staleTime: 30_000,
  loader: async ({ params }) => sectionData(await getPublicPortalStandings({ data: params })),
  pendingComponent: PortalStandingsLoading,
  errorComponent: PortalSectionError,
  component: PortalStandingsRoute,
});

function PortalStandingsRoute() {
  const { standings } = Route.useLoaderData();
  const portalRef = Route.useParams();
  return <PortalStandingsView portalRef={portalRef} standings={standings} />;
}
