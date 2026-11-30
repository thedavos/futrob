import { createFileRoute } from "@tanstack/react-router";
import {
  PortalSectionError,
  sectionData,
} from "@/modules/public-portal/presentation/public-portal-route.tsx";
import { PortalRulesLoading } from "@/modules/public-portal/presentation/public-portal-skeleton.tsx";
import { PortalRulesView } from "@/modules/public-portal/presentation/public-portal-structure.tsx";
import { getPublicPortalRules } from "@/modules/public-portal/server/public-portal.functions.ts";

export const Route = createFileRoute("/$organizationSlug/$competitionKey/rules")({
  staleTime: 30_000,
  loader: async ({ params }) => sectionData(await getPublicPortalRules({ data: params })),
  pendingComponent: PortalRulesLoading,
  errorComponent: PortalSectionError,
  component: PortalRulesRoute,
});

function PortalRulesRoute() {
  const { rules } = Route.useLoaderData();
  return <PortalRulesView rules={rules} />;
}
