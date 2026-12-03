/**
 * Marks the ties approved before #357 so the organizer can resolve them from the bracket. Until
 * then, such a tie left a bare placeholder with no candidates, and only another approval, void or
 * deduction in the competition would reconcile it. This runs that same reconciliation for every
 * competition with an active knockout, groups-knockout or league-playoffs fixture.
 *
 *   npm run fixture-ties:backfill -w @futrob/api             # dry run: lists the competitions
 *   npm run fixture-ties:backfill -w @futrob/api -- --apply  # reconciles each one
 *
 * Reads `DATABASE_URL` from apps/api/.env. Each competition runs in one transaction under the
 * competition lock, the step an approval runs (ADR-0016). A bracket that is already current is
 * left as it is. When reconciling would move a Team whose Encounter already has a selection or
 * an official result, nothing of that competition changes and it is listed for the organizer.
 * Results, tables and sanctions are never changed. Run it against your own database first.
 *
 * Exit code: 0 when every competition converged, 2 when some need a decision, 1 on failures.
 */
import "@/http/openapi/zod-openapi-setup.ts";
import { createPostgresPool } from "@/adapters/persistence/postgres.ts";
import { listFixtureTieBackfillCompetitions } from "@/di/fixture-ties-backfill.composition.ts";
import { loadEnv } from "@/config/env.ts";
import { createModules } from "@/di/create-modules.ts";
import { loadDotEnvFile } from "@/utils/load-dotenv.ts";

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
    const pending = await listFixtureTieBackfillCompetitions(pool);
    console.log(`${pending.length} competition(s) with an active bracket.`);
    for (const scope of pending) console.log(`  ${scope.organizationId} / ${scope.competitionId}`);
    if (!apply) {
      console.log("Dry run. Pass --apply to reconcile them.");
      return;
    }

    const modules = createModules({ pool, fetcher: fetch, eaClubsBaseUrl: env.eaClubsBaseUrl });
    let failed = 0;
    let conflicts = 0;
    for (const scope of pending) {
      try {
        const result = await modules.fixtureTieCommands.backfill.execute(scope);
        if (result.isOk()) {
          console.log(`  ✓ ${scope.competitionId} (${result.value.changedEncounterIds.length})`);
          continue;
        }
        conflicts += 1;
        const encounter =
          result.error.code === "scheduling.advancement_not_reversible"
            ? ` (encounter ${result.error.encounterId})`
            : "";
        console.warn(`  ⚠ ${scope.competitionId}: ${result.error.code}${encounter}, unchanged`);
      } catch (error) {
        failed += 1;
        console.error(
          `  ✗ ${scope.competitionId}: ${error instanceof Error ? error.message : "failed"}`,
        );
      }
    }
    console.log(
      `${pending.length - conflicts - failed} reconciled, ${conflicts} need a decision, ${failed} failed.`,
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
  console.error(error instanceof Error ? error.message : "Backfill failed.");
  process.exitCode = 1;
}
