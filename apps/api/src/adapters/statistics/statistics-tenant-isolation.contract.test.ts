import {
  COMPETITION_STANDING_FORMULA_VERSION,
  RANKING_FORMULA_VERSION,
  createEmptyPartialFlags,
  type CompetitionStandingSnapshot,
  type CompetitionStandingSnapshotRepository,
  type PlayerCompetitionStats,
  type PlayerCompetitionStatsRepository,
  type PlayerMatchContribution,
  type PlayerMatchContributionRepository,
  type RankingSnapshot,
  type RankingSnapshotRepository,
  type TeamCompetitionStats,
  type TeamCompetitionStatsRepository,
  type TeamMatchContribution,
  type TeamMatchContributionRepository,
} from "@futrob/statistics";
import {
  asActorId,
  asCompetitionId,
  asEncounterId,
  asOrganizationId,
  asTeamId,
} from "@futrob/shared-kernel";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vite-plus/test";
import {
  createIsolatedSchema,
  migrateIsolatedSchema,
  type IsolatedSchema,
} from "@/testing/isolated-schema.ts";
import { seedActors } from "@/testing/seed-actors.ts";
import {
  InMemoryCompetitionStandingSnapshotRepository,
  InMemoryPlayerCompetitionStatsRepository,
  InMemoryPlayerMatchContributionRepository,
  InMemoryRankingSnapshotRepository,
  InMemoryTeamCompetitionStatsRepository,
  InMemoryTeamMatchContributionRepository,
} from "./in-memory.repositories.ts";
import {
  PostgresPlayerCompetitionStatsRepository,
  PostgresPlayerMatchContributionRepository,
} from "./player-postgres.repositories.ts";
import {
  PostgresCompetitionStandingSnapshotRepository,
  PostgresRankingSnapshotRepository,
  PostgresTeamCompetitionStatsRepository,
  PostgresTeamMatchContributionRepository,
} from "./team-postgres.repositories.ts";

const databaseUrl = process.env.TEST_DATABASE_URL;
const ORG_A = asOrganizationId("org-stats-a");
const ORG_B = asOrganizationId("org-stats-b");
const COMP_A = asCompetitionId("cmp-stats-a");
const ENCOUNTER_A = asEncounterId("enc-stats-a");
const TEAM_A = asTeamId("team-stats-a");
const PLAYER_A = "player-profile-stats-a";
const GAME_ACCOUNT_A = "game-account-stats-a";
const RESULT_A = "official-result-stats-a";
const UPDATED_AT = new Date("2026-10-10T12:00:00.000Z");

const EMPTY_TOTALS = {
  goals: 2,
  assists: 1,
  shots: 4,
  passAttempts: 20,
  passesMade: 16,
  tackleAttempts: 5,
  tacklesMade: 4,
  saves: 0,
  yellowCards: 0,
  redCards: 0,
  mvpAwards: 1,
  rating: 8,
};

const EMPTY_RATES = {
  goals: 2,
  assists: 1,
  shots: 4,
  passAttempts: 20,
  passesMade: 16,
  tackleAttempts: 5,
  tacklesMade: 4,
  saves: 0,
  yellowCards: 0,
  redCards: 0,
  mvpAwards: 1,
  rating: 8,
};

const teamContributionA: TeamMatchContribution = {
  id: "team-contrib-a",
  officialResultId: RESULT_A,
  revision: 1,
  encounterId: ENCOUNTER_A,
  competitionId: COMP_A,
  organizationId: ORG_A,
  officialSlot: 1,
  teamId: TEAM_A,
  correlationStatus: "matched",
  side: "home",
  resolutionMode: "independent_matches",
  externalClubId: "club-a",
  goalsFor: 2,
  goalsAgainst: 0,
  platform: "playstation",
  gameEdition: "FC 26",
  minutesPlayed: 90,
  goals: 2,
  assists: 1,
  shots: 4,
  passAttempts: 20,
  passesMade: 16,
  tackleAttempts: 5,
  tacklesMade: 4,
  saves: 0,
  yellowCards: 0,
  redCards: 0,
  isMvp: true,
  rating: 8,
  source: "provider",
};

const teamStatsA: TeamCompetitionStats = {
  teamId: TEAM_A,
  competitionId: COMP_A,
  organizationId: ORG_A,
  matchesPlayed: 1,
  minutes: 90,
  totals: EMPTY_TOTALS,
  averages: EMPTY_RATES,
  per90: EMPTY_RATES,
  partial: createEmptyPartialFlags(),
  sourceRevisionMax: 1,
  updatedAt: UPDATED_AT,
};

const standingA: CompetitionStandingSnapshot = {
  competitionId: COMP_A,
  organizationId: ORG_A,
  formulaVersion: COMPETITION_STANDING_FORMULA_VERSION,
  tables: [
    {
      stageId: "stage-1",
      stageOrder: 1,
      stageKind: "league",
      groupId: null,
      groupLabel: null,
      rows: [
        {
          position: 1,
          teamId: TEAM_A,
          played: 1,
          wins: 1,
          draws: 0,
          losses: 0,
          goalsFor: 2,
          goalsAgainst: 0,
          goalDifference: 2,
          points: 3,
          form: ["win"],
        },
      ],
    },
  ],
  sourceRevisionMax: 1,
  updatedAt: UPDATED_AT,
};

const rankingA: RankingSnapshot = {
  competitionId: COMP_A,
  organizationId: ORG_A,
  kind: "scorer",
  formulaVersion: RANKING_FORMULA_VERSION,
  eligibility: { minimumMatches: 1, minimumTeamMinutesRatio: 0 },
  rows: [
    {
      position: 1,
      playerProfileId: PLAYER_A,
      teamId: TEAM_A,
      value: 2,
      matchesPlayed: 1,
      minutes: 90,
    },
  ],
  sourceRevisionMax: 1,
  updatedAt: UPDATED_AT,
};

const playerContributionA: PlayerMatchContribution = {
  id: "player-contrib-a",
  officialResultId: RESULT_A,
  revision: 1,
  encounterId: ENCOUNTER_A,
  competitionId: COMP_A,
  organizationId: ORG_A,
  officialSlot: 1,
  playerProfileId: PLAYER_A,
  gameAccountId: GAME_ACCOUNT_A,
  teamId: TEAM_A,
  correlationStatus: "matched",
  source: "provider",
  externalPlayerId: "ext-player-a",
  displayName: "Player A",
  externalClubId: "club-a",
  platform: "playstation",
  gameEdition: "FC 26",
  position: "forward",
  minutesPlayed: 90,
  goals: 2,
  assists: 1,
  shots: 4,
  passAttempts: 20,
  passesMade: 16,
  tackleAttempts: 5,
  tacklesMade: 4,
  saves: 0,
  yellowCards: 0,
  redCards: 0,
  isMvp: true,
  rating: 8,
};

const playerStatsA: PlayerCompetitionStats = {
  playerProfileId: PLAYER_A,
  competitionId: COMP_A,
  organizationId: ORG_A,
  matchesPlayed: 1,
  minutes: 90,
  totals: EMPTY_TOTALS,
  averages: EMPTY_RATES,
  per90: EMPTY_RATES,
  partial: createEmptyPartialFlags(),
  sourceRevisionMax: 1,
  updatedAt: UPDATED_AT,
};

interface Repositories {
  readonly teamContributions: TeamMatchContributionRepository;
  readonly teamCompetitionStats: TeamCompetitionStatsRepository;
  readonly standings: CompetitionStandingSnapshotRepository;
  readonly rankings: RankingSnapshotRepository;
  readonly playerContributions: PlayerMatchContributionRepository;
  readonly playerCompetitionStats: PlayerCompetitionStatsRepository;
}

function tenantIsolationContract(name: string, createRepositories: () => Repositories) {
  describe(`${name} multi-tenant isolation`, () => {
    let repos: Repositories;

    beforeEach(async () => {
      repos = createRepositories();
      await repos.teamContributions.saveMany([teamContributionA]);
      await repos.teamCompetitionStats.upsert(teamStatsA);
      await repos.standings.upsert(standingA);
      await repos.rankings.replaceForCompetition(COMP_A, ORG_A, [rankingA]);
      await repos.playerContributions.saveMany([playerContributionA]);
      await repos.playerCompetitionStats.upsert(playerStatsA);
    });

    it("hides Org A data from Org B reads and protects Org A rows from Org B deletes and replacements", async () => {
      // Reads with Org B return empty / null.
      expect(await repos.teamContributions.listByCompetition(COMP_A, ORG_B)).toEqual([]);
      expect(
        await repos.teamCompetitionStats.findByTeamAndCompetition(TEAM_A, COMP_A, ORG_B),
      ).toBeNull();
      expect(await repos.teamCompetitionStats.listByCompetition(COMP_A, ORG_B)).toEqual([]);
      expect(await repos.standings.findByCompetition(COMP_A, ORG_B)).toBeNull();
      expect(await repos.rankings.listByCompetition(COMP_A, ORG_B)).toEqual([]);
      expect(await repos.rankings.findByCompetitionAndKind(COMP_A, ORG_B, "scorer")).toBeNull();
      expect(await repos.playerContributions.listByCompetition(COMP_A, ORG_B)).toEqual([]);

      // Deletes, upserts and replacements scoped to Org B leave Org A rows intact.
      await repos.teamContributions.deleteByCompetition(COMP_A, ORG_B);
      await repos.teamContributions.saveMany([
        { ...teamContributionA, organizationId: ORG_B, goalsFor: 99 },
      ]);
      await repos.teamCompetitionStats.deleteByTeamAndCompetition(TEAM_A, COMP_A, ORG_B);
      await repos.teamCompetitionStats.deleteByCompetition(COMP_A, ORG_B);
      await repos.teamCompetitionStats.upsert({
        ...teamStatsA,
        organizationId: ORG_B,
        matchesPlayed: 99,
      });
      await repos.standings.deleteByCompetition(COMP_A, ORG_B);
      await repos.standings.upsert({ ...standingA, organizationId: ORG_B, sourceRevisionMax: 99 });
      await repos.rankings.deleteByCompetition(COMP_A, ORG_B);
      await repos.rankings.replaceForCompetition(COMP_A, ORG_B, []);
      await repos.rankings.replaceForCompetition(COMP_A, ORG_B, [
        { ...rankingA, organizationId: ORG_B, sourceRevisionMax: 99 },
      ]);
      await repos.playerContributions.deleteByCompetition(COMP_A, ORG_B);
      await repos.playerCompetitionStats.deleteByPlayerAndCompetition(PLAYER_A, COMP_A, ORG_B);
      await repos.playerCompetitionStats.deleteByPlayersAndCompetition([PLAYER_A], COMP_A, ORG_B);
      await repos.playerCompetitionStats.deleteByCompetition(COMP_A, ORG_B);

      // Org A still reads every original row untouched.
      expect(await repos.teamContributions.listByCompetition(COMP_A, ORG_A)).toEqual([
        teamContributionA,
      ]);
      expect(
        await repos.teamCompetitionStats.findByTeamAndCompetition(TEAM_A, COMP_A, ORG_A),
      ).toEqual(teamStatsA);
      expect(await repos.teamCompetitionStats.listByCompetition(COMP_A, ORG_A)).toEqual([
        teamStatsA,
      ]);
      expect(await repos.standings.findByCompetition(COMP_A, ORG_A)).toEqual(standingA);
      expect(await repos.rankings.listByCompetition(COMP_A, ORG_A)).toEqual([rankingA]);
      expect(await repos.rankings.findByCompetitionAndKind(COMP_A, ORG_A, "scorer")).toEqual(
        rankingA,
      );
      expect(await repos.playerContributions.listByCompetition(COMP_A, ORG_A)).toEqual([
        playerContributionA,
      ]);
      expect(
        await repos.playerCompetitionStats.findByPlayerAndCompetition(PLAYER_A, COMP_A),
      ).toEqual(playerStatsA);

      // Org A can still delete its own rows.
      await repos.teamContributions.deleteByCompetition(COMP_A, ORG_A);
      await repos.teamCompetitionStats.deleteByCompetition(COMP_A, ORG_A);
      await repos.standings.deleteByCompetition(COMP_A, ORG_A);
      await repos.rankings.deleteByCompetition(COMP_A, ORG_A);
      await repos.playerContributions.deleteByCompetition(COMP_A, ORG_A);
      await repos.playerCompetitionStats.deleteByCompetition(COMP_A, ORG_A);

      expect(await repos.teamContributions.listByCompetition(COMP_A, ORG_A)).toEqual([]);
      expect(await repos.teamCompetitionStats.listByCompetition(COMP_A, ORG_A)).toEqual([]);
      expect(await repos.standings.findByCompetition(COMP_A, ORG_A)).toBeNull();
      expect(await repos.rankings.listByCompetition(COMP_A, ORG_A)).toEqual([]);
      expect(await repos.playerContributions.listByCompetition(COMP_A, ORG_A)).toEqual([]);
      expect(
        await repos.playerCompetitionStats.findByPlayerAndCompetition(PLAYER_A, COMP_A),
      ).toBeNull();
    });
  });
}

tenantIsolationContract("memory", () => ({
  teamContributions: new InMemoryTeamMatchContributionRepository(),
  teamCompetitionStats: new InMemoryTeamCompetitionStatsRepository(),
  standings: new InMemoryCompetitionStandingSnapshotRepository(),
  rankings: new InMemoryRankingSnapshotRepository(),
  playerContributions: new InMemoryPlayerMatchContributionRepository(),
  playerCompetitionStats: new InMemoryPlayerCompetitionStatsRepository(),
}));

describe.skipIf(!databaseUrl)("postgres statistics multi-tenant isolation", () => {
  let isolated: IsolatedSchema;

  beforeAll(async () => {
    isolated = await createIsolatedSchema(databaseUrl ?? "", "stats_tenant_isolation");
    await migrateIsolatedSchema(isolated.pool);
  });

  afterAll(async () => {
    await isolated?.drop();
  });

  beforeEach(async () => {
    const schema = `"${isolated.schema}"`;
    await isolated.pool.query(
      `TRUNCATE ${schema}.team_match_contributions, ${schema}.team_competition_stats,
        ${schema}.competition_standing_snapshots, ${schema}.ranking_snapshots,
        ${schema}.player_match_contributions, ${schema}.player_competition_stats,
        ${schema}.official_results, ${schema}.competitions, ${schema}.player_profiles,
        ${schema}.organizations, ${schema}.actors CASCADE`,
    );
    const organizer = asActorId("actor-stats-org");
    const playerActor = asActorId("actor-stats-player");
    await seedActors(isolated.pool, organizer, playerActor);
    for (const orgId of [ORG_A, ORG_B]) {
      await isolated.pool.query(
        `INSERT INTO organizations (
           id, name, normalized_name, slug, time_zone, created_at, created_by_actor_id
         ) VALUES ($1, $1, $1, $1, 'UTC', NOW(), $2)`,
        [orgId, organizer],
      );
    }
    await isolated.pool.query(
      `INSERT INTO competitions (
         id, organization_id, name, status, modality, game_edition, platform,
         region, time_zone, format, created_by_actor_id, created_at, updated_at
       ) VALUES (
         $1, $2, 'Liga A', 'published', 'fc-clubs', 'fc26', 'playstation',
         'south-america', 'UTC', 'league', $3, NOW(), NOW()
       )`,
      [COMP_A, ORG_A, organizer],
    );
    await isolated.pool.query(
      `INSERT INTO official_results (
         id, encounter_id, organization_id, competition_id, revision, status, slots,
         approved_at, approved_by
       ) VALUES ($1, $2, $3, $4, 1, 'approved', '[]'::jsonb, NOW(), $5)`,
      [RESULT_A, ENCOUNTER_A, ORG_A, COMP_A, organizer],
    );
    await isolated.pool.query(
      `INSERT INTO player_profiles (id, actor_id, created_at) VALUES ($1, $2, NOW())`,
      [PLAYER_A, playerActor],
    );
    await isolated.pool.query(
      `INSERT INTO player_game_accounts (
         id, player_profile_id, identifier, normalized_identifier, platform, game_edition, created_at
       ) VALUES ($1, $2, 'PlayerA', 'playera', 'playstation', 'FC 26', NOW())`,
      [GAME_ACCOUNT_A, PLAYER_A],
    );
  });

  tenantIsolationContract("postgres", () => ({
    teamContributions: new PostgresTeamMatchContributionRepository(isolated.pool, {
      encounterStages: { listStageIds: async () => new Map([[ENCOUNTER_A, undefined]]) },
      matchRules: {
        getPointsRules: async () => ({
          winPoints: 3,
          drawPoints: 1,
          lossPoints: 0,
          resolutionMode: "independent_matches",
        }),
      },
    }),
    teamCompetitionStats: new PostgresTeamCompetitionStatsRepository(isolated.pool),
    standings: new PostgresCompetitionStandingSnapshotRepository(isolated.pool),
    rankings: new PostgresRankingSnapshotRepository(isolated.pool),
    playerContributions: new PostgresPlayerMatchContributionRepository(isolated.pool),
    playerCompetitionStats: new PostgresPlayerCompetitionStatsRepository(isolated.pool),
  }));
});
