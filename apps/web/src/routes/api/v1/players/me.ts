import { createFileRoute } from "@tanstack/react-router";
import { getMyPlayerProfileResponseSchema } from "@futrob/api-contracts";
import { handleAuthenticatedBff } from "@/context/bff-route-handler.ts";

export const Route = createFileRoute("/api/v1/players/me")({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleAuthenticatedBff(request, {
          responseSchema: getMyPlayerProfileResponseSchema,
          execute: ({ client }) => client.teams.getMyProfile(),
        }),
    },
  },
});
