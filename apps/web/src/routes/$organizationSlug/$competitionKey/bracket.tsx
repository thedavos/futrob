import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { z } from "zod";
import { portalCalendarSearchSchema } from "@/modules/public-portal/presentation/public-portal-model.ts";
import {
  PortalSectionError,
  sectionData,
} from "@/modules/public-portal/presentation/public-portal-route.tsx";
import { PortalBracketLoading } from "@/modules/public-portal/presentation/public-portal-skeleton.tsx";
import { PortalBracketView } from "@/modules/public-portal/presentation/public-portal-structure.tsx";
import { getPublicPortalBracket } from "@/modules/public-portal/server/public-portal.functions.ts";

export const Route = createFileRoute("/$organizationSlug/$competitionKey/bracket")({
  validateSearch: portalCalendarSearchSchema.extend({
    view: z.literal("list").optional().catch(undefined),
  }),
  staleTime: 30_000,
  loader: async ({ params }) => sectionData(await getPublicPortalBracket({ data: params })),
  pendingComponent: PortalBracketLoading,
  errorComponent: PortalSectionError,
  component: PortalBracketRoute,
});

const portalRoute = getRouteApi("/$organizationSlug/$competitionKey");

function PortalBracketRoute() {
  const { bracket } = Route.useLoaderData();
  const { competition, ref } = portalRoute.useLoaderData();
  const { team, view } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <PortalBracketView
      bracket={bracket}
      championName={competition.status === "finished" ? competition.championName : null}
      format={competition.format}
      portalRef={ref}
      status={competition.status}
      selection={{ team, view }}
      onSelectionChange={(search) => {
        void navigate({ search, replace: true, resetScroll: false });
      }}
    />
  );
}
