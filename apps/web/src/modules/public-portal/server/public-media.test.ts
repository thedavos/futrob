import { FutrobApiError } from "@futrob/sdk";
import { describe, expect, it, vi } from "vite-plus/test";
import type { EdgeCache } from "@/shared/infrastructure/http/public-read-cache.ts";
import type { MediaBucket } from "@/shared/infrastructure/media/media-storage.ts";
import { handlePublicResultGraphic } from "./public-result-graphic.ts";
import * as limiter from "@/shared/infrastructure/rate-limit/enforce-bff-rate-limit.ts";
import { servePublicMedia } from "./public-media.ts";

const KEY = "competition-covers/org_8f2a/cover-1.png";

function bucketWith(objects: Record<string, string>): MediaBucket {
  return {
    put: async () => null,
    get: async (key) => {
      const body = objects[key];
      if (body === undefined) return null;
      return {
        body: new Response(body).body as ReadableStream,
        httpMetadata: { contentType: "image/png" },
      };
    },
  };
}

const VERSION = "1a2b3c4d";
const MEDIA_URL =
  "https://futrob.test/media/public/organizations/liga-norte/competitions/c1/cover?v=1a2b3c4d";

function memoryEdgeCache() {
  const entries = new Map<string, Response>();
  const cache: EdgeCache = {
    match: async (request) => entries.get(request.url)?.clone(),
    put: async (request, response) => {
      entries.set(request.url, new Response(await response.arrayBuffer(), response));
    },
  };
  return { cache, entries };
}

const resolvesTo = (key: string) => async () => ({ key, version: VERSION });

const apiError = (status: number, code: string) =>
  new FutrobApiError({ status, body: { code, messageKey: code } });

async function expectNoKey(response: Response) {
  const body = await response.clone().text();
  expect(body).not.toContain("org_8f2a");
  for (const [, value] of response.headers) expect(value).not.toContain("org_8f2a");
}

describe("servePublicMedia", () => {
  it("streams the current image for its version, revalidated by the browser on every use", async () => {
    const response = await servePublicMedia({
      bucket: bucketWith({ [KEY]: "png-bytes" }),
      resolve: resolvesTo(KEY),
      version: VERSION,
    });

    expect(response.status).toBe(200);
    expect(await response.clone().text()).toBe("png-bytes");
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toBe("public, no-cache");
    expect(response.headers.get("etag")).toBe(`"${VERSION}"`);
    await expectNoKey(response);
  });

  it("refuses the URL of a replaced image instead of caching the new bytes under it", async () => {
    const response = await servePublicMedia({
      bucket: bucketWith({ [KEY]: "png-bytes" }),
      resolve: resolvesTo(KEY),
      version: "0badf00d",
    });

    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).toBe("");
  });

  it("serves the current image to an unversioned URL with the same revalidation", async () => {
    const response = await servePublicMedia({
      bucket: bucketWith({ [KEY]: "png-bytes" }),
      resolve: resolvesTo(KEY),
      version: null,
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("public, no-cache");
  });

  it("answers 404 when the API says there is no public image", async () => {
    const response = await servePublicMedia({
      bucket: bucketWith({ [KEY]: "png-bytes" }),
      resolve: async () => {
        throw apiError(404, "public_portal.competition_not_found");
      },
      version: VERSION,
    });

    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).toBe("");
  });

  it("answers 404 when the stored object is gone", async () => {
    const response = await servePublicMedia({
      bucket: bucketWith({}),
      resolve: resolvesTo(KEY),
      version: VERSION,
    });

    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expectNoKey(response);
  });

  it("fails without caching when the API is down, and never leaks the error", async () => {
    const response = await servePublicMedia({
      bucket: bucketWith({ [KEY]: "png-bytes" }),
      resolve: async () => {
        throw new Error(`upstream failed for ${KEY}`);
      },
      version: VERSION,
    });

    expect(response.status).toBe(502);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expectNoKey(response);
  });

  it("answers 304 to the current version without reading the bucket (#407)", async () => {
    const bucket = bucketWith({ [KEY]: "png-bytes" });
    const get = vi.spyOn(bucket, "get");
    const response = await servePublicMedia({
      bucket,
      resolve: resolvesTo(KEY),
      version: VERSION,
      request: new Request(MEDIA_URL, { headers: { "If-None-Match": `"${VERSION}"` } }),
    });

    expect(response.status).toBe(304);
    expect(response.headers.get("etag")).toBe(`"${VERSION}"`);
    expect(response.headers.get("cache-control")).toBe("public, no-cache");
    expect(get).not.toHaveBeenCalled();
  });

  it("serves bytes from the edge copy only after the gate confirms the version, everywhere (#407)", async () => {
    const { cache, entries } = memoryEdgeCache();
    const bucket = bucketWith({ [KEY]: "png-bytes" });
    const get = vi.spyOn(bucket, "get");
    let current: { key: string; version: string } | null = { key: KEY, version: VERSION };
    const serve = (headers: HeadersInit = {}) =>
      servePublicMedia({
        bucket,
        cache,
        request: new Request(MEDIA_URL, { headers }),
        version: VERSION,
        resolve: async () => {
          if (!current) throw apiError(404, "public_portal.media_not_found");
          return current;
        },
      });

    expect(await (await serve()).text()).toBe("png-bytes");
    expect(await (await serve()).text()).toBe("png-bytes");
    expect(get).toHaveBeenCalledTimes(1);
    expect(entries.size).toBe(1);

    // Unpublished: the stored bytes stay, but no data center reaches them any more.
    current = null;
    const withdrawn = await serve({ "If-None-Match": `"${VERSION}"` });
    expect(withdrawn.status).toBe(404);
    expect(withdrawn.headers.get("cache-control")).toBe("no-store");

    // Replaced: the old URL is not found, whatever copy or validator is still around.
    current = { key: "competition-covers/org_8f2a/cover-2.png", version: "5e6f7a8b" };
    expect((await serve({ "If-None-Match": `"${VERSION}"` })).status).toBe(404);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("streams the first bytes without waiting for the edge copy to be written (#407)", async () => {
    const { cache, entries } = memoryEdgeCache();
    let finishPut: () => void = () => undefined;
    const slowCache: EdgeCache = {
      match: cache.match,
      put: async (request, response) => {
        await new Promise<void>((resolve) => {
          finishPut = resolve;
        });
        await cache.put(request, response);
      },
    };
    const tasks: Promise<unknown>[] = [];
    const response = await servePublicMedia({
      bucket: bucketWith({ [KEY]: "png-bytes" }),
      cache: slowCache,
      request: new Request(MEDIA_URL),
      version: VERSION,
      resolve: resolvesTo(KEY),
      waitUntil: (task) => tasks.push(task),
    });

    expect(await response.text()).toBe("png-bytes");
    expect(entries.size).toBe(0);
    finishPut();
    await Promise.all(tasks);
    expect(entries.size).toBe(1);
  });

  it("answers 503 without asking the API when the media bucket is not bound", async () => {
    let asked = false;
    const response = await servePublicMedia({
      bucket: undefined,
      resolve: async () => {
        asked = true;
        return { key: KEY, version: VERSION };
      },
      version: VERSION,
    });

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(asked).toBe(false);
  });
});

describe("public result graphic proxy", () => {
  it.each(["api", "social"] as const)(
    "%s validates first, enforces the anonymous limit and never forwards viewer credentials",
    async (mode) => {
      const check = vi
        .spyOn(limiter, "enforceBffRateLimit")
        .mockResolvedValueOnce(new Response(null, { status: 429 }))
        .mockResolvedValue(undefined);
      const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(
        Response.json(
          {
            code: "public_portal.competition_not_found",
            messageKey: "errors.public_portal.competition_not_found",
          },
          { status: 404 },
        ),
      );
      const ref = {
        organizationSlug: "liga-norte",
        competitionKey: "copa",
        resultRef: "a".repeat(22),
      };
      const request = new Request(
        "https://app.example.com/" +
          (mode === "api" ? "graphic?format=story&" : "social.png?") +
          "locale=en&v=" +
          "b".repeat(64),
        { headers: { Authorization: "Bearer test", cookie: "private=test" } },
      );
      try {
        expect(
          (await handlePublicResultGraphic(request, { ...ref, resultRef: "bad" }, mode)).status,
        ).toBe(400);
        if (mode === "social") {
          const override = new Request(request.url + "&format=story");
          expect((await handlePublicResultGraphic(override, ref, mode)).status).toBe(400);
        }
        expect(check).not.toHaveBeenCalled();
        expect((await handlePublicResultGraphic(request, ref, mode)).status).toBe(429);
        expect(check).toHaveBeenCalledWith(
          expect.objectContaining({ actorId: null, policy: "public-result-graphic" }),
        );
        expect(fetcher).not.toHaveBeenCalled();
        const denied = await handlePublicResultGraphic(request, ref, mode);
        expect(denied.status).toBe(404);
        expect(denied.headers.get("cache-control")).toBe("no-store");
        expect(fetcher).toHaveBeenCalledTimes(1);
        expect(String(fetcher.mock.calls[0]?.[0])).toContain(
          mode === "social" ? "format=social" : "format=story",
        );
        const headers = new Headers(fetcher.mock.calls[0]?.[1]?.headers);
        expect(headers.get("authorization")).toBeNull();
        expect(headers.get("cookie")).toBeNull();
        expect(headers.get("x-futrob-actor-id")).toBeNull();
      } finally {
        check.mockRestore();
        fetcher.mockRestore();
      }
    },
  );
});
