import { createFileRoute } from "@tanstack/react-router";
import { competitionLifecycleResponseSchema } from "@futrob/api-contracts";
import { handleAuthenticatedBff } from "@/context/bff-route-handler.ts";

export const Route = createFileRoute(
  "/api/v1/organizations/$organizationId/competitions/$competitionId/pause",
)({
  server: {
    handlers: {
      POST: ({ request, params }) =>
        handleAuthenticatedBff(request, {
          responseSchema: competitionLifecycleResponseSchema,
          execute: ({ client }) =>
            client.competitions.pause(params.organizationId, params.competitionId),
        }),
    },
  },
});
