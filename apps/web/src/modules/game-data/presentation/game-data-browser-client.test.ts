import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { browserOnboardingGateway } from "@/modules/identity/presentation/onboarding/onboarding-flow-gateway.ts";
import { gameDataBrowserClient } from "./game-data-browser-client.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("gameDataBrowserClient", () => {
  it("searches signed out through the public route", async () => {
    const fetchMock = vi.fn(async (_url: string) => Response.json({ clubs: [] }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await gameDataBrowserClient.searchClubsAnonymously({
      query: "Fera",
      platform: "ps5",
    });

    expect(result.isOk()).toBe(true);
    const url = new URL(fetchMock.mock.calls[0]?.[0] ?? "", "https://futrob.test");
    expect(url.pathname).toBe("/api/v1/public/game-data/clubs/search");
    expect(url.searchParams.get("query")).toBe("Fera");
    expect(url.searchParams.get("platform")).toBe("ps5");
  });

  it("preserves the request ID from a club search error", async () => {
    const requestId = "8f3ac8de-da1a-415a-b29f-46c40c87367f";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          {
            code: "game_data.ea_clubs_timeout",
            messageKey: "errors.game_data.ea_clubs_timeout",
            requestId,
          },
          { status: 502, headers: { "X-Request-ID": requestId } },
        ),
      ),
    );

    const result = await gameDataBrowserClient.searchClubs({ query: "Fera" });

    expect(result.isErr()).toBe(true);
    const error = result.isErr() ? result.error : null;
    expect(error).toMatchObject({
      code: "game_data.ea_clubs_timeout",
      requestId,
      status: 502,
    });
  });

  it("propagates the retry delay from a rate-limited search", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          {
            code: "api.rate_limited",
            messageKey: "errors.api.rate_limited",
            retryAfterSeconds: 37,
          },
          { status: 429, headers: { "Retry-After": "37" } },
        ),
      ),
    );

    const result = await gameDataBrowserClient.searchClubs({ query: "Fera" });
    const error = result.isErr() ? result.error : null;

    expect(error).toMatchObject({
      code: "api.rate_limited",
      retryAfterSeconds: 37,
      status: 429,
    });
  });

  it("forwards AbortSignal to fetch and rethrows aborted club searches instead of mapping them to network errors", async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(init?.signal).toBe(controller.signal);
      const abortError = new Error("Aborted");
      abortError.name = "AbortError";
      throw abortError;
    });
    vi.stubGlobal("fetch", fetchMock);
    controller.abort();

    await expect(
      gameDataBrowserClient.searchClubs({ query: "Fera" }, { signal: controller.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  it("forwards AbortSignal through browserOnboardingGateway.searchExternalClubs to fetch", async () => {
    const controller = new AbortController();
    let seenSignal: AbortSignal | null | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        seenSignal = init?.signal;
        return Response.json({ clubs: [] });
      }),
    );

    await browserOnboardingGateway.searchExternalClubs(
      { query: "Fera" },
      { signal: controller.signal },
    );

    expect(seenSignal).toBe(controller.signal);
  });
});
