import type { GetPublicCoverResponse } from "@futrob/api-contracts";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import {
  coverLeadersFromRankings,
  PortalCoverView,
  type CoverLeaderItem,
} from "@/modules/public-portal/presentation/public-portal-cover.tsx";
import { sectionRead } from "@/modules/public-portal/presentation/public-portal-route.tsx";
import { PortalCoverLoading } from "@/modules/public-portal/presentation/public-portal-skeleton.tsx";
import { PortalError } from "@/modules/public-portal/presentation/public-portal-states.tsx";
import { getPublicPortalCover } from "@/modules/public-portal/server/public-portal.functions.ts";

interface CoverLoaderData {
  readonly cover: GetPublicCoverResponse | null;
  readonly failed: boolean;
  readonly leaders: readonly CoverLeaderItem[];
}

export const Route = createFileRoute("/$organizationSlug/$competitionKey/")({
  preload: false,
  staleTime: 0,
  gcTime: 0,
  headers: () => ({ "Cache-Control": "no-store" }),
  loader: async ({ params, parentMatchPromise }): Promise<CoverLoaderData> => {
    const parentMatch = await parentMatchPromise;
    if (parentMatch.loaderData?.coverFailed) return { cover: null, failed: true, leaders: [] };
    const preloadedCover = parentMatch.loaderData?.initialCover ?? null;
    if (preloadedCover) {
      const { rankings } = preloadedCover;
      return {
        cover: preloadedCover,
        failed: false,
        leaders: coverLeadersFromRankings([rankings.scorer, rankings.assister, rankings.rating]),
      };
    }
    const coverRead = sectionRead(await getPublicPortalCover({ data: params }));
    if (coverRead.status === "error") {
      return { cover: null, failed: true, leaders: [] };
    }
    const { rankings } = coverRead.data;
    return {
      cover: coverRead.data,
      failed: false,
      leaders: coverLeadersFromRankings([rankings.scorer, rankings.assister, rankings.rating]),
    };
  },
  pendingComponent: CoverPending,
  component: PortalCoverRoute,
});

function CoverPending() {
  return <PortalCoverLoading portalRef={Route.useParams()} />;
}

function PortalCoverRoute() {
  const { cover, failed, leaders } = Route.useLoaderData();
  const portalRef = Route.useParams();
  const router = useRouter();
  const retry = () => void router.invalidate();
  if (failed || !cover) return <PortalError onRetry={retry} />;
  return (
    <PortalCoverView
      calendar={cover.calendar}
      championGraphic={cover.championGraphic}
      competition={cover.competition}
      leaders={leaders}
      portalRef={portalRef}
      standings={cover.standings}
    />
  );
}
