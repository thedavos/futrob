import { createFileRoute } from "@tanstack/react-router";
import { handlePreviewInvitationBff } from "./-preview.handler.ts";

export const Route = createFileRoute("/api/v1/invitations/preview")({
  server: {
    handlers: {
      POST: ({ request }) => handlePreviewInvitationBff(request),
    },
  },
});
