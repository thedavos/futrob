import { FutrobApiError } from "@futrob/sdk";
import { describe, expect, it } from "vite-plus/test";
import type { MediaBucket } from "@/shared/infrastructure/media/media-storage.ts";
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

const resolvesTo = (key: string) => async () => ({ key, version: VERSION });

const apiError = (status: number, code: string) =>
  new FutrobApiError({ status, body: { code, messageKey: code } });

async function expectNoKey(response: Response) {
  const body = await response.clone().text();
  expect(body).not.toContain("org_8f2a");
  for (const [, value] of response.headers) expect(value).not.toContain("org_8f2a");
}

describe("servePublicMedia", () => {
  it("streams the current image for its version, revalidating within minutes", async () => {
    const response = await servePublicMedia({
      bucket: bucketWith({ [KEY]: "png-bytes" }),
      resolve: resolvesTo(KEY),
      version: VERSION,
    });

    expect(response.status).toBe(200);
    expect(await response.clone().text()).toBe("png-bytes");
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toBe("public, max-age=300");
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

  it("serves the current image to an unversioned URL with the same short cache", async () => {
    const response = await servePublicMedia({
      bucket: bucketWith({ [KEY]: "png-bytes" }),
      resolve: resolvesTo(KEY),
      version: null,
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("public, max-age=300");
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
