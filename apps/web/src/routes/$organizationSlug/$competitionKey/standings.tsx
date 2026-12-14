import { createFileRoute, getRouteApi, useLocation } from "@tanstack/react-router";
import { portalPath } from "@/modules/public-portal/presentation/public-portal-model.ts";
import {
  PortalSectionError,
  sectionData,
} from "@/modules/public-portal/presentation/public-portal-route.tsx";
import { PortalStandingsLoading } from "@/modules/public-portal/presentation/public-portal-skeleton.tsx";
import { PortalStandingsView } from "@/modules/public-portal/presentation/public-portal-standings.tsx";
import { getShareablePortalStandings } from "@/modules/public-portal/server/public-portal.functions.ts";

const portal = getRouteApi("/$organizationSlug/$competitionKey");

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
  const returnTo = useLocation({ select: (location) => location.state.portalStanding });
  const { competition, origin, ref } = portal.useLoaderData();
  return (
    <PortalStandingsView
      timeZone={competition.timeZone}
      portalRef={ref}
      share={{ origin, path: portalPath(ref, "standings"), title: competition.name }}
      returnTo={returnTo}
      standings={standings}
      readStandings={(signal) => getShareablePortalStandings({ data: ref, signal })}
    />
  );
}
