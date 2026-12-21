import { createFileRoute } from "@tanstack/react-router";
import { OrganizationCompetitionsPage } from "@/modules/competitions/presentation/organization-competitions-page.tsx";
import { organizationCompetitionsSearchSchema } from "@/modules/competitions/presentation/organization-competitions-search.ts";

import { useWorkspaceSelection } from "@/shared/presentation/shell/use-workspace-selection.tsx";

export const Route = createFileRoute("/_app/orgs/$orgId/competitions/")({
  validateSearch: organizationCompetitionsSearchSchema,
  component: OrganizationCompetitionsRoute,
});

function OrganizationCompetitionsRoute() {
  const { orgId } = Route.useParams();
  const { selectorModel } = useWorkspaceSelection();
  const organization = selectorModel.organizations.find((org) => org.organizationId === orgId);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <OrganizationCompetitionsPage
      onSearchChange={(next) => {
        void navigate({
          search: next,
          replace: true,
          resetScroll: false,
        });
      }}
      organizationId={orgId}
      organizationName={organization?.name}
      search={search}
    />
  );
}
