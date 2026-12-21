import { playerOptInSchema, playerPaymentCommandSchema } from "@futrob/api-contracts";
import { createFileRoute } from "@tanstack/react-router";
import {
  createAuthenticatedProductApiClient,
  productApiBffErrorResponse,
  productApiBffErrorResponseForError,
} from "@/context/create-authenticated-product-api-client.ts";
import { jsonResponse } from "@/shared/infrastructure/http/api-response.ts";

export const Route = createFileRoute("/api/v1/players/me/plan")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const { client } = await createAuthenticatedProductApiClient(request);
          return jsonResponse(
            await client.billing.getPlayerPlan({
              signal: request.signal,
            }),
          );
        } catch (error) {
          if (!(error instanceof Error)) return productApiBffErrorResponse({ kind: "unexpected" });
          return productApiBffErrorResponseForError(error);
        }
      },
      POST: async ({ request }) => {
        try {
          if (
            !request.headers.get("content-type")?.startsWith("application/json") ||
            (request.headers.has("origin") &&
              request.headers.get("origin") !== new URL(request.url).origin)
          )
            return new Response(null, { status: 403 });
          const json: unknown = await request.json().catch(() => null);
          const parsed = playerPaymentCommandSchema.safeParse(json);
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
          // Replace all browser-supplied provenance. CF-Connecting-IP is trusted only on Workers.
          if (parsed.data.action === "checkout") {
            parsed.data.clientIp =
              "cf" in request ? (request.headers.get("cf-connecting-ip") ?? undefined) : undefined;
            parsed.data.userAgent = request.headers.get("user-agent")?.slice(0, 384);
          }
          const { client } = await createAuthenticatedProductApiClient(request);
          return jsonResponse(
            await client.billing.playerPayment(parsed.data, {
              signal: request.signal,
            }),
          );
        } catch (error) {
          if (!(error instanceof Error)) return productApiBffErrorResponse({ kind: "unexpected" });
          return productApiBffErrorResponseForError(error);
        }
      },
      PUT: async ({ request }) => {
        try {
          const json: unknown = await request.json().catch(() => null);
          const parsed = playerOptInSchema.safeParse(json);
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
            await client.billing.setPlayerOptIn(parsed.data.enabled, {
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
