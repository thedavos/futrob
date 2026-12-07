import { createFileRoute } from "@tanstack/react-router";
import { OrganizationMembersPage } from "@/modules/organizations/presentation/organization-members-page.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/orgs/$orgId/settings/members")({
  head: localizedHead("pages.organization.members.title"),
  component: MembersPage,
});

function MembersPage() {
  const { orgId } = Route.useParams();
  return <OrganizationMembersPage organizationId={orgId} />;
}
