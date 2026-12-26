import { writeFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { createApp } from "@/app.ts";
import { publicTeamRef } from "@/adapters/public-portal/directories.ts";
import { COMPETITION, HOME, ORG } from "@/di/official-selection.composition.fixture.ts";
import {
  createIsolatedSchema,
  migrateIsolatedSchema,
  type IsolatedSchema,
} from "@/testing/isolated-schema.ts";
import { seedLeague } from "@/testing/league-query-budget.fixture.ts";
import { measureLockedCommands, recordQueries } from "@/testing/pg-query-recorder.ts";

const databaseUrl = process.env.TEST_DATABASE_URL;
/** Optional path for the measured numbers and the projected state, to compare two builds. */
const reportPath = process.env.QUERY_BUDGET_REPORT;
/**
 * Before #403 each approval sent about 1,370 statements while holding the competition lock
 * (Encounter stages, rules, identities and aggregates read one by one). The issue asks for
 * at least ten times fewer. 109 is what it took while the projection and the activity read
 * each Encounter with its slots, clubs and result source; now 97, or 103 over historical rows.
 */
const STATEMENT_BUDGET = 109;

describe.skipIf(!databaseUrl)("official result query budget in a 20-Team league", () => {
  let isolated: IsolatedSchema;

  beforeAll(async () => {
    isolated = await createIsolatedSchema(databaseUrl ?? "", "query_budget");
    await migrateIsolatedSchema(isolated.pool);
  });

  afterAll(async () => {
    await isolated?.drop();
  });

  /** What the projection and the notifications left, without generated ids or clocks. */
  async function projectedState() {
    const read = async (sql: string) => (await isolated.pool.query(sql)).rows;
    return {
      standings: await read(
        `SELECT formula_version, rows, tables FROM competition_standing_snapshots`,
      ),
      rankings: await read(
        `SELECT kind, formula_version, eligibility, rows, source_revision_max
         FROM ranking_snapshots ORDER BY kind`,
      ),
      teamPerformance: await read(
        // Live results get random ids: compare the snapshot with them masked.
        `SELECT formula_version,
                regexp_replace(
                  (snapshot - 'updatedAt' - 'revisionFingerprint')::text,
                  '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', 'live', 'g'
                ) AS snapshot
         FROM team_performance_ranking_snapshots`,
      ),
      teamStats: await read(
        `SELECT team_id, matches_played, totals, partial
         FROM team_competition_stats ORDER BY team_id`,
      ),
      playerStats: await read(
        `SELECT player_profile_id, matches_played, totals, partial
         FROM player_competition_stats ORDER BY player_profile_id`,
      ),
      personalStats: await read(
        `SELECT player_profile_id, matches_played, totals, partial
         FROM player_personal_stats ORDER BY player_profile_id`,
      ),
      contributions: await read(
        `SELECT encounter_id, external_player_id, correlation_status, player_profile_id,
                game_account_id, team_id
         FROM player_match_contributions ORDER BY encounter_id, external_player_id`,
      ),
      emailRecipients: await read(
        `SELECT template, recipient_actor_id, status FROM email_outbox
         ORDER BY template, recipient_actor_id`,
      ),
      activity: await read(
        `SELECT kind, audience, audience_id, status FROM activity_entries
         ORDER BY kind, audience, audience_id`,
      ),
    };
  }

  it("approves by confirmation and by dispute resolution within the budget", async () => {
    const league = await seedLeague(isolated.pool, 4);
    const [confirmed, resolved, racingConfirm, racingResolve] = league.open;

    const confirm = await league.confirmCommand(confirmed!);
    const confirmRun = await recordQueries(confirm);
    expect(confirmRun.value.isOk()).toBe(true);

    const resolve = await league.resolveCommand(resolved!);
    const resolveRun = await recordQueries(resolve);
    expect(resolveRun.value.isOk()).toBe(true);

    // Two approvals of the same competition at once: the second waits for the first's lock.
    const first = await league.confirmCommand(racingConfirm!);
    const second = await league.resolveCommand(racingResolve!);
    const raceRun = await recordQueries(() => Promise.all([first(), second()]));
    expect(raceRun.value.every((outcome) => outcome.isOk())).toBe(true);

    const [confirmMeasure] = measureLockedCommands(confirmRun.queries);
    const [resolveMeasure] = measureLockedCommands(resolveRun.queries);
    const race = measureLockedCommands(raceRun.queries);
    const report = {
      confirmProposal: { statements: confirmRun.queries.length, ...confirmMeasure },
      resolveDispute: { statements: resolveRun.queries.length, ...resolveMeasure },
      concurrent: race,
    };
    if (reportPath) {
      await writeFile(
        reportPath,
        `${JSON.stringify({ report, state: await projectedState() }, null, 2)}\n`,
      );
    }
    expect(confirmRun.queries.length).toBeLessThan(STATEMENT_BUDGET);
    expect(resolveRun.queries.length).toBeLessThan(STATEMENT_BUDGET);
    expect(race.map((measure) => measure.queries < STATEMENT_BUDGET)).toEqual([true, true]);
  });

  it("stays within the budget, with the same tables and rankings, over rows stored before the mode was frozen", async () => {
    const confirmOne = async (prefix: string, legacy: boolean) => {
      const schema = await createIsolatedSchema(databaseUrl ?? "", prefix);
      try {
        await migrateIsolatedSchema(schema.pool);
        const league = await seedLeague(schema.pool, 1);
        if (legacy) {
          // Historical rows: stored before the id ended with the frozen resolution mode.
          const stripped = await schema.pool.query(
            `UPDATE team_match_contributions
             SET id = regexp_replace(id, ':(independent_matches|aggregate_score)$', '')
             WHERE official_result_id LIKE 'seeded-result-%'`,
          );
          expect(stripped.rowCount).toBeGreaterThan(300);
        }
        const run = await recordQueries(await league.confirmCommand(league.open[0]!));
        expect(run.value.isOk()).toBe(true);
        const read = async (sql: string) => (await schema.pool.query(sql)).rows;
        return {
          statements: run.queries.length,
          standings: await read(`SELECT rows, tables FROM competition_standing_snapshots`),
          rankings: await read(
            `SELECT kind, eligibility, rows FROM ranking_snapshots ORDER BY kind`,
          ),
        };
      } finally {
        await schema.drop();
      }
    };

    const frozen = await confirmOne("query_budget_frozen", false);
    const legacy = await confirmOne("query_budget_legacy", true);

    expect(legacy.statements).toBeLessThan(STATEMENT_BUDGET);
    expect(legacy.standings).toEqual(frozen.standings);
    expect(legacy.rankings).toEqual(frozen.rankings);
  });

  /**
   * Loading a plan takes 4 statements. When each section loaded its own, the team page took 19,
   * the cover 18 and the cover of a finished competition with a bracket 23.
   */
  it("reads the current plan once for a public team page and for the cover", async () => {
    const schema = await createIsolatedSchema(databaseUrl ?? "", "query_budget_portal");
    try {
      await migrateIsolatedSchema(schema.pool);
      const { modules } = await seedLeague(schema.pool, 4);
      const app = createApp({
        modules,
        checkDbHealth: () => Promise.resolve("ok"),
        internalJobSecret: "portal-budget-secret",
        correlationLogger: { info: () => undefined, error: () => undefined },
      });
      const organization = await modules.organizations.repositories.organizations.getById(ORG);
      const measure = async (path: string) => {
        const { value, queries } = await recordQueries(() =>
          Promise.resolve(
            app.request(
              `/v1/public/organizations/${organization?.slug}/competitions/${COMPETITION}${path}`,
            ),
          ),
        );
        expect(value.status, await value.clone().text()).toBe(200);
        return {
          planReads: queries.filter(({ text }) => /FROM fixture_stages\b/.test(text)).length,
          statements: queries.length,
        };
      };

      const team = await measure(`/teams/${publicTeamRef(COMPETITION, HOME)}`);
      expect(team.planReads).toBe(1);
      expect(team.statements).toBeLessThanOrEqual(15);

      const active = await measure("/cover");
      expect(active.planReads).toBe(1);
      expect(active.statements).toBeLessThanOrEqual(14);

      // A finished competition with a knockout stage also reads its bracket for the champion.
      await schema.pool.query(
        `UPDATE competitions SET status = 'finished', format = 'league-playoffs' WHERE id = $1`,
        [COMPETITION],
      );
      const finished = await measure("/cover");
      expect(finished.planReads).toBe(1);
      expect(finished.statements).toBeLessThanOrEqual(15);
    } finally {
      await schema.drop();
    }
  });
});
