import { createFileRoute } from "@tanstack/react-router";
import {
  PortalSectionError,
  sectionData,
} from "@/modules/public-portal/presentation/public-portal-route.tsx";
import { PortalStandingsLoading } from "@/modules/public-portal/presentation/public-portal-skeleton.tsx";
import { PortalStandingsView } from "@/modules/public-portal/presentation/public-portal-standings.tsx";
import { getShareablePortalStandings } from "@/modules/public-portal/server/public-portal.functions.ts";

export const Route = createFileRoute("/$organizationSlug/$competitionKey/standings")({
  preload: false,
  staleTime: 0,
  gcTime: 0,
  headers: () => ({ "Cache-Control": "no-store" }),
  loader: async ({ params }) => sectionData(await getShareablePortalStandings({ data: params })),
  pendingComponent: PortalStandingsLoading,
  errorComponent: PortalSectionError,
  component: PortalStandingsRoute,
});

function PortalStandingsRoute() {
  const { standings } = Route.useLoaderData();
  const portalRef = Route.useParams();
  return (
    <PortalStandingsView
      portalRef={portalRef}
      standings={standings}
      readStandings={(signal) => getShareablePortalStandings({ data: portalRef, signal })}
    />
  );
}
