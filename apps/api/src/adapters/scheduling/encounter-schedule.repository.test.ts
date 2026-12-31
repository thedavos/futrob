import {
  asCompetitionId,
  asEncounterId,
  asOfficialMatchSlotId,
  asOrganizationId,
  asTeamId,
} from "@futrob/shared-kernel";
import {
  asFixtureStageId,
  type EncounterScheduleSnapshot,
  type OfficialMatch,
  type OfficialMatchRepository,
} from "@futrob/scheduling";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import {
  createIsolatedSchema,
  insertTenant,
  migrateIsolatedSchema,
  type IsolatedSchema,
} from "@/testing/isolated-schema.ts";
import {
  InMemoryEncounterScheduleRepository,
  PostgresEncounterScheduleRepository,
} from "./encounter-schedule.repository.ts";
import {
  InMemoryOfficialMatchRepository,
  PostgresOfficialMatchRepository,
} from "./official-match.repository.ts";

describe("InMemoryEncounterScheduleRepository", () => {
  it("defensively refuses cross-tenant reparenting for an existing ID", async () => {
    const repository = new InMemoryEncounterScheduleRepository();
    const original = {
      encounterId: asEncounterId("encounter-1"),
      organizationId: asOrganizationId("org-1"),
      competitionId: asCompetitionId("competition-1"),
      stageId: asFixtureStageId("stage-1"),
      homeTeamId: asTeamId("home-1"),
      awayTeamId: asTeamId("away-1"),
      scheduledStartAt: new Date("2026-08-10T20:00:00.000Z"),
      officialMatchCount: 1 as const,
    };
    await repository.upsert(original);

    const overwritten = await repository.upsert({
      ...original,
      organizationId: asOrganizationId("org-2"),
    });

    expect(overwritten).toBeNull();
    expect(await repository.findById(original.encounterId)).toEqual(original);

    const other = { ...original, encounterId: asEncounterId("encounter-2") };
    await repository.upsertMany([
      { ...original, organizationId: asOrganizationId("org-2") },
      other,
    ]);
    expect(await repository.findById(original.encounterId)).toEqual(original);
    expect(await repository.findById(other.encounterId)).toEqual(other);
  });

  it("returns the earliest upcoming snapshot for the given teams", async () => {
    const repository = new InMemoryEncounterScheduleRepository();
    const now = new Date("2026-09-07T18:00:00.000Z");
    const later = {
      encounterId: asEncounterId("encounter-later"),
      organizationId: asOrganizationId("org-1"),
      competitionId: asCompetitionId("competition-1"),
      stageId: asFixtureStageId("stage-1"),
      homeTeamId: asTeamId("home-1"),
      awayTeamId: asTeamId("away-2"),
      scheduledStartAt: new Date("2026-09-08T21:00:00.000Z"),
      officialMatchCount: 1 as const,
    };
    const next = {
      encounterId: asEncounterId("encounter-next"),
      organizationId: asOrganizationId("org-1"),
      competitionId: asCompetitionId("competition-1"),
      stageId: asFixtureStageId("stage-1"),
      homeTeamId: asTeamId("away-2"),
      awayTeamId: asTeamId("home-1"),
      scheduledStartAt: new Date("2026-09-07T21:00:00.000Z"),
      officialMatchCount: 1 as const,
    };
    const past = {
      ...later,
      encounterId: asEncounterId("encounter-past"),
      scheduledStartAt: new Date("2026-09-07T17:00:00.000Z"),
    };
    const otherTeam = {
      ...later,
      encounterId: asEncounterId("encounter-other"),
      homeTeamId: asTeamId("home-9"),
      awayTeamId: asTeamId("away-9"),
      scheduledStartAt: new Date("2026-09-07T20:00:00.000Z"),
    };
    await repository.upsert(later);
    await repository.upsert(next);
    await repository.upsert(past);
    await repository.upsert(otherTeam);

    expect(await repository.findNextUpcomingByTeamIds([asTeamId("home-1")], now)).toEqual({
      encounter: next,
      startsAt: next.scheduledStartAt,
    });
    expect(await repository.findNextUpcomingByTeamIds([], now)).toBeNull();
  });

  describe("listByOrganizationTeamsAndWindow (#360)", () => {
    const snapshot = {
      encounterId: asEncounterId("encounter-two-legs"),
      organizationId: asOrganizationId("org-1"),
      competitionId: asCompetitionId("competition-1"),
      stageId: asFixtureStageId("stage-1"),
      homeTeamId: asTeamId("home-1"),
      awayTeamId: asTeamId("away-1"),
      // Earliest slot: Tuesday 20:00.
      scheduledStartAt: new Date("2026-09-15T20:00:00.000Z"),
      officialMatchCount: 2 as const,
    };

    function slot(slotNumber: 1 | 2, scheduledStartAt: string): OfficialMatch {
      return {
        id: asOfficialMatchSlotId(`${snapshot.encounterId}:${slotNumber}`),
        encounterId: snapshot.encounterId,
        organizationId: snapshot.organizationId,
        competitionId: snapshot.competitionId,
        slot: slotNumber,
        status: "scheduled",
        scheduledStartAt: new Date(scheduledStartAt),
        createdAt: new Date("2026-09-01T00:00:00.000Z"),
      };
    }

    async function seeded() {
      const matches = new InMemoryOfficialMatchRepository();
      await matches.upsertMany([
        slot(1, "2026-09-15T20:00:00.000Z"),
        slot(2, "2026-09-17T20:00:00.000Z"),
      ]);
      const repository = new InMemoryEncounterScheduleRepository(matches);
      await repository.upsert(snapshot);
      return repository;
    }

    it("finds the Encounter when only its slot 2 falls inside the range", async () => {
      const repository = await seeded();

      const found = await repository.listByOrganizationTeamsAndWindow({
        organizationId: snapshot.organizationId,
        teamIds: [snapshot.homeTeamId],
        from: new Date("2026-09-17T14:15:00.000Z"),
        to: new Date("2026-09-18T02:15:00.000Z"),
      });

      expect(found.map((row) => row.encounterId)).toEqual([snapshot.encounterId]);
    });

    it("leaves the Encounter out when no slot falls inside the range", async () => {
      const repository = await seeded();

      const found = await repository.listByOrganizationTeamsAndWindow({
        organizationId: snapshot.organizationId,
        teamIds: [snapshot.homeTeamId],
        from: new Date("2026-09-16T09:00:00.000Z"),
        to: new Date("2026-09-16T21:00:00.000Z"),
      });

      expect(found).toEqual([]);
    });

    it("keeps another organization's slots out of the range", async () => {
      const repository = await seeded();

      const found = await repository.listByOrganizationTeamsAndWindow({
        organizationId: asOrganizationId("org-2"),
        teamIds: [snapshot.homeTeamId],
        from: new Date("2026-09-17T14:15:00.000Z"),
        to: new Date("2026-09-18T02:15:00.000Z"),
      });

      expect(found).toEqual([]);
    });
  });
});

const databaseUrl = process.env.TEST_DATABASE_URL;

function defineCompetitionScopeContract(
  create: () => InMemoryEncounterScheduleRepository | PostgresEncounterScheduleRepository,
) {
  it("limits a batch with another organization's IDs to the requested competition (ADR-0004)", async () => {
    const repository = create();
    const [own, sibling, foreign] = (
      [
        ["encounter-own", "org-a", "comp-a"],
        ["encounter-sibling", "org-a", "comp-a-2"],
        ["encounter-foreign", "org-b", "comp-b"],
      ] as const
    ).map(([encounterId, organizationId, competitionId]): EncounterScheduleSnapshot => ({
      encounterId: asEncounterId(encounterId),
      organizationId: asOrganizationId(organizationId),
      competitionId: asCompetitionId(competitionId),
      stageId: asFixtureStageId("stage-1"),
      homeTeamId: asTeamId(`${organizationId}-home`),
      awayTeamId: asTeamId(`${organizationId}-away`),
      scheduledStartAt: new Date("2026-09-15T20:00:00.000Z"),
      officialMatchCount: 1,
    }));
    const rows = [own!, sibling!, foreign!];
    for (const row of rows) await repository.upsert(row);
    const encounterIds = [...rows.map((row) => row.encounterId), asEncounterId("encounter-gone")];
    const find = (organizationId: string, competitionId: string) =>
      repository.findInCompetition({
        organizationId: asOrganizationId(organizationId),
        competitionId: asCompetitionId(competitionId),
        encounterIds,
      });

    expect(await find("org-a", "comp-a")).toEqual([own]);
    expect(await find("org-b", "comp-b")).toEqual([foreign]);
    expect(await find("org-b", "comp-a")).toEqual([]);
  });
}

function defineNextUpcomingContract(
  create: () => {
    readonly repository: InMemoryEncounterScheduleRepository | PostgresEncounterScheduleRepository;
    readonly matches: Pick<OfficialMatchRepository, "upsertMany">;
  },
) {
  it("finds the second match moved to another day once the first is played", async () => {
    const { repository, matches } = create();
    const encounter = (id: string, start: string): EncounterScheduleSnapshot => ({
      encounterId: asEncounterId(id),
      organizationId: asOrganizationId("org-a"),
      competitionId: asCompetitionId("comp-a"),
      stageId: asFixtureStageId("stage-1"),
      homeTeamId: asTeamId("org-a-home"),
      awayTeamId: asTeamId("org-a-away"),
      scheduledStartAt: new Date(start),
      officialMatchCount: 2,
    });
    const split = encounter("encounter-split", "2026-10-13T20:00:00.000Z");
    const later = encounter("encounter-later", "2026-10-20T20:00:00.000Z");
    await repository.upsertMany([split, later]);
    await matches.upsertMany(
      (["2026-10-13T20:00:00.000Z", "2026-10-15T20:00:00.000Z"] as const).map((start, index) => ({
        id: asOfficialMatchSlotId(`encounter-split:official-match:${index + 1}`),
        encounterId: split.encounterId,
        organizationId: split.organizationId,
        competitionId: split.competitionId,
        slot: index === 0 ? 1 : 2,
        status: "scheduled",
        scheduledStartAt: new Date(start),
        createdAt: new Date("2026-10-01T00:00:00.000Z"),
      })),
    );
    const nextAt = (now: string) =>
      repository.findNextUpcomingByTeamIds([split.homeTeamId], new Date(now));

    expect(await nextAt("2026-10-12T00:00:00.000Z")).toEqual({
      encounter: split,
      startsAt: new Date("2026-10-13T20:00:00.000Z"),
    });
    expect(await nextAt("2026-10-14T00:00:00.000Z")).toEqual({
      encounter: split,
      startsAt: new Date("2026-10-15T20:00:00.000Z"),
    });
    expect(await nextAt("2026-10-16T00:00:00.000Z")).toEqual({
      encounter: later,
      startsAt: later.scheduledStartAt,
    });

    // Down to a single match, the stored second slot is no longer played.
    await repository.upsert({ ...split, officialMatchCount: 1 });
    expect(await nextAt("2026-10-14T00:00:00.000Z")).toEqual({
      encounter: later,
      startsAt: later.scheduledStartAt,
    });
    const day = {
      from: new Date("2026-10-15T00:00:00.000Z"),
      to: new Date("2026-10-16T00:00:00.000Z"),
    };
    expect(await repository.listStartingBetween({ ...day, limit: 10 })).toEqual([]);
    expect(
      await repository.listByOrganizationTeamsAndWindow({
        ...day,
        organizationId: split.organizationId,
        teamIds: [split.homeTeamId],
      }),
    ).toEqual([]);
  });
}

describe("encounter schedule contracts in memory", () => {
  defineCompetitionScopeContract(() => new InMemoryEncounterScheduleRepository());
  defineNextUpcomingContract(() => {
    const matches = new InMemoryOfficialMatchRepository();
    return { repository: new InMemoryEncounterScheduleRepository(matches), matches };
  });
});

describe.skipIf(!databaseUrl)("encounter schedule contracts on Postgres", () => {
  let isolated: IsolatedSchema;

  beforeAll(async () => {
    isolated = await createIsolatedSchema(databaseUrl!, "encounter_schedule");
    const { pool } = isolated;
    await migrateIsolatedSchema(pool);
    await insertTenant(pool, "org-a", "comp-a");
    await insertTenant(pool, "org-b", "comp-b");
    await pool.query(
      `INSERT INTO competitions (
         id, organization_id, name, status, modality, game_edition, platform,
         region, time_zone, format, created_by_actor_id, created_at, updated_at
       ) SELECT 'comp-a-2', organization_id, 'comp-a-2', status, modality, game_edition, platform,
                region, time_zone, format, created_by_actor_id, created_at, updated_at
         FROM competitions WHERE id = 'comp-a'`,
    );
    await pool.query(
      `INSERT INTO teams (id, organization_id, name, created_at, created_by_actor_id)
       SELECT org.id || side, org.id, org.id || side, NOW(), 'tenant-organizer'
       FROM organizations AS org, unnest(ARRAY['-home', '-away']) AS side`,
    );
  });

  afterAll(async () => {
    await isolated?.drop();
  });

  defineCompetitionScopeContract(() => new PostgresEncounterScheduleRepository(isolated.pool));
  defineNextUpcomingContract(() => ({
    repository: new PostgresEncounterScheduleRepository(isolated.pool),
    matches: new PostgresOfficialMatchRepository(isolated.pool),
  }));
});
