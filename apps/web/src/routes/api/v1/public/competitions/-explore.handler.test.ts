import { PUBLIC_READ_CACHE_CONTROL, type OpenCompetitionsQuery } from "@futrob/api-contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import type { createAnonymousProductApiClient } from "@/context/create-authenticated-product-api-client.ts";
import { apiErrorResponse } from "@/shared/infrastructure/http/api-response.ts";
import type { EdgeCache } from "@/shared/infrastructure/http/public-read-cache.ts";
import { handlePublicCompetitionExploreRequest } from "./-explore.handler.ts";

const URL_BASE = "https://futrob.test/api/v1/public/competitions/explore";

type AnonymousContext = Awaited<ReturnType<typeof createAnonymousProductApiClient>>;

function setup() {
  const entries = new Map<string, Response>();
  const cache: EdgeCache = {
    match: async (request) => entries.get(request.url)?.clone(),
    put: async (request, response) => {
      entries.set(request.url, response);
    },
  };
  const listOpenAnonymously = vi.fn(async (query: OpenCompetitionsQuery) => ({
    items: [],
    query,
  }));
  const createClient = vi.fn(async (): Promise<AnonymousContext> => ({
    requestId: "00000000-0000-4000-8000-000000000001",
    client: { competitions: { listOpenAnonymously } } as unknown as AnonymousContext["client"],
  }));
  const enforceRateLimit = vi.fn(async (): Promise<Response | undefined> => undefined);
  const explore = (search: string) =>
    handlePublicCompetitionExploreRequest(new Request(`${URL_BASE}${search}`), {
      cache,
      createClient,
      enforceRateLimit,
    });
  return { explore, entries, listOpenAnonymously, enforceRateLimit };
}

describe("public competition explore BFF", () => {
  it("serves repeated filters from the cache and rate-limits only the misses", async () => {
    const { explore, entries, listOpenAnonymously, enforceRateLimit } = setup();

    const first = await explore("?q=liga&platform=pc");
    const reordered = await explore("?platform=pc&q=liga");
    const otherFilter = await explore("?q=copa");

    expect(first.headers.get("cache-control")).toBe(PUBLIC_READ_CACHE_CONTROL);
    expect(await reordered.json()).toEqual(await first.clone().json());
    expect(otherFilter.status).toBe(200);
    expect(entries.size).toBe(2);
    expect(listOpenAnonymously).toHaveBeenCalledTimes(2);
    expect(enforceRateLimit).toHaveBeenCalledTimes(2);
    expect(listOpenAnonymously.mock.calls.map(([query]) => query)).toEqual([
      { q: "liga", platform: "pc", limit: 6 },
      { q: "copa", limit: 6 },
    ]);
  });

  it("answers a rate-limited miss with no-store and does not cache it", async () => {
    const { explore, entries, listOpenAnonymously, enforceRateLimit } = setup();
    enforceRateLimit.mockResolvedValueOnce(
      apiErrorResponse(429, { code: "api.rate_limited", messageKey: "errors.api.rate_limited" }),
    );

    const limited = await explore("?q=liga");
    const retried = await explore("?q=liga");

    expect(limited.status).toBe(429);
    expect(limited.headers.get("cache-control")).toBe("no-store");
    expect(retried.status).toBe(200);
    expect(listOpenAnonymously).toHaveBeenCalledTimes(1);
    expect(entries.size).toBe(1);
  });

  it("answers invalid filters with a no-store 400 before the rate limit", async () => {
    const { explore, entries, enforceRateLimit } = setup();

    const response = await explore("?limit=999");

    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(enforceRateLimit).not.toHaveBeenCalled();
    expect(entries.size).toBe(0);
  });

  it("answers a failing product API with no-store and does not cache it", async () => {
    const { explore, entries, listOpenAnonymously } = setup();
    listOpenAnonymously.mockRejectedValueOnce(new Error("socket hang up"));

    const response = await explore("");

    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(entries.size).toBe(0);
  });
});
