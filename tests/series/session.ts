import { z } from "zod";
import pg from "pg";
import {
  createDemoAccount,
  hashPasswordLikeBetterAuth,
} from "../../apps/api/scripts/seed-demo/accounts.ts";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createFutrobClient, FutrobApiError } from "@futrob/sdk";

const origin = "http://localhost:3000";
export function checkEnvironment(baseUrl: string) {
  localDatabase();
  assert.equal(baseUrl, origin);
  assert.equal(process.env.FUTROB_E2E_TARGET, "isolated");
  assert.equal(process.env.FUTROB_E2E_ALLOW_WRITES, "1");
  assert.ok(process.env.INTERNAL_JOB_SECRET, "Falta el secreto local de trabajos");
}

// The local Better Auth instance allows three signups per window. For supporting
// roles provision only credentials using the existing fixture, then sign in normally.
export async function fixtureSession(name: string) {
  const db = localDatabase();
  const pool = new pg.Pool({ connectionString: db.href });
  try {
    const key = randomUUID();
    const password = "F1-" + randomUUID();
    const { email } = await createDemoAccount(
      pool,
      { key, localPart: key, name },
      await hashPasswordLikeBetterAuth(password),
      new Date(),
    );
    return await authenticate("sign-in", { email, password });
  } finally {
    await pool.end();
  }
}

function localDatabase() {
  const db = new URL(process.env.DATABASE_URL ?? "");
  if (db.protocol !== "postgresql:" && db.protocol !== "postgres:")
    throw new Error("Se requiere Postgres");
  if (
    db.hostname !== "127.0.0.1" ||
    db.pathname !== "/futrob_e2e" ||
    db.search ||
    process.env.FUTROB_E2E_ALLOW_WRITES !== "1"
  )
    throw new Error("Se requiere una base local desechable futrob_e2e");
  return db;
}

export async function register(name: string, password = "F1-" + randomUUID()) {
  const email = "e2e-" + randomUUID() + "@futrob.test";
  return authenticate("sign-up", { name, email, password });
}

async function authenticate(
  action: "sign-in" | "sign-up",
  body: { name?: string; email: string; password: string },
) {
  const { email } = body;
  const response = await fetch(origin + "/api/auth/" + action + "/email", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    redirect: "error",
    body: JSON.stringify(body),
  });
  assert.equal(response.status, 200, action + " " + response.status);
  const { token } = z.object({ token: z.string().min(1) }).parse(await response.json());
  const cookie = response.headers
    .getSetCookie()
    .map((s) => s.split(";")[0])
    .join("; ");
  assert.ok(cookie, "El registro debe iniciar sesión");
  const browserClient = (loseResponse = false) =>
    createFutrobClient({
      baseUrl: origin + "/api/v1",
      getExtraHeaders: () => ({ cookie, origin }),
      fetchImpl: async (input, init) => {
        const response = await fetch(input, { ...init, redirect: "error" });
        if (loseResponse && response.ok && init?.method === "POST") {
          await response.body?.cancel();
          throw new TypeError("E2E: response lost after commit");
        }
        if (!response.ok && !response.headers.get("content-type")?.includes("json")) {
          throw new Error("BFF " + response.status + " " + new URL(response.url).pathname);
        }
        return response;
      },
    });
  const client = browserClient();
  async function revokeOtherSessions() {
    const result = await fetch(origin + "/api/auth/revoke-other-sessions", {
      method: "POST",
      headers: { cookie, origin, "content-type": "application/json" },
      body: "{}",
      redirect: "error",
    });
    assert.equal(result.status, 200);
  }
  const session = async () => {
    const sessionResponse = await fetch(origin + "/api/auth/get-session", {
      headers: { cookie },
      redirect: "error",
    });
    assert.equal(sessionResponse.status, 200);
    const sessionData = z
      .object({
        user: z.object({ email: z.string(), emailVerified: z.boolean() }),
        actorId: z.string().min(1),
      })
      .parse(await sessionResponse.json());
    assert.equal(sessionData.user.email === email, true);
    return {
      verified: sessionData.user.emailVerified,
      actorId: sessionData.actorId,
    };
  };
  // INT-01: compare the same actor via BFF cookie, direct Bearer and the rollout alias.
  async function checkTransports() {
    const expected = await client.identity.getOnboardingStatus();
    assert.ok(expected.completed);
    for (const path of ["/v1", "/api/v1"]) {
      const baseUrl = "http://localhost:8787" + path;
      const direct = createFutrobClient({ baseUrl, getAccessToken: () => token });
      assert.deepEqual(await direct.identity.getOnboardingStatus(), expected);
      await denied(createFutrobClient({ baseUrl }).identity.getOnboardingStatus(), [401]);
      const schema = await fetch(baseUrl + "/openapi.json", { redirect: "error" });
      assert.equal(schema.status, 200);
      const spec = await schema.json();
      assert.equal(spec.openapi, "3.1.0");
      assert.ok(spec.paths["/identity/onboarding"].get);
    }
  }
  const direct = createFutrobClient({
    baseUrl: "http://localhost:8787/v1",
    getAccessToken: () => token,
  });
  return {
    email,
    client,
    direct,
    session,
    checkTransports,
    revokeOtherSessions,
    losingClient: () => browserClient(true),
  };
}

// Only inspect the local log adapter for the synthetic address created by this test.
export async function verifyMail(
  account: Awaited<ReturnType<typeof register>>,
  expectedMessages = 1,
) {
  assert.equal((await account.session()).verified, false);
  const lines = (await readFile(".agents/skills/verify-futrob/.run/dev.log", "utf8")).split("\n");
  const messages = lines.filter(
    (l) => l.includes("auth.mail.email_verification") && l.includes(account.email),
  );
  assert.equal(messages.length, expectedMessages);
  const url = messages.at(-1)?.match(/"url":"([^"]+)"/)?.[1];
  assert.ok(url, "No se encontró el envío local de verificación");
  const link = new URL(url);
  assert.equal(link.pathname, "/api/auth/verify-email");
  const open = async () => {
    const result = await fetch(origin + link.pathname + link.search, { redirect: "manual" });
    assert.equal(result.status, 302);
    const destination = new URL(result.headers.get("location") ?? "", origin);
    assert.equal(destination.pathname, "/verify-email");
    return destination.searchParams.get("error");
  };
  assert.equal(await open(), null);
  assert.equal((await account.session()).verified, true);
  assert.equal(await open(), "TOKEN_USED");
}

export async function denied<T>(action: Promise<T>, statuses: number[], code?: string) {
  await assert.rejects(action, (error) => {
    if (!(error instanceof FutrobApiError)) throw error;
    assert.ok(statuses.includes(error.status), error.code + " " + error.status);
    if (code) assert.equal(error.code, code);
    return true;
  });
}
