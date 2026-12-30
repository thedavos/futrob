import {
  ArchiveRawProviderObservationsUseCase,
  type ProviderMatch,
  SyncRecentProviderMatchesUseCase,
  type RawObservationArchivePort,
  type RawProviderObservation,
} from "@futrob/game-data";
import { addDays } from "@futrob/shared-kernel";
import { eaClubMatchesResponseSchema, mapClubMatchToProviderMatch } from "@futrob/ea-clubs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { PostgresTransactionPort } from "@/adapters/persistence/pg-transaction.ts";
import {
  createIsolatedSchema,
  migrateIsolatedSchema,
  type IsolatedSchema,
} from "@/testing/isolated-schema.ts";
import { InMemoryRawObservationArchive } from "../archive/in-memory-raw-observation-archive.ts";
import { rawObservation } from "../archive/raw-observation-archive.fixtures.ts";
import { EaClubsGameDataAdapter } from "../ea-clubs/ea-clubs-game-data.adapter.ts";
import clubMatches from "@futrob/ea-clubs/fixtures/club-matches.json" with { type: "json" };
import { PostgresProviderResponseCache } from "../resilience/provider-response-cache.ts";
import { PostgresProviderMatchRepository } from "./postgres.repository.ts";
import { PostgresRawObservationRepository } from "./postgres-raw-observation.repository.ts";

const databaseUrl = process.env.TEST_DATABASE_URL;
const NOW = new Date("2026-12-24T12:00:00.000Z");

function providerMatch(externalMatchId: string, homeGoals = 2): ProviderMatch {
  return {
    id: `ea-clubs:${externalMatchId}`,
    provider: { key: "ea-clubs", externalMatchId },
    game: { edition: "fc26", platform: "common-gen5", mode: "friendlyMatch" },
    occurredAt: new Date("2026-10-01T12:00:00.000Z"),
    home: { externalClubId: "home", name: 'Home "1", {A}', goals: homeGoals, imageUrl: null },
    away: { externalClubId: "away", name: "Away", goals: 1, imageUrl: null },
    players: [],
    metadata: {
      durationSeconds: null,
      wasDisconnected: false,
      winnerByForfeit: false,
      completeness: "partial",
    },
  };
}

describe.skipIf(!databaseUrl)("game-data batch writes on Postgres", () => {
  let isolated: IsolatedSchema;
  let raw: PostgresRawObservationRepository;
  let matches: PostgresProviderMatchRepository;

  beforeAll(async () => {
    isolated = await createIsolatedSchema(databaseUrl ?? "", "game_data_batches");
    await migrateIsolatedSchema(isolated.pool);
    raw = new PostgresRawObservationRepository(isolated.pool);
    matches = new PostgresProviderMatchRepository(isolated.pool);
  });

  beforeEach(async () => {
    vi.restoreAllMocks();
    await isolated.pool.query(
      "TRUNCATE raw_provider_observations, provider_matches, provider_response_cache",
    );
  });

  afterAll(async () => {
    await isolated?.drop();
  });

  async function storedRows() {
    const result = await isolated.pool.query(
      `SELECT id, storage_ref, payload_json, payload_json IS NULL AS purged
       FROM raw_provider_observations ORDER BY id`,
    );
    return result.rows;
  }

  async function count(table: string): Promise<number> {
    const result = await isolated.pool.query(`SELECT count(*)::int AS count FROM ${table}`);
    return Number(result.rows[0].count);
  }

  it("appends observations in batches of 100 and keeps the first of a repeated key", async () => {
    const query = vi.spyOn(isolated.pool, "query");
    const rows = Array.from({ length: 205 }, (_, index) => rawObservation(`o-${index}`));
    const repeated = rawObservation("again", {
      externalResourceId: rows[0]?.externalResourceId,
      payloadHash: rows[0]?.payloadHash,
    });

    await raw.appendMany([...rows, repeated]);
    expect(query).toHaveBeenCalledTimes(3);
    await raw.appendMany([repeated]);
    await raw.appendMany([]);
    expect(query).toHaveBeenCalledTimes(4);

    expect(await count("raw_provider_observations")).toBe(205);
    const listed = await raw.listInlineObservedBefore({ observedBefore: NOW, limit: 500 });
    expect(listed.map((row) => row.id)).not.toContain("again");
  });

  it("returns every payload shape as it was observed", async () => {
    const payloads = [{ a: [1, "x", null] }, "plain text", '{"looks":"like json"}', 7, false, null];
    const rows = payloads.map((payload, index) =>
      rawObservation(`p-${index}`, { payload, httpStatus: index % 2 ? null : 200 }),
    );

    await raw.appendMany(rows);

    await expect(raw.listInlineObservedBefore({ observedBefore: NOW, limit: 10 })).resolves.toEqual(
      rows,
    );
  });

  it("upserts matches in batches and lets the last of a repeated match win", async () => {
    const query = vi.spyOn(isolated.pool, "query");
    const rows = Array.from({ length: 150 }, (_, index) => providerMatch(`m-${index}`));

    await matches.upsertMany([...rows, providerMatch("m-0", 9)]);
    expect(query).toHaveBeenCalledTimes(2);
    await matches.upsertMany([providerMatch("m-1", 5)]);

    expect(await count("provider_matches")).toBe(150);
    const find = (externalMatchId: string) =>
      matches.findByExternalId({ providerKey: "ea-clubs", externalMatchId });
    await expect(find("m-0")).resolves.toEqual(providerMatch("m-0", 9));
    await expect(find("m-1")).resolves.toEqual(providerMatch("m-1", 5));
  });

  it("rolls back every batch with the caller's transaction", async () => {
    const transaction = new PostgresTransactionPort(isolated.pool);
    const invalid = { ...providerMatch("m-bad"), occurredAt: new Date("2026-10-01") };
    const write = transaction.runInTransaction(async () => {
      await raw.appendMany(Array.from({ length: 150 }, (_, index) => rawObservation(`r-${index}`)));
      await matches.upsertMany([
        ...Array.from({ length: 150 }, (_, index) => providerMatch(`m-${index}`)),
        // Sorts into the second batch and overflows the INTEGER column.
        { ...invalid, home: { ...invalid.home, goals: 2 ** 40 } },
      ]);
    });

    await expect(write).rejects.toMatchObject({ code: "22003" });
    expect(await count("raw_provider_observations")).toBe(0);
    expect(await count("provider_matches")).toBe(0);
  });

  function archiveUseCase(archive: RawObservationArchivePort, now = NOW) {
    return new ArchiveRawProviderObservationsUseCase({
      observations: raw,
      archive,
      clock: { now: () => now },
      batchSize: 2,
    });
  }

  /** Interprets an artifact with nothing but what it stores. */
  function reprocess(observations: readonly RawProviderObservation[]): ProviderMatch[] {
    return observations.flatMap(({ payload, ingestionContext }) => {
      const [parsed] = eaClubMatchesResponseSchema.parse([payload]);
      if (!parsed || !ingestionContext) throw new Error("the artifact is not self-contained");
      const match = mapClubMatchToProviderMatch(parsed, {
        platform: ingestionContext.platform,
        gameEdition: ingestionContext.gameEdition,
        matchType: ingestionContext.matchType,
        focalExternalClubId: ingestionContext.externalClubId,
      });
      return match ? [match] : [];
    });
  }

  it("reprocesses matches from the archive alone, after the other club's sync overwrote them (NFR-04)", async () => {
    let nextId = 0;
    const sync = new SyncRecentProviderMatchesUseCase({
      ingestions: {
        get: () =>
          new EaClubsGameDataAdapter({
            fetcher: async () => Response.json(clubMatches),
            baseUrl: "https://example.test",
            timeoutMs: 1_000,
          }),
      },
      rawObservations: raw,
      matches,
      ids: { generate: () => `ea-${(nextId += 1)}` },
      transaction: new PostgresTransactionPort(isolated.pool),
    });
    const syncAs = async (externalClubId: string) => {
      const result = await sync.execute("ea-clubs", {
        externalClubId,
        platform: "common-gen5",
        gameEdition: "fc26",
        matchType: "friendlyMatch",
        maxResultCount: 10,
      });
      if (!result.isOk()) throw result.error;
      return result.value;
    };
    const original = await syncAs("10754");
    const [first] = original;
    if (!first) throw new Error("the fixture has no matches");
    await syncAs(first.away.externalClubId);
    // The projection now shows the first match from the other club's side.
    await expect(
      matches.findByExternalId({
        providerKey: "ea-clubs",
        externalMatchId: first.provider.externalMatchId,
      }),
    ).resolves.toMatchObject({
      home: { externalClubId: first.away.externalClubId },
      away: { externalClubId: first.home.externalClubId },
    });
    const observed = await count("raw_provider_observations");
    const archive = new InMemoryRawObservationArchive();

    // Advance the archive clock past the 30-day inline window instead of mutating observed_at
    // (raw_provider_observations rows are immutable per ADR-0007 / migration 0095).
    const result = await archiveUseCase(archive, addDays(new Date(), 31)).execute();

    expect(result.isOk() && result.value.archived).toBe(observed);
    const rows = await storedRows();
    expect(rows.every((row) => row.purged)).toBe(true);
    await isolated.pool.query("TRUNCATE provider_matches");
    const reprocessed: ProviderMatch[] = [];
    for (const storageRef of archive.artifacts.keys()) {
      const content = await archive.read(storageRef);
      if (!content.isOk()) throw content.error;
      reprocessed.push(...reprocess(content.value.observations));
    }
    const byId = (left: ProviderMatch, right: ProviderMatch) => left.id.localeCompare(right.id);
    expect(reprocessed.sort(byId)).toEqual([...original].sort(byId));

    // The purged rows still reject the same content when EA repeats it.
    await syncAs("10754");
    expect(await count("raw_provider_observations")).toBe(observed);
  });

  it("archives an observation stored before its query was recorded", async () => {
    const legacy = rawObservation("legacy", { ingestionContext: null });
    await raw.appendMany([legacy]);
    const archive = new InMemoryRawObservationArchive();

    await archiveUseCase(archive).execute();

    const [storageRef = ""] = archive.artifacts.keys();
    const content = await archive.read(storageRef);
    expect(content.isOk() && content.value.observations).toEqual([{ ...legacy, storageRef }]);
  });

  it("archives only observations older than 30 days", async () => {
    await raw.appendMany([
      rawObservation("old", { observedAt: new Date("2026-11-24T11:59:59.999Z") }),
      rawObservation("recent", { observedAt: new Date("2026-11-24T12:00:00.000Z") }),
    ]);

    await archiveUseCase(new InMemoryRawObservationArchive()).execute();

    expect((await storedRows()).map((row) => [row.id, row.purged])).toEqual([
      ["old", true],
      ["recent", false],
    ]);
  });

  it("purges nothing from Postgres when the archive loses or damages the artifact", async () => {
    await raw.appendMany([rawObservation("a"), rawObservation("b"), rawObservation("c")]);
    const before = await storedRows();
    const lossy = new InMemoryRawObservationArchive();
    vi.spyOn(lossy.artifacts, "set").mockReturnValue(lossy.artifacts);
    const damaging = new InMemoryRawObservationArchive();
    const store = damaging.artifacts.set.bind(damaging.artifacts);
    vi.spyOn(damaging.artifacts, "set").mockImplementation((key, body) =>
      store(key, body.replace("hash-a", "hash-z")),
    );

    const lost = await archiveUseCase(lossy).execute();
    const damaged = await archiveUseCase(damaging).execute();

    expect(lost.isErr() && lost.error.code).toBe("game_data.raw_archive_unavailable");
    expect(damaged.isErr() && damaged.error.code).toBe("game_data.raw_archive_corrupted");
    expect(await storedRows()).toEqual(before);
  });

  it("reads only expired cache entries through the purge index", async () => {
    await isolated.pool.query(
      `INSERT INTO provider_response_cache (
         cache_key, provider_key, operation, value_json, fresh_until, stale_until,
         refresh_token, refresh_lease_expires_at, updated_at
       )
       SELECT 'key-' || n, 'ea-clubs', 'club-info', '{}', $1::timestamptz,
              $1::timestamptz + CASE WHEN n % 20 = 0 THEN -1 ELSE 1 END * interval '1 hour',
              CASE WHEN n % 40 = 0 THEN 'live' END,
              CASE WHEN n % 40 = 0 THEN $1::timestamptz + interval '1 minute' END,
              $1::timestamptz
       FROM generate_series(1, 20000) AS n`,
      [NOW.toISOString()],
    );
    await isolated.pool.query("ANALYZE provider_response_cache");
    const cache = new PostgresProviderResponseCache(isolated.pool);
    const query = vi.spyOn(isolated.pool, "query");
    expect(await cache.purgeExpired({ now: NOW, batchSize: 100 })).toBe(100);
    const sql = String(query.mock.calls[0]?.[0]);

    const explained = await isolated.pool.query(`EXPLAIN ${sql}`, [NOW.toISOString(), 100]);
    const plan = explained.rows.map((row) => String(row["QUERY PLAN"])).join("\n");

    expect(plan).toContain("Index Scan using provider_response_cache_purge_index");
    expect(plan).not.toMatch(/Seq Scan|Sort/);
    // 1,000 expired, 500 of them under a live refresh lease and 100 already deleted.
    expect(await cache.purgeExpired({ now: NOW, batchSize: 1_000 })).toBe(400);
    expect(await count("provider_response_cache")).toBe(19_500);
  });

  it("refuses to drop a payload whose row does not name an artifact", async () => {
    await raw.appendMany([rawObservation("a")]);

    await expect(
      raw.markArchived({ observationIds: ["a"], storageRef: "inline" }),
    ).rejects.toMatchObject({ code: "23514" });
  });
});
