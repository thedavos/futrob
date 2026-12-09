import { createFileRoute } from "@tanstack/react-router";
import { setActiveTeamRequestSchema } from "@futrob/api-contracts";
import { handleAuthenticatedBffWithBody } from "@/context/bff-route-handler.ts";

export const Route = createFileRoute("/api/v1/players/me/active-team")({
  server: {
    handlers: {
      PUT: ({ request }) =>
        handleAuthenticatedBffWithBody(request, {
          bodySchema: setActiveTeamRequestSchema,
          execute: ({ client }, body) => client.teams.setActiveTeam(body),
        }),
    },
  },
});
