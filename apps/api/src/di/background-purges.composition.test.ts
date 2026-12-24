import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  asPgPool,
  createFakePgClient,
  createFakePgPool,
} from "@/adapters/persistence/pg-test-double.ts";
import { startProviderCachePurge } from "./game-data-persistence.composition.ts";
import {
  rawArchiveConfigFromEnv,
  startRawObservationArchive,
} from "./raw-observation-archive.composition.ts";

const ENV = {
  RAW_ARCHIVE_R2_ENDPOINT: "https://account.r2.example.test/",
  RAW_ARCHIVE_R2_BUCKET: "futrob-raw",
  RAW_ARCHIVE_R2_ACCESS_KEY_ID: "id",
  RAW_ARCHIVE_R2_SECRET_ACCESS_KEY: "secret",
};
const clock = { now: () => new Date("2026-12-24T12:00:00.000Z") };

describe("rawArchiveConfigFromEnv", () => {
  it("is configured only with the four variables", () => {
    expect(rawArchiveConfigFromEnv(ENV)).toEqual({
      status: "configured",
      settings: {
        endpoint: "https://account.r2.example.test",
        bucket: "futrob-raw",
        accessKeyId: "id",
        secretAccessKey: "secret",
      },
    });
    expect(rawArchiveConfigFromEnv({})).toEqual({
      status: "disabled",
      variables: Object.keys(ENV),
    });
  });

  it.each(Object.keys(ENV))("names %s when it is blank", (variable) => {
    expect(rawArchiveConfigFromEnv({ ...ENV, [variable]: " " })).toEqual({
      status: "disabled",
      variables: [variable],
    });
  });

  it.each(["http://account.r2.example.test", "account", "https://account.r2.example.test/bucket"])(
    "rejects the endpoint %s",
    (endpoint) => {
      expect(rawArchiveConfigFromEnv({ ...ENV, RAW_ARCHIVE_R2_ENDPOINT: endpoint })).toEqual({
        status: "disabled",
        variables: ["RAW_ARCHIVE_R2_ENDPOINT"],
      });
    },
  );
});

describe("background purges", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function fakePool(reply: (sql: string) => { rows: object[]; rowCount?: number }) {
    const client = createFakePgClient(async (sql) => reply(sql));
    return { client, pool: asPgPool(createFakePgPool(client)) };
  }

  it("never reads an observation without a configured archive", async () => {
    const { client, pool } = fakePool(() => ({ rows: [] }));
    const task = startRawObservationArchive({
      pool,
      clock,
      config: rawArchiveConfigFromEnv({ ...ENV, RAW_ARCHIVE_R2_BUCKET: undefined }),
      fetcher: () => Promise.reject(new Error("must not be called")),
      onArchived: () => undefined,
      onError: () => undefined,
      intervalMs: 100,
    });

    expect(task).toBeNull();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(client.queries).toEqual([]);
  });

  it("reports an archive failure and leaves the rows alone", async () => {
    const { client, pool } = fakePool(() => ({
      rows: [
        {
          id: "a",
          provider_key: "ea-clubs",
          resource_type: "match",
          external_resource_id: "m",
          endpoint_key: "/clubs/matches",
          payload_hash: "h",
          storage_ref: "inline",
          payload_text: "{}",
          observed_at: new Date("2026-10-01T00:00:00.000Z"),
          http_status: 200,
          schema_version: "v1",
          ingestion_context: null,
        },
      ],
    }));
    const errors: Error[] = [];
    const task = startRawObservationArchive({
      pool,
      clock,
      config: rawArchiveConfigFromEnv(ENV),
      fetcher: async () => new Response(null, { status: 503 }),
      onArchived: () => expect.unreachable(),
      onError: (error) => errors.push(error),
      intervalMs: 100,
    });

    await vi.advanceTimersByTimeAsync(100);
    vi.useRealTimers();
    await vi.waitFor(() => expect(errors).toHaveLength(1));
    await task?.stop();

    expect(errors[0]).toMatchObject({ code: "game_data.raw_archive_unavailable" });
    expect(client.queries.filter((sql) => /UPDATE|DELETE/.test(sql))).toEqual([]);
  });

  it("purges both kinds of cached responses until a short batch, and stops", async () => {
    const deleted = { profiles: [2, 1], expired: [2, 2, 0] };
    const { client, pool } = fakePool((sql) => ({
      rows: [],
      rowCount: (sql.includes("profile-matches") ? deleted.profiles : deleted.expired).shift() ?? 0,
    }));
    const task = startProviderCachePurge({
      pool,
      clock,
      batchSize: 2,
      intervalMs: 100,
      onError: () => expect.unreachable(),
    });

    await vi.advanceTimersByTimeAsync(100);
    expect(client.queries).toHaveLength(5);
    await task?.stop();
    await vi.advanceTimersByTimeAsync(500);
    expect(client.queries).toHaveLength(5);
  });

  it("does nothing without Postgres", () => {
    expect(
      startProviderCachePurge({ pool: undefined, clock, onError: () => undefined }),
    ).toBeNull();
  });
});
