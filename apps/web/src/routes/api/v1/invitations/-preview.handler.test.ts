import { requestIdSchema } from "@futrob/api-contracts";
import { createFutrobClient, type FutrobClient } from "@futrob/sdk";
import { asActorId } from "@futrob/shared-kernel";
import { describe, expect, it, vi } from "vite-plus/test";
import { apiErrorResponse } from "@/shared/infrastructure/http/api-response.ts";
import { handlePreviewInvitationBff, type PreviewInvitationBffDeps } from "./-preview.handler.ts";

function makeClient(fetchImpl: typeof fetch): FutrobClient {
  return createFutrobClient({
    baseUrl: "https://api.futrob.test/v1",
    fetchImpl,
  });
}

function makeDeps(fetchImpl: typeof fetch): PreviewInvitationBffDeps {
  return {
    authenticate: async () => ({
      actorId: asActorId("actor-1"),
      userName: null,
      client: makeClient(fetchImpl),
      requestId: requestIdSchema.parse("11111111-1111-4111-8111-111111111111"),
    }),
    enforce: async () => undefined,
  };
}

describe("POST /api/v1/invitations/preview BFF handler", () => {
  it("forwards invitation preview to POST /v1/invitations/preview", async () => {
    const urls: string[] = [];
    const payload = {
      kind: "organization",
      organizationId: "org-1",
      organizationName: "Liga Norte",
      role: "staff",
      expiresAt: "2026-12-31T00:00:00.000Z",
    };
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      urls.push(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      return Response.json(payload, { status: 200 });
    });

    const response = await handlePreviewInvitationBff(
      new Request("https://app.futrob.test/api/v1/invitations/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: "staff-token-1" }),
      }),
      makeDeps(fetchImpl),
    );

    expect(response.status).toBe(200);
    expect(urls).toEqual(["https://api.futrob.test/v1/invitations/preview"]);
    expect(await response.json()).toEqual(payload);
  });

  it("enforces rate limiting and validates request bodies", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const invalid = await handlePreviewInvitationBff(
      new Request("https://app.futrob.test/api/v1/invitations/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: "" }),
      }),
      makeDeps(fetchImpl),
    );
    expect(invalid.status).toBe(400);

    const limited = await handlePreviewInvitationBff(
      new Request("https://app.futrob.test/api/v1/invitations/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: "staff-token-1" }),
      }),
      {
        ...makeDeps(fetchImpl),
        enforce: async () =>
          apiErrorResponse(429, {
            code: "api.rate_limited",
            messageKey: "errors.api.rate_limited",
          }),
      },
    );
    expect(limited.status).toBe(429);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
