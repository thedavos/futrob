import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Client } from "pg";
import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  MigrationBaselineInvalidError,
  MigrationBaselineRequiredError,
  runMigrations,
} from "./migration-runner.ts";

const databaseUrl = process.env.TEST_DATABASE_URL;
const suite = describe.skipIf(!databaseUrl);
const directory = resolve(import.meta.dirname, "../../../migrations");
// Every case applies migrations to a possibly remote database, one round trip each.
const schemas: string[] = [];

suite("migration runner", () => {
  afterEach(async () => {
    const client = new Client({ connectionString: databaseUrl });
    await client.connect();
    try {
      for (const schema of schemas.splice(0)) {
        await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      }
    } finally {
      await client.end();
    }
  });

  it("applies everything to an empty database and is a no-op the second time", async () => {
    await withSchema(async (client) => {
      const first = await runMigrations(client, { directory });
      expect(first.applied).toHaveLength(first.total);
      expect(first.baselined).toEqual([]);
      expect(await tableExists(client, "team_performance_ranking_snapshots")).toBe(true);

      const second = await runMigrations(client, { directory });
      expect(second.applied).toEqual([]);
      expect(await ledger(client)).toHaveLength(first.total);
    });
  });

  it("refuses to replay a schema that predates the ledger, then upgrades with a baseline", async () => {
    await withSchema(async (client) => {
      // The schema as it was before 0043: applied by hand, no schema_migrations table.
      for (const file of await migrationFiles(42)) {
        await client.query(await readFile(resolve(directory, file), "utf8"));
      }

      await expect(runMigrations(client, { directory })).rejects.toBeInstanceOf(
        MigrationBaselineRequiredError,
      );
      expect(await ledger(client)).toEqual([]);
      expect(await tableExists(client, "actors")).toBe(false);

      const upgraded = await runMigrations(client, { directory, baseline: 42 });
      expect(upgraded.baselined).toHaveLength(42);
      // Everything after the baseline runs, starting with the auth move.
      expect(upgraded.applied).toEqual((await migrationFiles(Infinity)).slice(42));
      expect(upgraded.applied.slice(0, 2)).toEqual([
        "0043_auth_and_actors.sql",
        "0044_actor_foreign_keys.sql",
      ]);
      expect(await tableExists(client, "actors")).toBe(true);
      expect(await tableExists(client, "auth_users")).toBe(true);
    });
  });

  it("upgrades the current 0046 schema with only the later migrations", async () => {
    await withSchema(async (client) => {
      const baselineFiles = await migrationFiles(46);
      for (const file of baselineFiles) {
        await client.query(await readFile(resolve(directory, file), "utf8"));
      }
      const upgraded = await runMigrations(client, { directory, baseline: 46 });
      expect(upgraded.applied).toEqual(
        (await migrationFiles(Infinity)).filter((file) => !baselineFiles.includes(file)),
      );
      expect(upgraded.baselined).toEqual(baselineFiles);
      expect(await ledger(client)).toEqual(await migrationFiles(Infinity));
      expect(await tableExists(client, "team_performance_ranking_snapshots")).toBe(true);
      expect(
        (
          await client.query(
            "SELECT to_regclass('team_performance_contributions_scope_idx') AS index",
          )
        ).rows[0].index,
      ).not.toBeNull();
    });
  });

  it("upgrades a 0047 job without inventing a completed ingestion", async () => {
    await withSchema(async (client) => {
      const baselineFiles = await migrationFiles(47);
      for (const file of baselineFiles) {
        await client.query(await readFile(resolve(directory, file), "utf8"));
      }
      await client.query(
        `INSERT INTO provider_sync_jobs (
             id, organization_id, provider_key, kind, input_json, dedupe_key, request_id,
             status, attempt, max_attempts, available_at, created_at, updated_at
           ) VALUES ('legacy-job', 'legacy-org', 'ea-clubs', 'recent-matches',
             '{"externalClubId":"club-home","platform":"common-gen5","gameEdition":"fc26","matchType":"friendlyMatch","maxResultCount":10}',
             'legacy-dedupe', 'legacy-request', 'queued', 0, 4, NOW(), NOW(), NOW())`,
      );
      const upgraded = await runMigrations(client, { directory, baseline: 47 });
      expect(upgraded.applied).toEqual(
        (await migrationFiles(Infinity)).filter((file) => !baselineFiles.includes(file)),
      );
      expect(upgraded.baselined).toEqual(baselineFiles);
      expect(await ledger(client)).toEqual(await migrationFiles(Infinity));
      expect(
        (
          await client.query(
            "SELECT id, status, attempt, ingested_matches_json FROM provider_sync_jobs",
          )
        ).rows,
      ).toEqual([
        {
          id: "legacy-job",
          status: "queued",
          attempt: 0,
          ingested_matches_json: null,
        },
      ]);
      expect((await runMigrations(client, { directory })).applied).toEqual([]);
    });
  });

  it("keeps ingestion writing while it indexes a populated table", async () => {
    await withSchema(async (runner, connect) => {
      await applyWithLedger(runner, 87);
      const [open, writer] = [await connect(), await connect()];
      await insertObservation(open, "before");
      // An open write holds the build at its first wait, with the index lock already requested.
      await open.query("BEGIN");
      await insertObservation(open, "open");
      const pid = (await runner.query("SELECT pg_backend_pid() AS pid")).rows[0].pid;

      const upgrade = runMigrations(runner, { directory });
      try {
        await buildIsWaiting(writer, pid);
        await writer.query("SET lock_timeout = '1s'");
        await insertObservation(writer, "during");
      } finally {
        await open.query("COMMIT");
        await upgrade;
      }

      expect(await indexIsValid(runner, "raw_provider_observations_inline_index")).toBe(true);
      expect(await ledger(runner)).toEqual(await migrationFiles(Infinity));
    });
  });

  it("rebuilds an index that an interrupted build left invalid", async () => {
    await withSchema(async (client) => {
      await applyWithLedger(client, 87);
      await insertObservation(client, "a");
      await insertObservation(client, "b");
      await expect(
        client.query(
          `CREATE UNIQUE INDEX CONCURRENTLY raw_provider_observations_inline_index
           ON raw_provider_observations (observed_at)`,
        ),
      ).rejects.toThrow("could not create unique index");
      expect(await indexIsValid(client, "raw_provider_observations_inline_index")).toBe(false);

      await runMigrations(client, { directory });

      expect(await indexIsValid(client, "raw_provider_observations_inline_index")).toBe(true);
    });
  });

  it("lets two runners upgrade the same database at once", async () => {
    await withSchema(async (client, connect) => {
      await applyWithLedger(client, 87);
      const other = await connect();

      const results = await Promise.all([
        runMigrations(client, { directory }),
        runMigrations(other, { directory }),
      ]);

      expect(results.flatMap((result) => result.applied)).toEqual(
        (await migrationFiles(Infinity)).slice((await migrationFiles(87)).length),
      );
    });
  });

  it("rejects a baseline on an empty database and on an already ledgered one", async () => {
    await withSchema(async (client) => {
      await expect(runMigrations(client, { directory, baseline: 10 })).rejects.toBeInstanceOf(
        MigrationBaselineInvalidError,
      );
      expect(await tableExists(client, "organizations")).toBe(false);
    });
    await withSchema(async (client) => {
      await client.query(await readFile(resolve(directory, "0001_organizations.sql"), "utf8"));
      await client.query(
        `CREATE TABLE schema_migrations (id TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
      );
      await client.query("INSERT INTO schema_migrations (id) VALUES ('0001_organizations.sql')");

      await expect(runMigrations(client, { directory, baseline: 1 })).rejects.toBeInstanceOf(
        MigrationBaselineInvalidError,
      );
    });
  });
});

async function withSchema(
  run: (client: Client, connect: () => Promise<Client>) => Promise<void>,
): Promise<void> {
  const schema = `migration_runner_${randomUUID().replaceAll("-", "")}`;
  schemas.push(schema);
  const clients: Client[] = [];
  const connect = async () => {
    const client = new Client({ connectionString: databaseUrl });
    await client.connect();
    clients.push(client);
    await client.query(`SET search_path TO "${schema}"`);
    return client;
  };
  try {
    const client = await connect();
    await client.query(`CREATE SCHEMA "${schema}"`);
    await run(client, connect);
  } finally {
    await Promise.all(clients.map((client) => client.end()));
  }
}

/** A database already on the ledger, migrated up to `through`. */
async function applyWithLedger(client: Client, through: number): Promise<void> {
  await client.query(
    "CREATE TABLE schema_migrations (id TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())",
  );
  for (const file of await migrationFiles(through)) {
    await client.query(await readFile(resolve(directory, file), "utf8"));
    await client.query("INSERT INTO schema_migrations (id) VALUES ($1)", [file]);
  }
}

async function insertObservation(client: Client, id: string): Promise<void> {
  await client.query(
    `INSERT INTO raw_provider_observations (
       id, provider_key, resource_type, external_resource_id, endpoint_key, payload_hash,
       storage_ref, payload_json, observed_at, schema_version
     ) VALUES ($1, 'ea-clubs', 'match', $1, 'matches', $1, 'inline', '{}',
       '2026-10-01T00:00:00Z', 'v1')`,
    [id],
  );
}

/** Resolves once the session is building the index and waits for an open write to finish. */
async function buildIsWaiting(observer: Client, pid: number): Promise<void> {
  for (;;) {
    const activity = await observer.query(
      `SELECT 1 FROM pg_stat_activity WHERE pid = $1 AND wait_event_type = 'Lock'
         AND query LIKE '%raw_provider_observations_inline_index%'`,
      [pid],
    );
    if (activity.rowCount) return;
  }
}

async function indexIsValid(client: Client, index: string): Promise<boolean | undefined> {
  const result = await client.query<{ valid: boolean }>(
    "SELECT indisvalid AS valid FROM pg_index WHERE indexrelid = to_regclass($1)",
    [index],
  );
  return result.rows[0]?.valid;
}

async function migrationFiles(through: number): Promise<string[]> {
  return (await readdir(directory))
    .filter((file) => file.endsWith(".sql") && Number.parseInt(file.slice(0, 4), 10) <= through)
    .sort();
}

async function ledger(client: Client): Promise<string[]> {
  const exists = await tableExists(client, "schema_migrations");
  if (!exists) return [];
  return (
    await client.query<{ id: string }>("SELECT id FROM schema_migrations ORDER BY id")
  ).rows.map((row) => row.id);
}

async function tableExists(client: Client, table: string): Promise<boolean> {
  const result = await client.query<{ present: boolean }>(
    "SELECT to_regclass($1) IS NOT NULL AS present",
    [table],
  );
  return result.rows[0]?.present === true;
}
