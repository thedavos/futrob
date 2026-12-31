import { createFileRoute } from "@tanstack/react-router";
import { handleUploadCompetitionCover } from "./-competition-cover.handler.ts";

export const Route = createFileRoute(
  "/api/v1/organizations/$organizationId/competitions/covers/$creationKey",
)({
  server: {
    handlers: {
      PUT: ({ params, request }) => handleUploadCompetitionCover(request, params),
    },
  },
});
