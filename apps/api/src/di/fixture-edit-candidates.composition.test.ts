import type {
  ProviderMatch,
  ProviderMatchRepository,
  RunningProviderSyncJob,
} from "@futrob/game-data";
import {
  asFixtureRoundId,
  asFixtureStageId,
  type FixtureEncounter,
  type FixturePlan,
} from "@futrob/scheduling";
import { asOfficialMatchSlotId, asTeamId, type EncounterId } from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { InMemoryProviderMatchRepository } from "@/adapters/game-data/persistence/in-memory.repository.ts";
import { PostgresProviderMatchRepository } from "@/adapters/game-data/persistence/postgres.repository.ts";
import { AssociateSyncedProviderMatches } from "@/application/game-data/associate-synced-provider-matches.ts";
import {
  createIsolatedSchema,
  migrateIsolatedSchema,
  type IsolatedSchema,
} from "@/testing/isolated-schema.ts";
import {
  AWAY,
  COMPETITION,
  ENCOUNTER,
  HOME,
  HOME_CAPTAIN,
  NOW,
  OPERATOR,
  ORG,
  providerMatch,
  seedComposition,
} from "./official-selection.composition.fixture.ts";

/** Issue #360: candidates follow every OfficialMatch slot and every direct fixture edit. */

const NEWCOMER = asTeamId("team-newcomer");
const STAGE = asFixtureStageId("league:stage:1");
const KICKOFF = new Date("2026-09-14T20:00:00.000Z");

interface Backend {
  readonly pool: Pool | undefined;
  readonly matches: ProviderMatchRepository;
}

function playedAt(
  externalMatchId: string,
  occurredAt: string,
  away: { readonly externalClubId: string; readonly name: string } = {
    externalClubId: "club-away",
    name: "Away",
  },
): ProviderMatch {
  const base = providerMatch(externalMatchId);
  return {
    ...base,
    occurredAt: new Date(occurredAt),
    away: { ...base.away, ...away },
  };
}

const stageRules = {
  officialMatchesPerEncounter: 1 as const,
  resolutionMode: "independent_matches" as const,
  winPoints: 3,
  drawPoints: 1,
  lossPoints: 0,
  allowRescheduling: true,
  maxReschedulesPerTeam: 2,
  minimumRescheduleNoticeHours: 0,
  rescheduleProposalExpiryHours: 12,
  rescheduleRequiresOpponentApproval: true,
  rescheduleRequiresOrganizerApproval: false,
};

function leaguePlan(): FixturePlan {
  const encounter: FixtureEncounter = {
    id: ENCOUNTER,
    stageId: STAGE,
    roundId: asFixtureRoundId(`${STAGE}:round:1`),
    order: 1,
    home: { kind: "team", teamId: HOME },
    away: { kind: "team", teamId: AWAY },
    scheduledStartAt: KICKOFF,
    officialMatchCount: 1,
    series: {
      id: `${ENCOUNTER}:series`,
      resolutionMode: "independent_matches",
      officialMatches: [{ id: asOfficialMatchSlotId(`${ENCOUNTER}:official-match:1`), slot: 1 }],
    },
  };
  return {
    id: "league-plan",
    revision: 1,
    status: "active",
    generationKey: "league-plan",
    generationFingerprint: "league-plan",
    organizationId: ORG,
    competitionId: COMPETITION,
    rulesVersion: 1,
    generationVersion: 1,
    format: "league",
    timeZone: "America/Lima",
    homeAndAway: false,
    seed: [HOME, AWAY, NEWCOMER],
    stages: [
      {
        id: STAGE,
        kind: "league",
        order: 1,
        rounds: [
          {
            id: asFixtureRoundId(`${STAGE}:round:1`),
            stageId: STAGE,
            number: 1,
            scheduledStartAt: KICKOFF,
            encounters: [encounter],
          },
        ],
      },
    ],
  };
}

async function seedLeague(backend: Backend, matches: readonly ProviderMatch[]) {
  await backend.matches.upsertMany(matches);
  const { modules } = await seedComposition(backend);
  const draft = await modules.competitions.repository.findById(ORG, COMPETITION);
  if (!draft) throw new Error("competition draft missing");
  await modules.competitions.repository.saveDraft({
    competition: { ...draft.competition, status: "published" },
    rules: { ...draft.rules, regularStage: stageRules },
  });
  await modules.teams.repositories.teams.save({
    id: NEWCOMER,
    organizationId: ORG,
    name: "Newcomer",
    createdAt: NOW,
    createdByActorId: OPERATOR,
    creationKey: null,
  });
  await modules.competitions.entryRepository.save({
    id: `entry-${NEWCOMER}`,
    organizationId: ORG,
    competitionId: COMPETITION,
    teamId: NEWCOMER,
    status: "approved",
    createdAt: NOW,
    creationKey: null,
  });
  await modules.teams.externalClubConnections.upsert({
    teamId: NEWCOMER,
    providerKey: "ea-clubs",
    externalClubId: "club-newcomer",
    externalClubName: "Newcomer",
    gameEdition: "FC 26",
    platform: "common-gen5",
  });
  await modules.scheduling.fixturePlans.save(leaguePlan());
  await modules.scheduling.officialMatches.upsertMany([
    {
      id: asOfficialMatchSlotId(`${ENCOUNTER}:official-match:1`),
      encounterId: ENCOUNTER,
      organizationId: ORG,
      competitionId: COMPETITION,
      slot: 1,
      status: "scheduled",
      scheduledStartAt: KICKOFF,
      createdAt: NOW,
    },
  ]);
  const associated = await modules.results.associateEncounterCandidates.execute({
    organizationId: ORG,
    encounterId: ENCOUNTER,
  });
  if (associated.isErr()) throw associated.error;

  const eligibility = async (encounterId: EncounterId = ENCOUNTER) =>
    (await modules.results.associations.listByEncounter(ORG, encounterId))
      .map((row) => [row.providerMatchRef.externalId, row.eligible] as const)
      .sort(([left], [right]) => (left < right ? -1 : 1));
  const edit = (input: {
    readonly requestId: string;
    readonly scheduledStartAt?: Date;
    readonly awayTeamId?: ReturnType<typeof asTeamId>;
  }) =>
    modules.scheduling.editFixtureEncounter.execute({
      actorId: OPERATOR,
      organizationId: ORG,
      competitionId: COMPETITION,
      fixturePlanId: "league-plan",
      encounterId: ENCOUNTER,
      reason: "Organizer correction",
      requestId: input.requestId,
      ...(input.scheduledStartAt ? { scheduledStartAt: input.scheduledStartAt } : {}),
      ...(input.awayTeamId ? { homeTeamId: HOME, awayTeamId: input.awayTeamId } : {}),
    });
  const propose = (externalIds: readonly string[], commandKey: string) =>
    modules.officialSelection.propose.execute({
      actorId: HOME_CAPTAIN,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      actingTeamId: HOME,
      selections: externalIds.map((externalId, index) => ({
        officialSlot: (index + 1) as 1 | 2,
        providerMatchRef: { providerKey: "ea-clubs" as const, externalId },
      })),
      expectedVersion: 0,
      commandKey,
    });
  return { modules, eligibility, edit, propose };
}

function runningJob(): RunningProviderSyncJob {
  return {
    id: "job-360",
    organizationId: ORG,
    providerKey: "ea-clubs",
    kind: "recent-matches",
    sync: {
      externalClubId: "club-home",
      platform: "common-gen5",
      gameEdition: "FC 26",
      matchType: "friendlyMatch",
      maxResultCount: 10,
    },
    dedupeKey: "job-360",
    requestId: "job-360",
    attempt: 1,
    maxAttempts: 3,
    createdAt: NOW,
    updatedAt: NOW,
    status: "running",
    leaseToken: "lease",
    leaseExpiresAt: new Date("2026-09-20T00:00:00.000Z"),
    startedAt: NOW,
  };
}

function suite(backend: () => Promise<Backend>) {
  it("associates the match played near a slot 2 moved to Thursday, never the Wednesday friendly", async () => {
    const tuesday = new Date("2026-09-15T20:00:00.000Z");
    const thursday = new Date("2026-09-17T20:00:00.000Z");
    const { modules, eligibility, propose } = await seedLeague(await backend(), [
      playedAt("tuesday-20-10", "2026-09-15T20:10:00.000Z"),
      playedAt("wednesday-15-00", "2026-09-16T15:00:00.000Z"),
      playedAt("thursday-20-15", "2026-09-17T20:15:00.000Z"),
    ]);
    // Two OfficialMatch slots: Tuesday 20:00, and slot 2 moved on its own to Thursday 20:00.
    await modules.scheduling.encounters.upsert({
      encounterId: ENCOUNTER,
      organizationId: ORG,
      competitionId: COMPETITION,
      homeTeamId: HOME,
      awayTeamId: AWAY,
      scheduledStartAt: tuesday,
      officialMatchCount: 2,
      stageId: STAGE,
    });
    const slot = (number: 1 | 2, scheduledStartAt: Date) => ({
      id: asOfficialMatchSlotId(`${ENCOUNTER}:official-match:${number}`),
      encounterId: ENCOUNTER,
      organizationId: ORG,
      competitionId: COMPETITION,
      slot: number,
      status: "scheduled" as const,
      scheduledStartAt,
      createdAt: NOW,
    });
    await modules.scheduling.officialMatches.saveSchedules([slot(1, tuesday)]);
    await modules.scheduling.officialMatches.upsertMany([slot(2, thursday)]);
    const completion = new AssociateSyncedProviderMatches({
      externalClubTeams: modules.teams.externalClubTeams,
      encounterWindow: modules.scheduling.encounterWindow,
      associateEncounterCandidates: modules.results.associateEncounterCandidates,
    });

    // The sync brings only the Wednesday and Thursday matches: only Thursday reaches a slot.
    const completed = await completion.complete({
      job: runningJob(),
      matches: [
        playedAt("wednesday-15-00", "2026-09-16T15:00:00.000Z"),
        playedAt("thursday-20-15", "2026-09-17T20:15:00.000Z"),
      ],
    });

    expect(completed.isOk()).toBe(true);
    expect(await eligibility()).toEqual([
      ["m-1", false],
      ["m-2", false],
      ["thursday-20-15", true],
      ["tuesday-20-10", true],
    ]);
    const listed = await modules.results.listEncounterCandidates.execute({
      actorId: HOME_CAPTAIN,
      organizationId: ORG,
      encounterId: ENCOUNTER,
    });
    expect(
      listed.isOk() &&
        listed.value.status === "ready" &&
        listed.value.candidates.map((candidate) => candidate.reference.externalId),
    ).toEqual(["tuesday-20-10", "thursday-20-15"]);
    const wednesday = await propose(["tuesday-20-10", "wednesday-15-00"], "propose-wednesday");
    expect(wednesday.isErr() && wednesday.error.code).toBe("results.candidate_not_associated");
    const proposed = await propose(["tuesday-20-10", "thursday-20-15"], "propose-thursday");
    expect(proposed.isOk()).toBe(true);
  });

  it("recalculates after a direct reschedule, through a crash, keeping old matches as evidence", async () => {
    const { modules, eligibility, edit, propose } = await seedLeague(await backend(), [
      playedAt("next-day-23-15", "2026-09-15T23:15:00.000Z"),
    ]);
    expect(await eligibility()).toEqual([
      ["m-1", true],
      ["m-2", true],
    ]);

    const moved = await edit({
      requestId: "move-next-day",
      scheduledStartAt: new Date("2026-09-15T23:00:00.000Z"),
    });
    expect(moved.isOk()).toBe(true);
    // The edit withdraws the previous start's candidates with the new start, so nobody can
    // officialize them while the pending work waits; the consumer associates the new window.
    expect(await eligibility()).toEqual([
      ["m-1", false],
      ["m-2", false],
    ]);
    const stale = await propose(["m-1"], "propose-before-recalculation");
    expect(stale.isErr() && stale.error.code).toBe("results.candidate_not_associated");

    const recalculate = vi
      .spyOn(modules.results.recalculateEncounterCandidates, "execute")
      .mockRejectedValueOnce(new Error("simulated crash during recalculation"));
    await expect(modules.recalculateRescheduledCandidates.execute()).rejects.toThrow(
      "simulated crash during recalculation",
    );
    recalculate.mockRestore();
    expect(await eligibility()).toEqual([
      ["m-1", false],
      ["m-2", false],
    ]);

    const retried = await modules.recalculateRescheduledCandidates.execute();
    expect(retried.isOk() && retried.value).toEqual({ recalculated: 1 });
    expect(await eligibility()).toEqual([
      ["m-1", false],
      ["m-2", false],
      ["next-day-23-15", true],
    ]);

    const replay = await modules.recalculateRescheduledCandidates.execute();
    expect(replay.isOk() && replay.value).toEqual({ recalculated: 0 });
    // The same request again changes nothing and queues nothing.
    expect(
      (
        await edit({
          requestId: "move-next-day",
          scheduledStartAt: new Date("2026-09-15T23:00:00.000Z"),
        })
      ).isOk(),
    ).toBe(true);
    const again = await modules.recalculateRescheduledCandidates.execute();
    expect(again.isOk() && again.value).toEqual({ recalculated: 0 });
  });

  it("acknowledges a change whose Encounter was removed after it was listed", async () => {
    const { modules } = await seedLeague(await backend(), []);
    const feed = modules.scheduling.scheduleChangeApplications;

    for (const source of ["negotiated", "fixture_edit"] as const) {
      await expect(
        feed.acknowledge({
          consumer: "results.candidate-recalculation",
          source,
          applicationId: `removed-${source}`,
          acknowledgedAt: NOW,
        }),
      ).resolves.toBeUndefined();
    }
    expect(
      await feed.listUnacknowledged({ consumer: "results.candidate-recalculation", limit: 10 }),
    ).toEqual([]);
  });

  it("withdraws the previous pairing's candidates when the organizer changes the Teams", async () => {
    const { eligibility, edit, propose } = await seedLeague(await backend(), [
      playedAt("home-vs-newcomer", "2026-09-14T20:30:00.000Z", {
        externalClubId: "club-newcomer",
        name: "Newcomer",
      }),
    ]);
    expect(await eligibility()).toEqual([
      ["m-1", true],
      ["m-2", true],
    ]);

    const repaired = await edit({ requestId: "repair-pairing", awayTeamId: NEWCOMER });

    expect(repaired.isOk()).toBe(true);
    expect(await eligibility()).toEqual([
      ["home-vs-newcomer", true],
      ["m-1", false],
      ["m-2", false],
    ]);
    const previous = await propose(["m-1"], "propose-previous-pairing");
    expect(previous.isErr() && previous.error.code).toBe("results.candidate_not_associated");
    const current = await propose(["home-vs-newcomer"], "propose-current-pairing");
    expect(current.isOk()).toBe(true);
  });
}

describe("fixture edit candidates composition (in-memory stores)", () => {
  suite(async () => ({ pool: undefined, matches: new InMemoryProviderMatchRepository() }));
});

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)("fixture edit candidates composition on Postgres", () => {
  let isolated: IsolatedSchema;

  beforeAll(async () => {
    isolated = await createIsolatedSchema(databaseUrl ?? "", "fixture_edit_candidates");
    await migrateIsolatedSchema(isolated.pool);
  });

  afterAll(async () => {
    await isolated?.drop();
  });

  suite(async () => {
    const schema = `"${isolated.schema}"`;
    await isolated.pool.query(
      `TRUNCATE ${schema}.organizations, ${schema}.actors, ${schema}.provider_matches RESTART IDENTITY CASCADE`,
    );
    return { pool: isolated.pool, matches: new PostgresProviderMatchRepository(isolated.pool) };
  });
});
