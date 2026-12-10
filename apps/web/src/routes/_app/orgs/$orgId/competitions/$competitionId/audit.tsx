import { createFileRoute } from "@tanstack/react-router";
import { AuditPageRoute } from "@/modules/organizations/presentation/audit/audit-page.tsx";
import { auditSearchSchema } from "@/modules/organizations/presentation/audit/audit-search.ts";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/orgs/$orgId/competitions/$competitionId/audit")({
  validateSearch: auditSearchSchema,
  head: localizedHead("pages.organization.audit.title"),
  component: CompetitionAuditRoute,
});
function CompetitionAuditRoute() {
  const { orgId, competitionId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <AuditPageRoute
      key={`${orgId}:${competitionId}`}
      organizationId={orgId}
      competitionId={competitionId}
      onSearchChange={(next, change) => {
        void navigate({ search: next, replace: true, resetScroll: change === "page" });
      }}
      search={search}
    />
  );
}
