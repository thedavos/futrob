import { createFileRoute } from "@tanstack/react-router";
import { handlePublicCompetitionExploreRequest } from "./-explore.handler.ts";

/** Signed-out landing list of open, listed competitions (no actor), limited per IP. */
export const Route = createFileRoute("/api/v1/public/competitions/explore")({
  server: {
    handlers: {
      GET: ({ request }) => handlePublicCompetitionExploreRequest(request),
    },
  },
});
