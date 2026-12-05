import { createFileRoute } from "@tanstack/react-router";
import {
  createAuthenticatedProductApiClient,
  productApiBffErrorResponse,
  productApiBffErrorResponseForError,
} from "@/context/create-authenticated-product-api-client.ts";
import {
  handleListAccessGrantsRequest,
  handleUpsertAccessGrantRequest,
} from "./-grants.handler.ts";

async function authenticatedClient(request: Request) {
  try {
    return (await createAuthenticatedProductApiClient(request)).client;
  } catch (error) {
    if (!(error instanceof Error)) return productApiBffErrorResponse({ kind: "unexpected" });
    return productApiBffErrorResponseForError(error);
  }
}

export const Route = createFileRoute("/api/v1/authorization/grants")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const client = await authenticatedClient(request);
        if (client instanceof Response) return client;
        return handleListAccessGrantsRequest(request, {
          load: (query) => client.authorization.listGrants(query, { signal: request.signal }),
        });
      },
      PUT: async ({ request }) => {
        const client = await authenticatedClient(request);
        if (client instanceof Response) return client;
        return handleUpsertAccessGrantRequest(request, {
          upsert: (input) => client.authorization.upsertGrant(input, { signal: request.signal }),
        });
      },
    },
  },
});
