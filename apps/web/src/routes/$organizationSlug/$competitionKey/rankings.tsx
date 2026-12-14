import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { portalRankingSearchSchema } from "@/modules/public-portal/presentation/public-portal-model.ts";
import {
  PortalSectionError,
  sectionData,
} from "@/modules/public-portal/presentation/public-portal-route.tsx";
import { PortalRankingsLoading } from "@/modules/public-portal/presentation/public-portal-skeleton.tsx";
import { PortalRankingView } from "@/modules/public-portal/presentation/public-portal-tables.tsx";
import { getPublicPortalRanking } from "@/modules/public-portal/server/public-portal.functions.ts";

const portal = getRouteApi("/$organizationSlug/$competitionKey");

/**
 * The ranking kind lives in the URL so each one can be linked. It stays optional so the bare
 * section URL renders top scorers with a 200 instead of redirecting to add a default.
 */
export const Route = createFileRoute("/$organizationSlug/$competitionKey/rankings")({
  staleTime: 30_000,
  validateSearch: portalRankingSearchSchema,
  loaderDeps: ({ search }) => ({ kind: search.kind ?? "scorer" }),
  loader: async ({ deps, params }) =>
    sectionData(await getPublicPortalRanking({ data: { ...params, kind: deps.kind } })),
  pendingComponent: RankingsPending,
  errorComponent: PortalSectionError,
  component: PortalRankingsRoute,
});

function RankingsPending() {
  const { kind } = Route.useSearch();
  return <PortalRankingsLoading rankingKind={kind ?? "scorer"} />;
}

function PortalRankingsRoute() {
  const { ranking } = Route.useLoaderData();
  const portalRef = Route.useParams();
  const { kind, team } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { competition, progress } = portal.useLoaderData();
  return (
    <PortalRankingView
      team={team}
      onTeamChange={(next) => {
        void navigate({ search: { kind, team: next }, replace: true, resetScroll: false });
      }}
      timeZone={competition.timeZone}
      progress={progress}
      portalRef={portalRef}
      ranking={ranking}
    />
  );
}
