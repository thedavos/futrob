import { describe, expect, it } from "vite-plus/test";
import type { CompetitionRules } from "@futrob/competitions";
import {
  asActorId,
  asCompetitionId,
  asEncounterId,
  asOrganizationId,
  asTeamId,
} from "@futrob/shared-kernel";
import type { OfficialResult } from "@futrob/results";
import { InMemoryOfficialResultRepository } from "@/adapters/results/official-result.repository";
import {
  InMemoryPlayerGameAccountRepository,
  InMemoryPlayerProfileRepository,
} from "@/adapters/teams/in-memory.repository";
import { InMemoryCompetitionRosterMembershipRepository } from "@/adapters/teams/team-roster.repositories";
import { NoopTransactionPort } from "@/adapters/persistence/pg-transaction";
import { NoopEventPublisher } from "@/adapters/events/noop-event-publisher";
import { performanceCompetition } from "@/testing/team-performance.fixture.ts";
import { InMemoryCompetitionEntryRepository } from "@/adapters/competitions/competition-entry.repositories.ts";
import { createStatisticsModule } from "./statistics.module";

describe("statistics module projection", () => {
  it("projects an approved result through the official result reader", async () => {
    const officialResults = new InMemoryOfficialResultRepository();
    const accounts = new InMemoryPlayerGameAccountRepository();
    const profiles = new InMemoryPlayerProfileRepository();
    const rosters = new InMemoryCompetitionRosterMembershipRepository();
    await profiles.saveIfAbsent({
      id: "profile-1",
      actorId: asActorId("actor-1"),
      createdAt: new Date("2026-08-01T00:00:00.000Z"),
    });
    accounts.rows.set("account-1", {
      id: "account-1",
      playerProfileId: "profile-1",
      identifier: "PlayerOne",
      normalizedIdentifier: "playerone",
      providerExternalPlayerId: "provider-player-1",
      platform: "playstation",
      gameEdition: "FC 26",
      createdAt: new Date("2026-08-01T00:00:00.000Z"),
    });
    const result = approvedResult();
    await officialResults.append(result);
    const statistics = createStatisticsModule({
      pool: null,
      fixtureSource: { load: async () => null },
      performanceRankingAccess: { includesPerformanceRanking: async () => true },
      resultReader: {
        getApprovedByEncounter: (encounterId) =>
          officialResults.findApprovedByEncounter(encounterId),
        getLatestByEncounter: (encounterId) => officialResults.findLatestByEncounter(encounterId),
        getById: (officialResultId) => officialResults.findById(officialResultId),
        listByCompetition: (competitionId) => officialResults.listByCompetition(competitionId),
        listScoresByCompetition: (competitionId) =>
          officialResults.listScoresByCompetition(competitionId),
      },
      accounts,
      rosters,
      profiles,
      entries: new InMemoryCompetitionEntryRepository(),
      fixturePlans: { listActive: async () => [] },
      competitions: {
        async findById() {
          return performanceCompetition();
        },
        async findRulesByCompetitionId() {
          return null;
        },
      },
      authorization: {
        async decide(request) {
          return {
            allowed: true,
            permission: request.permission,
            scope: request.scope,
            reason: "allowed",
          };
        },
        async getEffectiveAccess() {
          throw new Error("not used");
        },
      },
      transaction: new NoopTransactionPort(),
      eventPublisher: new NoopEventPublisher(),
    });

    const projected = await statistics.useCases.projectOfficialResult.execute({
      officialResultId: result.id,
    });

    expect(projected.isOk()).toBe(true);
    for (let attempt = 0; attempt < 2; attempt++) {
      const rebuilt = await statistics.useCases.rebuildCompetitionStatistics.execute({
        organizationId: result.organizationId,
        competitionId: result.competitionId,
      });
      expect(rebuilt.isOk()).toBe(true);
      if (rebuilt.isOk())
        expect(rebuilt.value).toEqual({
          competitionId: result.competitionId,
          officialResultsProjected: 1,
          contributionsProjected: 1,
        });
    }

    const contributions = await statistics.useCases.listMyMatchContributions.execute({
      actorId: asActorId("actor-1"),
      limit: 20,
    });
    expect(contributions.items).toEqual([
      expect.objectContaining({
        correlationStatus: "matched",
        playerProfileId: "profile-1",
        gameAccountId: "account-1",
      }),
    ]);
  });

  it("enforces competition ranking eligibility rules through CompetitionsRankingEligibilityReader and falls back to defaults when unset", async () => {
    const officialResults = new InMemoryOfficialResultRepository();
    const accounts = new InMemoryPlayerGameAccountRepository();
    const profiles = new InMemoryPlayerProfileRepository();
    const rosters = new InMemoryCompetitionRosterMembershipRepository();
    const organizationId = asOrganizationId("organization-1");
    const competitionId = asCompetitionId("competition-1");
    const teamId = asTeamId("team-1");
    const createdAt = new Date("2026-08-01T00:00:00.000Z");

    for (const [index, player] of [
      { id: "profile-matches", externalId: "ext-matches", name: "ByMatches" },
      { id: "profile-minutes", externalId: "ext-minutes", name: "ByMinutes" },
      { id: "profile-excluded", externalId: "ext-excluded", name: "Excluded" },
    ].entries()) {
      const accountId = `account-${index + 1}`;
      await profiles.saveIfAbsent({
        id: player.id,
        actorId: asActorId(`actor-${index + 1}`),
        createdAt,
      });
      accounts.rows.set(accountId, {
        id: accountId,
        playerProfileId: player.id,
        identifier: player.name,
        normalizedIdentifier: player.name.toLowerCase(),
        providerExternalPlayerId: player.externalId,
        platform: "playstation",
        gameEdition: "FC 26",
        createdAt,
      });
      rosters.rows.set(`roster-${index + 1}`, {
        id: `roster-${index + 1}`,
        organizationId,
        competitionId,
        teamId,
        playerProfileId: player.id,
        gameAccountId: accountId,
        role: "player",
        createdAt,
      });
    }

    // Two 90-minute matches for team-1 (180 team clock minutes total):
    // - profile-matches: 2 matches, 20/180 min (11.1%) -> eligible only via minimumMatches: 2
    // - profile-minutes: 1 match,  60/180 min (33.3%) -> eligible only via minimumTeamMinutesRatio: 0.25
    // - profile-excluded: 1 match, 30/180 min (16.7%) -> excluded despite scoring the most goals
    const match1 = approvedResult({
      id: "result-1",
      encounterId: asEncounterId("encounter-1"),
      externalMatchId: "match-1",
      homeTeamId: teamId,
      awayTeamId: asTeamId("team-2"),
      players: [
        approvedPlayer({
          externalPlayerId: "ext-clock-1",
          displayName: "Clock1",
          minutesPlayed: 90,
          goals: 0,
        }),
        approvedPlayer({
          externalPlayerId: "ext-matches",
          displayName: "ByMatches",
          minutesPlayed: 10,
          goals: 1,
        }),
        approvedPlayer({
          externalPlayerId: "ext-minutes",
          displayName: "ByMinutes",
          minutesPlayed: 60,
          goals: 1,
        }),
        approvedPlayer({
          externalPlayerId: "ext-excluded",
          displayName: "Excluded",
          minutesPlayed: 30,
          goals: 3,
        }),
      ],
    });
    const match2 = approvedResult({
      id: "result-2",
      encounterId: asEncounterId("encounter-2"),
      externalMatchId: "match-2",
      homeTeamId: teamId,
      awayTeamId: asTeamId("team-2"),
      players: [
        approvedPlayer({
          externalPlayerId: "ext-clock-2",
          displayName: "Clock2",
          minutesPlayed: 90,
          goals: 0,
        }),
        approvedPlayer({
          externalPlayerId: "ext-matches",
          displayName: "ByMatches",
          minutesPlayed: 10,
          goals: 1,
        }),
      ],
    });
    await officialResults.append(match1);
    await officialResults.append(match2);

    const rulesByCompetition = new Map<string, CompetitionRules>([
      [
        competitionId,
        {
          competitionId,
          version: 1,
          regularStage: null,
          knockoutStage: null,
          awayGoalsEnabled: false,
          maxRosterSize: null,
          rankingEligibility: { minimumMatches: 2, minimumTeamMinutesRatio: 0.25 },
          createdAt,
        },
      ],
    ]);

    const statistics = createStatisticsModule({
      pool: null,
      fixtureSource: { load: async () => null },
      performanceRankingAccess: { includesPerformanceRanking: async () => true },
      resultReader: {
        getApprovedByEncounter: (encounterId) =>
          officialResults.findApprovedByEncounter(encounterId),
        getLatestByEncounter: (encounterId) => officialResults.findLatestByEncounter(encounterId),
        getById: (officialResultId) => officialResults.findById(officialResultId),
        listByCompetition: (id) => officialResults.listByCompetition(id),
        listScoresByCompetition: (id) => officialResults.listScoresByCompetition(id),
      },
      accounts,
      rosters,
      profiles,
      entries: new InMemoryCompetitionEntryRepository(),
      fixturePlans: { listActive: async () => [] },
      competitions: {
        async findById() {
          return performanceCompetition();
        },
        async findRulesByCompetitionId(id) {
          return rulesByCompetition.get(id) ?? null;
        },
      },
      authorization: {
        async decide(request) {
          return {
            allowed: true,
            permission: request.permission,
            scope: request.scope,
            reason: "allowed",
          };
        },
        async getEffectiveAccess() {
          throw new Error("not used");
        },
      },
      transaction: new NoopTransactionPort(),
      eventPublisher: new NoopEventPublisher(),
    });

    await statistics.useCases.rebuildCompetitionStatistics.execute({
      organizationId,
      competitionId,
    });
    const customRankings = await statistics.useCases.getCompetitionRankings.execute({
      actorId: asActorId("actor-1"),
      organizationId,
      competitionId,
      kind: "scorer",
    });

    expect(customRankings).toHaveLength(1);
    expect(customRankings[0]?.eligibility).toEqual({
      minimumMatches: 2,
      minimumTeamMinutesRatio: 0.25,
    });
    expect(customRankings[0]?.rows.map((row) => row.playerProfileId)).toEqual([
      "profile-matches",
      "profile-minutes",
    ]);

    rulesByCompetition.set(competitionId, {
      ...rulesByCompetition.get(competitionId)!,
      rankingEligibility: null,
    });
    await statistics.useCases.rebuildCompetitionRankings.execute({ organizationId, competitionId });
    const defaultRankings = await statistics.useCases.getCompetitionRankings.execute({
      actorId: asActorId("actor-1"),
      organizationId,
      competitionId,
      kind: "scorer",
    });

    expect(defaultRankings[0]?.eligibility).toEqual({
      minimumMatches: 3,
      minimumTeamMinutesRatio: 0.6,
    });
    expect(defaultRankings[0]?.rows).toEqual([]);
  });
});

function approvedPlayer(overrides: {
  externalPlayerId: string;
  displayName: string;
  minutesPlayed: number;
  goals: number;
}) {
  return {
    externalPlayerId: overrides.externalPlayerId,
    displayName: overrides.displayName,
    externalClubId: "club-1",
    position: "midfielder",
    minutesPlayed: overrides.minutesPlayed,
    goals: overrides.goals,
    assists: 0,
    shots: 2,
    passAttempts: 10,
    passesMade: 8,
    tackleAttempts: 3,
    tacklesMade: 2,
    saves: null,
    yellowCards: 0,
    redCards: 0,
    isMvp: false,
    rating: 8,
  };
}

function approvedResult(
  overrides: {
    id?: string;
    encounterId?: OfficialResult["encounterId"];
    externalMatchId?: string;
    homeTeamId?: ReturnType<typeof asTeamId>;
    awayTeamId?: ReturnType<typeof asTeamId>;
    players?: OfficialResult["slots"][number]["players"];
  } = {},
): OfficialResult {
  return {
    id: overrides.id ?? "result-1",
    encounterId: overrides.encounterId ?? asEncounterId("encounter-1"),
    organizationId: asOrganizationId("organization-1"),
    competitionId: asCompetitionId("competition-1"),
    revision: 1,
    status: "approved",
    slots: [
      {
        officialSlot: 1,
        providerMatchRef: {
          providerKey: "ea-clubs",
          externalId: overrides.externalMatchId ?? "match-1",
        },
        homeExternalClubId: "club-1",
        awayExternalClubId: "club-2",
        ...(overrides.homeTeamId ? { homeTeamId: overrides.homeTeamId } : {}),
        ...(overrides.awayTeamId ? { awayTeamId: overrides.awayTeamId } : {}),
        homeGoals: 1,
        awayGoals: 0,
        occurredAt: new Date("2026-08-10T19:00:00.000Z"),
        gameEdition: "fc26",
        platform: "playstation",
        players: overrides.players ?? [
          approvedPlayer({
            externalPlayerId: "provider-player-1",
            displayName: "PlayerOne",
            minutesPlayed: 90,
            goals: 1,
          }),
        ],
      },
    ],
    approvedAt: new Date("2026-08-10T20:00:00.000Z"),
    approvedBy: asActorId("actor-1"),
  };
}
