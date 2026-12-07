import { createFileRoute } from "@tanstack/react-router";
import { OrganizationActivityPage } from "@/modules/notifications/presentation/organization-activity-page.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/orgs/$orgId/activity")({
  head: localizedHead("activity.page.title"),
  component: OrganizationActivityRoute,
});

function OrganizationActivityRoute() {
  const { orgId } = Route.useParams();
  return <OrganizationActivityPage organizationId={orgId} />;
}
