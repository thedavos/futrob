import { describe, expect, it, vi } from "vite-plus/test";
import {
  asActorId,
  asCompetitionId,
  asEncounterId,
  asOrganizationId,
  asTeamId,
  type TeamId,
} from "@futrob/shared-kernel";
import { asFixtureStageId, type ActiveEncounterPlacement } from "@futrob/scheduling";
import type { ExternalClub } from "@futrob/game-data";
import type { Competition } from "@futrob/competitions";
import type {
  CompetitionRosterMembership,
  ExternalClubConnection,
  PlayerProfile,
  Team,
} from "@futrob/teams";
import {
  GetMyNextEncounterUseCase,
  type GetMyNextEncounterDependencies,
} from "./get-my-next-encounter.use-case.ts";

const actorId = asActorId("actor-1");
const organizationId = asOrganizationId("org-1");
const competitionId = asCompetitionId("competition-1");
const homeTeamId = asTeamId("team-home");
const awayTeamId = asTeamId("team-away");
const encounterId = asEncounterId("encounter-1");
const now = new Date("2026-09-07T18:00:00.000Z");

function profile(): PlayerProfile {
  return { id: "profile-1", actorId, createdAt: new Date("2026-08-01T00:00:00.000Z") };
}

function membership(teamId: TeamId): CompetitionRosterMembership {
  return {
    id: `membership-${teamId}`,
    organizationId,
    competitionId,
    teamId,
    playerProfileId: "profile-1",
    gameAccountId: null,
    role: "player",
    createdAt: new Date("2026-08-01T00:00:00.000Z"),
  };
}

function team(id: TeamId, name: string): Team {
  return {
    id,
    organizationId,
    name,
    createdAt: new Date("2026-08-01T00:00:00.000Z"),
    createdByActorId: actorId,
    creationKey: null,
  };
}

function competition(): Competition {
  return {
    id: competitionId,
    organizationId,
    name: "Liga Futrob",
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
    createdByActorId: actorId,
    createdAt: new Date("2026-08-01T00:00:00.000Z"),
    updatedAt: new Date("2026-08-01T00:00:00.000Z"),
  };
}

function connection(teamId: TeamId, name: string): ExternalClubConnection {
  return {
    teamId,
    providerKey: "ea-clubs",
    externalClubId: `club-${teamId}`,
    externalClubName: name,
    gameEdition: "fc26",
    platform: "common-gen5",
    crestAssetId: null,
  };
}

function club(teamId: TeamId, name: string, imageUrl: string | null): ExternalClub {
  return {
    providerKey: "ea-clubs",
    externalClubId: `club-${teamId}`,
    name,
    platform: "common-gen5",
    gameEdition: "fc26",
    imageUrl,
    crestAssetId: null,
  };
}

function placement(): ActiveEncounterPlacement {
  return {
    roundNumber: 4,
    totalRounds: 4,
    resolutionMode: null,
  };
}

function dependencies(
  overrides?: Partial<GetMyNextEncounterDependencies>,
): GetMyNextEncounterDependencies {
  return {
    clock: { now: () => now },
    profiles: { findByActor: async () => profile() },
    rosters: { listByPlayerProfile: async () => [membership(homeTeamId)] },
    encounters: {
      findNextUpcomingByTeamIds: async () => ({
        encounter: {
          encounterId,
          organizationId,
          competitionId,
          stageId: asFixtureStageId("stage-1"),
          homeTeamId,
          awayTeamId,
          scheduledStartAt: new Date("2026-09-05T21:00:00.000Z"),
          officialMatchCount: 2,
        },
        // Slot 1 was played on the 5th; the answer names the match still to play.
        startsAt: new Date("2026-09-07T21:00:00.000Z"),
      }),
    },
    competitions: { findById: async () => ({ competition: competition() }) },
    teams: {
      findByIds: async (_organization, teamIds) =>
        teamIds.flatMap((teamId) =>
          teamId === homeTeamId
            ? [team(homeTeamId, "Cuervos FC1")]
            : teamId === awayTeamId
              ? [team(awayTeamId, "MADERAS FC")]
              : [],
        ),
    },
    connections: {
      findByTeams: async () => new Map([[homeTeamId, connection(homeTeamId, "Cuervos FC1")]]),
    },
    readCachedExternalClub: async () =>
      club(homeTeamId, "Cuervos FC1", "https://cdn.example.com/cuervos.png"),
    fixturePlans: { findActiveEncounterPlacement: async () => placement() },
    ...overrides,
  };
}

describe("GetMyNextEncounterUseCase", () => {
  it("returns null when the actor has no profile or roster", async () => {
    const missingProfile = new GetMyNextEncounterUseCase(
      dependencies({ profiles: { findByActor: async () => null } }),
    );
    const emptyRoster = new GetMyNextEncounterUseCase(
      dependencies({ rosters: { listByPlayerProfile: async () => [] } }),
    );
    expect(await missingProfile.execute({ actorId })).toBeNull();
    expect(await emptyRoster.execute({ actorId })).toBeNull();
  });

  it("returns null when no upcoming snapshot exists", async () => {
    const useCase = new GetMyNextEncounterUseCase(
      dependencies({ encounters: { findNextUpcomingByTeamIds: async () => null } }),
    );
    expect(await useCase.execute({ actorId })).toBeNull();
  });

  it("composes the next encounter with round, names and best-effort crests", async () => {
    const deps = dependencies();
    const connectionReads = vi.spyOn(deps.connections, "findByTeams");
    const useCase = new GetMyNextEncounterUseCase(deps);
    expect(await useCase.execute({ actorId })).toEqual({
      encounterId,
      competition: {
        id: competitionId,
        organizationId,
        name: "Liga Futrob",
        timeZone: "America/Lima",
      },
      round: { number: 4, total: 4 },
      scheduledStartAt: new Date("2026-09-07T21:00:00.000Z"),
      officialMatchCount: 2,
      home: {
        teamId: homeTeamId,
        name: "Cuervos FC1",
        externalClub: club(homeTeamId, "Cuervos FC1", "https://cdn.example.com/cuervos.png"),
      },
      away: {
        teamId: awayTeamId,
        name: "MADERAS FC",
        externalClub: null,
      },
    });
    expect(connectionReads.mock.calls).toEqual([[organizationId, [homeTeamId, awayTeamId]]]);
  });

  it("keeps the team club name with null crest on a cold persisted cache", async () => {
    const useCase = new GetMyNextEncounterUseCase(
      dependencies({
        readCachedExternalClub: async () => null,
      }),
    );
    const result = await useCase.execute({ actorId });
    expect(result?.home.externalClub).toEqual(club(homeTeamId, "Cuervos FC1", null));
  });

  it("omits the round when the encounter is not in an active plan", async () => {
    const useCase = new GetMyNextEncounterUseCase(
      dependencies({ fixturePlans: { findActiveEncounterPlacement: async () => null } }),
    );
    expect((await useCase.execute({ actorId }))?.round).toBeNull();
  });
});
