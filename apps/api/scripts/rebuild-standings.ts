/**
 * Rebuilds the official tables stored before #359 (`points-gd-gf-v1`: one table summing every
 * result, knockout included) into one table per league, group or Swiss stage.
 *
 *   npm run standings:rebuild -w @futrob/api             # dry run: lists what would be rebuilt
 *   npm run standings:rebuild -w @futrob/api -- --apply  # rebuilds each listed competition
 *
 * Reads `DATABASE_URL` from apps/api/.env. Until a competition is rebuilt its legacy table is
 * still served as a single stage-less table. Each competition is rebuilt with its bracket in one
 * transaction under the competition lock, the same step a points deduction runs (ADR-0028): the
 * qualifiers drawn from a table move to match its active deductions. When a qualifier that would
 * move already has a selection or official result, nothing of that competition changes and it
 * is listed as a conflict for the organizer to decide. Results and sanctions are never changed.
 * Run it against your own database first.
 *
 * Exit code: 0 when every competition was rebuilt, 2 when some need a decision, 1 on failures.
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
    let conflicts = 0;
    for (const snapshot of pending) {
      try {
        const result = await modules.sanctions.refreshTables.execute(snapshot);
        if (result.isOk()) {
          console.log(`  ✓ ${snapshot.competitionId}`);
          continue;
        }
        conflicts += 1;
        const encounter =
          result.error.code === "scheduling.advancement_not_reversible"
            ? ` (encounter ${result.error.encounterId})`
            : "";
        console.warn(`  ⚠ ${snapshot.competitionId}: ${result.error.code}${encounter}, unchanged`);
      } catch (error) {
        failed += 1;
        console.error(
          `  ✗ ${snapshot.competitionId}: ${error instanceof Error ? error.message : "failed"}`,
        );
      }
    }
    console.log(
      `${pending.length - conflicts - failed} rebuilt, ${conflicts} need a decision, ${failed} failed.`,
    );
    if (failed > 0) process.exitCode = 1;
    else if (conflicts > 0) process.exitCode = 2;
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
