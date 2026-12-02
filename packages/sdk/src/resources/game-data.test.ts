import { describe, expect, it } from "vite-plus/test";
import { createFutrobClient } from "../client.ts";
import { mockFetch, requestUrl } from "../testing/mock-fetch.ts";

describe("createFutrobClient gameData", () => {
  it("search calls /game-data/clubs/search", async () => {
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input) => {
        const url = requestUrl(input);
        expect(url).toContain("/game-data/clubs/search?");
        expect(url).toContain("query=Fera");
        return Response.json({
          clubs: [
            {
              providerKey: "ea-clubs",
              externalClubId: "10754",
              name: "Fera Enjaulada",
              platform: "common-gen5",
              gameEdition: "fc26",
              imageUrl: null,
            },
          ],
        });
      }),
    });

    const result = await client.gameData.clubs.search({ query: "Fera" });
    expect(result.clubs[0]?.externalClubId).toBe("10754");
  });

  it("searchAnonymously calls the actor-free internal search", async () => {
    const client = createFutrobClient({
      baseUrl: "https://api.example.com/api/v1",
      fetchImpl: mockFetch(async (input) => {
        const url = new URL(requestUrl(input));
        expect(url.pathname).toBe("/api/v1/internal/game-data/clubs/search");
        expect(url.searchParams.get("query")).toBe("Fera");
        expect(url.searchParams.get("platform")).toBe("common-gen4");
        return Response.json({ clubs: [] });
      }),
    });

    const result = await client.gameData.clubs.searchAnonymously({
      query: "Fera",
      platform: "common-gen4",
    });
    expect(result.clubs).toEqual([]);
  });

  it("retrieve and matches call nested paths", async () => {
    const urls: string[] = [];
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input) => {
        const url = requestUrl(input);
        urls.push(url);
        if (url.includes("/matches")) {
          return Response.json({ matches: [] });
        }
        return Response.json({
          providerKey: "ea-clubs",
          externalClubId: "10754",
          name: "Fera Enjaulada",
          platform: "common-gen5",
          gameEdition: "fc26",
          imageUrl: null,
        });
      }),
    });

    await client.gameData.clubs.retrieve("10754");
    await client.gameData.clubs.matches("10754", { matchType: "friendlyMatch" });

    expect(urls[0]).toContain("/game-data/clubs/10754?");
    expect(urls[1]).toContain("/game-data/clubs/10754/matches?");
    expect(urls[1]).toContain("matchType=friendlyMatch");
  });

  it("validates and persists a provider sync job through the internal API", async () => {
    const client = createFutrobClient({
      baseUrl: "https://api.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        expect(requestUrl(input)).toBe(
          "https://api.example.com/api/v1/internal/game-data/sync-jobs",
        );
        expect(init?.method).toBe("POST");
        return Response.json({
          id: "job-1",
          organizationId: "org-1",
          providerKey: "ea-clubs",
          status: "queued",
          attempt: 0,
          maxAttempts: 4,
          requestId: "486bb851-47f4-4e20-9266-0b413df54f74",
          availableAt: "2026-08-11T20:00:00.000Z",
          leaseExpiresAt: null,
          updatedAt: "2026-08-11T20:00:00.000Z",
        });
      }),
    });

    await expect(
      client.gameData.syncJobs.enqueue({
        organizationId: "org-1",
        providerKey: "ea-clubs",
        externalClubId: "10754",
        platform: "common-gen5",
        gameEdition: "fc26",
        matchType: "friendlyMatch",
        maxResultCount: 10,
      }),
    ).resolves.toMatchObject({ id: "job-1", status: "queued" });
  });

  it("asks the service to enqueue due syncs", async () => {
    const client = createFutrobClient({
      baseUrl: "https://api.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        expect(requestUrl(input)).toBe(
          "https://api.example.com/api/v1/internal/game-data/sync-jobs/enqueue-due",
        );
        expect(init?.method).toBe("POST");
        return Response.json({
          enqueued: 1,
          alreadyCovered: 0,
          deferred: 0,
          skippedByPlan: 3,
          jobs: [{ id: "job-due", requestId: "request-due" }],
        });
      }),
    });

    await expect(client.gameData.syncJobs.enqueueDue()).resolves.toMatchObject({
      enqueued: 1,
      skippedByPlan: 3,
      jobs: [{ id: "job-due" }],
    });
  });
});
