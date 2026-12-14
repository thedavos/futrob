import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import {
  PortalSectionError,
  sectionData,
} from "@/modules/public-portal/presentation/public-portal-route.tsx";
import { PortalRulesLoading } from "@/modules/public-portal/presentation/public-portal-skeleton.tsx";
import { PortalRulesView } from "@/modules/public-portal/presentation/public-portal-structure.tsx";
import { getPublicPortalRules } from "@/modules/public-portal/server/public-portal.functions.ts";

const portal = getRouteApi("/$organizationSlug/$competitionKey");

export const Route = createFileRoute("/$organizationSlug/$competitionKey/rules")({
  staleTime: 30_000,
  loader: async ({ params }) => sectionData(await getPublicPortalRules({ data: params })),
  pendingComponent: PortalRulesLoading,
  errorComponent: PortalSectionError,
  component: PortalRulesRoute,
});

function PortalRulesRoute() {
  const { rules } = Route.useLoaderData();
  const { competition, progress, ref } = portal.useLoaderData();
  return (
    <PortalRulesView
      portalRef={ref}
      rules={rules}
      approvedTeamCount={competition.approvedTeamCount}
      progress={progress}
    />
  );
}
