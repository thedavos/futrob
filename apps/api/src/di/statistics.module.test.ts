import { describe, expect, it } from "vite-plus/test";
import { asActorId, asCompetitionId, asEncounterId, asOrganizationId } from "@futrob/shared-kernel";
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
});

function approvedResult(): OfficialResult {
  return {
    id: "result-1",
    encounterId: asEncounterId("encounter-1"),
    organizationId: asOrganizationId("organization-1"),
    competitionId: asCompetitionId("competition-1"),
    revision: 1,
    status: "approved",
    slots: [
      {
        officialSlot: 1,
        providerMatchRef: { providerKey: "ea-clubs", externalId: "match-1" },
        homeExternalClubId: "club-1",
        awayExternalClubId: "club-2",
        homeGoals: 1,
        awayGoals: 0,
        occurredAt: new Date("2026-08-10T19:00:00.000Z"),
        gameEdition: "fc26",
        platform: "playstation",
        players: [
          {
            externalPlayerId: "provider-player-1",
            displayName: "PlayerOne",
            externalClubId: "club-1",
            position: "midfielder",
            minutesPlayed: 90,
            goals: 1,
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
          },
        ],
      },
    ],
    approvedAt: new Date("2026-08-10T20:00:00.000Z"),
    approvedBy: asActorId("actor-1"),
  };
}
