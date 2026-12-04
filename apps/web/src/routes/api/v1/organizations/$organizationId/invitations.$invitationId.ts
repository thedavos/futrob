import { createFileRoute } from "@tanstack/react-router";
import { createAuthenticatedProductApiClient } from "@/context/create-authenticated-product-api-client.ts";
import { handleRevokeOrganizationInvitationRequest } from "./-organization-invitations.handler.ts";

export const Route = createFileRoute(
  "/api/v1/organizations/$organizationId/invitations/$invitationId",
)({
  server: {
    handlers: {
      DELETE: ({ request, params }) =>
        handleRevokeOrganizationInvitationRequest({
          revoke: async () => {
            const { client } = await createAuthenticatedProductApiClient(request);
            await client.organizations.revokeInvitation(
              params.organizationId,
              params.invitationId,
              { signal: request.signal },
            );
          },
        }),
    },
  },
});
