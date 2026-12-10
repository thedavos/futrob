import { createFileRoute } from "@tanstack/react-router";
import {
  competitionDisputesSearchSchema,
  disputeFiltersFromSearch,
  disputeSearchFromFilters,
} from "@/modules/results/presentation/competition-disputes-filters.ts";
import { CompetitionDisputesRoute } from "@/modules/results/presentation/competition-disputes-page.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/orgs/$orgId/competitions/$competitionId/disputes")({
  validateSearch: competitionDisputesSearchSchema,
  head: localizedHead("pages.competition.disputes.title"),
  component: DisputesPage,
});

function DisputesPage() {
  const { orgId, competitionId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <CompetitionDisputesRoute
      competitionId={competitionId}
      filters={disputeFiltersFromSearch(search)}
      onFiltersChange={(next) => {
        void navigate({
          replace: true,
          resetScroll: false,
          search: disputeSearchFromFilters(next),
        });
      }}
      organizationId={orgId}
    />
  );
}
