import { createFileRoute } from "@tanstack/react-router";
import { organizationActivitySearchSchema } from "@/modules/notifications/presentation/activity-filters.ts";
import { OrganizationActivityPage } from "@/modules/notifications/presentation/organization-activity-page.tsx";
import { useWorkspaceSelection } from "@/shared/presentation/shell/use-workspace-selection.tsx";
import { useOrganizationCompetitionsQuery } from "@/modules/competitions/presentation/competition-queries.ts";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/orgs/$orgId/activity")({
  head: localizedHead("activity.page.title"),
  validateSearch: organizationActivitySearchSchema,
  component: OrganizationActivityRoute,
});

function OrganizationActivityRoute() {
  const { orgId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { selectorModel } = useWorkspaceSelection();
  const organization = selectorModel.organizations.find((item) => item.organizationId === orgId);
  const competitions = useOrganizationCompetitionsQuery(orgId);
  return (
    <OrganizationActivityPage
      key={orgId}
      organizationId={orgId}
      name={organization?.name}
      competitions={competitions.data?.competitions ?? []}
      search={search}
      onChange={(next) => void navigate({ search: next, replace: true, resetScroll: false })}
    />
  );
}
