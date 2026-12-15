import { createFileRoute } from "@tanstack/react-router";
import { createAnonymousProductApiClient } from "@/context/create-authenticated-product-api-client.ts";
import { parsePortalRef } from "@/modules/public-portal/presentation/public-portal-model.ts";
import { servePublicMedia } from "@/modules/public-portal/server/public-media.ts";
import {
  getWorkerBindings,
  getWorkerWaitUntil,
} from "@/modules/identity/server/worker-bindings.ts";
import { workersDefaultCache } from "@/shared/infrastructure/http/public-read-cache.ts";

/** A competition's uploaded cover by its public address (`publicCompetitionCoverPath`, #368). */
export const Route = createFileRoute(
  "/media/public/organizations/$organizationSlug/competitions/$competitionKey/cover",
)({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const ref = parsePortalRef(params);
        if (!ref) return new Response(null, { status: 404 });
        const { MEDIA_BUCKET } = await getWorkerBindings();
        return servePublicMedia({
          bucket: MEDIA_BUCKET,
          request,
          cache: workersDefaultCache(),
          waitUntil: await getWorkerWaitUntil(),
          version: new URL(request.url).searchParams.get("v"),
          resolve: async () => {
            const { client } = await createAnonymousProductApiClient(request);
            return client.publicMedia.resolveCompetitionCover(ref);
          },
        });
      },
    },
  },
});
