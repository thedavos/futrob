import { createFileRoute } from "@tanstack/react-router";
import {
  createAuthenticatedProductApiClient,
  productApiBffErrorResponseForError,
} from "@/context/create-authenticated-product-api-client.ts";
import { jsonResponse } from "@/shared/infrastructure/http/api-response.ts";

export const Route = createFileRoute("/api/v1/players/me/plan/store")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!request.headers.get("authorization")?.startsWith("Bearer "))
          return new Response(null, { status: 401 });
        try {
          const { client } = await createAuthenticatedProductApiClient(request);
          return jsonResponse(await client.billing.openPlayerStore({ signal: request.signal }));
        } catch (error) {
          if (!(error instanceof Error)) throw error;
          return productApiBffErrorResponseForError(error);
        }
      },
    },
  },
});
