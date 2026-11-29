import { createFileRoute } from "@tanstack/react-router";
import { getMyTeamsResponseSchema } from "@futrob/api-contracts";
import { handleAuthenticatedBff } from "@/context/bff-route-handler.ts";

export const Route = createFileRoute("/api/v1/players/me/teams")({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleAuthenticatedBff(request, {
          responseSchema: getMyTeamsResponseSchema,
          execute: ({ client }) => client.teams.getMyTeams(),
        }),
    },
  },
});
