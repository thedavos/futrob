import { createFileRoute } from "@tanstack/react-router";
import { organizationActivitySearchSchema } from "@/modules/notifications/presentation/activity-filters.ts";
import { OrganizationActivityPage } from "@/modules/notifications/presentation/organization-activity-page.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/orgs/$orgId/activity")({
  head: localizedHead("activity.page.title"),
  validateSearch: organizationActivitySearchSchema,
  component: OrganizationActivityRoute,
});

function OrganizationActivityRoute() {
  const { orgId } = Route.useParams();
  const { filter = "all" } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <OrganizationActivityPage
      filter={filter}
      onFilterChange={(next) => {
        void navigate({
          search: { filter: next === "all" ? undefined : next },
          replace: true,
          resetScroll: false,
        });
      }}
      organizationId={orgId}
    />
  );
}
