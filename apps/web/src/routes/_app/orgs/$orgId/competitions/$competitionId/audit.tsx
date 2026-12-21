import { createFileRoute } from "@tanstack/react-router";
import { AuditPageRoute } from "@/modules/organizations/presentation/audit/audit-page.tsx";
import { competitionAuditSearchSchema } from "@/modules/organizations/presentation/audit/audit-search.ts";
import { useWorkspaceSelection } from "@/shared/presentation/shell/use-workspace-selection.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/orgs/$orgId/competitions/$competitionId/audit")({
  validateSearch: competitionAuditSearchSchema,
  head: localizedHead("pages.organization.audit.title"),
  component: CompetitionAuditRoute,
});
function CompetitionAuditRoute() {
  const { orgId, competitionId } = Route.useParams();
  const { view, ...search } = Route.useSearch();
  const { selection } = useWorkspaceSelection();
  const name =
    selection.kind === "competition" &&
    selection.competitionId === competitionId &&
    selection.organizationId === orgId
      ? selection.label
      : undefined;
  const navigate = Route.useNavigate();
  return (
    <AuditPageRoute
      key={`${orgId}:${competitionId}`}
      organizationId={orgId}
      presentation={{
        name,
        grouped: view === "resource",
        onGroupChange: (grouped) =>
          void navigate({
            search: { ...search, view: grouped ? "resource" : undefined },
            replace: true,
            resetScroll: false,
          }),
      }}
      competitionId={competitionId}
      onSearchChange={(next, change) => {
        void navigate({ search: { ...next, view }, replace: true, resetScroll: change === "page" });
      }}
      search={search}
    />
  );
}
