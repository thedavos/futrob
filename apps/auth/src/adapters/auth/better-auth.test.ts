import { describe, expect, it, vi } from "vite-plus/test";
import * as Sentry from "@sentry/node";
import { APIError } from "better-auth/api";
import type { Client } from "pg";
import type { ActorProvisionerPort } from "@futrob/identity";
import { CREDENTIAL_IDENTITY_PROVIDER } from "@futrob/identity";
import { applySentryEventPolicy, sentryV10DataCollection } from "@futrob/logger";
import { asActorId } from "@futrob/shared-kernel";
import { createAuthApp } from "../../app.ts";
import {
  createActorProvisioningHooks,
  createAuth,
  createAuthErrorHandler,
  SESSION_EXPIRES_IN_SECONDS,
  SESSION_UPDATE_AGE_SECONDS,
} from "./better-auth.ts";
import { createAuthDb } from "./database.ts";

describe("createActorProvisioningHooks", () => {
  it("provisions the domain actor before Better Auth creates a session", async () => {
    const ensureActorForSubject = vi.fn(async () => asActorId("actor-1"));
    const provisioner: ActorProvisionerPort = { ensureActorForSubject };
    const hooks = createActorProvisioningHooks(provisioner);

    await hooks.session.create.before({ userId: "user-1" });

    expect(ensureActorForSubject).toHaveBeenCalledWith({
      provider: CREDENTIAL_IDENTITY_PROVIDER,
      subject: "user-1",
    });
  });

  it("allows a later sign-in to retry failed provisioning", async () => {
    const ensureActorForSubject = vi
      .fn<ActorProvisionerPort["ensureActorForSubject"]>()
      .mockRejectedValueOnce(new Error("database unavailable"))
      .mockResolvedValue(asActorId("actor-1"));
    const hooks = createActorProvisioningHooks({ ensureActorForSubject });

    await expect(hooks.session.create.before({ userId: "user-1" })).rejects.toThrow(
      "database unavailable",
    );
    await expect(hooks.session.create.before({ userId: "user-1" })).resolves.toBeUndefined();
    expect(ensureActorForSubject).toHaveBeenCalledTimes(2);
  });
});

it("synchronizes contacts after session creation and after name or email updates", async () => {
  const events: string[] = [];
  const hooks = createActorProvisioningHooks(
    {
      ensureActorForSubject: async () => {
        events.push("provision");
        return asActorId("actor-1");
      },
    },
    {
      syncCredentialUser: async (userId) => {
        events.push(`contact:${userId}`);
      },
    },
  );
  await hooks.session.create.before({ userId: "user-1" });
  expect(events).toEqual(["provision"]);
  await hooks.session.create.after({ userId: "user-1" });
  expect(events).toEqual(["provision", "contact:user-1"]);
  await hooks.user.update.after({ id: "user-1" });
  expect(events).toEqual(["provision", "contact:user-1", "contact:user-1"]);
});

it("does not block sign-in when the contact projection fails and reports the defect", async () => {
  const reportDefect = vi.fn();
  const failure = new Error("projection unavailable");
  const hooks = createActorProvisioningHooks(
    { ensureActorForSubject: async () => asActorId("actor-1") },
    {
      syncCredentialUser: async () => {
        throw failure;
      },
    },
    reportDefect,
  );
  await expect(hooks.session.create.before({ userId: "user-1" })).resolves.toBeUndefined();
  await expect(hooks.session.create.after({ userId: "user-1" })).resolves.toBeUndefined();
  await expect(hooks.user.update.after({ id: "user-1" })).resolves.toBeUndefined();
  expect(reportDefect).toHaveBeenCalledTimes(2);
  expect(reportDefect).toHaveBeenCalledWith(failure);
});

describe("createAuthErrorHandler", () => {
  it("reports endpoint defects that Better Auth turns into HTTP 500", () => {
    const reportDefect = vi.fn();
    const handler = createAuthErrorHandler(reportDefect);
    const defect = new Error("SYNTHETIC_DB_FAILURE");
    handler.onError(defect);
    handler.onError(new APIError("INTERNAL_SERVER_ERROR"));
    expect(reportDefect).toHaveBeenCalledTimes(2);
    expect(reportDefect).toHaveBeenCalledWith(defect);
  });

  it("ignores expected client errors such as wrong credentials", () => {
    const reportDefect = vi.fn();
    const handler = createAuthErrorHandler(reportDefect);
    handler.onError(
      new APIError("UNAUTHORIZED", {
        code: "INVALID_EMAIL_OR_PASSWORD",
        message: "Invalid email or password",
      }),
    );
    handler.onError(new APIError("TOO_MANY_REQUESTS"));
    expect(reportDefect).not.toHaveBeenCalled();
  });
});

describe("HTTP session reads through Better Auth", () => {
  const timeout = "Connection terminated due to connection timeout";
  const poolTimeout = "timeout exceeded when trying to connect";

  it.each([
    { failureAt: "session", status: 200, reads: 2, limits: 1 },
    { failureAt: "session", status: 503, reads: 1, limits: 1, aborted: true },
    { failureAt: "session", status: 503, reads: 2, limits: 1, persistent: true },
    { failureAt: "session", status: 503, reads: 1, limits: 1, message: poolTimeout },
    {
      failureAt: "session",
      status: 500,
      reads: 1,
      limits: 1,
      message: "unexpected database failure",
    },
    { failureAt: "limiter", status: 200, reads: 1, limits: 2 },
    { failureAt: "limiter", status: 503, reads: 0, limits: 2, persistent: true },
    { failureAt: "limiter", status: 503, reads: 0, limits: 1, aborted: true },
    { failureAt: "limiter", status: 503, reads: 0, limits: 1, message: poolTimeout },
    { failureAt: "both", status: 503, reads: 1, limits: 2 },
  ])(
    "$failureAt failure returns $status after $limits limiter and $reads session reads (case %#)",
    async ({
      failureAt,
      status,
      reads,
      limits,
      message = timeout,
      persistent = false,
      aborted = false,
    }) => {
      const reportDefect = vi.fn();
      let limiterReads = 0;
      let limiterWrites = 0;
      const client = {
        query: async ({ text }: { text: string }) => {
          if (text.includes("auth_rate_limits")) {
            if (text.startsWith("select")) {
              limiterReads++;
              if (failureAt !== "session" && (persistent || limiterReads === 1))
                throw new Error(message);
            } else limiterWrites++;
          }
          const rows = text.includes("identity_subjects") ? [["actor-1"]] : [];
          return { rows, fields: [], rowCount: rows.length };
        },
      } as unknown as Client;
      const auth = createAuth({
        db: createAuthDb(client),
        env: {
          BETTER_AUTH_SECRET: "synthetic-secret-with-at-least-32-characters",
          BETTER_AUTH_URL: "http://localhost:8788",
          BETTER_AUTH_TRUSTED_ORIGINS: ["http://localhost:3000"],
        },
        clock: { now: () => new Date("2026-01-01T00:00:00Z") },
        ids: { generate: () => "id-1" },
        reportDefect,
      });
      const adapter = (await auth.$context).internalAdapter;
      const failure = new Error("Failed query", { cause: new Error(message) });
      const read = vi.spyOn(adapter, "findSession");
      if (failureAt !== "limiter") read.mockRejectedValueOnce(failure);
      if (persistent) read.mockRejectedValue(failure);
      else {
        const now = new Date("2026-01-01T00:00:00Z");
        read.mockResolvedValue({
          session: {
            id: "session-1",
            userId: "user-1",
            token: "synthetic-session",
            createdAt: now,
            updatedAt: now,
            expiresAt: new Date("2099-01-01T00:00:00Z"),
          },
          user: {
            id: "user-1",
            name: "Player",
            email: "player@example.test",
            emailVerified: true,
            createdAt: now,
            updatedAt: now,
          },
        });
      }
      const handleAuth = vi.fn((request: Request) => auth.handler(request));
      const app = createAuthApp({
        handleAuth,
        checkHealth: async () => true,
        clientIp: { trustedHeader: "x-real-ip" },
        reportDefect,
      });
      const response = await app.request("http://localhost:8788/api/auth/get-session", {
        headers: { authorization: "Bearer synthetic-session" },
        signal: aborted ? AbortSignal.abort() : undefined,
      });
      expect(response.status).toBe(status);
      expect(limiterReads).toBe(limits);
      expect(limiterWrites).toBe(reads ? 1 : 0);
      expect(read).toHaveBeenCalledTimes(reads);
      expect(handleAuth).toHaveBeenCalledOnce();
      if (status === 503) {
        expect(reportDefect).toHaveBeenCalledOnce();
        expect(response.headers.get("cache-control")).toBe("no-store");
        expect(await response.json()).toEqual({
          code: "auth.unavailable",
          messageKey: "errors.auth.unavailable",
        });
      }
      if (status === 200) {
        expect(await response.json()).toMatchObject({ user: { id: "user-1" }, actorId: "actor-1" });
        if (reads === 2) expect(read.mock.calls[1]).toEqual(read.mock.calls[0]);
      }
      expect(adapter.findSession).toBe(read);
    },
  );
});

describe("sign-in query defects", () => {
  const email = "synthetic-private@example.test";

  /** pg double: every `auth_users` query fails like a dropped connection. */
  function failingUserLookupClient() {
    return {
      query: async (query: string | { readonly text: string }) => {
        const text = typeof query === "string" ? query : query.text;
        if (text.includes("auth_users")) throw new Error("SYNTHETIC_CONNECTION_RESET");
        return { rows: [], fields: [], rowCount: 0 };
      },
    } as unknown as Client;
  }

  /** Real Sentry client with the production event policy and an in-memory transport. */
  function memorySentry() {
    const envelopes: string[] = [];
    const client = new Sentry.NodeClient({
      dsn: "https://public@sentry.invalid/1",
      integrations: [Sentry.linkedErrorsIntegration()],
      dataCollection: sentryV10DataCollection,
      beforeSend: (event, hint) => applySentryEventPolicy(event, hint),
      stackParser: (stack) =>
        stack
          .split("\n")
          .flatMap((line) => {
            const frame = /at (?:.*? \()?(.+?):(\d+):(\d+)\)?$/.exec(line.trim());
            return frame
              ? [{ filename: frame[1], lineno: Number(frame[2]), colno: Number(frame[3]) }]
              : [];
          })
          .reverse(),
      transport: (options) =>
        Sentry.createTransport(options, async (request) => {
          envelopes.push(String(request.body));
          return { statusCode: 200 };
        }),
    });
    client.init();
    return { client, envelopes };
  }

  it("captures the defect as HTTP 500 without the searched email", async () => {
    const sentry = memorySentry();
    let next = 0;
    const auth = createAuth({
      db: createAuthDb(failingUserLookupClient()),
      env: {
        BETTER_AUTH_SECRET: "synthetic-secret-with-at-least-32-characters",
        BETTER_AUTH_URL: "http://localhost:8788",
        BETTER_AUTH_TRUSTED_ORIGINS: ["http://localhost:3000"],
      },
      clock: { now: () => new Date("2026-01-01T00:00:00Z") },
      ids: { generate: () => `id-${(next += 1)}` },
      actorProvisioner: { ensureActorForSubject: async () => asActorId("actor-1") },
      reportDefect: (cause) => sentry.client.captureException(cause),
    });

    const response = await auth.handler(
      new Request("http://localhost:8788/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({ email, password: "synthetic-password" }),
      }),
    );
    await sentry.client.flush();

    expect(response.status).toBe(500);
    expect(sentry.envelopes).toHaveLength(1);
    const serialized = sentry.envelopes[0];
    expect(serialized).not.toContain(email);
    expect(serialized).toContain("auth_users");
    expect(serialized).toContain("params: [Filtered]");
    expect(serialized).toMatch(/"frames":\[\{[^\]]*better-auth\/dist\/api\/routes\/sign-in/);
  });

  it("configures an explicit 30-day sliding session lifetime", () => {
    const auth = createAuth({
      db: createAuthDb(failingUserLookupClient()),
      env: {
        BETTER_AUTH_SECRET: "synthetic-secret-with-at-least-32-characters",
        BETTER_AUTH_URL: "http://localhost:8788",
        BETTER_AUTH_TRUSTED_ORIGINS: ["http://localhost:3000"],
      },
      clock: { now: () => new Date("2026-01-01T00:00:00Z") },
      ids: { generate: () => "id-1" },
      actorProvisioner: { ensureActorForSubject: async () => asActorId("actor-1") },
      reportDefect: () => {},
    });

    expect(auth.options.session?.expiresIn).toBe(SESSION_EXPIRES_IN_SECONDS);
    expect(auth.options.session?.updateAge).toBe(SESSION_UPDATE_AGE_SECONDS);
    expect(SESSION_EXPIRES_IN_SECONDS).toBe(30 * 24 * 60 * 60);
    expect(SESSION_UPDATE_AGE_SECONDS).toBe(24 * 60 * 60);
  });
});
