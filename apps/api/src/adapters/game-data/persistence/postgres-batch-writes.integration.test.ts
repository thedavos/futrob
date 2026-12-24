import {
  ArchiveRawProviderObservationsUseCase,
  type ProviderMatch,
  type RawObservationArchivePort,
} from "@futrob/game-data";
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
import clubMatches from "../ea-clubs/fixtures/club-matches.json" with { type: "json" };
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
    await isolated.pool.query("TRUNCATE raw_provider_observations, provider_matches");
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

  function archiveUseCase(archive: RawObservationArchivePort) {
    return new ArchiveRawProviderObservationsUseCase({
      observations: raw,
      archive,
      clock: { now: () => NOW },
      batchSize: 2,
    });
  }

  it("reprocesses archived observations into the same matches without asking EA again (NFR-04)", async () => {
    const context = {
      externalClubId: "10754",
      platform: "common-gen5",
      gameEdition: "fc26",
      matchType: "friendlyMatch",
      maxResultCount: 10,
    };
    const ingested = await new EaClubsGameDataAdapter({
      fetcher: async () => Response.json(clubMatches),
      baseUrl: "https://example.test",
      timeoutMs: 1_000,
    }).ingestRecentMatches(context);
    if (!ingested.isOk()) throw ingested.error;
    const observed = ingested.value.observations.map((draft, index) => ({
      ...draft,
      id: `ea-${index}`,
      observedAt: new Date("2026-10-01T00:00:00.000Z"),
    }));
    expect(ingested.value.matches.length).toBeGreaterThan(0);
    await raw.appendMany(observed);
    const archive = new InMemoryRawObservationArchive();

    const result = await archiveUseCase(archive).execute();

    expect(result.isOk() && result.value.archived).toBe(observed.length);
    const rows = await storedRows();
    expect(rows.every((row) => row.purged)).toBe(true);
    const reprocessed: ProviderMatch[] = [];
    for (const storageRef of new Set(rows.map((row) => String(row.storage_ref)))) {
      const content = await archive.read(storageRef);
      if (!content.isOk()) throw content.error;
      for (const observation of content.value.observations) {
        const original = observed.find((row) => row.id === observation.id);
        expect(observation).toEqual({ ...original, storageRef });
        const [parsed] = eaClubMatchesResponseSchema.parse([observation.payload]);
        const match =
          parsed &&
          mapClubMatchToProviderMatch(parsed, {
            platform: context.platform,
            gameEdition: context.gameEdition,
            matchType: context.matchType,
            focalExternalClubId: context.externalClubId,
          });
        if (match) reprocessed.push(match);
      }
    }
    const byId = (left: ProviderMatch, right: ProviderMatch) => left.id.localeCompare(right.id);
    expect(reprocessed.sort(byId)).toEqual([...ingested.value.matches].sort(byId));

    // The purged row still rejects the same content when EA repeats it.
    await raw.appendMany([{ ...observed[0]!, id: "observed-again" }]);
    expect(await count("raw_provider_observations")).toBe(observed.length);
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

  it("refuses to drop a payload whose row does not name an artifact", async () => {
    await raw.append(rawObservation("a"));

    await expect(
      raw.markArchived({ observationIds: ["a"], storageRef: "inline" }),
    ).rejects.toMatchObject({ code: "23514" });
  });
});
