import { createFileRoute } from "@tanstack/react-router";
import { handleAcceptInvitationBff } from "./-accept.handler.ts";

export const Route = createFileRoute("/api/v1/invitations/accept")({
  server: {
    handlers: {
      POST: ({ request }) => handleAcceptInvitationBff(request),
    },
  },
});
