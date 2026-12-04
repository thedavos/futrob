import { createFileRoute } from "@tanstack/react-router";
import { OrganizationInvitationsRedirect } from "@/modules/organizations/presentation/organization-invitations-redirect.tsx";

export const Route = createFileRoute("/_app/orgs/$orgId/invitations")({
  head: () => ({ meta: [{ title: "Invitaciones | Futrob" }] }),
  component: InvitationsRoute,
});

function InvitationsRoute() {
  const { orgId } = Route.useParams();
  return <OrganizationInvitationsRedirect organizationId={orgId} />;
}
