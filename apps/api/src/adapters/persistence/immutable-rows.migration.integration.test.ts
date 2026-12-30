import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { Pool } from "pg";
import type { RawProviderObservation } from "@futrob/game-data";
import { PostgresRawObservationRepository } from "@/adapters/game-data/persistence/postgres-raw-observation.repository.ts";
import {
  createIsolatedSchema,
  MIGRATIONS_DIRECTORY,
  type IsolatedSchema,
} from "@/testing/isolated-schema.ts";
import { seedActors } from "@/testing/seed-actors.ts";

const databaseUrl = process.env.TEST_DATABASE_URL;
const MIGRATION = "0095_immutable_observations_and_onboarding_events.sql";
const RESTRICT_VIOLATION = { code: "23001" };
const schemas: IsolatedSchema[] = [];

const observation: RawProviderObservation = {
  id: "observation-1",
  providerKey: "ea-clubs",
  resourceType: "match",
  externalResourceId: "match-1",
  endpointKey: "/clubs/matches",
  payloadHash: "hash-1",
  storageRef: "inline",
  payload: { score: "2-1" },
  observedAt: new Date("2026-08-10T12:01:00.000Z"),
  httpStatus: 200,
  schemaVersion: "ea-clubs.match.v1",
  ingestionContext: null,
};

describe.skipIf(!databaseUrl)("0095 immutable observations and onboarding events", () => {
  afterEach(async () => {
    for (const schema of schemas.splice(0)) await schema.drop();
  });

  it("protects the raw payload stored before it, allows the single verified archive transition, and still allows deletes", async () => {
    const pool = await upgradedDatabase();
    const repository = new PostgresRawObservationRepository(pool);

    await expect(
      pool.query(`UPDATE raw_provider_observations SET payload_json = '{"score":"9-0"}'`),
    ).rejects.toMatchObject(RESTRICT_VIOLATION);
    await expect(
      pool.query(
        `UPDATE raw_provider_observations
         SET storage_ref = 'raw-provider-observations/v1/abc.jsonl',
             payload_json = NULL,
             payload_hash = 'tampered'`,
      ),
    ).rejects.toMatchObject(RESTRICT_VIOLATION);

    await repository.appendMany([{ ...observation, id: "observation-2" }]);

    const stored = await pool.query("SELECT id, payload_json FROM raw_provider_observations");
    expect(stored.rows).toEqual([{ id: "observation-1", payload_json: { score: "2-1" } }]);

    // The single archival transition (inline -> artifact with payload_json cleared) is allowed once.
    await expect(
      pool.query(
        `UPDATE raw_provider_observations
         SET storage_ref = 'raw-provider-observations/v1/abc.jsonl', payload_json = NULL
         WHERE id = 'observation-1' AND payload_json IS NOT NULL`,
      ),
    ).resolves.toMatchObject({ rowCount: 1 });

    // Any subsequent rewrite of the archived row is rejected.
    await expect(
      pool.query(
        `UPDATE raw_provider_observations
         SET storage_ref = 'raw-provider-observations/v1/other.jsonl'
         WHERE id = 'observation-1'`,
      ),
    ).rejects.toMatchObject(RESTRICT_VIOLATION);

    await expect(pool.query("DELETE FROM raw_provider_observations")).resolves.toMatchObject({
      rowCount: 1,
    });
  });

  it("protects an onboarding event stored before it and still allows deletes", async () => {
    const pool = await upgradedDatabase();

    await expect(
      pool.query("UPDATE actor_onboarding_events SET onboarding_step = 'review'"),
    ).rejects.toMatchObject(RESTRICT_VIOLATION);

    const stored = await pool.query("SELECT onboarding_step FROM actor_onboarding_events");
    expect(stored.rows).toEqual([{ onboarding_step: "club" }]);
    await expect(pool.query("DELETE FROM actor_onboarding_events")).resolves.toMatchObject({
      rowCount: 1,
    });
  });
});

/** The previous schema with one row in each table, then the migration under test. */
async function upgradedDatabase(): Promise<Pool> {
  const isolated = await createIsolatedSchema(databaseUrl ?? "", "immutable_rows");
  schemas.push(isolated);
  const { pool } = isolated;
  const files = (await readdir(MIGRATIONS_DIRECTORY)).filter((file) => file.endsWith(".sql"));
  for (const file of files.filter((name) => name < MIGRATION).sort()) await apply(pool, file);

  await seedActors(pool, "actor-funnel");
  await new PostgresRawObservationRepository(pool).appendMany([observation]);
  await pool.query(
    `INSERT INTO actor_onboarding_events (
       actor_id, kind, onboarding_path, onboarding_step, onboarding_version, occurred_at
     ) VALUES ('actor-funnel', 'step-entered', 'player', 'club', 3, NOW())`,
  );

  await apply(pool, MIGRATION);
  return pool;
}

async function apply(pool: Pool, file: string): Promise<void> {
  await pool.query(await readFile(resolve(MIGRATIONS_DIRECTORY, file), "utf8"));
}
