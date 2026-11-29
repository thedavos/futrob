import { createFileRoute } from "@tanstack/react-router";
import { setActiveTeamRequestSchema, setActiveTeamResponseSchema } from "@futrob/api-contracts";
import { handleAuthenticatedBffWithBody } from "@/context/bff-route-handler.ts";

export const Route = createFileRoute("/api/v1/players/me/active-team")({
  server: {
    handlers: {
      PUT: ({ request }) =>
        handleAuthenticatedBffWithBody(request, {
          bodySchema: setActiveTeamRequestSchema,
          responseSchema: setActiveTeamResponseSchema,
          execute: ({ client }, body) => client.teams.setActiveTeam(body),
        }),
    },
  },
});
