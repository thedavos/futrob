import { createFileRoute } from "@tanstack/react-router";
import { OrganizationInvitationsRedirect } from "@/modules/organizations/presentation/organization-invitations-redirect.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/orgs/$orgId/invitations")({
  head: localizedHead("organizations.members.invitations.title"),
  component: InvitationsRoute,
});

function InvitationsRoute() {
  const { orgId } = Route.useParams();
  return <OrganizationInvitationsRedirect organizationId={orgId} />;
}
