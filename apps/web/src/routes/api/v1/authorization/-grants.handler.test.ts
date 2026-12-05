import { describe, expect, it } from "vite-plus/test";
import { FutrobApiError } from "@futrob/sdk";
import {
  handleDeleteAccessGrantRequest,
  handleListAccessGrantsRequest,
  handleUpsertAccessGrantRequest,
} from "./-grants.handler.ts";

const URL_BASE = "https://app.futrob.test/api/v1/authorization/grants";

describe("access grants BFF", () => {
  it("forwards the scoped query and returns the grants", async () => {
    const calls: unknown[] = [];
    const response = await handleListAccessGrantsRequest(
      new Request(
        `${URL_BASE}?organizationId=org-1&scopeType=organization&scopeId=org-1&targetActorId=actor-2`,
      ),
      {
        load: async (query) => {
          calls.push(query);
          return { grants: [] };
        },
      },
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ grants: [] });
    expect(calls).toEqual([
      {
        organizationId: "org-1",
        scopeType: "organization",
        scopeId: "org-1",
        targetActorId: "actor-2",
      },
    ]);
  });

  it("rejects a query without a scope", async () => {
    let calls = 0;
    const response = await handleListAccessGrantsRequest(
      new Request(`${URL_BASE}?organizationId=org-1`),
      {
        load: async () => {
          calls += 1;
          return { grants: [] };
        },
      },
    );

    expect(response.status).toBe(400);
    expect(calls).toBe(0);
  });

  it("preserves a product API denial", async () => {
    const response = await handleListAccessGrantsRequest(
      new Request(`${URL_BASE}?organizationId=org-1&scopeType=organization&scopeId=org-1`),
      {
        load: async () => {
          throw new FutrobApiError({
            status: 403,
            body: { code: "authorization.forbidden", messageKey: "errors.authorization.forbidden" },
          });
        },
      },
    );

    expect(response.status).toBe(403);
  });
});

const GRANT = {
  id: "grant-1",
  organizationId: "org-1",
  actorId: "actor-2",
  permission: "encounters.results.approve",
  effect: "allow",
  scopeType: "competition",
  scopeId: "comp-a",
  grantedByActorId: "actor-1",
  reason: null,
  createdAt: "2026-10-20T12:00:00.000Z",
  updatedAt: "2026-10-20T12:00:00.000Z",
} as const;

function put(body: unknown): Request {
  return new Request(URL_BASE, { method: "PUT", body: JSON.stringify(body) });
}

describe("access grant upsert BFF", () => {
  const input = {
    organizationId: "org-1",
    competitionId: "comp-a",
    targetActorId: "actor-2",
    permission: "encounters.results.approve",
    effect: "allow",
    scopeType: "competition",
    scopeId: "comp-a",
  } as const;

  it("forwards a valid grant and returns it", async () => {
    const calls: unknown[] = [];
    const response = await handleUpsertAccessGrantRequest(put(input), {
      upsert: async (body) => {
        calls.push(body);
        return GRANT;
      },
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(GRANT);
    expect(calls).toEqual([input]);
  });

  it("rejects a grant without a permission before calling the product API", async () => {
    let calls = 0;
    const { permission: _permission, ...withoutPermission } = input;
    const response = await handleUpsertAccessGrantRequest(put(withoutPermission), {
      upsert: async () => {
        calls += 1;
        return GRANT;
      },
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "api.validation_error" });
    expect(calls).toBe(0);
  });

  it("passes the product API denial through with its request id", async () => {
    const response = await handleUpsertAccessGrantRequest(put(input), {
      upsert: async () => {
        throw new FutrobApiError({
          status: 403,
          body: {
            code: "authorization.forbidden",
            messageKey: "errors.authorization.forbidden",
            requestId: "req-api-1",
          },
        });
      },
    });

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      code: "authorization.forbidden",
      requestId: "req-api-1",
    });
  });
});

describe("access grant revocation BFF", () => {
  it("forwards the grant scope and answers 204", async () => {
    const calls: unknown[] = [];
    const response = await handleDeleteAccessGrantRequest(
      new Request(`${URL_BASE}/grant-1?organizationId=org-1&competitionId=comp-a`, {
        method: "DELETE",
      }),
      {
        remove: async (query) => {
          calls.push(query);
        },
      },
    );

    expect(response.status).toBe(204);
    expect(calls).toEqual([{ organizationId: "org-1", competitionId: "comp-a" }]);
  });

  it("passes a missing grant through", async () => {
    const response = await handleDeleteAccessGrantRequest(
      new Request(`${URL_BASE}/grant-1?organizationId=org-1`, { method: "DELETE" }),
      {
        remove: async () => {
          throw new FutrobApiError({
            status: 404,
            body: {
              code: "authorization.grant_not_found",
              messageKey: "errors.authorization.grant_not_found",
            },
          });
        },
      },
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: "authorization.grant_not_found" });
  });
});
