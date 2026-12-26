import { RESULT_PERMISSION } from "@futrob/results";
import { parseOrganizationSlug } from "@futrob/organizations";
import {
  asFixtureRoundId,
  asFixtureStageId,
  ENCOUNTER_PERMISSION,
  type FixtureEncounter,
  type FixturePlan,
} from "@futrob/scheduling";
import {
  asActorId,
  asCompetitionId,
  asEncounterId,
  asOfficialMatchSlotId,
  asOrganizationId,
  asTeamId,
  type ActorId,
  type CompetitionId,
  type EncounterId,
  type TeamId,
} from "@futrob/shared-kernel";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  advance,
  buildDispute,
  createTransition,
  newRef,
} from "@/adapters/results/official-selection.fixtures.ts";
import type { CompetitionEncounterCursorKey } from "@/application/scheduling/paired-encounters.ts";
import { stubFetch } from "@/http/http-app.harness.ts";
import {
  createIsolatedSchema,
  migrateIsolatedSchema,
  type IsolatedSchema,
} from "@/testing/isolated-schema.ts";
import { assignOrganizationPlanForTest } from "@/testing/organization-plan.fixture.ts";
import { seedActors } from "@/testing/seed-actors.ts";
import { createModules, type AppModules } from "./create-modules.ts";

const databaseUrl = process.env.TEST_DATABASE_URL;
const suite = describe.skipIf(!databaseUrl);

const SEEDED_AT = new Date("2026-10-01T12:00:00.000Z");
const KICKOFF = new Date("2026-11-02T01:00:00.000Z");
const ORG = asOrganizationId("org-encounter-list");
const FOREIGN_ORG = asOrganizationId("org-encounter-list-foreign");
const SMALL = asCompetitionId("competition-encounter-list-small");
const LARGE = asCompetitionId("competition-encounter-list-large");
const HOME = asTeamId("team-encounter-list-home");
const RIVAL = asTeamId("team-encounter-list-rival");
const OTHER = asTeamId("team-encounter-list-other");
const ORGANIZER = asActorId("actor-encounter-list-organizer");
const STAFF = asActorId("actor-encounter-list-staff");
const CAPTAIN = asActorId("actor-encounter-list-captain");
const OUTSIDER = asActorId("actor-encounter-list-outsider");
const FOREIGN_ORGANIZER = asActorId("actor-encounter-list-foreign-organizer");

suite("competition Encounter list authorization on Postgres", () => {
  let isolated: IsolatedSchema;
  let modules: AppModules;

  beforeEach(async () => {
    isolated = await createIsolatedSchema(databaseUrl ?? "", "encounter_list_authorization");
    await migrateIsolatedSchema(isolated.pool);
    modules = createModules({
      fetcher: stubFetch,
      eaClubsBaseUrl: "https://proclubs.ea.com/api/fc",
      pool: isolated.pool,
    });
    await seed(modules, isolated);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await isolated?.drop();
  });

  const ownOf = (competitionId: CompetitionId) => asEncounterId(`${competitionId}:own`);
  const othersOf = (competitionId: CompetitionId, count: number) =>
    Array.from({ length: count }, (_, index) => asEncounterId(`${competitionId}:other-${index}`));

  async function list(actorId: ActorId, competitionId: CompetitionId, organizationId = ORG) {
    const result = await modules.listCompetitionEncounters.execute({
      actorId,
      organizationId,
      competitionId,
    });
    return result ? result.encounters.map((entry) => entry.encounterId).sort() : null;
  }

  async function grant(actorId: ActorId, encounterId: EncounterId, effect: "allow" | "deny") {
    await modules.organizations.repositories.grants.upsert({
      id: `${effect}:${actorId}:${encounterId}`,
      organizationId: ORG,
      actorId,
      permission: ENCOUNTER_PERMISSION.read,
      effect,
      scopeType: "encounter",
      scopeId: encounterId,
      grantedByActorId: ORGANIZER,
      reason: null,
      createdAt: SEEDED_AT,
      updatedAt: SEEDED_AT,
    });
  }

  /** SQL statements the listing sends to Postgres for one actor. */
  async function statements(actorId: ActorId, competitionId: CompetitionId) {
    const query = vi.spyOn(isolated.pool, "query");
    await list(actorId, competitionId);
    const count = query.mock.calls.length;
    query.mockRestore();
    return count;
  }

  it("honours Encounter denials and grants per actor and keeps tenants apart", async () => {
    const others = othersOf(LARGE, 50);
    await grant(STAFF, ownOf(LARGE), "deny");
    await grant(CAPTAIN, others[0]!, "allow");
    await grant(OUTSIDER, others[1]!, "allow");

    expect(await list(ORGANIZER, LARGE)).toEqual([ownOf(LARGE), ...others].sort());
    expect(await list(STAFF, LARGE)).toEqual([...others].sort());
    expect(await list(CAPTAIN, LARGE)).toEqual([ownOf(LARGE), others[0]].sort());
    expect(await list(OUTSIDER, LARGE)).toEqual([others[1]]);
    expect(await list(OUTSIDER, SMALL)).toBeNull();
    expect(await list(FOREIGN_ORGANIZER, LARGE)).toBeNull();
    expect(await list(FOREIGN_ORGANIZER, LARGE, FOREIGN_ORG)).toBeNull();

    await grant(CAPTAIN, ownOf(LARGE), "deny");
    expect(await list(CAPTAIN, LARGE)).toEqual([others[0]]);
  });

  async function seedDispute(competitionId: CompetitionId, rival: ActorId) {
    const created = createTransition(
      { organizationId: ORG, competitionId },
      ownOf(competitionId),
      rival,
      [newRef()],
    );
    const selections = modules.results.selections;
    expect(
      await selections.commitTransition({
        ...created,
        newProposals: [{ ...created.proposal, proposingTeamId: RIVAL }],
        actions: [{ ...created.action, teamId: RIVAL }],
      }),
    ).toEqual({ status: "committed" });
    const dispute = buildDispute(created.selection, CAPTAIN, { openedByTeamId: HOME });
    expect(
      await selections.commitTransition({
        expectedVersion: created.selection.version,
        selection: advance(created.selection, { status: "disputed" }),
        newProposals: [],
        actions: [],
        dispute: { kind: "open", dispute },
        references: { acquire: [], release: "none" },
      }),
    ).toEqual({ status: "committed" });
  }

  it("limits dispute review to the delegated competition until revocation", async () => {
    // Two active competitions plus a separate competition staff seat require League.
    await assignOrganizationPlanForTest(modules, { organizationId: ORG, actorId: ORGANIZER });
    const delegate = asActorId("competition-staff");
    const rival = asActorId("rival-captain");
    await seedActors(isolated.pool, delegate, rival);
    await modules.organizations.repositories.memberships.add({
      organizationId: ORG,
      actorId: delegate,
      role: "member",
      createdAt: SEEDED_AT,
    });
    const queue = (competitionId: CompetitionId, actorId = delegate) =>
      modules.listCompetitionDisputes.execute({ actorId, organizationId: ORG, competitionId });
    const openQueue = (id: CompetitionId) => ({
      competition: { id },
      disputes: [{ encounterId: ownOf(id), status: "disputed", dispute: { status: "open" } }],
    });
    for (const id of [SMALL, LARGE]) {
      await seedDispute(id, rival);
      const joined = await modules.competitions.join.execute({
        organizationId: ORG,
        competitionId: id,
        actorId: delegate,
        role: "staff",
      });
      if (!joined.isOk()) throw joined.error;
      expect(joined.value.role).toBe("staff");
      // Organization staff can already review disputes in both competitions.
      expect(await queue(id, STAFF)).toMatchObject(openQueue(id));
      expect(await queue(id)).toBeNull();
    }
    const scope = { organizationId: ORG, competitionId: SMALL };
    const saved = await modules.authorization.upsertGrant.execute({
      actorId: ORGANIZER,
      targetActorId: delegate,
      organizationId: ORG,
      permission: RESULT_PERMISSION.resultApprove,
      effect: "allow",
      scopeType: "competition",
      scopeId: SMALL,
      scope,
    });
    if (!saved.isOk()) throw saved.error;
    expect(await queue(SMALL)).toMatchObject(openQueue(SMALL));
    expect(await queue(LARGE)).toBeNull();
    const forbidden = await modules.officialSelection.reviewDispute.execute({
      actorId: delegate,
      organizationId: ORG,
      encounterId: ownOf(LARGE),
      expectedVersion: 2,
      commandKey: "review-ungranted",
    });
    if (forbidden.isOk()) throw new Error("Reviewed a dispute outside the grant");
    expect(forbidden.error.code).toBe("results.official_result_forbidden");
    const revoked = await modules.authorization.deleteGrant.execute({
      actorId: ORGANIZER,
      grantId: saved.value.id,
      scope,
    });
    if (!revoked.isOk()) throw revoked.error;
    for (const id of [SMALL, LARGE]) {
      expect(await queue(id)).toBeNull();
      expect(await queue(id, STAFF)).toMatchObject(openQueue(id));
    }
  });

  it("sends as many statements for 51 Encounters as for 2", async () => {
    await grant(STAFF, ownOf(LARGE), "deny");
    await grant(STAFF, ownOf(SMALL), "deny");
    for (const actorId of [STAFF, CAPTAIN, OUTSIDER]) {
      const small = await statements(actorId, SMALL);
      const large = await statements(actorId, LARGE);
      expect({ actorId, large }).toEqual({ actorId, large: small });
    }
  });

  async function page(actorId: ActorId, competitionId: CompetitionId, limit: number) {
    const result = await modules.listCompetitionEncounters.execute({
      actorId,
      organizationId: ORG,
      competitionId,
      pagination: { limit },
    });
    return result
      ? { ids: result.encounters.map((entry) => entry.encounterId), hasMore: result.hasMore }
      : null;
  }

  async function pageStatements(actorId: ActorId, competitionId: CompetitionId, limit: number) {
    const query = vi.spyOn(isolated.pool, "query");
    await page(actorId, competitionId, limit);
    const count = query.mock.calls.length;
    query.mockRestore();
    return count;
  }

  it("pages Encounters for a captain who reads one of them with as many statements for 51 as for 2 (#406)", async () => {
    expect(await page(CAPTAIN, LARGE, 1)).toEqual({ ids: [ownOf(LARGE)], hasMore: false });
    expect(await page(CAPTAIN, SMALL, 1)).toEqual({ ids: [ownOf(SMALL)], hasMore: false });

    await grant(STAFF, ownOf(LARGE), "deny");
    await grant(STAFF, ownOf(SMALL), "deny");
    for (const actorId of [STAFF, CAPTAIN, OUTSIDER]) {
      const small = await pageStatements(actorId, SMALL, 1);
      const large = await pageStatements(actorId, LARGE, 1);
      expect({ actorId, large }).toEqual({ actorId, large: small });
    }
  });

  /** A second active plan overlaps the first on kickoff, stage order and round number. */
  async function extendFixture() {
    const [plan] = await modules.scheduling.fixturePlans.listActive(ORG, LARGE);
    const ids = othersOf(LARGE, 260).slice(50);
    const league = asFixtureStageId("second-league");
    const playoffs = asFixtureStageId("second-playoffs");
    const round = (stageId: typeof league, number: number, offset: number) => {
      const roundId = asFixtureRoundId(`${stageId}-round-${number}`);
      const encounters = ids.slice(offset, offset + 70).map((id, index): FixtureEncounter => ({
        id,
        stageId,
        roundId,
        order: index + 1,
        home: { kind: "team", teamId: RIVAL },
        away: { kind: "team", teamId: OTHER },
        scheduledStartAt: KICKOFF,
        officialMatchCount: 2,
        series: {
          id: `series-${id}`,
          resolutionMode: "aggregate_score",
          officialMatches: [
            { id: asOfficialMatchSlotId(`${id}:1`), slot: 1 },
            { id: asOfficialMatchSlotId(`${id}:2`), slot: 2 },
          ],
        },
      }));
      return { id: roundId, stageId, number, scheduledStartAt: KICKOFF, encounters };
    };
    const stages: FixturePlan["stages"] = [
      { id: league, kind: "league", order: 1, rounds: [round(league, 1, 0), round(league, 2, 70)] },
      { id: playoffs, kind: "playoffs", order: 2, rounds: [round(playoffs, 1, 140)] },
    ];
    await modules.scheduling.fixturePlans.save({
      ...plan!,
      id: "second-plan",
      generationVersion: 2,
      format: "league-playoffs",
      stages,
    });
    for (const { id, stageId } of stages.flatMap((stage) =>
      stage.rounds.flatMap((entry) => entry.encounters),
    )) {
      await modules.scheduling.encounters.upsert({
        encounterId: id,
        organizationId: ORG,
        competitionId: LARGE,
        stageId,
        homeTeamId: RIVAL,
        awayTeamId: OTHER,
        scheduledStartAt: KICKOFF,
        officialMatchCount: 2,
      });
    }
    return ids;
  }

  it("reads only the fixture rows needed by successive authorization batches (#438)", async () => {
    await extendFixture();
    async function fixtureReads(actorId: ActorId, competitionId: CompetitionId) {
      const query = vi.spyOn(isolated.pool, "query");
      const result = await page(actorId, competitionId, 1);
      const reads = query.mock.calls.flatMap(([sql], index) =>
        typeof sql === "string" && /FROM fixture_encounters/i.test(sql)
          ? [query.mock.settledResults[index]]
          : [],
      );
      query.mockRestore();
      return { result, reads };
    }
    const read = (rowCount: number) => ({ type: "fulfilled", value: { rowCount } });
    expect((await fixtureReads(STAFF, SMALL)).reads).toMatchObject([read(2)]);
    expect((await fixtureReads(STAFF, LARGE)).reads).toMatchObject([read(64)]);
    // Only the captain's own Encounter is visible. Scan beyond a fully denied batch
    // to prove there is no second readable row.
    expect(await fixtureReads(CAPTAIN, LARGE)).toMatchObject({
      result: { ids: [ownOf(LARGE)], hasMore: false },
      reads: [read(64), read(128), read(69)],
    });
  });

  it("seeks past a deep cursor when thousands of encounters share one kickoff", async () => {
    await isolated.pool.query(
      `INSERT INTO fixture_encounters (
         id, fixture_plan_id, stage_id, round_id, organization_id, competition_id,
         encounter_order, home_slot, away_slot, scheduled_start_at, official_match_count
       )
       SELECT 'tied-' || lpad(n::text, 5, '0'), fixture_plan_id, stage_id, round_id,
              organization_id, competition_id, n + 100, home_slot, away_slot,
              scheduled_start_at, official_match_count
       FROM fixture_encounters CROSS JOIN generate_series(1, 10000) n WHERE id = $1`,
      [ownOf(LARGE)],
    );
    await isolated.pool.query(
      "ANALYZE fixture_encounters, fixture_plans, fixture_stages, fixture_rounds",
    );
    const query = vi.spyOn(isolated.pool, "query");
    const limit = 64;
    const rows = await modules.scheduling.fixturePlans.listActivePairedEncounters({
      organizationId: ORG,
      competitionId: LARGE,
      limit,
      after: {
        scheduledStartAt: KICKOFF,
        stageOrder: 1,
        roundNumber: 1,
        encounterId: asEncounterId("tied-05000"),
      },
    });
    const [sql, params]: readonly unknown[] = query.mock.calls[0]!;
    query.mockRestore();
    expect(rows).toHaveLength(limit);
    expect(rows[0]?.encounter.id).toBe("tied-05001");
    if (typeof sql !== "string" || !Array.isArray(params))
      throw new Error("Expected a bound query");
    // Check rows examined inside Postgres as well as those returned to Node.
    const plan = await isolated.pool.query(
      `EXPLAIN (ANALYZE, TIMING OFF, FORMAT JSON) ${sql}`,
      params,
    );
    const scanned = encounterRowsRead(plan.rows[0]["QUERY PLAN"][0].Plan);
    expect(scanned).toBeGreaterThanOrEqual(limit);
    expect(scanned).toBeLessThanOrEqual(2 * limit);
  });

  it("walks multiple active plans in legacy order across denials, sub-millisecond kickoffs and rounds", async () => {
    const ids = await extendFixture();
    await grant(STAFF, ids[17]!, "deny");
    await grant(STAFF, ids[150]!, "deny");
    await isolated.pool.query(
      `UPDATE fixture_encounters SET closed_without_result = true WHERE id = $1`,
      [ids[1]],
    );
    await isolated.pool.query(
      `UPDATE fixture_encounters SET away_slot = '{"kind":"bye"}' WHERE id = $1`,
      [ids[2]],
    );
    await isolated.pool.query(
      `UPDATE fixture_encounters SET scheduled_start_at = scheduled_start_at + interval '1 day' WHERE id = $1`,
      [ids[3]],
    );
    // PostgreSQL retains microseconds while the API cursor and legacy sort use Date.
    await isolated.pool.query(
      `UPDATE fixture_encounters SET scheduled_start_at = scheduled_start_at +
         CASE WHEN encounter_order % 2 = 0 THEN interval '900 microseconds'
              ELSE interval '123 microseconds' END
       WHERE competition_id = $1`,
      [LARGE],
    );
    const input = { actorId: STAFF, organizationId: ORG, competitionId: LARGE };
    const full = await modules.listCompetitionEncounters.execute(input);
    expect(full?.encounters).toHaveLength(257);
    const limit = 25;
    let after: CompetitionEncounterCursorKey | undefined;
    const expected = full!.encounters;
    for (let offset = 0; offset < expected.length; offset += limit) {
      const current = await modules.listCompetitionEncounters.execute({
        ...input,
        pagination: { limit, after },
      });
      expect(current?.encounters).toEqual(expected.slice(offset, offset + limit));
      expect(current?.hasMore).toBe(offset + limit < expected.length);
      const last = current!.encounters.at(-1)!;
      after = {
        scheduledStartAt: last.scheduledStartAt,
        stageOrder: last.round.stage.order,
        roundNumber: last.round.number,
        encounterId: last.encounterId,
      };
    }
    const fixtures = modules.scheduling.fixturePlans;
    expect(
      await fixtures.listActivePairedEncounters({ ...input, organizationId: FOREIGN_ORG, limit }),
    ).toEqual([]);
    await fixtures.markSuperseded(ORG, LARGE, `${LARGE}:plan`);
    expect((await page(STAFF, LARGE, 100))?.ids).toHaveLength(51);
  });

  async function seed(app: AppModules, schema: IsolatedSchema) {
    await seedActors(schema.pool, ORGANIZER, STAFF, CAPTAIN, OUTSIDER, FOREIGN_ORGANIZER);
    for (const [id, slug, organizer] of [
      [ORG, "org-encounter-list", ORGANIZER],
      [FOREIGN_ORG, "org-encounter-list-foreign", FOREIGN_ORGANIZER],
    ] as const) {
      await app.organizations.repositories.organizations.create({
        id,
        name: slug,
        normalizedName: slug,
        slug: parseOrganizationSlug(slug)!,
        timeZone: "America/Lima",
        logo: { kind: "monogram" },
        createdAt: SEEDED_AT,
        createdByActorId: organizer,
      });
      await app.organizations.repositories.memberships.add({
        organizationId: id,
        actorId: organizer,
        role: "organizer",
        createdAt: SEEDED_AT,
      });
    }
    await app.organizations.repositories.memberships.add({
      organizationId: ORG,
      actorId: STAFF,
      role: "staff",
      createdAt: SEEDED_AT,
    });
    for (const team of [HOME, RIVAL, OTHER]) {
      await app.teams.repositories.teams.save({
        id: team,
        organizationId: ORG,
        name: team,
        createdAt: SEEDED_AT,
        createdByActorId: ORGANIZER,
        creationKey: null,
      });
    }
    const profile = await app.teams.repositories.profiles.saveIfAbsent({
      id: `profile-${CAPTAIN}`,
      actorId: CAPTAIN,
      createdAt: SEEDED_AT,
    });
    for (const [competitionId, otherCount] of [
      [SMALL, 1],
      [LARGE, 50],
    ] as const) {
      await competition(app, competitionId);
      for (const team of [HOME, RIVAL, OTHER]) {
        await app.competitions.entryRepository.save({
          id: `entry-${competitionId}-${team}`,
          organizationId: ORG,
          competitionId,
          teamId: team,
          status: "approved",
          createdAt: SEEDED_AT,
          creationKey: null,
        });
      }
      await app.teams.repositories.rosters.add({
        id: `roster-${competitionId}-${CAPTAIN}`,
        organizationId: ORG,
        competitionId,
        teamId: HOME,
        playerProfileId: profile.id,
        gameAccountId: null,
        role: "captain",
        createdAt: SEEDED_AT,
      });
      const encounters: [EncounterId, TeamId, TeamId][] = [
        [ownOf(competitionId), HOME, RIVAL],
        ...othersOf(competitionId, otherCount).map((id): [EncounterId, TeamId, TeamId] => [
          id,
          RIVAL,
          OTHER,
        ]),
      ];
      const stageId = asFixtureStageId(`${competitionId}:stage:1`);
      const roundId = asFixtureRoundId(`${stageId}:round:1`);
      for (const [encounterId, homeTeamId, awayTeamId] of encounters) {
        await app.scheduling.encounters.upsert({
          encounterId,
          organizationId: ORG,
          competitionId,
          stageId,
          homeTeamId,
          awayTeamId,
          scheduledStartAt: KICKOFF,
          officialMatchCount: 1,
        });
      }
      const fixtureEncounters = encounters.map(([id, home, away], index): FixtureEncounter => ({
        id,
        stageId,
        roundId,
        order: index + 1,
        home: { kind: "team", teamId: home },
        away: { kind: "team", teamId: away },
        scheduledStartAt: KICKOFF,
        officialMatchCount: 1,
        series: null,
      }));
      const plan: FixturePlan = {
        id: `${competitionId}:plan`,
        revision: 1,
        status: "active",
        generationKey: `${competitionId}:key`,
        generationFingerprint: `${competitionId}:fingerprint`,
        organizationId: ORG,
        competitionId,
        rulesVersion: 1,
        generationVersion: 1,
        format: "league",
        timeZone: "America/Lima",
        homeAndAway: false,
        seed: [HOME, RIVAL, OTHER],
        stages: [
          {
            id: stageId,
            kind: "league",
            order: 1,
            rounds: [
              {
                id: roundId,
                stageId,
                number: 1,
                scheduledStartAt: KICKOFF,
                encounters: fixtureEncounters,
              },
            ],
          },
        ],
      };
      await app.scheduling.fixturePlans.save(plan);
    }
  }
});

async function competition(app: AppModules, id: CompetitionId) {
  await app.competitions.repository.saveDraft({
    competition: {
      id,
      organizationId: ORG,
      name: id,
      status: "published",
      modality: "fc-clubs",
      exploreListing: "listed",
      resultSource: "ea-clubs",
      manualPlayerStatsEnabled: false,
      gameEdition: "fc26",
      platform: "playstation",
      region: "south-america",
      timeZone: "America/Lima",
      format: "league",
      teams: { min: 2, max: null },
      schedule: { startsOn: null, endsOn: null },
      cover: { kind: "preset", preset: "cup" },
      createdByActorId: ORGANIZER,
      createdAt: SEEDED_AT,
      updatedAt: SEEDED_AT,
    },
    rules: {
      competitionId: id,
      version: 1,
      regularStage: {
        officialMatchesPerEncounter: 1,
        resolutionMode: "independent_matches",
        winPoints: 3,
        drawPoints: 1,
        lossPoints: 0,
        allowRescheduling: true,
        maxReschedulesPerTeam: 2,
        minimumRescheduleNoticeHours: 12,
        rescheduleProposalExpiryHours: 12,
        rescheduleRequiresOpponentApproval: true,
        rescheduleRequiresOrganizerApproval: false,
      },
      knockoutStage: null,
      awayGoalsEnabled: false,
      maxRosterSize: 11,
      rankingEligibility: null,
      createdAt: SEEDED_AT,
    },
  });
}

interface PlanNode {
  "Relation Name"?: string;
  "Actual Rows": number;
  "Actual Loops": number;
  "Rows Removed by Filter"?: number;
  Plans?: PlanNode[];
}

function encounterRowsRead(node: PlanNode): number {
  if (node["Relation Name"] === "fixture_encounters") {
    return (node["Actual Rows"] + (node["Rows Removed by Filter"] ?? 0)) * node["Actual Loops"];
  }
  return (node.Plans ?? []).reduce((sum, child) => sum + encounterRowsRead(child), 0);
}
