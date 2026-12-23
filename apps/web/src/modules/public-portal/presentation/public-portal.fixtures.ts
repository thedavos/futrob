import type {
  GetPublicBracketResponse,
  GetPublicOrganizationResponse,
  GetPublicRankingResponse,
  GetPublicResultResponse,
  GetPublicRulesResponse,
  GetPublicStandingsResponse,
  GetPublicTeamResponse,
  PublicCalendarEntryDto,
  PublicCompetitionDto,
} from "@futrob/api-contracts";
import type { PortalRef } from "./public-portal-model.ts";

export const portalRefFixture: PortalRef = {
  organizationSlug: "liga-norte",
  competitionKey: "cmp_apertura",
};

export const publicCompetitionFixture: PublicCompetitionDto = {
  name: "Liga Norte Apertura",
  status: "published",
  format: "league-playoffs",
  platform: "playstation",
  gameEdition: "FC 26",
  region: "south-america",
  timeZone: "America/Lima",
  startsOn: "2026-11-02",
  endsOn: "2026-12-20",
  approvedTeamCount: 4,
  coverPreset: "league",
};

export const publicCalendarFixture: readonly PublicCalendarEntryDto[] = [
  {
    roundNumber: 1,
    scheduledStartAt: "2026-11-03T01:00:00.000Z",
    homeTeamName: "Atlético Norte",
    awayTeamName: "Real Sur",
    status: "official",
    score: [{ homeGoals: 2, awayGoals: 1 }],
  },
  {
    roundNumber: 1,
    scheduledStartAt: "2026-11-03T02:30:00.000Z",
    homeTeamName: "Deportivo Este",
    awayTeamName: "Unión Oeste",
    status: "awaiting_result",
    score: null,
  },
  {
    roundNumber: 2,
    scheduledStartAt: "2026-11-10T01:00:00.000Z",
    homeTeamName: "Real Sur",
    awayTeamName: "Deportivo Este",
    status: "scheduled",
    score: null,
  },
  {
    roundNumber: 2,
    scheduledStartAt: "2026-11-10T02:30:00.000Z",
    homeTeamName: "Unión Oeste",
    awayTeamName: "Atlético Norte",
    status: "scheduled",
    score: null,
  },
];

export const publicStandingsFixture: GetPublicStandingsResponse["standings"] = {
  tables: [],
  rows: [
    {
      position: 1,
      teamName: "Atlético Norte",
      played: 1,
      wins: 1,
      draws: 0,
      losses: 0,
      goalsFor: 2,
      goalsAgainst: 1,
      goalDifference: 1,
      points: 3,
      form: ["win"],
    },
    {
      position: 2,
      teamName: "Real Sur",
      played: 1,
      wins: 0,
      draws: 0,
      losses: 1,
      goalsFor: 1,
      goalsAgainst: 2,
      goalDifference: -1,
      points: 0,
      form: ["loss"],
    },
  ],
  swiss: null,
  qualifyingSpots: null,
  updatedAt: "2026-11-03T03:00:00.000Z",
};

const groupRow = (position: number, teamName: string, wins: number, losses: number) => ({
  position,
  teamName,
  played: wins + losses,
  wins,
  draws: 0,
  losses,
  goalsFor: wins * 2,
  goalsAgainst: losses,
  goalDifference: wins * 2 - losses,
  points: wins * 3,
  form: [],
});

/** Both featured clubs are outside the top five, in reverse fixture order. */
export const publicCoverStandingsFixture: GetPublicStandingsResponse["standings"] = {
  ...publicStandingsFixture,
  qualifyingSpots: 4,
  rows: [
    groupRow(1, "Deportivo Este", 9, 1),
    groupRow(2, "Unión Oeste", 8, 2),
    groupRow(3, "Sporting Lima", 7, 3),
    groupRow(4, "FC Capital", 6, 4),
    groupRow(5, "Costa Azul", 5, 5),
    groupRow(6, "Club Central", 4, 6),
    { ...groupRow(7, "Real Sur", 4, 6), points: 9, pointsDeducted: 3, teamRef: "Zk3pQ9wX1aB2" },
    groupRow(8, "La Victoria", 3, 7),
    groupRow(9, "Puerto FC", 2, 8),
    groupRow(10, "Atlético Norte", 1, 9),
  ],
};

/** Groups stage (#359): one table per group, each with its own cut. */
export const publicGroupStandingsFixture: GetPublicStandingsResponse["standings"] = {
  tables: [
    {
      stageKind: "groups",
      groupLabel: "A",
      qualifyingSpots: 1,
      rows: [groupRow(1, "Atlético Norte", 2, 0), groupRow(2, "Real Sur", 0, 2)],
    },
    {
      stageKind: "groups",
      groupLabel: "B",
      qualifyingSpots: 1,
      rows: [groupRow(1, "Unión Este", 1, 1), groupRow(2, "Deportivo Oeste", 1, 1)],
    },
  ],
  rows: [groupRow(1, "Atlético Norte", 2, 0), groupRow(2, "Real Sur", 0, 2)],
  swiss: null,
  qualifyingSpots: 1,
  updatedAt: "2026-11-03T03:00:00.000Z",
};

export const publicBracketFixture: NonNullable<GetPublicBracketResponse["bracket"]> = {
  timeZone: "America/Lima",
  stages: [
    {
      kind: "playoffs",
      rounds: [
        {
          number: 1,
          scheduledStartAt: "2026-12-01T01:00:00.000Z",
          encounters: [
            {
              order: 1,
              scheduledStartAt: "2026-12-01T01:00:00.000Z",
              officialMatchCount: 2,
              home: { kind: "stage_rank", rank: 1 },
              away: { kind: "stage_rank", rank: 4 },
              status: "scheduled",
              score: null,
              winner: null,
            },
            {
              order: 2,
              scheduledStartAt: "2026-12-01T02:30:00.000Z",
              officialMatchCount: 1,
              home: { kind: "team", name: "Real Sur" },
              away: { kind: "bye" },
              status: "closed",
              score: null,
              winner: null,
            },
          ],
        },
        {
          number: 2,
          scheduledStartAt: "2026-12-08T01:00:00.000Z",
          encounters: [
            {
              order: 1,
              scheduledStartAt: "2026-12-08T01:00:00.000Z",
              officialMatchCount: 1,
              home: { kind: "winner", roundNumber: 1, order: 1 },
              away: { kind: "team", name: "Real Sur" },
              status: "scheduled",
              score: null,
              winner: null,
            },
          ],
        },
      ],
    },
  ],
};

export const publicRankingFixture: GetPublicRankingResponse["ranking"] = {
  kind: "scorer",
  rows: [
    {
      position: 1,
      playerName: "Nico_10",
      teamName: "Atlético Norte",
      value: 2,
      matchesPlayed: 1,
    },
    { position: 2, playerName: "ElTanque", teamName: "Real Sur", value: 1, matchesPlayed: 1 },
  ],
  updatedAt: "2026-11-03T03:00:00.000Z",
};

export const publicRulesFixture: GetPublicRulesResponse["rules"] = {
  format: "league-playoffs",
  teams: { min: 4, max: 8 },
  stages: [
    {
      stage: "regular",
      winPoints: 3,
      drawPoints: 1,
      lossPoints: 0,
      officialMatchesPerEncounter: 1,
      resolutionMode: "independent_matches",
      rescheduling: { allowed: true, maxPerTeam: 2, minimumNoticeHours: 24 },
    },
    {
      stage: "knockout",
      winPoints: 3,
      drawPoints: 1,
      lossPoints: 0,
      officialMatchesPerEncounter: 2,
      resolutionMode: "aggregate_score",
      rescheduling: { allowed: false },
    },
  ],
  maxRosterSize: null,
};

/** A team page (#368): ranked in group A with a sanction, one official result. */
export const publicTeamFixture: GetPublicTeamResponse["team"] = {
  ref: "Zk3pQ9wX1aB2",
  name: "Real Sur",
  crestUrl: "https://media.example.com/crests/real-sur.png",
  roster: [{ playerName: "ElTanque" }, { playerName: "Pibe_9" }],
  results: [
    {
      roundNumber: 1,
      scheduledStartAt: "2026-11-03T01:00:00.000Z",
      homeTeamName: "Atlético Norte",
      awayTeamName: "Real Sur",
      status: "official",
      score: [{ homeGoals: 2, awayGoals: 1 }],
    },
  ],
  standings: [
    {
      stageKind: "groups",
      groupLabel: "A",
      row: {
        position: 2,
        teamName: "Real Sur",
        played: 1,
        wins: 0,
        draws: 0,
        losses: 1,
        goalsFor: 1,
        goalsAgainst: 2,
        goalDifference: -1,
        points: 0,
        form: ["loss"],
        pointsDeducted: 3,
        teamRef: "Zk3pQ9wX1aB2",
      },
    },
  ],
};

export const publicOrganizationFixture: GetPublicOrganizationResponse = {
  organization: { slug: "liga-norte", name: "Liga Norte", logoUrl: null },
  competitions: [
    {
      competitionKey: "cmp_apertura",
      name: "Liga Norte Apertura",
      status: "published",
      format: "league-playoffs",
      startsOn: "2026-11-02",
      endsOn: "2026-12-20",
      coverPreset: "league",
      coverImageUrl: null,
    },
    {
      competitionKey: "cmp_copa",
      name: "Copa Invierno",
      status: "finished",
      format: "knockout",
      startsOn: "2026-06-01",
      endsOn: "2026-07-15",
      coverPreset: null,
      coverImageUrl:
        "https://futrob.com/media/public/organizations/liga-norte/competitions/cmp_copa/cover?v=1",
    },
  ],
};

export const publicResultFixture: GetPublicResultResponse["result"] = {
  ref: "a".repeat(22),
  version: "0".repeat(64),
  url: "https://futrob.com/liga-norte/cmp_apertura/results/aaaaaaaaaaaaaaaaaaaaaa",
  competitionName: publicCompetitionFixture.name,
  stageKind: "playoffs",
  roundNumber: 2,
  home: { name: "Atlético Norte", crestUrl: null },
  away: { name: "Real Sur", crestUrl: null },
  score: [
    { homeGoals: 2, awayGoals: 1 },
    { homeGoals: 0, awayGoals: 3 },
  ],
  resultOrigin: null,
};
