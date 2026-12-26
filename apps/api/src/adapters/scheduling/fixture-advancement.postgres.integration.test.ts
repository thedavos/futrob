import {
  AdvanceFixtureFromOfficialResultUseCase,
  asFixtureStageId,
  GenerateCompetitionFixtureUseCase,
  generateFixturePlan,
  ResolveFixtureTieUseCase,
  type CompetitionFixtureSourceSnapshot,
  type FixturePlan,
  type OfficialEncounterScore,
} from "@futrob/scheduling";
import {
  asActorId,
  asCompetitionId,
  asEncounterId,
  asOfficialMatchSlotId,
  asOrganizationId,
  asTeamId,
  type EncounterId,
  type TeamId,
} from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { PostgresTransactionPort } from "@/adapters/persistence/pg-transaction.ts";
import {
  createIsolatedSchema,
  insertTenant,
  migrateIsolatedSchema,
  type IsolatedSchema,
} from "@/testing/isolated-schema.ts";
import { PostgresEncounterMutationLock } from "./encounter-mutation-lock.ts";
import { PostgresEncounterScheduleRepository } from "./encounter-schedule.repository.ts";
import { PostgresFixtureAuditPort } from "./fixture-editing.adapters.ts";
import { PostgresFixturePlanRepository } from "./fixture-plan.repository.ts";
import { PostgresOfficialMatchRepository } from "./official-match.repository.ts";

const databaseUrl = process.env.TEST_DATABASE_URL;
const suite = describe.skipIf(!databaseUrl);
const schemas: IsolatedSchema[] = [];

const organizationId = asOrganizationId("org-bracket");
const competitionId = asCompetitionId("comp-bracket");
const teams = ["team-a", "team-b", "team-c", "team-d"].map(asTeamId);

suite("fixture advancement on Postgres", () => {
  afterEach(async () => {
    for (const schema of schemas.splice(0)) await schema.drop();
  });

  it("persists the advanced slot, its origin and the destination series, then reverts them", async () => {
    const { pool, plan, scores, advance } = await setup();
    const [semiOne, semiTwo] = plan.stages[0]!.rounds[0]!.encounters;
    const final = plan.stages[0]!.rounds[1]!.encounters[0]!;
    approve(scores, semiOne!.id, [2, 0]);
    approve(scores, semiTwo!.id, [0, 1]);

    await advance(semiOne!.id);
    await advance(semiTwo!.id);

    const advanced = await reload(pool, plan);
    expect(findFinal(advanced)).toMatchObject({
      home: { kind: "team", teamId: "team-a", advancedFrom: final.home },
      away: { kind: "team", teamId: "team-c", advancedFrom: final.away },
      series: { id: `${final.id}:series`, resolutionMode: "aggregate_score" },
    });
    expect(await countRows(pool, "encounter_schedule_snapshots", final.id)).toBe(1);
    expect(await countRows(pool, "official_matches", final.id)).toBe(2);

    scores.delete(semiTwo!.id);
    await advance(semiTwo!.id);

    const reverted = await reload(pool, plan);
    expect(findFinal(reverted)).toMatchObject({
      away: { kind: "winner", encounterId: semiTwo!.id },
      series: null,
    });
    expect(await countRows(pool, "encounter_series", final.id)).toBe(0);
    expect(await countRows(pool, "encounter_schedule_snapshots", final.id)).toBe(0);
  });

  it("stores a pending tie, the organizer's choice and its audit row, then clears it (#357)", async () => {
    const { pool, plan, scores, advance, resolve } = await setup();
    const [semiOne, semiTwo] = plan.stages[0]!.rounds[0]!.encounters;
    const final = findFinal(plan);
    approve(scores, semiOne!.id, [2, 0]);
    approve(scores, semiTwo!.id, [1, 1]);
    await advance(semiOne!.id);
    await advance(semiTwo!.id);

    expect(findFinal(await reload(pool, plan)).away).toEqual({
      ...final.away,
      pendingTie: { candidateTeamIds: ["team-b", "team-c"] },
    });

    const resolved = await resolve(final.id, asTeamId("team-c"), "pick-c");
    expect(resolved.isOk()).toBe(true);
    expect(findFinal(await reload(pool, plan))).toMatchObject({
      away: {
        kind: "team",
        teamId: "team-c",
        advancedFrom: final.away,
        tieBreak: { candidateTeamIds: ["team-b", "team-c"] },
      },
      series: { id: `${final.id}:series` },
    });
    expect(await countRows(pool, "encounter_schedule_snapshots", final.id)).toBe(1);
    expect((await resolve(final.id, asTeamId("team-c"), "pick-c")).isOk()).toBe(true);

    expect((await resolve(final.id, null, "clear")).isOk()).toBe(true);
    expect(findFinal(await reload(pool, plan))).toMatchObject({
      away: { kind: "winner", pendingTie: { candidateTeamIds: ["team-b", "team-c"] } },
      series: null,
    });
    expect(await countRows(pool, "encounter_schedule_snapshots", final.id)).toBe(0);
    const audit = await pool.query(
      `SELECT action, request_id FROM fixture_encounter_audit WHERE encounter_id = $1 ORDER BY id`,
      [final.id],
    );
    expect(audit.rows).toEqual([
      { action: "tie_resolved", request_id: "pick-c" },
      { action: "tie_cleared", request_id: "clear" },
    ]);
  });

  it("rolls the advance back with the surrounding transaction", async () => {
    const { pool, plan, scores, advance } = await setup();
    const semiOne = plan.stages[0]!.rounds[0]!.encounters[0]!;
    approve(scores, semiOne.id, [2, 0]);
    const transaction = new PostgresTransactionPort(pool);

    await expect(
      transaction.runInTransaction(async () => {
        await advance(semiOne.id);
        throw new Error("projection failed after the advance");
      }),
    ).rejects.toThrow("projection failed after the advance");

    expect(await reload(pool, plan)).toEqual(plan);
  });

  it("reads a stage kind only within its tenant, competition and active plan", async () => {
    const { pool, plan } = await setup();
    const fixtures = new PostgresFixturePlanRepository(pool);
    const target = { organizationId, competitionId, stageId: plan.stages[0]!.id };

    expect(await fixtures.findActiveStageKind(target)).toBe("knockout");
    for (const miss of [
      { organizationId: asOrganizationId("org-other") },
      { competitionId: asCompetitionId("comp-other") },
      { stageId: asFixtureStageId("missing") },
    ]) {
      expect(await fixtures.findActiveStageKind({ ...target, ...miss })).toBeNull();
    }

    await fixtures.markSuperseded(organizationId, competitionId, "other-plan");
    expect(await fixtures.findActiveStageKind(target)).toBeNull();
  });

  it("lists an active plan as findById returns it, reading its header once", async () => {
    const { pool, plan } = await setup();
    const fixtures = new PostgresFixturePlanRepository(pool);
    const withdrawn = await fixtures.setWithdrawnTeams({
      organizationId,
      competitionId,
      fixturePlanId: plan.id,
      revision: plan.revision,
      teamIds: [teams[0]!],
    });

    const query = vi.spyOn(pool, "query");
    const listed = await fixtures.listActive(organizationId, competitionId);

    expect(withdrawn).toMatchObject({ revision: plan.revision + 1, withdrawnTeamIds: [teams[0]] });
    expect(listed).toEqual([withdrawn]);
    expect(query).toHaveBeenCalledTimes(4);
    await fixtures.markSuperseded(organizationId, competitionId, "other-plan");
    expect(await fixtures.listActive(organizationId, competitionId)).toEqual([]);
  });
});

suite("fixture generation with knockout byes on Postgres", () => {
  afterEach(async () => {
    for (const schema of schemas.splice(0)) await schema.drop();
  });

  it("saves bye winners in their next encounter and projects it once both Teams are known", async () => {
    const seeds = ["seed-1", "seed-2", "seed-3", "seed-4", "seed-5"].map(asTeamId);
    const { pool, generate, events } = await generationSetup(seeds);

    const first = await generate();
    const generated = await reload(pool, first);
    const [opening, semifinals] = generated.stages[0]!.rounds;
    const [topSemifinal, bottomSemifinal] = semifinals!.encounters;

    expect(generated).toEqual(first);
    expect(topSemifinal).toMatchObject({
      home: {
        kind: "team",
        teamId: "seed-1",
        advancedFrom: { kind: "winner", encounterId: opening!.encounters[0]!.id },
      },
      away: { kind: "winner", encounterId: opening!.encounters[1]!.id },
      series: null,
    });
    expect(bottomSemifinal).toMatchObject({
      home: { kind: "team", teamId: "seed-2" },
      away: { kind: "team", teamId: "seed-3" },
      series: { resolutionMode: "aggregate_score" },
    });
    expect(await countRows(pool, "encounter_schedule_snapshots", bottomSemifinal!.id)).toBe(1);
    expect(await countRows(pool, "official_matches", bottomSemifinal!.id)).toBe(2);
    expect(await countRows(pool, "encounter_schedule_snapshots", topSemifinal!.id)).toBe(0);

    const replay = await generate();
    expect(replay).toEqual(first);
    expect(await countAll(pool, "encounter_schedule_snapshots")).toBe(2);
    expect(await countAll(pool, "official_matches")).toBe(4);
    expect(events).toHaveLength(2);
  });

  it("writes nothing when an Encounter ID already belongs to another competition", async () => {
    const seeds = ["seed-1", "seed-2", "seed-3", "seed-4"].map(asTeamId);
    const { pool, generate } = await generationSetup(seeds);
    const [taken, free] = (await generate()).stages[0]!.rounds[0]!.encounters;
    await insertTenant(pool, "org-foreign", "comp-foreign");
    await pool.query(`DELETE FROM fixture_plans`);
    await pool.query(`DELETE FROM official_matches`);
    await pool.query(`DELETE FROM encounter_schedule_snapshots WHERE encounter_id = $1`, [
      free!.id,
    ]);
    await pool.query(
      `UPDATE encounter_schedule_snapshots
       SET organization_id = 'org-foreign', competition_id = 'comp-foreign'`,
    );
    const encounters = new PostgresEncounterScheduleRepository(pool);
    const foreign = await encounters.findById(taken!.id);

    await expect(generate()).rejects.toMatchObject({ code: "23503" });

    expect(await encounters.findById(taken!.id)).toEqual(foreign);
    expect(await countAll(pool, "encounter_schedule_snapshots")).toBe(1);
    expect(await countAll(pool, "official_matches")).toBe(0);
    expect(await countAll(pool, "fixture_plans")).toBe(0);
  });

  it("updates own Encounters in one batch and leaves a foreign row untouched", async () => {
    const { pool, generate } = await generationSetup(["seed-1", "seed-2"].map(asTeamId));
    const [own] = (await generate()).stages[0]!.rounds[0]!.encounters;
    const encounters = new PostgresEncounterScheduleRepository(pool);
    const matches = new PostgresOfficialMatchRepository(pool);
    const before = await encounters.findById(own!.id);
    const moved = { ...before!, scheduledStartAt: new Date("2026-12-01T01:00:00.000Z") };
    const added = { ...moved, encounterId: asEncounterId("added") };

    await encounters.upsertMany([
      { ...moved, competitionId: asCompetitionId("comp-other") },
      added,
    ]);
    expect(await encounters.findById(own!.id)).toEqual(before);
    expect(await encounters.findById(added.encounterId)).toEqual(added);
    await encounters.upsertMany([moved]);
    expect(await encounters.findById(own!.id)).toEqual(moved);

    const [first, second] = await matches.listByEncounter(own!.id);
    const next = [first!, second!].map((match) => ({
      ...match,
      id: asOfficialMatchSlotId(`${match.id}:again`),
      scheduledStartAt: moved.scheduledStartAt,
    }));
    await matches.upsertMany(next);
    expect(await matches.listByEncounter(own!.id)).toEqual([first, second]);
    await matches.saveSchedules(next);
    expect(await matches.listByEncounter(own!.id)).toEqual(
      [first!, second!].map((match) => ({ ...match, scheduledStartAt: moved.scheduledStartAt })),
    );
  });
});

async function generationSetup(seeds: readonly TeamId[]) {
  if (!databaseUrl) throw new Error("TEST_DATABASE_URL is required");
  const schema = await createIsolatedSchema(databaseUrl, "fixture_generate");
  schemas.push(schema);
  await migrateIsolatedSchema(schema.pool);
  await insertTenant(schema.pool, organizationId, competitionId);
  for (const teamId of seeds) {
    await schema.pool.query(
      `INSERT INTO teams (id, organization_id, name, created_at, created_by_actor_id)
       VALUES ($1, $2, $1, NOW(), 'tenant-organizer')`,
      [teamId, organizationId],
    );
  }
  const source: CompetitionFixtureSourceSnapshot = {
    organizationId,
    competitionId,
    status: "published",
    format: "knockout",
    timeZone: "America/Lima",
    rulesVersion: 1,
    officialMatchCounts: { regular: 1, knockout: 2 },
    resolutionModes: { regular: "independent_matches", knockout: "aggregate_score" },
    standingPoints: { winPoints: 3, drawPoints: 1, lossPoints: 0 },
    pointDeductions: [],
    approvedParticipants: seeds,
  };
  const events: unknown[] = [];
  const useCase = new GenerateCompetitionFixtureUseCase({
    authorization: {
      decide: async (request) => ({ ...request, allowed: true, reason: "allowed" }),
      getEffectiveAccess: async (input) => ({ ...input, roles: [], permissions: [] }),
    },
    clock: { now: () => new Date("2026-10-20T00:00:00.000Z") },
    encounters: new PostgresEncounterScheduleRepository(schema.pool),
    eventPublisher: {
      publish: async (event) => {
        events.push(event);
      },
      publishMany: async (batch) => {
        events.push(...batch);
      },
    },
    fixtures: new PostgresFixturePlanRepository(schema.pool),
    matches: new PostgresOfficialMatchRepository(schema.pool),
    mutationLock: { runExclusive: async (_encounterId, operation) => operation() },
    occupancy: { hasApprovedOfficialResult: async () => false },
    openSelections: { cancelOpen: async () => undefined },
    source: { load: async () => source },
    transaction: new PostgresTransactionPort(schema.pool),
  });
  const generate = async () => {
    const outcome = await useCase.execute({
      actorId: asActorId("tenant-organizer"),
      organizationId,
      competitionId,
      generationVersion: 1,
      startsAt: new Date("2026-11-01T01:00:00.000Z"),
      roundIntervalDays: 7,
      homeAndAway: false,
    });
    if (!outcome.isOk()) throw outcome.error;
    return outcome.value;
  };
  return { pool: schema.pool, generate, events };
}

async function setup() {
  if (!databaseUrl) throw new Error("TEST_DATABASE_URL is required");
  const schema = await createIsolatedSchema(databaseUrl, "fixture_advance");
  schemas.push(schema);
  await migrateIsolatedSchema(schema.pool);
  await insertTenant(schema.pool, organizationId, competitionId);
  for (const teamId of teams) {
    await schema.pool.query(
      `INSERT INTO teams (id, organization_id, name, created_at, created_by_actor_id)
       VALUES ($1, $2, $1, NOW(), 'tenant-organizer')`,
      [teamId, organizationId],
    );
  }
  const plan = generateFixturePlan({
    organizationId,
    competitionId,
    generationVersion: 1,
    rulesVersion: 1,
    format: "knockout",
    timeZone: "America/Lima",
    startsAt: new Date("2026-11-01T01:00:00.000Z"),
    roundIntervalDays: 7,
    officialMatchCounts: { regular: 1, knockout: 2 },
    resolutionModes: { regular: "independent_matches", knockout: "aggregate_score" },
    seed: teams,
    homeAndAway: false,
  });
  const fixtures = new PostgresFixturePlanRepository(schema.pool);
  await fixtures.save(plan);
  const scores = new Map<EncounterId, OfficialEncounterScore>();
  const source: CompetitionFixtureSourceSnapshot = {
    organizationId,
    competitionId,
    status: "published",
    format: "knockout",
    timeZone: "America/Lima",
    rulesVersion: 1,
    officialMatchCounts: { regular: 1, knockout: 2 },
    resolutionModes: { regular: "independent_matches", knockout: "aggregate_score" },
    standingPoints: { winPoints: 3, drawPoints: 1, lossPoints: 0 },
    pointDeductions: [],
    approvedParticipants: teams,
  };
  const deps = {
    clock: { now: () => new Date("2026-11-10T00:00:00.000Z") },
    editGuard: {
      canEdit: async ({ encounterId }: { encounterId: EncounterId }) => !scores.has(encounterId),
    },
    encounters: new PostgresEncounterScheduleRepository(schema.pool),
    fixtures,
    matches: new PostgresOfficialMatchRepository(schema.pool),
    mutationLock: new PostgresEncounterMutationLock(schema.pool),
    participants: { participantsChanged: async () => undefined },
    scores: { listApproved: async () => scores },
    source: { load: async () => source },
  };
  const tieDecision = new ResolveFixtureTieUseCase({
    ...deps,
    audit: new PostgresFixtureAuditPort(schema.pool),
    authorization: {
      decide: async (request) => ({ ...request, allowed: true, reason: "allowed" }),
      getEffectiveAccess: async (input) => ({ ...input, roles: [], permissions: [] }),
    },
  });
  const transaction = new PostgresTransactionPort(schema.pool);
  const resolve = (encounterId: EncounterId, teamId: TeamId | null, requestId: string) =>
    transaction.runInTransaction(() =>
      tieDecision.execute({
        actorId: asActorId("tenant-organizer"),
        organizationId,
        competitionId,
        fixturePlanId: plan.id,
        encounterId,
        side: "away",
        teamId,
        reason: "Penales desempate",
        requestId,
      }),
    );
  const useCase = new AdvanceFixtureFromOfficialResultUseCase({
    ...deps,
    swissRounds: {
      execute: async () => {
        throw new Error("Only a Swiss plan delegates to the Swiss reconciliation");
      },
    },
  });
  const advance = async (encounterId: EncounterId) => {
    const outcome = await useCase.execute({ organizationId, competitionId, encounterId });
    if (!outcome.isOk()) throw outcome.error;
    return outcome.value;
  };
  return { pool: schema.pool, plan, scores, advance, resolve };
}

function approve(
  scores: Map<EncounterId, OfficialEncounterScore>,
  encounterId: EncounterId,
  [homeGoals, awayGoals]: readonly [number, number],
): void {
  scores.set(encounterId, {
    officialResultId: `result:${encounterId}`,
    revision: 1,
    slots: [{ officialSlot: 1, homeGoals, awayGoals }],
  });
}

async function reload(pool: Pool, plan: FixturePlan): Promise<FixturePlan> {
  const loaded = await new PostgresFixturePlanRepository(pool).findById(
    plan.organizationId,
    plan.competitionId,
    plan.id,
  );
  if (!loaded) throw new Error("fixture plan disappeared");
  return loaded;
}

function findFinal(plan: FixturePlan) {
  return plan.stages[0]!.rounds[1]!.encounters[0]!;
}

async function countRows(pool: Pool, table: string, encounterId: EncounterId): Promise<number> {
  const result = await pool.query(
    `SELECT count(*)::int AS count FROM ${table} WHERE encounter_id = $1`,
    [encounterId],
  );
  return result.rows[0].count;
}

async function countAll(pool: Pool, table: string): Promise<number> {
  const result = await pool.query(`SELECT count(*)::int AS count FROM ${table}`);
  return result.rows[0].count;
}
