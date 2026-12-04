import { describe, expect, it } from "vite-plus/test";
import { FutrobApiError } from "@futrob/sdk";
import type { ListOrganizationInvitationsQuery } from "@futrob/api-contracts";
import {
  handleListOrganizationInvitationsRequest,
  handleRevokeOrganizationInvitationRequest,
} from "./-organization-invitations.handler.ts";

const URL = "https://app.futrob.test/api/v1/organizations/org-1/invitations";

const invitation = {
  id: "invitation-1",
  role: "member" as const,
  email: null,
  status: "revoked" as const,
  redeemPolicy: "multi" as const,
  maxRedemptions: 10,
  redeemedCount: 2,
  createdAt: "2026-10-01T12:00:00.000Z",
  expiresAt: "2026-10-31T12:00:00.000Z",
};

function apiError(status: number, code: string): FutrobApiError {
  return new FutrobApiError({ status, body: { code, messageKey: `errors.${code}` } });
}

describe("organization invitations BFF", () => {
  it("forwards the requested status and returns the listing", async () => {
    const queries: ListOrganizationInvitationsQuery[] = [];
    const response = await handleListOrganizationInvitationsRequest(
      new Request(`${URL}?status=revoked`),
      {
        list: async (query) => {
          queries.push(query);
          return { invitations: [invitation], nextCursor: "page-2" };
        },
      },
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ invitations: [invitation], nextCursor: "page-2" });
    expect(queries).toEqual([{ status: "revoked" }]);
  });

  it("forwards the cursor of the next page", async () => {
    const queries: ListOrganizationInvitationsQuery[] = [];
    await handleListOrganizationInvitationsRequest(
      new Request(`${URL}?status=pending&cursor=${encodeURIComponent("page+2/=")}`),
      {
        list: async (query) => {
          queries.push(query);
          return { invitations: [], nextCursor: null };
        },
      },
    );

    expect(queries).toEqual([{ status: "pending", cursor: "page+2/=" }]);
  });

  it.each(["", "?status=cancelled"])(
    "rejects a missing or unknown status %s without calling the product API",
    async (search) => {
      let calls = 0;
      const response = await handleListOrganizationInvitationsRequest(
        new Request(`${URL}${search}`),
        {
          list: async () => {
            calls += 1;
            return { invitations: [], nextCursor: null };
          },
        },
      );

      expect(response.status).toBe(400);
      expect(calls).toBe(0);
    },
  );

  it("preserves a refusal to list", async () => {
    const response = await handleListOrganizationInvitationsRequest(
      new Request(`${URL}?status=pending`),
      {
        list: async () => {
          throw apiError(403, "organizations.authorization_forbidden");
        },
      },
    );

    expect(response.status).toBe(403);
  });

  it("answers a revoke with an empty 204", async () => {
    let revoked = 0;
    const response = await handleRevokeOrganizationInvitationRequest({
      revoke: async () => {
        revoked += 1;
      },
    });

    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    expect(revoked).toBe(1);
  });

  it("preserves the conflict when the invitation was already decided", async () => {
    const response = await handleRevokeOrganizationInvitationRequest({
      revoke: async () => {
        throw apiError(409, "organizations.invitation_already_decided");
      },
    });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      code: "organizations.invitation_already_decided",
    });
  });
});
