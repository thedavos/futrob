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
import { parseOrganizationSlug } from "@futrob/organizations";
import {
  asEncounterId,
  asOfficialMatchSlotId,
  asOrganizationId,
  asTeamId,
  type ClockPort,
  type EncounterId,
  type TeamId,
} from "@futrob/shared-kernel";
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
import { seedActors } from "@/testing/seed-actors.ts";
import {
  AWAY,
  AWAY_CAPTAIN,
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

/**
 * Issue #360: candidates follow every OfficialMatch slot and every direct fixture edit.
 * Issue #378: an applied negotiated reschedule withdraws them as the fixture edit does.
 */

const NEWCOMER = asTeamId("team-newcomer");
/** Writes the facts nobody caused, such as candidates found by a sync (#367). */
const RESULTS_SYSTEM = "actor-results-system";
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

async function seedLeague(backend: Backend, matches: readonly ProviderMatch[], clock?: ClockPort) {
  await backend.matches.upsertMany(matches);
  const { modules } = await seedComposition({
    ...backend,
    clock,
    resultsSystemActorId: RESULTS_SYSTEM,
  });
  if (backend.pool) await seedActors(backend.pool, RESULTS_SYSTEM);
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
  /** The home captain asks to play on 2026-09-15 at 18:00 Lima (23:00Z). */
  const reschedule = {
    actorId: HOME_CAPTAIN,
    organizationId: ORG,
    competitionId: COMPETITION,
    encounterId: ENCOUNTER,
    requestingTeamId: HOME,
    scope: { type: "entire_encounter" },
    timeZone: "America/Lima",
    proposedWallTime: { year: 2026, month: 9, day: 15, hour: 18, minute: 0, second: 0 },
    reason: "Travel conflict",
    idempotencyKey: "reschedule-378",
  } as const;
  /** Sends that request; returns the rival's accept. */
  const requestReschedule = async () => {
    const created = await modules.scheduling.createScheduleChangeRequest.execute(reschedule);
    if (created.isErr()) throw created.error;
    return () =>
      modules.scheduling.acceptScheduleChangeProposal.execute({
        actorId: AWAY_CAPTAIN,
        organizationId: ORG,
        competitionId: COMPETITION,
        encounterId: ENCOUNTER,
        requestId: created.value.id,
        proposalId: created.value.proposals[0]?.id ?? "missing",
        expectedVersion: created.value.version,
        commandKey: "accept-378",
        responder: { authority: "rival_team", teamId: AWAY },
      });
  };
  /** `ea_candidates` rows of a Team, and every email of those facts. */
  const candidateNotices = async (teamId: ReturnType<typeof asTeamId>) => {
    const listed = await modules.notifications.listActivities.execute({
      audiences: [{ audience: "team", audienceId: teamId }],
    });
    if (!listed.isOk()) throw listed.error;
    const rows = listed.value.items.filter((row) => row.kind === "ea_candidates");
    const emails = await Promise.all(
      rows.map((row) =>
        modules.notifications.email.outbox.listByEvent(`activity:ea_candidates:${row.sourceId}`),
      ),
    );
    return { rows, emails: emails.flat() };
  };
  return { modules, eligibility, edit, propose, reschedule, requestReschedule, candidateNotices };
}

/** Before the kickoff, so the negotiated start is still in the future. */
const BEFORE_KICKOFF: ClockPort = { now: () => new Date("2026-09-10T12:00:00.000Z") };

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

  it("finds the Teams of every opposing club in one read, inside the Organization", async () => {
    const shared = playedAt("shared-club", "2026-09-14T20:30:00.000Z");
    const strangers = ["one", "two", "three"].map((name) =>
      playedAt(`stranger-${name}`, "2026-09-14T21:00:00.000Z", {
        externalClubId: `club-stranger-${name}`,
        name,
      }),
    );
    const { modules, eligibility } = await seedLeague(await backend(), [shared, ...strangers]);
    const connect = (teamId: TeamId, externalClubId: string) =>
      modules.teams.externalClubConnections.upsert({
        teamId,
        providerKey: "ea-clubs",
        externalClubId,
        externalClubName: externalClubId,
        gameEdition: "FC 26",
        platform: "common-gen5",
      });
    // Two Teams of the Organization play as the same club, each with its own Encounter.
    await connect(NEWCOMER, "club-away");
    const newcomerEncounter = asEncounterId("enc-newcomer");
    await modules.scheduling.encounters.upsert({
      encounterId: newcomerEncounter,
      organizationId: ORG,
      competitionId: COMPETITION,
      homeTeamId: NEWCOMER,
      awayTeamId: HOME,
      scheduledStartAt: KICKOFF,
      officialMatchCount: 1,
      stageId: STAGE,
    });
    // Another Organization is connected to the synced club, to its rival and to a stranger.
    const foreignOrg = asOrganizationId("org-foreign");
    await modules.organizations.repositories.organizations.create({
      id: foreignOrg,
      name: "Foreign",
      normalizedName: "foreign",
      slug: parseOrganizationSlug("org-foreign")!,
      timeZone: "America/Lima",
      logo: { kind: "monogram" },
      createdAt: NOW,
      createdByActorId: OPERATOR,
    });
    for (const externalClubId of ["club-home", "club-away", "club-stranger-one"]) {
      const teamId = asTeamId(`team-foreign-${externalClubId}`);
      await modules.teams.repositories.teams.save({
        id: teamId,
        organizationId: foreignOrg,
        name: teamId,
        createdAt: NOW,
        createdByActorId: OPERATOR,
        creationKey: null,
      });
      await connect(teamId, externalClubId);
    }
    const clubReads = vi.spyOn(modules.teams.externalClubTeams, "listTeamIdsByClub");
    const encounterReads = vi.spyOn(
      modules.scheduling.encounterWindow,
      "listByOrganizationTeamsAndWindow",
    );
    const completion = new AssociateSyncedProviderMatches({
      externalClubTeams: modules.teams.externalClubTeams,
      encounterWindow: modules.scheduling.encounterWindow,
      associateEncounterCandidates: modules.results.associateEncounterCandidates,
    });

    const unconnected = await completion.complete({ job: runningJob(), matches: strangers });

    expect(unconnected.isOk()).toBe(true);
    expect(encounterReads).not.toHaveBeenCalled();
    clubReads.mockClear();

    const completed = await completion.complete({
      job: runningJob(),
      matches: [...strangers, shared],
    });

    expect(completed.isOk()).toBe(true);
    expect(clubReads).toHaveBeenCalledTimes(1);
    expect(await clubReads.mock.results[0]?.value).toEqual(
      new Map([
        ["club-home", [HOME]],
        ["club-away", [AWAY, NEWCOMER]],
      ]),
    );
    for (const encounterId of [ENCOUNTER, newcomerEncounter]) {
      expect(await eligibility(encounterId)).toContainEqual(["shared-club", true]);
    }
  });

  it("tells both Teams of each EA match once, slot 1 on Tuesday and a moved slot 2 on Thursday", async () => {
    const tuesday = new Date("2026-09-15T20:00:00.000Z");
    const thursday = new Date("2026-09-17T20:00:00.000Z");
    const tuesdayMatch = playedAt("tuesday-20-10", "2026-09-15T20:10:00.000Z");
    const thursdayMatch = playedAt("thursday-20-15", "2026-09-17T20:15:00.000Z");
    const store = await backend();
    const { modules, candidateNotices } = await seedLeague(store, [tuesdayMatch]);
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
    const sync = async (matches: readonly ProviderMatch[]) => {
      const completed = await modules.gameData.syncCompletion.complete({
        job: runningJob(),
        matches,
      });
      if (!completed.isOk()) throw completed.error;
    };
    /** The candidate count each captain was emailed, one entry per notice. */
    const emailedCounts = async (teamId: ReturnType<typeof asTeamId>, captain: string) => {
      const { rows, emails } = await candidateNotices(teamId);
      expect(rows.every((row) => row.status === "closed" && !row.requiresAction)).toBe(true);
      return emails
        .filter((email) => email.recipientActorId === captain)
        .map((email) => email.intent)
        .map((intent) => ("candidateCount" in intent ? intent.candidateCount : null))
        .sort();
    };

    // Tuesday's sync finds slot 1's match; its replay adds nothing.
    await sync([tuesdayMatch]);
    await sync([tuesdayMatch]);
    expect(await emailedCounts(HOME, HOME_CAPTAIN)).toEqual([1]);
    expect(await emailedCounts(AWAY, AWAY_CAPTAIN)).toEqual([1]);

    // Thursday's sync finds slot 2's match: a second notice, then nothing on replay.
    await store.matches.upsertMany([thursdayMatch]);
    await sync([thursdayMatch]);
    await sync([tuesdayMatch, thursdayMatch]);
    // Slot 1 moves to Wednesday: Tuesday's match drops out, Thursday's was already told.
    await modules.scheduling.officialMatches.saveSchedules([
      slot(1, new Date("2026-09-16T20:00:00.000Z")),
      slot(2, thursday),
    ]);
    await sync([thursdayMatch]);
    for (const [teamId, captain] of [
      [HOME, HOME_CAPTAIN],
      [AWAY, AWAY_CAPTAIN],
    ] as const) {
      expect(await emailedCounts(teamId, captain)).toEqual([1, 2]);
      const { rows, emails } = await candidateNotices(teamId);
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({
        kind: "ea_candidates",
        resourceId: ENCOUNTER,
        subject: { encounterLabel: "Home vs Away" },
      });
      expect(emails[0]?.intent).toEqual(
        expect.objectContaining({
          template: "ea_candidates",
          path: `/player/competitions/${COMPETITION}/matches`,
        }),
      );
    }
  });

  it("recalculates after a direct reschedule, through a crash, keeping old matches as evidence", async () => {
    const { modules, eligibility, edit, propose, candidateNotices } = await seedLeague(
      await backend(),
      [playedAt("next-day-23-15", "2026-09-15T23:15:00.000Z")],
    );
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
    // The new start's match is a new candidate: both Teams hear of it once (#367).
    expect((await candidateNotices(HOME)).rows).toHaveLength(1);
    const { emails } = await candidateNotices(AWAY);
    expect(emails.map((email) => email.recipientActorId).sort()).toEqual(
      [AWAY_CAPTAIN, HOME_CAPTAIN].sort(),
    );
    expect(emails[0]?.intent).toMatchObject({ template: "ea_candidates", candidateCount: 1 });

    const replay = await modules.recalculateRescheduledCandidates.execute();
    expect(replay.isOk() && replay.value).toEqual({ recalculated: 0 });
    expect((await candidateNotices(HOME)).rows).toHaveLength(1);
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

  it("withdraws the previous start's candidates in the accepted reschedule, before the consumer runs", async () => {
    const { modules, eligibility, propose, requestReschedule } = await seedLeague(
      await backend(),
      [playedAt("next-day-23-15", "2026-09-15T23:15:00.000Z")],
      BEFORE_KICKOFF,
    );
    expect(await eligibility()).toEqual([
      ["m-1", true],
      ["m-2", true],
    ]);

    const accept = await requestReschedule();
    const accepted = await accept();

    expect(accepted.isOk() && accepted.value.request.status).toBe("accepted");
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
    const retried = await modules.recalculateRescheduledCandidates.execute();

    expect(retried.isOk() && retried.value).toEqual({ recalculated: 1 });
    expect(await eligibility()).toEqual([
      ["m-1", false],
      ["m-2", false],
      ["next-day-23-15", true],
    ]);
    const current = await propose(["next-day-23-15"], "propose-after-recalculation");
    expect(current.isOk()).toBe(true);
  });

  it("never confirms a previous-start proposal against the new start", async () => {
    const { modules, eligibility, propose, requestReschedule } = await seedLeague(
      await backend(),
      [],
      BEFORE_KICKOFF,
    );
    const accept = await requestReschedule();
    const pending = await propose(["m-1"], "propose-previous-start");
    if (pending.isErr()) throw pending.error;

    // A pending selection blocks the reschedule, so the proposal is confirmed against the start
    // it was made for or not at all; the accept takes the same Encounter lock as the confirm.
    const blocked = await accept();

    expect(blocked.isErr() && blocked.error.code).toBe(
      "scheduling.encounter_not_editable_for_schedule_change",
    );
    expect(await eligibility()).toEqual([
      ["m-1", true],
      ["m-2", true],
    ]);
    const confirmed = await modules.officialSelection.confirm.execute({
      actorId: AWAY_CAPTAIN,
      organizationId: ORG,
      encounterId: ENCOUNTER,
      actingTeamId: AWAY,
      proposalId: pending.value.proposal?.id ?? "missing",
      expectedVersion: 1,
      commandKey: "confirm-previous-start",
    });
    expect(confirmed.isOk() && confirmed.value.selection.status).toBe("approved");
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

  it("cancels the schedule change the previous pairing was negotiating", async () => {
    const { modules, edit, reschedule } = await seedLeague(await backend(), [], BEFORE_KICKOFF);
    const { scheduleChangeRequests } = modules.scheduling;
    const created = await modules.activityCommands.createScheduleChangeRequest.execute(reschedule);
    if (created.isErr()) throw created.error;
    const request = created.value;
    const awaiting = async (teamId: ReturnType<typeof asTeamId>) => {
      const listed = await modules.notifications.listActivities.execute({
        audiences: [{ audience: "team", audienceId: teamId }],
      });
      if (!listed.isOk()) throw listed.error;
      return listed.value.items.filter(
        (row) => row.kind === "schedule_change" && row.status === "open",
      );
    };
    expect(await awaiting(AWAY)).toHaveLength(1);

    const repaired = await edit({ requestId: "repair-pairing", awayTeamId: NEWCOMER });

    expect(repaired.isOk()).toBe(true);
    expect(await scheduleChangeRequests.listActiveByEncounter(ORG, ENCOUNTER)).toEqual([]);
    expect(await scheduleChangeRequests.findById(ORG, request.id)).toMatchObject({
      status: "cancelled",
      version: request.version + 1,
    });
    expect(await awaiting(AWAY)).toEqual([]);
    const accepted = await modules.scheduling.acceptScheduleChangeProposal.execute({
      actorId: OPERATOR,
      organizationId: ORG,
      competitionId: COMPETITION,
      encounterId: ENCOUNTER,
      requestId: request.id,
      proposalId: request.proposals[0].id,
      expectedVersion: request.version,
      commandKey: "accept-previous-pairing",
      responder: { authority: "rival_team", teamId: NEWCOMER },
    });
    expect(accepted.isErr()).toBe(true);
    // The new pairing can negotiate its own change.
    const again = await modules.activityCommands.createScheduleChangeRequest.execute({
      ...reschedule,
      idempotencyKey: "reschedule-new-pairing",
    });
    expect(again.isOk()).toBe(true);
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
