import { asActorId } from "@futrob/shared-kernel";
import { describe, expect, it, vi } from "vite-plus/test";
import { z } from "zod";
import { AuthUnauthenticatedError } from "@/modules/identity/server/auth-errors.ts";
import {
  handleAuthenticatedBff,
  handleAuthenticatedBffWithBody,
  type AuthenticatedBffContext,
} from "./bff-route-handler.ts";

function fakeContext(requestId = "req-1"): AuthenticatedBffContext {
  return {
    actorId: asActorId("actor-1"),
    userName: "Alex",
    requestId,
    client: {} as AuthenticatedBffContext["client"],
  };
}

describe("bff-route-handler", () => {
  it("authenticates, validates response schema, and returns JSON", async () => {
    const response = await handleAuthenticatedBff(
      new Request("http://localhost:3000/api/v1/players/me"),
      {
        responseSchema: z.object({ ok: z.boolean() }),
        status: 201,
        execute: async () => ({ ok: true }),
      },
      { createClient: async () => fakeContext() },
    );

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({ ok: true });
  });

  it("maps auth and unexpected errors through the BFF error boundary", async () => {
    const unauth = await handleAuthenticatedBff(
      new Request("http://localhost:3000/api/v1/players/me"),
      {
        responseSchema: z.object({ ok: z.boolean() }),
        execute: async () => ({ ok: true }),
      },
      {
        createClient: async () => {
          throw new AuthUnauthenticatedError();
        },
      },
    );
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get("cache-control")).toBe("no-store");
  });

  it("rejects unauthenticated requests with 401 before validating the JSON body", async () => {
    const execute = vi.fn();
    const unauth = await handleAuthenticatedBffWithBody(
      new Request("http://localhost:3000/api/v1/players/me/active-team", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ teamId: 123 }),
      }),
      {
        bodySchema: z.object({ teamId: z.string().min(1) }),
        responseSchema: z.object({ ok: z.boolean() }),
        execute,
      },
      {
        createClient: async () => {
          throw new AuthUnauthenticatedError();
        },
      },
    );
    expect(unauth.status).toBe(401);
    expect(execute).not.toHaveBeenCalled();
  });

  it("validates JSON body with no-store 400 before calling execute", async () => {
    const execute = vi.fn(async () => ({ ok: true }));
    const response = await handleAuthenticatedBffWithBody(
      new Request("http://localhost:3000/api/v1/players/me/active-team", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ teamId: 123 }),
      }),
      {
        bodySchema: z.object({ teamId: z.string().min(1) }),
        responseSchema: z.object({ ok: z.boolean() }),
        execute,
      },
      { createClient: async () => fakeContext() },
    );

    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(execute).not.toHaveBeenCalled();
    await expect(response.json()).resolves.toMatchObject({
      code: "api.validation_error",
      details: { issues: expect.any(Array) },
    });
  });

  it("omits validation issue details when includeValidationIssues is false", async () => {
    const response = await handleAuthenticatedBffWithBody(
      new Request("http://localhost:3000/api/v1/identity/account/deletion", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
      {
        bodySchema: z.object({ password: z.string().min(1) }),
        responseSchema: z.object({ ok: z.boolean() }),
        includeValidationIssues: false,
        execute: async () => ({ ok: true }),
      },
      { createClient: async () => fakeContext() },
    );

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body).toMatchObject({ code: "api.validation_error" });
    expect("details" in body).toBe(false);
  });
});
