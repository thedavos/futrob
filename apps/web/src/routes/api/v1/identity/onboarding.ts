import { createFileRoute } from "@tanstack/react-router";
import { saveOnboardingProgressRequestSchema } from "@futrob/api-contracts";
import {
  handleAuthenticatedBff,
  handleAuthenticatedBffWithBody,
} from "@/context/bff-route-handler.ts";

export const Route = createFileRoute("/api/v1/identity/onboarding")({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleAuthenticatedBff(request, {
          execute: ({ client }) => client.identity.getOnboardingStatus(),
        }),
      PATCH: ({ request }) =>
        handleAuthenticatedBffWithBody(request, {
          bodySchema: saveOnboardingProgressRequestSchema,
          execute: ({ client }, body) => client.identity.saveOnboardingProgress(body),
        }),
    },
  },
});
