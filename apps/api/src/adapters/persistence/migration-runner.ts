import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout } from "node:timers/promises";
import type { ClientBase } from "pg";
import { TaggedError } from "@futrob/shared-kernel";

/** Table created by the first migration; its presence means a schema already exists. */
const LEGACY_SCHEMA_MARKER_TABLE = "organizations";

export class MigrationBaselineRequiredError extends TaggedError("MigrationBaselineRequiredError")<{
  code: "migrations.baseline_required";
  message: string;
}> {}

export class MigrationBaselineInvalidError extends TaggedError("MigrationBaselineInvalidError")<{
  code: "migrations.baseline_invalid";
  message: string;
}> {}

export interface MigrationRunResult {
  /** Files executed by this run. */
  readonly applied: readonly string[];
  /** Files recorded as already applied without being executed (`baseline`). */
  readonly baselined: readonly string[];
  readonly total: number;
}

function migrationNumber(file: string): number {
  return Number.parseInt(file.slice(0, 4), 10);
}

const LOCK_RETRY_MS = 250;

/** Name of the index when the file is a single `CREATE INDEX CONCURRENTLY IF NOT EXISTS`. */
const CONCURRENT_INDEX_FILE =
  /^(?:\s*--[^\n]*\n)*\s*CREATE INDEX CONCURRENTLY IF NOT EXISTS ([a-z0-9_]+)\s[^;]*;\s*$/;

/**
 * Serializes concurrent runners (e.g. two deploys) on the same database. It polls because a
 * session blocked in `pg_advisory_lock` holds a snapshot, and a concurrent index built by the
 * runner that owns the lock would wait for that snapshot: a deadlock.
 */
async function acquireMigrationLock(client: ClientBase): Promise<void> {
  for (;;) {
    const result = await client.query<{ acquired: boolean }>(
      "SELECT pg_try_advisory_lock(hashtextextended('futrob-migrations', 0)) AS acquired",
    );
    if (result.rows[0]?.acquired) return;
    await setTimeout(LOCK_RETRY_MS);
  }
}

/**
 * Builds an index without blocking writes, which Postgres only allows outside a transaction. An
 * interrupted build leaves an invalid index that `IF NOT EXISTS` would accept, so it goes first.
 */
async function buildIndexConcurrently(
  client: ClientBase,
  index: string,
  sql: string,
): Promise<void> {
  const existing = await client.query<{ valid: boolean }>(
    "SELECT indisvalid AS valid FROM pg_index WHERE indexrelid = to_regclass($1)",
    [index],
  );
  if (existing.rows[0]?.valid === false) {
    await client.query(`DROP INDEX CONCURRENTLY IF EXISTS "${index}"`);
  }
  await client.query(sql);
}

/**
 * Applies pending `*.sql` files in filename order, one transaction each, recorded in
 * `schema_migrations` (ADR-0021: the single schema history). A file that is only a
 * `CREATE INDEX CONCURRENTLY IF NOT EXISTS` runs outside a transaction and is safe to repeat; on a
 * new database it runs as a plain index, because there are no writes to keep going.
 *
 * A database that already has the product schema but no ledger (created before this
 * runner existed) is never replayed from 0001: the run refuses until `baseline` says
 * which migration number the schema is already at. Baselined files are recorded, not run.
 */
export async function runMigrations(
  client: ClientBase,
  input: {
    readonly directory: string;
    readonly baseline?: number;
    readonly onApplied?: (file: string) => void;
  },
): Promise<MigrationRunResult> {
  await acquireMigrationLock(client);
  try {
    await client.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         id TEXT PRIMARY KEY,
         applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
       )`,
    );
    const files = (await readdir(input.directory)).filter((file) => file.endsWith(".sql")).sort();
    const applied = new Set(
      (await client.query<{ id: string }>("SELECT id FROM schema_migrations")).rows.map(
        (row) => row.id,
      ),
    );

    const isNewDatabase = applied.size === 0 && !(await hasLegacySchema(client));
    const baselined = applied.size === 0 ? await recordBaseline(client, files, input.baseline) : [];
    if (applied.size > 0 && input.baseline !== undefined) {
      throw new MigrationBaselineInvalidError({
        code: "migrations.baseline_invalid",
        message:
          "schema_migrations already has entries; a baseline only applies to an unledgered schema",
      });
    }
    for (const file of baselined) applied.add(file);

    const pending = files.filter((file) => !applied.has(file));
    for (const file of pending) {
      const sql = await readFile(resolve(input.directory, file), "utf8");
      const concurrentIndex = CONCURRENT_INDEX_FILE.exec(sql)?.[1];
      if (concurrentIndex && !isNewDatabase) {
        await buildIndexConcurrently(client, concurrentIndex, sql);
        await client.query("INSERT INTO schema_migrations (id) VALUES ($1)", [file]);
        input.onApplied?.(file);
        continue;
      }
      await client.query("BEGIN");
      try {
        await client.query(concurrentIndex ? sql.replace("INDEX CONCURRENTLY", "INDEX") : sql);
        await client.query("INSERT INTO schema_migrations (id) VALUES ($1)", [file]);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
      input.onApplied?.(file);
    }

    return { applied: pending, baselined, total: files.length };
  } finally {
    await client.query("SELECT pg_advisory_unlock(hashtextextended('futrob-migrations', 0))");
  }
}

async function hasLegacySchema(client: ClientBase): Promise<boolean> {
  const existing = await client.query<{ present: boolean }>(
    "SELECT to_regclass($1) IS NOT NULL AS present",
    [LEGACY_SCHEMA_MARKER_TABLE],
  );
  return existing.rows[0]?.present === true;
}

async function recordBaseline(
  client: ClientBase,
  files: readonly string[],
  baseline: number | undefined,
): Promise<readonly string[]> {
  const hasSchema = await hasLegacySchema(client);

  if (baseline === undefined) {
    if (!hasSchema) return [];
    throw new MigrationBaselineRequiredError({
      code: "migrations.baseline_required",
      message:
        "The database already has a schema but no schema_migrations ledger. Re-run with " +
        "--baseline <N>, where N is the number of the last migration already applied " +
        "(replaying from 0001 is not safe).",
    });
  }

  const newest = Math.max(...files.map(migrationNumber));
  if (!hasSchema || !Number.isInteger(baseline) || baseline < 1 || baseline > newest) {
    throw new MigrationBaselineInvalidError({
      code: "migrations.baseline_invalid",
      message: hasSchema
        ? `--baseline must be an integer between 1 and ${newest}`
        : "--baseline needs an existing schema; this database is empty, run without it",
    });
  }

  const covered = files.filter((file) => migrationNumber(file) <= baseline);
  await client.query("BEGIN");
  try {
    for (const file of covered) {
      await client.query("INSERT INTO schema_migrations (id) VALUES ($1)", [file]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
  return covered;
}
