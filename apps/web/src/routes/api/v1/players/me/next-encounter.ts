import { createFileRoute } from "@tanstack/react-router";
import { getMyNextEncounterResponseSchema } from "@futrob/api-contracts";
import { handleAuthenticatedBff } from "@/context/bff-route-handler.ts";

export const Route = createFileRoute("/api/v1/players/me/next-encounter")({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleAuthenticatedBff(request, {
          responseSchema: getMyNextEncounterResponseSchema,
          execute: ({ client }) => client.teams.getMyNextEncounter(),
        }),
    },
  },
});
