import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { gunzipSync } from "node:zlib";
import { serve } from "@hono/node-server";
import { describe, expect, it } from "vite-plus/test";
import { z } from "zod";
import { buildApp, serviceHeaders, stubFetch } from "@/http/http-app.harness.ts";
import { parseResponse } from "@/http/parse-response.ts";

const openApiDocumentSchema = z.object({ openapi: z.string() });

/** Reads the raw wire response from the real Node server, without fetch's transparent gunzip. */
function getWire(port: number, path: string, headers: Record<string, string> = {}) {
  return new Promise<{ headers: IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
    const request = httpRequest({ host: "127.0.0.1", port, path, headers }, (response) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.on("end", () => resolve({ headers: response.headers, body: Buffer.concat(chunks) }));
    });
    request.on("error", reject);
    request.end();
  });
}

describe("apps/api http meta", () => {
  it("GET /v1/meta/ping returns the ping contract", async () => {
    const app = buildApp(stubFetch);

    const res = await app.request("/v1/meta/ping");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, service: "futrob", apiVersion: "v1" });
  });

  it("responds to CORS preflight from the local web origin", async () => {
    const app = buildApp(stubFetch);

    const res = await app.request("/v1/game-data/clubs/search", {
      method: "OPTIONS",
      headers: {
        Origin: "http://localhost:3000",
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "X-Request-ID",
      },
    });

    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:3000");
    expect(res.headers.get("access-control-allow-headers")).toContain("X-Request-ID");
    expect(res.headers.get("access-control-expose-headers")).toContain("X-Request-ID");
  });

  it("gzips JSON on the Node server only when the client accepts it", async () => {
    const app = buildApp(stubFetch);
    const server = await new Promise<ReturnType<typeof serve>>((resolve) => {
      const listening = serve({ fetch: app.fetch, port: 0, hostname: "127.0.0.1" }, () =>
        resolve(listening),
      );
    });
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Missing server address");

      const identity = await getWire(address.port, "/v1/public/plans");
      const gzip = await getWire(address.port, "/v1/public/plans", {
        "Accept-Encoding": "gzip, deflate, br",
      });
      const small = await getWire(address.port, "/v1/meta/ping", {
        "Accept-Encoding": "gzip",
      });

      expect(identity.headers["content-encoding"]).toBeUndefined();
      expect(identity.headers["content-length"]).toBe(String(identity.body.length));
      expect(identity.headers.vary).toContain("Accept-Encoding");
      expect(gzip.headers["content-encoding"]).toBe("gzip");
      expect(gzip.headers["content-length"]).toBeUndefined();
      expect(gzip.headers.vary).toContain("Accept-Encoding");
      expect(gzip.body.length).toBeLessThan(identity.body.length);
      expect(gunzipSync(gzip.body).equals(identity.body)).toBe(true);
      // Under 1 KiB the bytes saved do not pay for the encoding.
      expect(small.headers["content-encoding"]).toBeUndefined();
      expect(small.headers["content-length"]).toBe(String(small.body.length));
    } finally {
      server.close();
    }
  });

  it("GET /v1/meta/health reports db skipped without DATABASE_URL", async () => {
    const app = buildApp(stubFetch);

    const res = await app.request("/v1/meta/health");

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, db: "skipped" });
  });

  it("GET /v1/openapi.json serves the contract document", async () => {
    const app = buildApp(stubFetch);

    const res = await app.request("/v1/openapi.json");

    expect(res.status).toBe(200);
    const doc = await parseResponse(openApiDocumentSchema, res);
    expect(doc.openapi).toBe("3.1.0");
  });

  describe("dual-prefix rollout compatibility (/v1 and /api/v1)", () => {
    const prefixes = ["/v1", "/api/v1"] as const;

    it.each(prefixes)("serves GET %s/meta/health with 200", async (prefix) => {
      const app = buildApp(stubFetch);

      const res = await app.request(`${prefix}/meta/health`);

      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ ok: true, db: "skipped" });
    });

    it("applies CORS, correlation, ETag/304, and service auth identically on /v1 and /api/v1", async () => {
      const app = buildApp(stubFetch);
      const publicBodies: unknown[] = [];
      const etags: string[] = [];

      for (const prefix of prefixes) {
        const res = await app.request(`${prefix}/public/plans`, {
          headers: { Origin: "http://localhost:3000" },
        });
        expect(res.status).toBe(200);
        expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:3000");
        expect(res.headers.get("x-request-id")).toBeTruthy();
        const etag = res.headers.get("etag");
        expect(etag).toBeTruthy();
        etags.push(etag ?? "");
        publicBodies.push(await res.json());

        const revalidated = await app.request(`${prefix}/public/plans`, {
          headers: { "If-None-Match": etag ?? "" },
        });
        expect(revalidated.status).toBe(304);

        const unauth = await app.request(`${prefix}/organizations/mine`);
        expect(unauth.status).toBe(401);

        const authed = await app.request(`${prefix}/organizations/mine`, {
          headers: serviceHeaders("actor-dual-mount"),
        });
        expect(authed.status).toBe(200);
        expect(authed.headers.get("x-request-id")).toBeTruthy();
        expect(await authed.json()).toEqual({ memberships: [] });
      }

      expect(publicBodies[1]).toEqual(publicBodies[0]);
      expect(etags[1]).toBe(etags[0]);
    });

    it.each(prefixes)(
      "routes POST %s/notifications/webhooks/resend to the Resend webhook handler",
      async (prefix) => {
        const app = buildApp(stubFetch);

        const res = await app.request(`${prefix}/notifications/webhooks/resend`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type: "email.bounced" }),
        });

        // Without RESEND_WEBHOOK_SECRET configured, the webhook handler fails closed with 503 (never 404).
        expect(res.status).toBe(503);
        expect(res.headers.get("x-request-id")).toBeTruthy();
        expect(await res.json()).toMatchObject({
          code: "notifications.email_webhook_not_configured",
        });
      },
    );
  });
});
