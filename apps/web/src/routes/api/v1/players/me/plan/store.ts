import { storeCheckoutCommandSchema } from "@futrob/api-contracts";
import { createFileRoute } from "@tanstack/react-router";
import {
  createAuthenticatedProductApiClient,
  productApiBffErrorResponseForError,
} from "@/context/create-authenticated-product-api-client.ts";
import { jsonResponse } from "@/shared/infrastructure/http/api-response.ts";

async function playerStore({ request }: { request: Request }) {
  if (!request.headers.get("authorization")?.startsWith("Bearer "))
    return new Response(null, { status: 401 });
  try {
    const { client } = await createAuthenticatedProductApiClient(request);
    const options = { signal: request.signal };
    if (request.method === "POST")
      return jsonResponse(await client.billing.openPlayerStore(options));

    const body: unknown = await request.json().catch(() => null);
    const parsed = storeCheckoutCommandSchema.safeParse(body);
    if (!parsed.success)
      return jsonResponse(
        { code: "api.validation_error", messageKey: "errors.api.validation_error" },
        400,
      );
    return jsonResponse(await client.billing.playerStoreCheckout(parsed.data, options));
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    return productApiBffErrorResponseForError(error);
  }
}

export const Route = createFileRoute("/api/v1/players/me/plan/store")({
  server: { handlers: { POST: playerStore, PUT: playerStore } },
});
