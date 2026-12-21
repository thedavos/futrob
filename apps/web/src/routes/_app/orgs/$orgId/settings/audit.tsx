import { createFileRoute } from "@tanstack/react-router";
import { AuditPageRoute } from "@/modules/organizations/presentation/audit/audit-page.tsx";
import { useWorkspaceSelection } from "@/shared/presentation/shell/use-workspace-selection.tsx";
import { organizationAuditSearchSchema } from "@/modules/organizations/presentation/audit/audit-search.ts";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/orgs/$orgId/settings/audit")({
  validateSearch: organizationAuditSearchSchema,
  head: localizedHead("pages.organization.audit.title"),
  component: OrganizationAuditRoute,
});
function OrganizationAuditRoute() {
  const { orgId } = Route.useParams();
  const { view, ...search } = Route.useSearch();
  const { selectorModel } = useWorkspaceSelection();
  const name = selectorModel.organizations.find((org) => org.organizationId === orgId)?.name;
  const navigate = Route.useNavigate();
  return (
    <AuditPageRoute
      key={orgId}
      organizationId={orgId}
      presentation={{
        name,
        grouped: view === "scope",
        onGroupChange: (grouped) =>
          void navigate({
            search: { ...search, view: grouped ? "scope" : undefined },
            replace: true,
            resetScroll: false,
          }),
      }}
      onSearchChange={(next, change) => {
        void navigate({ search: { ...next, view }, replace: true, resetScroll: change === "page" });
      }}
      search={search}
    />
  );
}
