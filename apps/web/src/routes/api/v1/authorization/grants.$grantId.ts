import { createFileRoute } from "@tanstack/react-router";
import { createAuthenticatedProductApiClient } from "@/context/create-authenticated-product-api-client.ts";
import { handleDeleteAccessGrantRequest } from "./-grants.handler.ts";

export const Route = createFileRoute("/api/v1/authorization/grants/$grantId")({
  server: {
    handlers: {
      DELETE: ({ request, params }) =>
        handleDeleteAccessGrantRequest(request, {
          remove: async ({ reason, ...scope }) => {
            const { client } = await createAuthenticatedProductApiClient(request);
            await client.authorization.deleteGrant(params.grantId, scope, reason, {
              signal: request.signal,
            });
          },
        }),
    },
  },
});
