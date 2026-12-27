import { describe, expect, it, vi } from "vite-plus/test";
import { err, ok, type Result } from "@futrob/shared-kernel";
import { ProviderRefreshInProgress, ProviderTimeout } from "@futrob/game-data";
import type {
  ExternalClub,
  GameDataProviderPort,
  ProviderError,
  ProviderHealthEvent,
  ProviderMatchIngestionPort,
} from "@futrob/game-data";
import { CachedGameDataProviderAdapter } from "./cached-game-data-provider.adapter.ts";
import { InMemoryProviderResponseCache } from "./provider-response-cache.ts";
import { deferred } from "@/testing/deferred.ts";

const club: ExternalClub = {
  providerKey: "ea-clubs",
  externalClubId: "10754",
  name: "Fera Enjaulada",
  platform: "common-gen5",
  gameEdition: "fc26",
  imageUrl: null,
  crestAssetId: null,
};

function healthRecorder() {
  const events: ProviderHealthEvent[] = [];
  return {
    events,
    outcomes: () => events.map((event) => event.outcome),
    record: async (event: ProviderHealthEvent) => {
      events.push(event);
    },
  };
}

describe("CachedGameDataProviderAdapter", () => {
  it("loads once across replicas and refuses the follower when it has no stale value", async () => {
    let calls = 0;
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const provider = {
      key: "ea-clubs",
      capabilities: {
        searchClubs: true,
        getClubInfo: true,
        getRecentMatches: true,
        getPlayerStats: true,
        getTeamStats: true,
      },
      async searchClubs(): Promise<Result<ExternalClub[], ProviderError>> {
        calls += 1;
        await gate;
        return ok([club]);
      },
      getClubInfo: async () => ok(club),
      getRecentMatches: async () => ok([]),
      ingestRecentMatches: async () => ok({ observations: [], matches: [] }),
    } satisfies GameDataProviderPort & ProviderMatchIngestionPort;
    const health = healthRecorder();
    const cache = new InMemoryProviderResponseCache();
    const replica = () =>
      new CachedGameDataProviderAdapter(provider, {
        health,
        cache,
        clock: { now: () => new Date("2026-08-11T20:00:00.000Z") },
        ids: { generate: () => "refresh-lease" },
        sleep: async () => Promise.resolve(),
        searchTtlMs: 30_000,
        clubTtlMs: 300_000,
        staleMs: 300_000,
      });
    const adapter = replica();
    const query = { query: "fera", platform: "common-gen5", gameEdition: "fc26" };

    const first = adapter.searchClubs({
      query: " FERA ",
      platform: "COMMON-GEN5",
      gameEdition: "FC26",
    });
    const concurrent = await replica().searchClubs(query);
    expect(concurrent.isOk()).toBe(false);
    if (!concurrent.isOk()) {
      expect(ProviderRefreshInProgress.is(concurrent.error)).toBe(true);
    }

    release?.();
    expect((await first).isOk()).toBe(true);
    expect(calls).toBe(1);
    expect((await adapter.searchClubs(query)).isOk()).toBe(true);
    expect(calls).toBe(1);
    expect(health.outcomes()).toEqual(["cache_miss", "cache_miss", "cache_hit"]);
    expect(health.events[0]).toMatchObject({
      providerKey: "ea-clubs",
      operation: "search-clubs",
      occurredAt: new Date("2026-08-11T20:00:00.000Z"),
    });
  });

  it("serves fresh hits and bounded stale data only for transient failures", async () => {
    let now = new Date("2026-08-11T20:00:00.000Z");
    let calls = 0;
    let failing = false;
    const provider = {
      key: "ea-clubs",
      capabilities: {
        searchClubs: true,
        getClubInfo: true,
        getRecentMatches: true,
        getPlayerStats: true,
        getTeamStats: true,
      },
      searchClubs: async () => ok([]),
      async getClubInfo(): Promise<Result<ExternalClub, ProviderError>> {
        calls += 1;
        return failing
          ? err(
              new ProviderTimeout({
                code: "game_data.ea_clubs_timeout",
                message: "timeout",
                path: "/clubs/info",
                cause: "aborted",
              }),
            )
          : ok(club);
      },
      getRecentMatches: async () => ok([]),
      ingestRecentMatches: async () => ok({ observations: [], matches: [] }),
    } satisfies GameDataProviderPort & ProviderMatchIngestionPort;
    const health = healthRecorder();
    const adapter = new CachedGameDataProviderAdapter(provider, {
      health,
      cache: new InMemoryProviderResponseCache(),
      clock: { now: () => now },
      ids: { generate: () => `lease-${calls}` },
      sleep: async () => Promise.resolve(),
      searchTtlMs: 1_000,
      clubTtlMs: 1_000,
      staleMs: 2_000,
    });
    const input = {
      externalClubId: "10754",
      platform: "common-gen5",
      gameEdition: "fc26",
    };

    expect((await adapter.getClubInfo(input)).isOk()).toBe(true);
    expect((await adapter.getClubInfo(input)).isOk()).toBe(true);
    expect(calls).toBe(1);

    failing = true;
    now = new Date("2026-08-11T20:00:01.500Z");
    expect((await adapter.getClubInfo(input)).isOk()).toBe(true);
    now = new Date("2026-08-11T20:00:03.500Z");
    expect((await adapter.getClubInfo(input)).isOk()).toBe(false);
    // One outcome per lookup: the stale answer is not also a miss.
    expect(health.outcomes()).toEqual(["cache_miss", "cache_hit", "cache_stale", "cache_miss"]);
  });

  it("keeps answering when recording cache health fails", async () => {
    const adapter = new CachedGameDataProviderAdapter(
      {
        key: "ea-clubs",
        capabilities: {
          searchClubs: true,
          getClubInfo: true,
          getRecentMatches: true,
          getPlayerStats: true,
          getTeamStats: true,
        },
        searchClubs: async () => ok([club]),
        getClubInfo: async () => ok(club),
        getRecentMatches: async () => ok([]),
        ingestRecentMatches: async () => ok({ observations: [], matches: [] }),
      },
      {
        health: { record: () => Promise.reject(new Error("health store down")) },
        cache: new InMemoryProviderResponseCache(),
        clock: { now: () => new Date(0) },
        ids: { generate: () => "lease" },
        sleep: async () => Promise.resolve(),
        searchTtlMs: 30_000,
        clubTtlMs: 300_000,
        staleMs: 300_000,
      },
    );
    const query = { query: "fera", platform: "common-gen5", gameEdition: "fc26" };
    expect((await adapter.searchClubs(query)).isOk()).toBe(true);
    expect((await adapter.searchClubs(query)).isOk()).toBe(true);
  });

  it("waits for another profile reader across multiple cache polls", async () => {
    const cache = new InMemoryProviderResponseCache();
    const health = healthRecorder();
    let release: () => void = () => {};
    const upstream = new Promise<void>((resolve) => {
      release = resolve;
    });
    let polls = 0;
    let calls = 0;
    const input = {
      externalClubId: "10754",
      platform: "common-gen5",
      gameEdition: "fc26",
      matchType: "leagueMatch",
      maxResultCount: 50,
      purpose: "player-profile" as const,
    };
    const reader = () =>
      new CachedGameDataProviderAdapter(
        {
          key: "ea-clubs",
          capabilities: {
            searchClubs: true,
            getClubInfo: true,
            getRecentMatches: true,
            getPlayerStats: true,
            getTeamStats: true,
          },
          searchClubs: async () => ok([]),
          getClubInfo: async () => ok(club),
          async getRecentMatches() {
            calls++;
            await upstream;
            return ok([]);
          },
          ingestRecentMatches: async () => ok({ observations: [], matches: [] }),
        },
        {
          health,
          cache,
          clock: { now: () => new Date(0) },
          ids: { generate: () => "lease" },
          sleep: async () => {
            polls++;
            if (polls === 2) {
              release();
              await leader;
            }
          },
          searchTtlMs: 30_000,
          clubTtlMs: 300_000,
          staleMs: 300_000,
        },
      );
    const leader = reader().getRecentMatches(input);
    const follower = await reader().getRecentMatches(input);
    release();
    expect(follower).toEqual(await leader);
    expect(calls).toBe(1);
    expect(polls).toBe(2);
    expect(health.outcomes().sort()).toEqual(["cache_hit", "cache_miss"]);
  });

  describe("when two replicas refresh one profile window", () => {
    const input = {
      externalClubId: "10754",
      platform: "common-gen5",
      gameEdition: "fc26",
      matchType: "leagueMatch",
      maxResultCount: 50,
      purpose: "player-profile" as const,
    };
    const timeout = new ProviderTimeout({
      code: "game_data.ea_clubs_timeout",
      message: "timeout",
      path: "/clubs/matches",
      cause: "aborted",
    });

    function replica(
      cache: InMemoryProviderResponseCache,
      token: string,
      getRecentMatches: GameDataProviderPort["getRecentMatches"],
      sleep: () => Promise<void> = async () => undefined,
    ) {
      return new CachedGameDataProviderAdapter(
        {
          key: "ea-clubs",
          capabilities: {
            searchClubs: true,
            getClubInfo: true,
            getRecentMatches: true,
            getPlayerStats: true,
            getTeamStats: true,
          },
          searchClubs: async () => ok([]),
          getClubInfo: async () => ok(club),
          getRecentMatches,
          ingestRecentMatches: async () => ok({ observations: [], matches: [] }),
        },
        {
          cache,
          clock: { now: () => new Date(0) },
          ids: { generate: () => token },
          sleep,
          searchTtlMs: 30_000,
          clubTtlMs: 300_000,
          staleMs: 300_000,
        },
      );
    }

    it("serves the window another replica published between the read and the lease", async () => {
      const cache = new InMemoryProviderResponseCache();
      const upstream = vi.fn(async () => ok([]));
      const publisher = replica(cache, "publisher", upstream);
      vi.spyOn(cache, "read").mockImplementationOnce(async () => {
        await publisher.getRecentMatches(input);
        return null;
      });

      expect(await replica(cache, "late", upstream).getRecentMatches(input)).toEqual(ok([]));
      expect(upstream).toHaveBeenCalledTimes(1);
    });

    it("refreshes as soon as the replica it waits for fails and releases the lease", async () => {
      const cache = new InMemoryProviderResponseCache();
      const gate = deferred();
      const failing = replica(cache, "failing", async () => {
        await gate.promise;
        return err(timeout);
      }).getRecentMatches(input);
      const upstream = vi.fn(async () => ok([]));
      const sleep = vi.fn(async () => {
        gate.resolve();
        await failing;
      });

      const waiting = await replica(cache, "waiting", upstream, sleep).getRecentMatches(input);

      expect((await failing).isOk()).toBe(false);
      expect(waiting).toEqual(ok([]));
      expect(upstream).toHaveBeenCalledTimes(1);
      expect(sleep).toHaveBeenCalledTimes(1);
    });
  });

  it("shares only fresh profile matches within a club window and retries errors", async () => {
    let time = 0;
    let calls = 0;
    const adapter = new CachedGameDataProviderAdapter(
      {
        key: "ea-clubs",
        capabilities: {
          searchClubs: true,
          getClubInfo: true,
          getRecentMatches: true,
          getPlayerStats: true,
          getTeamStats: true,
        },
        searchClubs: async () => ok([]),
        getClubInfo: async () => ok(club),
        async getRecentMatches() {
          calls++;
          if (calls === 5)
            return err(
              new ProviderTimeout({
                code: "game_data.ea_clubs_timeout",
                message: "timeout",
                path: "/clubs/matches",
                cause: "aborted",
              }),
            );
          return ok([]);
        },
        ingestRecentMatches: async () => ok({ observations: [], matches: [] }),
      },
      {
        cache: new InMemoryProviderResponseCache(),
        clock: { now: () => new Date(time) },
        ids: { generate: () => "lease" },
        sleep: async () => Promise.resolve(),
        searchTtlMs: 30_000,
        clubTtlMs: 300_000,
        staleMs: 300_000,
      },
    );
    const basic = {
      externalClubId: "10754",
      platform: "common-gen5",
      gameEdition: "fc26",
      matchType: "leagueMatch",
      maxResultCount: 50,
    };
    const input = { ...basic, purpose: "player-profile" as const };
    await adapter.getRecentMatches(input);
    time = 29_999;
    await adapter.getRecentMatches(input);
    expect(calls).toBe(1);
    await adapter.getRecentMatches({ ...input, externalClubId: "10900" });
    await adapter.getRecentMatches({ ...input, maxResultCount: 10 });
    await adapter.getRecentMatches(basic);
    expect(calls).toBe(4);
    time = 30_000;
    expect((await adapter.getRecentMatches(input)).isOk()).toBe(false);
    expect((await adapter.getRecentMatches(input)).isOk()).toBe(true);
    expect(calls).toBe(6);
  });

  it("reads persisted club metadata without calling the upstream provider on cold or expired cache", async () => {
    let now = new Date("2026-08-11T20:00:00.000Z");
    let upstreamCalls = 0;
    const provider = {
      key: "ea-clubs",
      capabilities: {
        searchClubs: true,
        getClubInfo: true,
        getRecentMatches: true,
        getPlayerStats: true,
        getTeamStats: true,
      },
      searchClubs: async () => ok([]),
      async getClubInfo(): Promise<Result<ExternalClub, ProviderError>> {
        upstreamCalls += 1;
        return ok({ ...club, imageUrl: "https://cdn.example.com/crest.png" });
      },
      getRecentMatches: async () => ok([]),
      ingestRecentMatches: async () => ok({ observations: [], matches: [] }),
    } satisfies GameDataProviderPort & ProviderMatchIngestionPort;
    const adapter = new CachedGameDataProviderAdapter(provider, {
      cache: new InMemoryProviderResponseCache(),
      clock: { now: () => now },
      ids: { generate: () => "lease-1" },
      sleep: async () => Promise.resolve(),
      searchTtlMs: 1_000,
      clubTtlMs: 1_000,
      staleMs: 2_000,
    });
    const input = {
      externalClubId: "10754",
      platform: "common-gen5",
      gameEdition: "fc26",
    };

    // Cold cache returns null immediately without hitting EA.
    expect(await adapter.readCachedClubInfo(input)).toBeNull();
    expect(upstreamCalls).toBe(0);

    // Populate cache once via explicit lookup, then advance well past fresh + stale TTLs.
    expect((await adapter.getClubInfo(input)).isOk()).toBe(true);
    expect(upstreamCalls).toBe(1);
    now = new Date("2026-08-12T00:00:00.000Z");

    // Non-blocking read still serves persisted EA metadata without triggering a live EA call.
    expect(await adapter.readCachedClubInfo(input)).toEqual({
      ...club,
      imageUrl: "https://cdn.example.com/crest.png",
    });
    expect(upstreamCalls).toBe(1);
  });

  describe("within one process", () => {
    const query = { query: "fera", platform: "common-gen5", gameEdition: "fc26" };
    const timeout = () =>
      new ProviderTimeout({
        code: "game_data.ea_clubs_timeout",
        message: "timeout",
        path: "/allTimeLeaderboard/search",
        cause: "aborted",
      });

    function setup(searchClubs: () => Promise<Result<ExternalClub[], ProviderError>>) {
      const cache = new InMemoryProviderResponseCache();
      const lease = vi.spyOn(cache, "tryAcquireRefresh");
      const sleep = vi.fn(async (_delayMs: number) => undefined);
      const health = healthRecorder();
      const adapter = new CachedGameDataProviderAdapter(
        {
          key: "ea-clubs",
          capabilities: {
            searchClubs: true,
            getClubInfo: true,
            getRecentMatches: true,
            getPlayerStats: true,
            getTeamStats: true,
          },
          searchClubs,
          getClubInfo: async () => ok(club),
          getRecentMatches: async () => ok([]),
          ingestRecentMatches: async () => ok({ observations: [], matches: [] }),
        },
        {
          cache,
          health,
          clock: { now: () => new Date("2026-08-11T20:00:00.000Z") },
          ids: { generate: () => "lease" },
          sleep,
          searchTtlMs: 30_000,
          clubTtlMs: 300_000,
          staleMs: 300_000,
        },
      );
      return { adapter, cache, lease, sleep, health };
    }

    it("answers concurrent lookups of one normalized key with one load and one lease", async () => {
      const gate = deferred();
      const upstream = vi.fn(async () => {
        await gate.promise;
        return ok([club]);
      });
      const { adapter, lease, health } = setup(upstream);

      const lookups = [
        adapter.searchClubs(query),
        adapter.searchClubs({ ...query, query: " FERA " }),
        adapter.searchClubs({ ...query, platform: "COMMON-GEN5" }),
      ];
      const other = adapter.searchClubs({ ...query, query: "otro" });
      gate.resolve();

      for (const lookup of await Promise.all([...lookups, other])) {
        expect(lookup).toEqual(ok([club]));
      }
      expect(upstream).toHaveBeenCalledTimes(2);
      expect(lease).toHaveBeenCalledTimes(2);
      expect(health.outcomes()).toEqual(["cache_miss", "cache_miss"]);
    });

    it("shares a failure with the callers waiting for it and loads again afterwards", async () => {
      const upstream = vi
        .fn<() => Promise<Result<ExternalClub[], ProviderError>>>()
        .mockResolvedValueOnce(err(timeout()))
        .mockRejectedValueOnce(new Error("defect"))
        .mockResolvedValue(ok([club]));
      const { adapter } = setup(upstream);

      const failed = await Promise.all([adapter.searchClubs(query), adapter.searchClubs(query)]);
      expect(failed.map((lookup) => lookup.isOk())).toEqual([false, false]);
      expect(upstream).toHaveBeenCalledTimes(1);

      await expect(adapter.searchClubs(query)).rejects.toThrow("defect");
      expect(await adapter.searchClubs(query)).toEqual(ok([club]));
      expect(upstream).toHaveBeenCalledTimes(3);
    });

    it("waits Retry-After once per key while another replica refreshes", async () => {
      const upstream = vi.fn(async () => ok([club]));
      const { adapter, lease, sleep } = setup(upstream);
      lease.mockResolvedValue(false);

      const refused = await Promise.all(
        Array.from({ length: 5 }, () => adapter.searchClubs(query)),
      );

      for (const lookup of refused) {
        expect(lookup.isErr() && ProviderRefreshInProgress.is(lookup.error)).toBe(true);
      }
      expect(sleep.mock.calls.filter(([delayMs]) => delayMs === 1_000)).toHaveLength(1);
      expect(lease).toHaveBeenCalledTimes(2);
      expect(upstream).not.toHaveBeenCalled();
    });

    it("answers from the retry when the other replica finishes meanwhile", async () => {
      const upstream = vi.fn(async () => ok([club]));
      const { adapter, lease } = setup(upstream);
      lease.mockResolvedValueOnce(false);

      expect(await adapter.searchClubs(query)).toEqual(ok([club]));
      expect(upstream).toHaveBeenCalledTimes(1);
    });
  });
});
