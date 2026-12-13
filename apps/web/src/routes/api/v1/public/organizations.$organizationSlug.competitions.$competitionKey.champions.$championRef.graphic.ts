import { createFileRoute } from "@tanstack/react-router";
import { handlePublicResultGraphic } from "@/modules/public-portal/server/public-result-graphic.ts";

export const Route = createFileRoute(
  "/api/v1/public/organizations/$organizationSlug/competitions/$competitionKey/champions/$championRef/graphic",
)({
  server: {
    handlers: { GET: ({ request, params }) => handlePublicResultGraphic(request, params) },
  },
});
