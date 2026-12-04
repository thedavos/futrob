import { createFileRoute } from "@tanstack/react-router";
import { createAuthenticatedProductApiClient } from "@/context/create-authenticated-product-api-client.ts";
import {
  handleGetEncounterProviderSync,
  handleRequestEncounterProviderSync,
} from "@/modules/game-data/server/encounter-provider-sync.ts";
import { getWorkerBindings } from "@/modules/identity/server/worker-bindings.ts";
import { captureWorkerError } from "@/observability/sentry.ts";

export const Route = createFileRoute("/api/v1/encounters/$encounterId/provider-sync")({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        handleGetEncounterProviderSync(request, params, (incoming) =>
          createAuthenticatedProductApiClient(incoming),
        ),
      POST: ({ request, params }) =>
        handleRequestEncounterProviderSync(request, params, {
          connect: (incoming) => createAuthenticatedProductApiClient(incoming),
          getQueue: async () => (await getWorkerBindings()).JOB_QUEUE,
          report: (cause) => captureWorkerError(cause, { job: "publish_provider_sync" }),
        }),
    },
  },
});
