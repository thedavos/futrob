import { createFileRoute } from "@tanstack/react-router";
import { publicOrganizationSlugSchema } from "@futrob/api-contracts";
import { createAnonymousProductApiClient } from "@/context/create-authenticated-product-api-client.ts";
import { servePublicMedia } from "@/modules/public-portal/server/public-media.ts";
import {
  getWorkerBindings,
  getWorkerWaitUntil,
} from "@/modules/identity/server/worker-bindings.ts";
import { workersDefaultCache } from "@/shared/infrastructure/http/public-read-cache.ts";

/** An organization's uploaded logo by its public slug (`publicOrganizationLogoPath`, #368). */
export const Route = createFileRoute("/media/public/organizations/$organizationSlug/logo")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const slug = publicOrganizationSlugSchema.safeParse(params.organizationSlug);
        if (!slug.success) return new Response(null, { status: 404 });
        const { MEDIA_BUCKET } = await getWorkerBindings();
        return servePublicMedia({
          bucket: MEDIA_BUCKET,
          request,
          cache: workersDefaultCache(),
          waitUntil: await getWorkerWaitUntil(),
          version: new URL(request.url).searchParams.get("v"),
          resolve: async () => {
            const { client } = await createAnonymousProductApiClient(request);
            return client.publicMedia.resolveOrganizationLogo(slug.data);
          },
        });
      },
    },
  },
});
