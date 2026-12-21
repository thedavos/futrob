/**
 * Measures the read paths of issue #409 on a disposable Postgres: latency, statements and pool
 * wait per route (from the same counters production exposes), plain read latency per section,
 * concurrent bursts and what reading `official_results.slots` costs.
 *
 *   TEST_DATABASE_URL=postgres://… npm run measure:reads -w @futrob/api
 *
 * Seeds a 20-Team league (190 Encounters) in a throwaway schema and drops it at the end.
 * It never reads `DATABASE_URL` nor apps/api/.env.
 */
import "@/http/openapi/zod-openapi-setup.ts";
import { performance } from "node:perf_hooks";
import { serve } from "@hono/node-server";
import { createApp } from "@/app.ts";
// oxlint-disable-next-line futrob/no-cross-module-adapter-import -- measures this adapter's two readers
import { PostgresOfficialResultRepository } from "@/adapters/results/official-result.repository.ts";
import { COMPETITION, OPERATOR, ORG } from "@/di/official-selection.composition.fixture.ts";
import { instrumentPool } from "@/observability/performance/instrument-pool.ts";
import { PerformanceRegistry } from "@/observability/performance/performance-registry.ts";
import { createIsolatedSchema, migrateIsolatedSchema } from "@/testing/isolated-schema.ts";
import { seedLeague } from "@/testing/league-query-budget.fixture.ts";

const REQUESTS = 60;
const BURST = 25;
const SECRET = "measure-read-baseline";

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error("Set TEST_DATABASE_URL to a disposable Postgres.");

const percentile = (values: readonly number[], share: number) => {
  const sorted = [...values].sort((left, right) => left - right);
  return Number((sorted[Math.ceil(sorted.length * share) - 1] ?? 0).toFixed(2));
};

async function timed<T>(times: number, run: () => Promise<T>) {
  const samples: number[] = [];
  for (let index = 0; index < times; index += 1) {
    const startedAt = performance.now();
    await run();
    samples.push(performance.now() - startedAt);
  }
  return { p50: percentile(samples, 0.5), p95: percentile(samples, 0.95) };
}

const isolated = await createIsolatedSchema(databaseUrl, "measure_reads");
try {
  await migrateIsolatedSchema(isolated.pool);
  await seedLeague(isolated.pool, 2);
  const registry = new PerformanceRegistry({ now: () => new Date() });
  // Idle connections would skip instrumentation: it starts when a connection opens.
  const { Pool } = await import("pg");
  const pool = new Pool({
    connectionString: databaseUrl,
    max: 15,
    options: `-c search_path=${isolated.schema}`,
  });
  instrumentPool(pool, { name: "product", registry, onSlowQuery: (query) => console.warn(query) });
  const { createModules } = await import("@/di/create-modules.ts");
  const modules = createModules({ pool, fetcher: fetch, eaClubsBaseUrl: "http://127.0.0.1:1" });
  const app = createApp({
    modules,
    checkDbHealth: () => Promise.resolve("ok"),
    internalJobSecret: SECRET,
    correlationLogger: { info: () => undefined, error: () => undefined },
    performance: registry,
  });
  const server = serve({ fetch: app.fetch, port: 0 });
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (address === null || !(address instanceof Object)) throw new Error("No port");
  const base = `http://127.0.0.1:${address.port}/api/v1`;
  const headers = { Authorization: `Bearer ${SECRET}`, "X-Futrob-Actor-Id": OPERATOR };
  const get = async (path: string) => {
    const response = await fetch(`${base}${path}`, { headers });
    await response.arrayBuffer();
    if (response.status !== 200) throw new Error(`${path} answered ${response.status}`);
  };

  const organization = await modules.organizations.repositories.organizations.getById(ORG);
  if (!organization?.slug) throw new Error("The fixture organization has no slug");
  const portal = `/public/organizations/${organization.slug}/competitions/${COMPETITION}`;
  const competition = `/organizations/${ORG}/competitions/${COMPETITION}`;
  const reads = [
    portal,
    `${portal}/cover`,
    `${portal}/calendar`,
    `${portal}/standings`,
    `${portal}/bracket`,
    `${portal}/rankings/scorer`,
    `${portal}/teams`,
    `${portal}/rules`,
    `${competition}/encounters`,
    `${competition}/standings`,
    `${competition}/rankings`,
  ];
  for (const path of reads) {
    await get(path);
    await timed(REQUESTS, () => get(path));
  }
  const sequential = registry.snapshot().routes;
  console.table(
    sequential.map((route) => ({
      route: route.route.replace("/api/v1", ""),
      p50: route.durationMs.p50,
      p95: route.durationMs.p95,
      queriesP95: route.queries.p95,
      poolWaitP95: route.poolWaitMs.p95,
    })),
  );

  const bursts = [];
  for (const path of [`${portal}/cover`, `${portal}/calendar`, `${portal}/bracket`]) {
    const before = registry.snapshot().pools[0]?.acquisitions ?? 0;
    const startedAt = performance.now();
    await Promise.all(Array.from({ length: BURST }, () => get(path)));
    bursts.push({
      path: path.replace(portal, "{portal}"),
      requests: BURST,
      // Every borrow counts, also when the pool hands out the same connection again.
      poolAcquisitions: (registry.snapshot().pools[0]?.acquisitions ?? 0) - before,
      wallMs: Number((performance.now() - startedAt).toFixed(1)),
    });
  }
  console.table(bursts);

  const rebuild = await timed(5, () =>
    modules.sanctions.refreshTables.execute({ organizationId: ORG, competitionId: COMPETITION }),
  );
  console.table({ rebuildTransaction: rebuild });

  await measureScores();
  console.table(registry.snapshot().slowQueries);
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
} finally {
  await isolated.drop();
}

/**
 * What a score projection could save. The fixture repeats one lineup, which Postgres compresses
 * far better than real matches, so the players get distinct names and numbers first and every
 * result a second slot (the two-match case): the worst shape the reader meets.
 */
async function measureScores() {
  const { pool } = isolated;
  const repository = new PostgresOfficialResultRepository(pool);
  await pool.query(
    `UPDATE official_results AS r SET slots = (
       SELECT jsonb_agg(leg.slot || jsonb_build_object('officialSlot', leg.position, 'players', (
         SELECT jsonb_agg(player || jsonb_build_object(
           'displayName', md5(random()::text), 'externalPlayerId', md5(random()::text),
           'passAttempts', (random() * 80)::int, 'passesMade', (random() * 60)::int,
           'shots', (random() * 9)::int, 'rating', round((random() * 10)::numeric, 2)))
         FROM jsonb_array_elements(leg.slot->'players') AS player)))
       FROM (SELECT slot, position FROM generate_series(1, 2) AS position,
                    jsonb_array_elements(r.slots) AS slot) AS leg)`,
  );
  await pool.query(
    `CREATE TABLE score_projection AS
     SELECT r.competition_id, r.organization_id, r.encounter_id, r.revision, r.status,
            r.administrative_kind, r.administrative_winning_team_id,
            (slot->>'officialSlot')::int AS official_slot,
            slot->>'homeTeamId' AS home_team_id, slot->>'awayTeamId' AS away_team_id,
            (slot->>'homeGoals')::int AS home_goals, (slot->>'awayGoals')::int AS away_goals
     FROM official_results r, jsonb_array_elements(r.slots) AS slot`,
  );
  await pool.query(
    `CREATE INDEX ON score_projection (competition_id, encounter_id, revision, official_slot)`,
  );
  await pool.query(`VACUUM ANALYZE official_results`);
  await pool.query(`VACUUM ANALYZE score_projection`);
  const size = await pool.query(
    `SELECT count(*)::int AS results, round(avg(pg_column_size(slots)))::int AS stored_bytes,
            round(avg(octet_length(slots::text)))::int AS json_bytes
     FROM official_results WHERE competition_id = $1`,
    [COMPETITION],
  );
  console.table(size.rows);
  const times = 200;
  console.table({
    fullRow: await timed(times, () => repository.listByCompetition(COMPETITION, ORG)),
    lightReader: await timed(times, () => repository.listScoresByCompetition(COMPETITION, ORG)),
    scalarProjection: await timed(times, () =>
      pool.query(
        `SELECT * FROM score_projection
         WHERE competition_id = $1 AND organization_id = $2 AND status = 'approved'
         ORDER BY encounter_id, revision, official_slot`,
        [COMPETITION, ORG],
      ),
    ),
  });
}
