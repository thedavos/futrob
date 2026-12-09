import { createFileRoute } from "@tanstack/react-router";
import { handleAuthenticatedBff } from "@/context/bff-route-handler.ts";

export const Route = createFileRoute(
  "/api/v1/organizations/$organizationId/competitions/$competitionId/resume",
)({
  server: {
    handlers: {
      POST: ({ request, params }) =>
        handleAuthenticatedBff(request, {
          execute: ({ client }) =>
            client.competitions.resume(params.organizationId, params.competitionId),
        }),
    },
  },
});
