import { playerPlusQuerySchema, assignPlayerPlusSchema } from "@futrob/api-contracts";
import { createFileRoute } from "@tanstack/react-router";
import {
  createAuthenticatedProductApiClient,
  productApiBffErrorResponse,
  productApiBffErrorResponseForError,
} from "@/context/create-authenticated-product-api-client.ts";
import { jsonResponse } from "@/shared/infrastructure/http/api-response.ts";

export const Route = createFileRoute("/api/v1/billing/player-plus")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const parsed = playerPlusQuerySchema.safeParse(
            Object.fromEntries(new URL(request.url).searchParams),
          );
          if (!parsed.success)
            return jsonResponse(
              {
                code: "api.validation_error",
                messageKey: "errors.api.validation_error",
                details: { issues: parsed.error.issues },
              },
              400,
            );
          const { client } = await createAuthenticatedProductApiClient(request);
          return jsonResponse(
            await client.billing.getPlayerPlus(parsed.data.actorId, { signal: request.signal }),
          );
        } catch (error) {
          if (!(error instanceof Error)) return productApiBffErrorResponse({ kind: "unexpected" });
          return productApiBffErrorResponseForError(error);
        }
      },
      PUT: async ({ request }) => {
        try {
          const json: unknown = await request.json().catch(() => null);
          const parsed = assignPlayerPlusSchema.safeParse(json);
          if (!parsed.success) {
            return jsonResponse(
              {
                code: "api.validation_error",
                messageKey: "errors.api.validation_error",
                details: { issues: parsed.error.issues },
              },
              400,
            );
          }
          const { client } = await createAuthenticatedProductApiClient(request);
          return jsonResponse(
            await client.billing.assignPlayerPlus(parsed.data, {
              signal: request.signal,
            }),
          );
        } catch (error) {
          if (!(error instanceof Error)) return productApiBffErrorResponse({ kind: "unexpected" });
          return productApiBffErrorResponseForError(error);
        }
      },
    },
  },
});
