import { createFileRoute } from "@tanstack/react-router";
import { OrganizationSettingsPage } from "@/modules/organizations/presentation/organization-settings-page.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/orgs/$orgId/settings/")({
  head: localizedHead("pages.organization.settings.title"),
  component: OrganizationSettingsRoute,
});

function OrganizationSettingsRoute() {
  const { orgId } = Route.useParams();
  return <OrganizationSettingsPage organizationId={orgId} />;
}
