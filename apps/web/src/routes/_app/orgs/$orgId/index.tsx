import { createFileRoute } from "@tanstack/react-router";
import { OrganizationHomePage } from "@/modules/organizations/presentation/organization-home-page.tsx";
import { organizationHomeSearchSchema } from "@/modules/organizations/presentation/organization-home-model.ts";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/orgs/$orgId/")({
  validateSearch: organizationHomeSearchSchema,
  head: localizedHead("player.home.title"),
  component: OrganizationHomeRoute,
});

function OrganizationHomeRoute() {
  const { orgId } = Route.useParams();
  return <OrganizationHomePage organizationId={orgId} />;
}
