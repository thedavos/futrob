import type { OfficialMatchSelection, OfficialResult } from "@futrob/results";
import {
  EditFixtureEncounterUseCase,
  generateFixturePlan,
  type OfficialMatch,
  type RescheduleScope,
} from "@futrob/scheduling";
import {
  asActorId,
  asCompetitionId,
  asEncounterId,
  asOfficialMatchSlotId,
  asOrganizationId,
  asTeamId,
} from "@futrob/shared-kernel";
import { describe, expect, it } from "vite-plus/test";
import { InMemoryEncounterMutationLock } from "./encounter-mutation-lock.ts";
import {
  OfficialResultFixtureEditGuard,
  OfficialResultScoreReader,
} from "./fixture-editing.adapters.ts";

const encounterId = asEncounterId("encounter-1");

describe("OfficialResultFixtureEditGuard", () => {
  it("blocks fixture edits after an official result is approved", async () => {
    const approved: OfficialResult = {
      id: "result-1",
      encounterId,
      organizationId: asOrganizationId("org-1"),
      competitionId: asCompetitionId("competition-1"),
      revision: 1,
      status: "approved",
      slots: [],
      approvedAt: new Date("2026-09-01T02:00:00.000Z"),
      approvedBy: asActorId("organizer-1"),
    };
    const guard = new OfficialResultFixtureEditGuard(
      {
        listByEncounter: async () => [],
      },
      { findApprovedByEncounter: async () => approved },
      { findLatestByEncounter: async () => null },
    );

    await expect(
      guard.canEdit({
        encounterId,
        organizationId: approved.organizationId,
        competitionId: approved.competitionId,
      }),
    ).resolves.toBe(false);
  });

  it("allows pending matches when no result is approved", async () => {
    const matches: OfficialMatch[] = [];
    const guard = new OfficialResultFixtureEditGuard(
      {
        listByEncounter: async () => matches,
      },
      { findApprovedByEncounter: async () => null },
      { findLatestByEncounter: async () => null },
    );

    await expect(
      guard.canEdit({
        encounterId,
        organizationId: asOrganizationId("org-1"),
        competitionId: asCompetitionId("competition-1"),
      }),
    ).resolves.toBe(true);
  });

  it("serializes result approval ahead of a concurrent fixture edit", async () => {
    const organizationId = asOrganizationId("org-1");
    const competitionId = asCompetitionId("competition-1");
    const plan = generateFixturePlan({
      organizationId,
      competitionId,
      generationVersion: 1,
      rulesVersion: 1,
      format: "league",
      timeZone: "America/Lima",
      startsAt: new Date("2026-09-01T01:00:00.000Z"),
      roundIntervalDays: 7,
      officialMatchCounts: { regular: 1, knockout: 2 },
      resolutionModes: { regular: "independent_matches", knockout: "aggregate_score" },
      seed: [asTeamId("team-a"), asTeamId("team-b")],
      homeAndAway: false,
    });
    const encounter = plan.stages[0]?.rounds[0]?.encounters[0];
    expect(encounter).toBeDefined();
    if (!encounter) return;
    const lock = new InMemoryEncounterMutationLock();
    let approved = false;
    let guardChecks = 0;
    let approvalEntered!: () => void;
    let releaseApproval!: () => void;
    const entered = new Promise<void>((resolve) => {
      approvalEntered = resolve;
    });
    const release = new Promise<void>((resolve) => {
      releaseApproval = resolve;
    });
    const approval = lock.runExclusive(encounter.id, async () => {
      approvalEntered();
      await release;
      approved = true;
    });
    await entered;

    const edit = new EditFixtureEncounterUseCase({
      authorization: {
        decide: async (request) => ({ ...request, allowed: true, reason: "allowed" }),
        getEffectiveAccess: async (input) => ({ ...input, roles: [], permissions: [] }),
      },
      audit: { findByRequestId: async () => null, append: async () => {} },
      clock: { now: () => new Date() },
      editGuard: {
        canEdit: async () => {
          guardChecks += 1;
          return !approved;
        },
      },
      eventPublisher: { publish: async () => {}, publishMany: async () => {} },
      encounters: {
        findById: async () => null,
        upsert: async (snapshot) => snapshot,
        upsertMany: async () => {},
        deleteByEncounterIds: async () => {},
        findNextUpcomingByTeamIds: async () => null,
      },
      fixtures: {
        findById: async () => plan,
        findByGenerationVersion: async () => plan,
        listActive: async () => [plan],
        listActiveTeamIds: async () => [],
        findActiveEncounterPlacement: async () => null,
        findActiveStageKind: async () => null,
        save: async () => ({ plan, created: false }),
        updateEncounter: async () => plan,
        replaceRoundEncounters: async () => plan,
        removeRounds: async () => plan,
        setWithdrawnTeams: async () => plan,
        markSuperseded: async () => {},
        containsEncounter: async () => true,
      },
      matches: {
        listByEncounter: async () => [],
        upsertMany: async () => {},
        saveSchedules: async () => {},
        voidByEncounterIds: async () => {},
      },
      ids: { generate: () => "reschedule-1" },
      mutationLock: lock,
      participants: { participantsChanged: async () => {} },
      rescheduleLog: { record: async () => {} },
      starts: { startChanged: async () => {} },
      source: { load: async () => null },
      transaction: { runInTransaction: async (operation) => operation() },
    }).execute({
      actorId: asActorId("staff-1"),
      organizationId,
      competitionId,
      fixturePlanId: plan.id,
      encounterId: encounter.id,
      scheduledStartAt: new Date("2026-09-02T01:00:00.000Z"),
      reason: "Concurrent edit",
      requestId: "request-concurrent-edit",
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(guardChecks).toBe(0);

    releaseApproval();
    await approval;
    const result = await edit;

    expect(result.isErr()).toBe(true);
    if (result.isOk()) return;
    expect(result.error.code).toBe("scheduling.fixture_encounter_not_editable");
    expect(guardChecks).toBe(1);
  });

  it("blocks fixture edits after an official selection is pending", async () => {
    const guard = new OfficialResultFixtureEditGuard(
      {
        listByEncounter: async () => [],
      },
      { findApprovedByEncounter: async () => null },
      {
        findLatestByEncounter: async () => ({
          id: "selection-1",
          encounterId,
          organizationId: asOrganizationId("org-1"),
          competitionId: asCompetitionId("competition-1"),
          status: "awaiting_opponent_confirmation",
          version: 1,
          round: 1,
          currentProposalId: "proposal-1",
          createdAt: new Date("2026-09-01T01:30:00.000Z"),
          updatedAt: new Date("2026-09-01T01:30:00.000Z"),
        }),
      },
    );

    await expect(
      guard.canEdit({
        encounterId,
        organizationId: asOrganizationId("org-1"),
        competitionId: asCompetitionId("competition-1"),
      }),
    ).resolves.toBe(false);
  });
});

describe("OfficialResultFixtureEditGuard.canRequestScheduleChange", () => {
  const organizationId = asOrganizationId("org-1");
  const competitionId = asCompetitionId("competition-1");
  const scheduled: OfficialMatch = {
    id: asOfficialMatchSlotId("official-match-1"),
    encounterId,
    organizationId,
    competitionId,
    slot: 1,
    status: "scheduled",
    scheduledStartAt: new Date("2026-08-12T20:00:00.000Z"),
    createdAt: new Date("2026-08-11T07:00:00.000Z"),
  };
  const completedSlotTwo: OfficialMatch = {
    ...scheduled,
    id: asOfficialMatchSlotId("official-match-2"),
    slot: 2,
    status: "completed",
  };
  const approvedResult: OfficialResult = {
    id: "result-1",
    encounterId,
    organizationId,
    competitionId,
    revision: 1,
    status: "approved",
    slots: [],
    approvedAt: new Date("2026-09-01T02:00:00.000Z"),
    approvedBy: asActorId("organizer-1"),
  };
  const selection = {
    id: "selection-1",
    encounterId,
    organizationId,
    competitionId,
    version: 1,
    round: 1,
    currentProposalId: null,
    createdAt: new Date("2026-09-01T01:30:00.000Z"),
    updatedAt: new Date("2026-09-01T01:30:00.000Z"),
  };

  it("allows an unprotected OfficialMatch slot while blocking the entire Encounter", async () => {
    const guard = new OfficialResultFixtureEditGuard(
      {
        listByEncounter: async () => [scheduled, completedSlotTwo],
      },
      { findApprovedByEncounter: async () => null },
      { findLatestByEncounter: async () => null },
    );

    await expect(
      guard.canRequestScheduleChange({
        encounterId,
        organizationId,
        competitionId,
        scope: { type: "entire_encounter" },
      }),
    ).resolves.toBe(false);
    await expect(
      guard.canRequestScheduleChange({
        encounterId,
        organizationId,
        competitionId,
        scope: { type: "official_match", officialSlot: 1 },
      }),
    ).resolves.toBe(true);
    await expect(
      guard.canRequestScheduleChange({
        encounterId,
        organizationId,
        competitionId,
        scope: { type: "official_match", officialSlot: 2 },
      }),
    ).resolves.toBe(false);
  });

  it.each<{
    readonly name: string;
    readonly matches?: OfficialMatch[];
    readonly approved?: OfficialResult;
    readonly selection?: OfficialMatchSelection;
    readonly editable: readonly boolean[];
  }>([
    { name: "scheduled slots", matches: [scheduled], editable: [true, true, true] },
    {
      name: "one completed slot",
      matches: [scheduled, completedSlotTwo],
      editable: [false, true, false],
    },
    { name: "no slots", matches: [], editable: [true, true, true] },
    { name: "an approved result", approved: approvedResult, editable: [false, false, false] },
    {
      name: "a pending selection",
      selection: { ...selection, status: "disputed" },
      editable: [false, false, false],
    },
    {
      name: "a voided selection",
      selection: { ...selection, status: "voided" },
      editable: [true, true, true],
    },
  ])("answers every scope from one read as it answers each alone: $name", async (state) => {
    const reads: string[] = [];
    const guard = new OfficialResultFixtureEditGuard(
      {
        listByEncounter: async () => {
          reads.push("matches");
          return state.matches ?? [];
        },
      },
      {
        findApprovedByEncounter: async () => {
          reads.push("result");
          return state.approved ?? null;
        },
      },
      {
        findLatestByEncounter: async () => {
          reads.push("selection");
          return state.selection ?? null;
        },
      },
    );
    const target = { encounterId, organizationId, competitionId };
    const scopes: readonly RescheduleScope[] = [
      { type: "entire_encounter" },
      { type: "official_match", officialSlot: 1 },
      { type: "official_match", officialSlot: 2 },
    ];

    await expect(guard.editableScopes({ ...target, scopes })).resolves.toEqual(
      scopes.filter((_, index) => state.editable[index]),
    );
    expect(reads).toEqual(["matches", "result", "selection"]);
    await expect(
      Promise.all(scopes.map((scope) => guard.canRequestScheduleChange({ ...target, scope }))),
    ).resolves.toEqual(state.editable);
  });
});

describe("OfficialResultScoreReader", () => {
  const organizationId = asOrganizationId("org-1");
  const competitionId = asCompetitionId("competition-1");
  const plan = generateFixturePlan({
    organizationId,
    competitionId,
    generationVersion: 1,
    rulesVersion: 1,
    format: "league",
    timeZone: "America/Lima",
    startsAt: new Date("2026-09-01T01:00:00.000Z"),
    roundIntervalDays: 7,
    officialMatchCounts: { regular: 1, knockout: 2 },
    resolutionModes: { regular: "independent_matches", knockout: "aggregate_score" },
    seed: [asTeamId("team-a"), asTeamId("team-b")],
    homeAndAway: false,
  });
  const encounter = plan.stages[0]!.rounds[0]!.encounters[0]!;
  const teamOf = (side: typeof encounter.home) => (side.kind === "team" ? side.teamId : null);
  const home = teamOf(encounter.home)!;
  const away = teamOf(encounter.away)!;

  function result(slot: Partial<OfficialResult["slots"][number]>): OfficialResult {
    return {
      id: "result-1",
      encounterId: encounter.id,
      organizationId,
      competitionId,
      revision: 1,
      status: "approved",
      slots: [
        {
          officialSlot: 1,
          providerMatchRef: { providerKey: "ea-clubs", externalId: "m-1" },
          homeExternalClubId: "club-away",
          awayExternalClubId: "club-home",
          homeGoals: 3,
          awayGoals: 1,
          occurredAt: new Date("2026-09-01T02:00:00.000Z"),
          gameEdition: "fc26",
          platform: "common-gen5",
          players: [],
          ...slot,
        } as OfficialResult["slots"][number],
      ],
      approvedAt: new Date("2026-09-01T03:00:00.000Z"),
      approvedBy: asActorId("organizer-1"),
    };
  }

  function reader(stored: OfficialResult) {
    return new OfficialResultScoreReader(
      { listByCompetition: async () => [stored] },
      { listActive: async () => [plan] },
    );
  }

  it("orients a provider match that lists the Encounter away Team as its home side", async () => {
    const scores = await reader(result({ homeTeamId: away, awayTeamId: home })).listApproved({
      organizationId,
      competitionId,
    });
    expect(scores.get(encounter.id)?.slots).toEqual([
      { officialSlot: 1, homeGoals: 1, awayGoals: 3 },
    ]);
  });

  it("keeps the provider order when the slot froze no Teams", async () => {
    const scores = await reader(result({})).listApproved({ organizationId, competitionId });
    expect(scores.get(encounter.id)?.slots).toEqual([
      { officialSlot: 1, homeGoals: 3, awayGoals: 1 },
    ]);
  });
});
