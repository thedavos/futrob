import { EmailSendFailed, type EmailMessage, type EmailSenderPort } from "@futrob/notifications";
import { asActorId, err, ok } from "@futrob/shared-kernel";
import { describe, expect, it } from "vite-plus/test";
import { createApp } from "@/app.ts";
import type { CorrelationLogEntry } from "@/context/request-correlation.ts";
import { createModules } from "@/di/create-modules.ts";
import {
  InMemoryAccountDeletionRepository,
  InMemoryCredentialVerifier,
} from "@/adapters/identity/account-deletion.repositories.ts";
import { InMemoryActorContactReader } from "@/adapters/identity/actor-contact.reader.ts";
import { InMemoryEmailSender } from "@/adapters/notifications/in-memory-email-sender.ts";
import {
  buildAppWithModules,
  INTERNAL_JOB_SECRET,
  serviceHeaders,
  stubFetch,
} from "@/http/http-app.harness.ts";
import { createBackgroundTasks } from "@/utils/background-tasks.ts";

const PATH = "/v1/identity/account/deletion";
const RUN_PATH = "/v1/internal/identity/account-deletion/run";

function appWithPassword(actorId: string, password: string) {
  const { app, modules } = buildAppWithModules(stubFetch);
  const credentials = modules.accountDeletion.credentials;
  if (!(credentials instanceof InMemoryCredentialVerifier)) throw new Error("expected memory");
  credentials.passwords.set(asActorId(actorId), password);
  return app;
}

function requestDeletion(app: ReturnType<typeof appWithPassword>, password: string) {
  return app.request(PATH, {
    method: "POST",
    headers: serviceHeaders("actor-a"),
    body: JSON.stringify({ password }),
  });
}

describe("apps/api http account deletion", () => {
  it("requires an authenticated actor", async () => {
    const app = appWithPassword("actor-a", "secret-pass");

    expect((await app.request(PATH)).status).toBe(401);
    expect((await app.request(PATH, { method: "DELETE" })).status).toBe(401);
  });

  it("refuses a wrong password with 403 so the client stays signed in", async () => {
    const app = appWithPassword("actor-a", "secret-pass");

    const res = await requestDeletion(app, "guess");

    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "identity.reauthentication_failed" });
    const status = await app.request(PATH, { headers: serviceHeaders("actor-a") });
    expect(await status.json()).toEqual({ deletion: { status: "active" }, blockers: [] });
  });

  it("schedules once, keeps the date when repeated, and cancels back to active", async () => {
    const app = appWithPassword("actor-a", "secret-pass");

    const first = await requestDeletion(app, "secret-pass");
    expect(first.status).toBe(200);
    const scheduled = (await first.json()) as {
      deletion: { status: string; requestedAt: string; scheduledFor: string };
    };
    expect(scheduled).toMatchObject({ deletion: { status: "scheduled" }, blockers: [] });
    const requestedAt = Date.parse(scheduled.deletion.requestedAt);
    expect(Date.parse(scheduled.deletion.scheduledFor) - requestedAt).toBe(30 * 86_400_000);

    const again = await requestDeletion(app, "secret-pass");
    expect(await again.json()).toEqual(scheduled);
    const other = await app.request(PATH, { headers: serviceHeaders("actor-b") });
    expect(await other.json()).toEqual({ deletion: { status: "active" }, blockers: [] });

    const cancelled = await app.request(PATH, {
      method: "DELETE",
      headers: serviceHeaders("actor-a"),
    });
    expect(cancelled.status).toBe(200);
    expect(await cancelled.json()).toEqual({ deletion: { status: "active" }, blockers: [] });
  });

  it("answers 404 for a deleted account instead of reporting it active", async () => {
    const { app, modules } = buildAppWithModules(stubFetch);
    const accounts = modules.accountDeletion.accounts;
    if (!(accounts instanceof InMemoryAccountDeletionRepository))
      throw new Error("expected memory");
    accounts.states.set(asActorId("actor-a"), {
      kind: "deleted",
      deletedAt: new Date("2026-12-10T09:00:00.000Z"),
    });

    for (const method of ["GET", "DELETE"]) {
      const res = await app.request(PATH, { method, headers: serviceHeaders("actor-a") });
      expect(res.status).toBe(404);
      expect(await res.json()).toMatchObject({ code: "identity.account_deleted" });
    }
  });

  it("answers 409 to a cancel that arrives after the erasure started", async () => {
    const { app, modules } = buildAppWithModules(stubFetch);
    const accounts = modules.accountDeletion.accounts;
    if (!(accounts instanceof InMemoryAccountDeletionRepository))
      throw new Error("expected memory");
    const actorId = asActorId("actor-a");
    accounts.states.set(actorId, {
      kind: "scheduled",
      requestedAt: new Date("2026-11-10T09:00:00.000Z"),
      scheduledFor: new Date("2026-12-10T09:00:00.000Z"),
    });
    accounts.erasing.add(actorId);

    const res = await app.request(PATH, { method: "DELETE", headers: serviceHeaders("actor-a") });

    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "identity.account_deletion_in_progress" });
    expect((await accounts.findState(actorId)).kind).toBe("scheduled");
  });

  it("runs the job only with the internal secret and finds nothing due early", async () => {
    const app = appWithPassword("actor-a", "secret-pass");
    await requestDeletion(app, "secret-pass");

    expect((await app.request(RUN_PATH, { method: "POST" })).status).toBe(401);
    const run = await app.request(RUN_PATH, {
      method: "POST",
      headers: { Authorization: `Bearer ${INTERNAL_JOB_SECRET}` },
    });
    expect(run.status).toBe(200);
    expect(await run.json()).toEqual({
      deleted: 0,
      postponed: 0,
      revocationsFailed: 0,
      erasuresFailed: 0,
    });
  });

  it("isolates BFF_SERVICE_SECRET from INTERNAL_JOB_SECRET across actor and cron routes", async () => {
    const modules = createModules({
      fetcher: stubFetch,
      eaClubsBaseUrl: "https://proclubs.ea.com/api/fc",
      pool: undefined,
    });
    const app = createApp({
      modules,
      checkDbHealth: () => Promise.resolve("skipped"),
      bffServiceSecret: "bff-only-secret",
      internalJobSecret: "cron-only-secret",
      correlationLogger: { info: () => {}, error: () => {} },
    });

    // Cron secret cannot access actor routes; BFF secret can.
    expect(
      (
        await app.request(PATH, {
          headers: { Authorization: "Bearer cron-only-secret", "X-Futrob-Actor-Id": "actor-a" },
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await app.request(PATH, {
          headers: { Authorization: "Bearer bff-only-secret", "X-Futrob-Actor-Id": "actor-a" },
        })
      ).status,
    ).toBe(200);

    // BFF secret cannot trigger cron jobs; cron secret can.
    expect(
      (
        await app.request(RUN_PATH, {
          method: "POST",
          headers: { Authorization: "Bearer bff-only-secret" },
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await app.request(RUN_PATH, {
          method: "POST",
          headers: { Authorization: "Bearer cron-only-secret" },
        })
      ).status,
    ).toBe(200);
  });

  it("handles signed-out account deletion uniformly without enumeration and schedules only after email token confirmation", async () => {
    const sender = new InMemoryEmailSender();
    const modules = createModules({
      fetcher: stubFetch,
      eaClubsBaseUrl: "https://proclubs.ea.com/api/fc",
      pool: undefined,
      email: { sender, webBaseUrl: "https://futrob.com" },
      mobileStore: { status: async () => ({ sandbox: true, active: true, renewalPending: true }) },
    });
    expect(
      await modules.billing.playerPlus.openStore(asActorId("actor-public"), true),
    ).toMatchObject({ active: true });
    const contacts = modules.identity.contacts;
    if (!(contacts instanceof InMemoryActorContactReader)) throw new Error("expected memory");
    contacts.rows.set(asActorId("actor-public"), {
      actorId: asActorId("actor-public"),
      displayName: "Pat",
      email: "pat@futrob.com",
    });
    const backgroundTasks = createBackgroundTasks(() => {});
    const app = createApp({
      modules,
      checkDbHealth: () => Promise.resolve("skipped"),
      internalJobSecret: INTERNAL_JOB_SECRET,
      correlationLogger: { info: () => {}, error: () => {} },
      backgroundTasks,
    });
    const bffHeaders = {
      Authorization: `Bearer ${INTERNAL_JOB_SECRET}`,
      "Content-Type": "application/json",
    };

    // Anonymous without BFF secret is rejected.
    expect(
      (
        await app.request("/v1/public/account-deletion", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "pat@futrob.com", locale: "es" }),
        })
      ).status,
    ).toBe(401);

    // Unknown and registered emails produce the exact same status and body.
    const unknownRes = await app.request("/v1/public/account-deletion", {
      method: "POST",
      headers: bffHeaders,
      body: JSON.stringify({ email: "nobody@futrob.com", locale: "es" }),
    });
    const knownRes = await app.request("/v1/public/account-deletion", {
      method: "POST",
      headers: bffHeaders,
      body: JSON.stringify({ email: "PAT@futrob.com", locale: "es" }),
    });
    expect(unknownRes.status).toBe(202);
    expect(knownRes.status).toBe(202);
    expect(await unknownRes.json()).toEqual({ accepted: true });
    expect(await knownRes.json()).toEqual({ accepted: true });

    await backgroundTasks.drain();

    // Only the existing account received a verification email, and deletion is NOT scheduled yet.
    expect(sender.outbox).toHaveLength(1);
    expect(sender.outbox[0]?.to).toBe("pat@futrob.com");
    const statusBefore = await app.request(PATH, { headers: serviceHeaders("actor-public") });
    expect(await statusBefore.json()).toEqual({ deletion: { status: "active" }, blockers: [] });

    // Extract token from the emailed link.
    const match = sender.outbox[0]?.text.match(
      /https:\/\/futrob\.com\/account\/delete\?token=([^\s]+)/,
    );
    const token = decodeURIComponent(match?.[1] ?? "");
    expect(token.length).toBeGreaterThan(20);

    // Confirming with an unknown token fails with 404.
    const badConfirm = await app.request("/v1/public/account-deletion/confirm", {
      method: "POST",
      headers: bffHeaders,
      body: JSON.stringify({ token: "invalid-token" }),
    });
    expect(badConfirm.status).toBe(404);
    expect(await badConfirm.json()).toMatchObject({
      code: "identity.account_deletion_token_invalid",
    });

    // Confirming with the valid token schedules deletion (30-day grace period) and consumes it.
    const confirmed = await app.request("/v1/public/account-deletion/confirm", {
      method: "POST",
      headers: bffHeaders,
      body: JSON.stringify({ token }),
    });
    expect(confirmed.status).toBe(200);
    expect(await confirmed.json()).toMatchObject({
      deletion: { status: "scheduled" },
      blockers: [],
    });

    // Reusing the single-use token is rejected.
    const reused = await app.request("/v1/public/account-deletion/confirm", {
      method: "POST",
      headers: bffHeaders,
      body: JSON.stringify({ token }),
    });
    expect(reused.status).toBe(404);
    expect(await reused.json()).toMatchObject({ code: "identity.account_deletion_token_invalid" });
  });

  it("acknowledges 202 before Resend settles, handles delivery errors uniformly, and preserves prior valid links", async () => {
    const deferred = () => {
      let resolve = () => {};
      const promise = new Promise<void>((done) => {
        resolve = done;
      });
      return { promise, resolve };
    };
    const delivered: EmailMessage[] = [];
    const firstSendStarted = deferred();
    const firstSendGate = deferred();
    let callCount = 0;

    const sender: EmailSenderPort = {
      async send(message) {
        callCount += 1;
        if (callCount === 1) {
          firstSendStarted.resolve();
          await firstSendGate.promise;
          delivered.push(message);
          return ok({ providerMessageId: "re_first" });
        }
        return err(
          new EmailSendFailed({
            code: "notifications.email_send_failed",
            message: "Resend returned HTTP 503",
            retryable: true,
          }),
        );
      },
    };

    const errorLogs: CorrelationLogEntry[] = [];
    const backgroundTasks = createBackgroundTasks(() => {});
    const modules = createModules({
      fetcher: stubFetch,
      eaClubsBaseUrl: "https://proclubs.ea.com/api/fc",
      pool: undefined,
      email: { sender, webBaseUrl: "https://futrob.com" },
    });
    const contacts = modules.identity.contacts;
    if (!(contacts instanceof InMemoryActorContactReader)) throw new Error("expected memory");
    contacts.rows.set(asActorId("actor-async"), {
      actorId: asActorId("actor-async"),
      displayName: "Sam",
      email: "sam@futrob.com",
    });

    const app = createApp({
      modules,
      checkDbHealth: () => Promise.resolve("skipped"),
      internalJobSecret: INTERNAL_JOB_SECRET,
      correlationLogger: {
        info: () => {},
        error: (entry) => errorLogs.push(entry),
      },
      backgroundTasks,
    });
    const bffHeaders = {
      Authorization: `Bearer ${INTERNAL_JOB_SECRET}`,
      "Content-Type": "application/json",
    };

    // Both unknown and registered emails return 202 BEFORE the pending sender resolves.
    const unknownRes = await app.request("/v1/public/account-deletion", {
      method: "POST",
      headers: bffHeaders,
      body: JSON.stringify({ email: "ghost@futrob.com", locale: "es" }),
    });
    const knownRes = await app.request("/v1/public/account-deletion", {
      method: "POST",
      headers: bffHeaders,
      body: JSON.stringify({ email: "sam@futrob.com", locale: "es" }),
    });
    expect(unknownRes.status).toBe(202);
    expect(knownRes.status).toBe(202);
    expect(await unknownRes.json()).toEqual({ accepted: true });
    expect(await knownRes.json()).toEqual({ accepted: true });

    await firstSendStarted.promise;
    expect(delivered).toHaveLength(0);
    firstSendGate.resolve();
    await backgroundTasks.drain();
    expect(delivered).toHaveLength(1);

    const firstToken = decodeURIComponent(
      delivered[0]?.text.match(/https:\/\/futrob\.com\/account\/delete\?token=([^\s]+)/)?.[1] ?? "",
    );
    expect(firstToken.length).toBeGreaterThan(20);

    // Second request fails inside Resend: still returns 202, logs diagnostic error, and keeps the first link valid.
    const retryRes = await app.request("/v1/public/account-deletion", {
      method: "POST",
      headers: bffHeaders,
      body: JSON.stringify({ email: "sam@futrob.com", locale: "es" }),
    });
    expect(retryRes.status).toBe(202);
    expect(await retryRes.json()).toEqual({ accepted: true });
    await backgroundTasks.drain();
    expect(
      errorLogs.some((entry) => entry.event === "identity.public_account_deletion.email_failed"),
    ).toBe(true);

    const confirmed = await app.request("/v1/public/account-deletion/confirm", {
      method: "POST",
      headers: bffHeaders,
      body: JSON.stringify({ token: firstToken }),
    });
    expect(confirmed.status).toBe(200);
    expect(await confirmed.json()).toMatchObject({
      deletion: { status: "scheduled" },
      blockers: [],
    });
  });

  it("rejects a public deletion token issued before the account changed email", async () => {
    const sender = new InMemoryEmailSender();
    const backgroundTasks = createBackgroundTasks(() => {});
    const modules = createModules({
      fetcher: stubFetch,
      eaClubsBaseUrl: "https://proclubs.ea.com/api/fc",
      pool: undefined,
      email: { sender, webBaseUrl: "https://futrob.com" },
    });
    const contacts = modules.identity.contacts;
    if (!(contacts instanceof InMemoryActorContactReader)) throw new Error("expected memory");
    contacts.rows.set(asActorId("actor-email-change"), {
      actorId: asActorId("actor-email-change"),
      displayName: "Cris",
      email: "old@futrob.com",
    });

    const app = createApp({
      modules,
      checkDbHealth: () => Promise.resolve("skipped"),
      internalJobSecret: INTERNAL_JOB_SECRET,
      correlationLogger: { info: () => {}, error: () => {} },
      backgroundTasks,
    });
    const bffHeaders = {
      Authorization: `Bearer ${INTERNAL_JOB_SECRET}`,
      "Content-Type": "application/json",
    };

    const res = await app.request("/v1/public/account-deletion", {
      method: "POST",
      headers: bffHeaders,
      body: JSON.stringify({ email: "old@futrob.com", locale: "es" }),
    });
    expect(res.status).toBe(202);
    await backgroundTasks.drain();

    const oldToken = decodeURIComponent(
      sender.outbox[0]?.text.match(/https:\/\/futrob\.com\/account\/delete\?token=([^\s]+)/)?.[1] ??
        "",
    );
    expect(oldToken.length).toBeGreaterThan(20);

    // Account updates its email before the old link is opened.
    contacts.rows.set(asActorId("actor-email-change"), {
      actorId: asActorId("actor-email-change"),
      displayName: "Cris",
      email: "new@futrob.com",
    });

    const confirmed = await app.request("/v1/public/account-deletion/confirm", {
      method: "POST",
      headers: bffHeaders,
      body: JSON.stringify({ token: oldToken }),
    });
    expect(confirmed.status).toBe(404);
    expect(await confirmed.json()).toMatchObject({
      code: "identity.account_deletion_token_invalid",
    });
    const status = await app.request(PATH, { headers: serviceHeaders("actor-email-change") });
    expect(await status.json()).toEqual({ deletion: { status: "active" }, blockers: [] });
  });

  it("fails closed with 503 when email delivery is unconfigured on public initiation", async () => {
    const modules = createModules({
      fetcher: stubFetch,
      eaClubsBaseUrl: "https://proclubs.ea.com/api/fc",
      pool: undefined,
      email: { sender: null, webBaseUrl: "https://futrob.com" },
    });
    const app = createApp({
      modules,
      checkDbHealth: () => Promise.resolve("skipped"),
      internalJobSecret: INTERNAL_JOB_SECRET,
      correlationLogger: { info: () => {}, error: () => {} },
    });
    const res = await app.request("/v1/public/account-deletion", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${INTERNAL_JOB_SECRET}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email: "anyone@futrob.com", locale: "en" }),
    });
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({
      code: "notifications.email_provider_not_configured",
    });
  });
});
