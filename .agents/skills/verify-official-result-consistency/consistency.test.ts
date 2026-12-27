import { afterAll, beforeAll, expect, it, vi } from "vite-plus/test";
import { OfficialResultNotFound } from "@futrob/statistics";
import { err } from "@futrob/shared-kernel";
import { PostgresProviderMatchRepository } from "@/adapters/game-data/persistence/postgres.repository.ts";
import { isInPgTransaction } from "@/adapters/persistence/pg-transaction.ts";
import {
  AWAY,
  AWAY_CAPTAIN,
  AWAY_PLAYER,
  ENCOUNTER,
  HOME,
  HOME_CAPTAIN,
  NOW,
  OPERATOR,
  ORG,
  seedComposition,
  slot,
} from "@/di/official-selection.composition.fixture.ts";
import {
  createIsolatedSchema,
  migrateIsolatedSchema,
  type IsolatedSchema,
} from "@/testing/isolated-schema.ts";

let db: IsolatedSchema;
beforeAll(async () => {
  const port = process.env.FUTROB_CHECK_PORT;
  const password = process.env.POSTGRES_PASSWORD;
  if (!port || !/^\d+$/.test(port) || !password) throw new Error("Run the skill's check script");
  db = await createIsolatedSchema(
    `postgresql://postgres:${encodeURIComponent(password)}@127.0.0.1:${port}/postgres`,
    "check_result",
  );
  await migrateIsolatedSchema(db.pool);
});
afterAll(async () => {
  await db?.drop();
});

// Two ordered attempts (A, retry) and two ordered void steps (lookup, resume).
// Each pair of cut positions gives exactly one order-preserving shuffle.
function* schedules() {
  for (const approval of ["confirm", "proposeAlternative"] as const) {
    for (const actor of [OPERATOR, AWAY_PLAYER]) {
      for (const rollback of [false, true]) {
        for (const target of ["encounterId", "officialResultId"] as const) {
          // An ID must have been returned by a committed approval.
          const first = target === "encounterId" ? 0 : rollback ? 2 : 1;
          for (let lookup = first; lookup <= 2; lookup++) {
            for (let resume = lookup; resume <= 2; resume++) {
              yield { approval, actor, rollback, target, lookup, resume };
            }
          }
        }
      }
    }
  }
}

// Read committed facts independently of the DTO, the replay cache and projection code.
// There is only one proposed match in this schema, home 2–1 away.
async function checkState(trace: string[], resultId: string | null, voided: boolean) {
  const status = voided ? "voided" : resultId ? "approved" : "awaiting_opponent_confirmation";
  const live = status === "approved";
  const counts = live
    ? [
        [AWAY, 1],
        [HOME, 1],
      ]
    : [];
  const { rows } = await db.pool.query(
    `
    SELECT
      (SELECT status FROM official_match_selections WHERE encounter_id = $1) AS selection,
      ARRAY(SELECT status FROM official_results ORDER BY revision) AS results,
      ARRAY(SELECT team_id FROM team_match_contributions
            WHERE encounter_id = $1 AND official_result_id = $2 ORDER BY team_id) AS teams,
      (SELECT count(*)::int FROM team_match_contributions) AS contributions,
      ARRAY(SELECT jsonb_build_array(team_id, matches_played)
            FROM team_competition_stats WHERE matches_played <> 0 ORDER BY team_id) AS appearances,
      ARRAY(SELECT jsonb_build_array(entry->>'teamId', (entry->>'played')::int)
            FROM competition_standing_snapshots,
                 jsonb_array_elements(tables) AS tab,
                 jsonb_array_elements(tab->'rows') AS entry
            WHERE (entry->>'played')::int <> 0 ORDER BY entry->>'teamId') AS played
  `,
    [ENCOUNTER, resultId],
  );
  expect(rows[0], trace.join(" → ")).toEqual({
    selection: status,
    results: resultId ? [status] : [],
    teams: live ? [AWAY, HOME] : [],
    contributions: live ? 2 : 0,
    appearances: counts,
    played: counts,
  });
}

const cases = [...schedules()];
it("enumerates the full bounded space", () => {
  expect(cases).toHaveLength(64);
  expect(new Set(cases.map((c) => JSON.stringify(c))).size).toBe(64);
});

it.each(cases)(
  "$target / $approval / $actor / rollback=$rollback / lookup=$lookup resume=$resume",
  async ({ target, approval, actor, rollback, lookup, resume }) => {
    const { pool, schema } = db;
    await pool.query(`TRUNCATE "${schema}".organizations, "${schema}".actors,
      "${schema}".provider_matches RESTART IDENTITY CASCADE`);
    const { modules, project } = await seedComposition({
      pool,
      matches: new PostgresProviderMatchRepository(pool),
      clock: { now: () => NOW },
    });
    const commands = modules.officialSelection;
    const proposed = await commands.propose.execute({
      organizationId: ORG,
      encounterId: ENCOUNTER,
      actorId: HOME_CAPTAIN,
      actingTeamId: HOME,
      selections: slot("m-1"),
      expectedVersion: 0,
      commandKey: "propose",
    });
    if (proposed.isErr()) throw proposed.error;
    if (!proposed.value.proposal) throw new Error("Expected a proposal");
    const input = {
      organizationId: ORG,
      encounterId: ENCOUNTER,
      actorId: AWAY_CAPTAIN,
      actingTeamId: AWAY,
      proposalId: proposed.value.proposal.id,
      expectedVersion: 1,
      commandKey: "approve",
    };
    const approve = () =>
      approval === "confirm"
        ? commands.confirm.execute(input)
        : commands.proposeAlternative.execute({
            ...input,
            selections: slot("m-1"),
            reason: "Same match",
          });
    const trace = ["proposed"];
    let resultId: string | null = null;
    let voided = false;
    let attempts = 0;
    await checkState(trace, resultId, voided);
    async function runUntil(cut: number) {
      while (attempts < cut) {
        attempts++;
        if (rollback && attempts === 1) {
          const fault = new OfficialResultNotFound({
            code: "statistics.official_result_not_found",
            message: "Injected projection error",
          });
          project.mockResolvedValueOnce(err(fault));
          await expect(approve()).rejects.toBe(fault);
          trace.push("approval rolled back");
        } else {
          const outcome = await approve();
          if (outcome.isErr()) throw outcome.error;
          const result = outcome.value.approvedResult;
          if (!result) throw new Error("Approval returned no result");
          expect(outcome.value.replayed).toBe(resultId !== null);
          if (resultId) expect(result.id).toBe(resultId);
          resultId = result.id;
          trace.push(outcome.value.replayed ? "approval replayed" : "approved");
        }
        await checkState(trace, resultId, voided);
      }
    }

    await runUntil(lookup);
    // Later approvals can change resultId during pause, but cannot change this lookup.
    const visibleAtLookup = lookup >= (rollback ? 2 : 1);
    const expectedVoid = !visibleAtLookup
      ? "results.official_result_not_found"
      : actor === OPERATOR
        ? "voided"
        : "results.official_result_forbidden";
    const repo = modules.results.results;
    // Pause only the first SELECT. Return its actual row even if a commit intervenes.
    // Calls from the other command and the void use case go straight to Postgres.
    async function pause<T extends { status: string } | null>(row: T) {
      expect(
        isInPgTransaction(),
        "Review the schedule if the lookup moved inside a transaction",
      ).toBe(false);
      trace.push(`void lookup: ${row?.status ?? "missing"}`);
      expect(row?.status ?? null, trace.join(" → ")).toBe(visibleAtLookup ? "approved" : null);
      await runUntil(resume);
      return row;
    }
    const byEncounter = repo.findLatestByEncounter.bind(repo);
    const byId = repo.findById.bind(repo);
    const gate =
      target === "encounterId"
        ? vi
            .spyOn(repo, "findLatestByEncounter")
            .mockImplementationOnce(async (key) => pause(await byEncounter(key)))
        : vi.spyOn(repo, "findById").mockImplementationOnce(async (key) => pause(await byId(key)));
    function committedId() {
      if (!resultId) throw new Error("Cannot void by ID before approval commits");
      return resultId;
    }
    const command =
      target === "encounterId"
        ? { actorId: actor, encounterId: ENCOUNTER }
        : { actorId: actor, officialResultId: committedId() };
    const outcome = await modules.voidOfficialResultAndUnproject.execute(command);
    expect(gate).toHaveBeenCalled();
    gate.mockRestore();
    expect(attempts).toBe(resume);
    const actualVoid = outcome.isOk() ? outcome.value.status : outcome.error.code;
    trace.push(actualVoid);
    expect(actualVoid, trace.join(" → ")).toBe(expectedVoid);
    if (outcome.isOk()) expect(outcome.value.id).toBe(resultId);
    voided = expectedVoid === "voided";
    await checkState(trace, resultId, voided);
    await runUntil(2);
  },
);
