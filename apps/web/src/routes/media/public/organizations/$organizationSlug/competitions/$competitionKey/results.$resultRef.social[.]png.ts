import { createFileRoute } from "@tanstack/react-router";
import { handlePublicResultGraphic } from "@/modules/public-portal/server/public-result-graphic.ts";

// Crawlers may fetch this public image without opening the private /api/ namespace.
export const Route = createFileRoute(
  "/media/public/organizations/$organizationSlug/competitions/$competitionKey/results/$resultRef/social.png",
)({
  server: {
    handlers: {
      GET: ({ request, params }) => handlePublicResultGraphic(request, params, "social"),
    },
  },
});
