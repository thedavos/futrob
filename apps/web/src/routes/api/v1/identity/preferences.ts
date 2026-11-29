import { createFileRoute } from "@tanstack/react-router";
import {
  getActorPreferencesResponseSchema,
  saveActorPreferencesRequestSchema,
  saveActorPreferencesResponseSchema,
} from "@futrob/api-contracts";
import {
  handleAuthenticatedBff,
  handleAuthenticatedBffWithBody,
} from "@/context/bff-route-handler.ts";

export const Route = createFileRoute("/api/v1/identity/preferences")({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleAuthenticatedBff(request, {
          responseSchema: getActorPreferencesResponseSchema,
          execute: ({ client }) => client.identity.getActorPreferences(),
        }),
      PUT: ({ request }) =>
        handleAuthenticatedBffWithBody(request, {
          bodySchema: saveActorPreferencesRequestSchema,
          responseSchema: saveActorPreferencesResponseSchema,
          execute: ({ client }, body) => client.identity.saveActorPreferences(body),
        }),
    },
  },
});
