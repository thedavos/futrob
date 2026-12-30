import { describe, expect, it } from "vite-plus/test";
import { FutrobApiError } from "@futrob/sdk";
import {
  AuthServiceMisconfiguredError,
  AuthServiceUnavailableError,
} from "@/modules/identity/server/auth-errors.ts";
import { BffRateLimitUnavailableError } from "@/shared/infrastructure/rate-limit/enforce-bff-rate-limit.ts";
import { productApiBffErrorResponseForError } from "./product-api-bff-error-response.ts";
import { ProductApiUnreachableError } from "./product-api-client.ts";

describe("productApiBffErrorResponse", () => {
  it("keeps the BFF request ID when the downstream error disagrees", async () => {
    const requestId = "74f18440-1a23-46a6-ad9b-e734889a3691";
    const error = new FutrobApiError({
      status: 502,
      body: {
        code: "game_data.ea_clubs_http_error",
        messageKey: "errors.game_data.ea_clubs_http_error",
        requestId: "90591463-291a-4025-ab8c-f646ffc7f1af",
      },
    });

    const response = productApiBffErrorResponseForError(error, requestId);

    expect(response.headers.get("x-request-id")).toBe(requestId);
    expect(await response.json()).toMatchObject({
      code: "game_data.ea_clubs_http_error",
      requestId,
    });
  });

  it("sanitizes unexpected BFF failures when correlation is active", async () => {
    const requestId = "6ac06d3e-105e-44d6-88b5-8955978b636b";

    const response = productApiBffErrorResponseForError(
      new Error("secret database detail"),
      requestId,
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      code: "api.unexpected_error",
      messageKey: "errors.api.unexpected_error",
      requestId,
    });
  });

  it.each([
    [
      "rate-limit infrastructure is unavailable",
      new BffRateLimitUnavailableError(),
      "api.rate_limit_unavailable",
      "errors.api.rate_limit_unavailable",
    ],
    [
      "the product API is unreachable",
      new ProductApiUnreachableError(),
      "product_api.unreachable",
      "errors.product_api.unreachable",
    ],
    [
      "the auth service is not configured",
      new AuthServiceMisconfiguredError({
        code: "auth.misconfigured",
        message: "FUTROB_AUTH_BASE_URL and AUTH_PROXY_SECRET are required",
      }),
      "auth.misconfigured",
      "errors.auth.misconfigured",
    ],
    [
      "the auth service is unreachable",
      new AuthServiceUnavailableError({
        code: "auth.unavailable",
        message: "Authentication service is unavailable",
      }),
      "auth.unavailable",
      "errors.auth.unavailable",
    ],
  ])("returns a sanitized 503 when %s", async (_name, error, code, messageKey) => {
    const requestId = "6128b21e-92a7-4dd7-b4df-5b044325203b";
    const response = productApiBffErrorResponseForError(error, requestId);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ code, messageKey, requestId });
  });

  it("sanitizes unexpected BFF failures without a request ID", async () => {
    const response = productApiBffErrorResponseForError(new Error("secret database detail"));

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      code: "api.unexpected_error",
      messageKey: "errors.api.unexpected_error",
    });
  });
});
