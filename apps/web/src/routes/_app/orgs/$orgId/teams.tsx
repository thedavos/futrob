import { createFileRoute } from "@tanstack/react-router";
import { teamsSearchSchema } from "@/modules/teams/presentation/organization-teams-model.ts";
import { useWorkspaceSelection } from "@/shared/presentation/shell/use-workspace-selection.tsx";
import { OrganizationTeamsPage } from "@/modules/teams/presentation/organization-teams-page.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/orgs/$orgId/teams")({
  validateSearch: teamsSearchSchema,
  head: localizedHead("pages.organization.teams.title"),
  component: OrganizationTeamsRoute,
});

function OrganizationTeamsRoute() {
  const { orgId } = Route.useParams();
  const { selectorModel } = useWorkspaceSelection();
  const organization = selectorModel.organizations.find((org) => org.organizationId === orgId);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <OrganizationTeamsPage
      organizationId={orgId}
      organizationName={organization?.name}
      search={search}
      onSearchChange={(next) => void navigate({ search: next, replace: true, resetScroll: false })}
    />
  );
}
