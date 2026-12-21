import { createFileRoute } from "@tanstack/react-router";
import { CompetitionSanctionsRoute } from "@/modules/competitions/presentation/sanctions/competition-sanctions-page.tsx";
import { sanctionSearchSchema } from "@/modules/competitions/presentation/sanctions/sanction-search.ts";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/orgs/$orgId/competitions/$competitionId/sanctions")({
  validateSearch: sanctionSearchSchema,
  head: localizedHead("pages.competition.sanctions.title"),
  component: SanctionsPage,
});

function SanctionsPage() {
  const { orgId, competitionId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <CompetitionSanctionsRoute
      key={`${orgId}:${competitionId}`}
      filters={{
        search,
        onSearchChange: (next) =>
          void navigate({ search: next, replace: true, resetScroll: false }),
      }}
      competitionId={competitionId}
      organizationId={orgId}
    />
  );
}
