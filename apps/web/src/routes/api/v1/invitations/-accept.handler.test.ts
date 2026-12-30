import { requestIdSchema } from "@futrob/api-contracts";
import { createFutrobClient, type FutrobClient } from "@futrob/sdk";
import { asActorId } from "@futrob/shared-kernel";
import { describe, expect, it, vi } from "vite-plus/test";
import { apiErrorResponse } from "@/shared/infrastructure/http/api-response.ts";
import { handleAcceptInvitationBff, type AcceptInvitationBffDeps } from "./-accept.handler.ts";

function makeClient(fetchImpl: typeof fetch): FutrobClient {
  return createFutrobClient({
    baseUrl: "https://api.futrob.test/v1",
    fetchImpl,
  });
}

function makeDeps(fetchImpl: typeof fetch): AcceptInvitationBffDeps {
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

describe("POST /api/v1/invitations/accept BFF handler", () => {
  it("forwards organization and competition redemptions to POST /v1/invitations/accept", async () => {
    const urls: string[] = [];
    const orgBody = {
      organizationId: "org-1",
      organizationName: "Liga Norte",
      role: "staff",
      competitionId: null,
      competitionName: null,
      competitionRole: null,
      destination: { kind: "organization", organizationId: "org-1" },
    };
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      urls.push(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      return Response.json(orgBody, { status: 200 });
    });

    const response = await handleAcceptInvitationBff(
      new Request("https://app.futrob.test/api/v1/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: "staff-token-1" }),
      }),
      makeDeps(fetchImpl),
    );

    expect(response.status).toBe(200);
    expect(urls).toEqual(["https://api.futrob.test/v1/invitations/accept"]);
    expect(await response.json()).toEqual(orgBody);
  });

  it("rejects empty or invalid bodies with 400 api.validation_error without calling the API", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const response = await handleAcceptInvitationBff(
      new Request("https://app.futrob.test/api/v1/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: "" }),
      }),
      makeDeps(fetchImpl),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "api.validation_error" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("propagates API 409/400 errors and preserves requestId", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      Response.json(
        {
          code: "organizations.invitation_revoked",
          messageKey: "errors.organizations.invitation_revoked",
          requestId: "22222222-2222-4222-8222-222222222222",
        },
        { status: 400 },
      ),
    );

    const response = await handleAcceptInvitationBff(
      new Request("https://app.futrob.test/api/v1/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: "revoked-token" }),
      }),
      makeDeps(fetchImpl),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      code: "organizations.invitation_revoked",
      requestId: "22222222-2222-4222-8222-222222222222",
    });
  });

  it("enforces rate limiting before calling the product API", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const response = await handleAcceptInvitationBff(
      new Request("https://app.futrob.test/api/v1/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: "rate-limited-token" }),
      }),
      {
        ...makeDeps(fetchImpl),
        enforce: async () => {
          const limited = apiErrorResponse(429, {
            code: "api.rate_limited",
            messageKey: "errors.api.rate_limited",
            retryAfterSeconds: 45,
          });
          limited.headers.set("Retry-After", "45");
          return limited;
        },
      },
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("45");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
