/**
 * Rebuilds the official tables stored before #359 (`points-gd-gf-v1`: one table summing every
 * result, knockout included) into one table per league, group or Swiss stage.
 *
 *   npm run standings:rebuild -w @futrob/api             # dry run: lists what would be rebuilt
 *   npm run standings:rebuild -w @futrob/api -- --apply  # rebuilds each listed competition
 *
 * Reads `DATABASE_URL` from apps/api/.env. Until a competition is rebuilt its legacy table is
 * still served as a single stage-less table. The rebuild replays official results only; it never
 * changes results, fixtures or sanctions. Run it against your own database first.
 */
import "@/http/openapi/zod-openapi-setup.ts";
import type pg from "pg";
import { createPostgresPool } from "@/adapters/persistence/postgres.ts";
import { loadEnv } from "@/config/env.ts";
import { createModules } from "@/di/create-modules.ts";
import { loadDotEnvFile } from "@/utils/load-dotenv.ts";
import {
  asCompetitionId,
  asOrganizationId,
  type CompetitionId,
  type OrganizationId,
} from "@futrob/shared-kernel";
import { LEGACY_COMPETITION_STANDING_FORMULA_VERSION } from "@futrob/statistics";

interface LegacySnapshot {
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
}

async function legacySnapshots(pool: pg.Pool): Promise<LegacySnapshot[]> {
  const result = await pool.query<{ organization_id: string; competition_id: string }>(
    `SELECT organization_id, competition_id
       FROM competition_standing_snapshots
      WHERE formula_version = $1
      ORDER BY organization_id, competition_id`,
    [LEGACY_COMPETITION_STANDING_FORMULA_VERSION],
  );
  return result.rows.map((row) => ({
    organizationId: asOrganizationId(row.organization_id),
    competitionId: asCompetitionId(row.competition_id),
  }));
}

async function main(): Promise<void> {
  loadDotEnvFile();
  const apply = process.argv.slice(2).includes("--apply");
  const env = loadEnv();
  if (!env.databaseUrl) throw new Error("DATABASE_URL is not set (apps/api/.env).");
  console.log(`Database host: ${new URL(env.databaseUrl).hostname}`);

  const pool = createPostgresPool(env.databaseUrl, (error) => {
    console.error(`Idle Postgres connection failed: ${error.name}`);
  });
  if (!pool) throw new Error("Could not open a Postgres pool.");
  try {
    const pending = await legacySnapshots(pool);
    console.log(
      `${pending.length} competition(s) with a ${LEGACY_COMPETITION_STANDING_FORMULA_VERSION} table.`,
    );
    for (const snapshot of pending) {
      console.log(`  ${snapshot.organizationId} / ${snapshot.competitionId}`);
    }
    if (!apply) {
      console.log("Dry run. Pass --apply to rebuild them.");
      return;
    }

    const modules = createModules({
      pool,
      fetcher: fetch,
      eaClubsBaseUrl: env.eaClubsBaseUrl,
    });
    let failed = 0;
    for (const snapshot of pending) {
      const result =
        await modules.statistics.useCases.rebuildCompetitionStatistics.execute(snapshot);
      if (result.isErr()) {
        failed += 1;
        console.error(`  ✗ ${snapshot.competitionId}: ${result.error.code}`);
        continue;
      }
      console.log(
        `  ✓ ${snapshot.competitionId}: ${result.value.officialResultsProjected} official result(s)`,
      );
    }
    if (failed > 0) process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : "Rebuild failed.");
  process.exitCode = 1;
}
