import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { rankingKindSchema } from "@futrob/api-contracts";
import { CompetitionRankingsRoute } from "@/modules/statistics/presentation/competition-rankings/competition-rankings-page.tsx";
import { preloadCompetitionRankings } from "@/modules/statistics/presentation/competition-rankings/competition-rankings-queries.ts";
import { DEFAULT_RANKING_KIND } from "@/modules/statistics/presentation/competition-rankings/competition-rankings-view.ts";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/orgs/$orgId/competitions/$competitionId/rankings")({
  validateSearch: z.object({ kind: rankingKindSchema.optional().catch(undefined) }),
  preloadStaleTime: 0,
  loader: ({ context, params }) => {
    preloadCompetitionRankings(context.queryClient, params);
  },
  head: localizedHead("pages.competition.rankings.title"),
  component: RankingsPage,
});

function RankingsPage() {
  const { orgId, competitionId } = Route.useParams();
  const { kind } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <CompetitionRankingsRoute
      competitionId={competitionId}
      onRankingKindChange={(next) =>
        void navigate({
          search: next === DEFAULT_RANKING_KIND ? {} : { kind: next },
          replace: true,
        })
      }
      organizationId={orgId}
      rankingKind={kind ?? DEFAULT_RANKING_KIND}
    />
  );
}
