import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import {
  PortalSectionError,
  sectionData,
} from "@/modules/public-portal/presentation/public-portal-route.tsx";
import { PortalBracketLoading } from "@/modules/public-portal/presentation/public-portal-skeleton.tsx";
import { PortalBracketView } from "@/modules/public-portal/presentation/public-portal-structure.tsx";
import { getPublicPortalBracket } from "@/modules/public-portal/server/public-portal.functions.ts";

export const Route = createFileRoute("/$organizationSlug/$competitionKey/bracket")({
  staleTime: 30_000,
  loader: async ({ params }) => sectionData(await getPublicPortalBracket({ data: params })),
  pendingComponent: PortalBracketLoading,
  errorComponent: PortalSectionError,
  component: PortalBracketRoute,
});

const portalRoute = getRouteApi("/$organizationSlug/$competitionKey");

function PortalBracketRoute() {
  const { bracket } = Route.useLoaderData();
  const { competition } = portalRoute.useLoaderData();
  return <PortalBracketView bracket={bracket} format={competition.format} />;
}
