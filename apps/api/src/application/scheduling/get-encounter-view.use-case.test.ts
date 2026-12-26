import { describe, expect, it } from "vite-plus/test";
import {
  asActorId,
  asCompetitionId,
  asEncounterId,
  asOfficialMatchSlotId,
  asOrganizationId,
  asTeamId,
  type TeamId,
} from "@futrob/shared-kernel";
import {
  asFixtureStageId,
  type ActiveEncounterPlacement,
  type EncounterScheduleSnapshot,
} from "@futrob/scheduling";
import {
  GetEncounterViewUseCase,
  type GetEncounterViewDependencies,
} from "./get-encounter-view.use-case.ts";
import type { ApprovedResultSource } from "./get-encounter-view.use-case.ts";

const organizationId = asOrganizationId("org-1");
const competitionId = asCompetitionId("competition-1");
const encounterId = asEncounterId("encounter-1");
const homeTeamId = asTeamId("team-home");
const awayTeamId = asTeamId("team-away");
const stageId = asFixtureStageId("stage-1");

const snapshot: EncounterScheduleSnapshot = {
  encounterId,
  organizationId,
  competitionId,
  stageId,
  homeTeamId,
  awayTeamId,
  scheduledStartAt: new Date("2026-09-14T20:00:00.000Z"),
  officialMatchCount: 2,
};

function placement(): ActiveEncounterPlacement {
  return {
    roundNumber: 1,
    totalRounds: 1,
    resolutionMode: "aggregate_score",
  };
}

function dependencies(
  activePlacement: ActiveEncounterPlacement | null,
  approvedResult: ApprovedResultSource | null = null,
  selectionUpdatedAt: Date | null = null,
): GetEncounterViewDependencies {
  const names = new Map<TeamId, string>([
    [homeTeamId, "Cuervos FC"],
    [awayTeamId, "Maderas FC"],
  ]);
  return {
    competitions: { findById: async () => null },
    teams: {
      findByIds: async (_organization, teamIds) =>
        teamIds.flatMap((teamId) => {
          const name = names.get(teamId);
          return name
            ? [
                {
                  id: teamId,
                  organizationId,
                  name,
                  createdAt: new Date("2026-08-01T00:00:00.000Z"),
                  createdByActorId: asActorId("actor-1"),
                  creationKey: null,
                },
              ]
            : [];
        }),
    },
    connections: { findByTeams: async () => new Map() },
    readCachedExternalClub: async () => {
      throw new Error("Teams without a connection need no club lookup");
    },
    fixturePlans: { findActiveEncounterPlacement: async () => activePlacement },
    officialMatches: {
      listByEncounter: async () => [
        { slot: 2, scheduledStartAt: new Date("2026-09-16T22:30:00.000Z") },
      ],
    },
    officialState: {
      readByEncounter: async () => ({ approvedResult, selectionUpdatedAt }),
    },
  };
}

describe("GetEncounterViewUseCase", () => {
  it("reads the series resolution mode and keeps a moved slot's own start", async () => {
    const view = await new GetEncounterViewUseCase(dependencies(placement())).execute(snapshot);

    expect({
      resolutionMode: view?.resolutionMode,
      round: view?.round,
      officialMatches: view?.officialMatches,
      score: view?.score,
      approvedResultId: view?.approvedResultId,
      officialStateAt: view?.officialStateAt,
    }).toEqual({
      resolutionMode: "aggregate_score",
      round: { number: 1, total: 1 },
      officialMatches: [
        { slot: 1, scheduledStartAt: new Date("2026-09-14T20:00:00.000Z") },
        { slot: 2, scheduledStartAt: new Date("2026-09-16T22:30:00.000Z") },
      ],
      score: null,
      approvedResultId: null,
      officialStateAt: null,
    });
  });

  it("projects the approved revision's per-slot scores oriented to the Encounter's Teams", async () => {
    const approved: ApprovedResultSource = {
      id: "result-1",
      encounterId,
      revision: 1,
      status: "approved",
      slots: [
        {
          officialSlot: 2,
          providerMatchRef: { providerKey: "ea-clubs", externalId: "m-2" },
          homeExternalClubId: "club-old-away",
          awayExternalClubId: "club-old-home",
          homeGoals: 2,
          awayGoals: 0,
          occurredAt: new Date("2026-09-16T22:40:00.000Z"),
          gameEdition: "FC 26",
          platform: "common-gen5",
          players: [],
          homeTeamId: awayTeamId,
          awayTeamId: homeTeamId,
        },
        {
          officialSlot: 1,
          providerMatchRef: { providerKey: "ea-clubs", externalId: "m-1" },
          homeExternalClubId: "club-old-home",
          awayExternalClubId: "club-old-away",
          homeGoals: 1,
          awayGoals: 0,
          occurredAt: new Date("2026-09-14T20:10:00.000Z"),
          gameEdition: "FC 26",
          platform: "common-gen5",
          players: [],
          homeTeamId,
          awayTeamId,
        },
      ],
    };
    const approvedAt = new Date("2026-09-17T07:30:00.000Z");
    const view = await new GetEncounterViewUseCase(
      dependencies(placement(), approved, approvedAt),
    ).execute(snapshot);

    expect(view?.score).toEqual([
      { homeGoals: 1, awayGoals: 0 },
      { homeGoals: 0, awayGoals: 2 },
    ]);
    expect({ id: view?.approvedResultId, at: view?.officialStateAt }).toEqual({
      id: "result-1",
      at: approvedAt,
    });

    const unattributable: ApprovedResultSource = {
      ...approved,
      slots: approved.slots.map((slot) => ({
        ...slot,
        homeTeamId: asTeamId("team-other"),
        awayTeamId: asTeamId("team-another"),
      })),
    };
    const official = await new GetEncounterViewUseCase(
      dependencies(placement(), unattributable),
    ).execute(snapshot);

    expect({ score: official?.score, approvedResultId: official?.approvedResultId }).toEqual({
      score: null,
      approvedResultId: "result-1",
    });
  });

  it("leaves the resolution mode unknown when the Encounter is in no active plan", async () => {
    const view = await new GetEncounterViewUseCase(dependencies(null)).execute(snapshot);

    expect({ resolutionMode: view?.resolutionMode, home: view?.home.name }).toEqual({
      resolutionMode: null,
      home: "Cuervos FC",
    });
  });
});
