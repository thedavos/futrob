import type {
  FixtureEncounterDto,
  FixtureParticipantSlotDto,
  GetCurrentCompetitionFixtureResponse,
} from "@futrob/api-contracts";

const PLAN = "fixture-1";
const GROUPS = `${PLAN}:stage:1`;
const KNOCKOUT = `${PLAN}:stage:2`;

const team = (teamId: string): FixtureParticipantSlotDto => ({ kind: "team", teamId });

function encounter(
  stageId: string,
  round: number,
  order: number,
  home: FixtureParticipantSlotDto,
  away: FixtureParticipantSlotDto,
  scheduledStartAt: string,
  extra: Partial<FixtureEncounterDto> = {},
): FixtureEncounterDto {
  return {
    id: `${stageId}:round:${round}:encounter:${order}`,
    stageId,
    roundId: `${stageId}:round:${round}`,
    order,
    home,
    away,
    scheduledStartAt,
    officialMatchCount: 1,
    series: null,
    ...extra,
  };
}

const semifinal1 = encounter(
  KNOCKOUT,
  1,
  1,
  { kind: "group-rank", stageId: GROUPS, groupId: "group-1", rank: 1 },
  { kind: "group-rank", stageId: GROUPS, groupId: "group-2", rank: 2 },
  "2026-10-26T01:00:00.000Z",
  { officialMatchCount: 2 },
);
const semifinal2 = encounter(
  KNOCKOUT,
  1,
  2,
  { kind: "group-rank", stageId: GROUPS, groupId: "group-2", rank: 1 },
  { kind: "group-rank", stageId: GROUPS, groupId: "group-1", rank: 2 },
  "2026-10-26T01:00:00.000Z",
  { officialMatchCount: 2 },
);

/** Groups then knockout: named Teams, a Team that no longer resolves, and open slots. */
export const groupsKnockoutFixture: GetCurrentCompetitionFixtureResponse = {
  fixture: {
    id: PLAN,
    revision: 1,
    status: "active",
    generationKey: "competition-1:1",
    organizationId: "org-1",
    competitionId: "competition-1",
    rulesVersion: 1,
    generationVersion: 1,
    format: "groups-knockout",
    timeZone: "America/Lima",
    homeAndAway: true,
    seed: ["team-cuervos", "team-maderas", "team-halcones", "team-gone"],
    stages: [
      {
        id: GROUPS,
        kind: "groups",
        order: 1,
        rounds: [1, 2].map((number) => ({
          id: `${GROUPS}:round:${number}`,
          stageId: GROUPS,
          number,
          scheduledStartAt: number === 1 ? "2026-10-12T01:00:00.000Z" : "2026-10-19T01:00:00.000Z",
          encounters: [
            encounter(
              GROUPS,
              number,
              1,
              team(number === 1 ? "team-cuervos" : "team-maderas"),
              team(number === 1 ? "team-maderas" : "team-cuervos"),
              number === 1 ? "2026-10-12T01:00:00.000Z" : "2026-10-19T01:00:00.000Z",
              { groupId: "group-1" },
            ),
            encounter(
              GROUPS,
              number,
              2,
              team(number === 1 ? "team-halcones" : "team-gone"),
              team(number === 1 ? "team-gone" : "team-halcones"),
              number === 1 ? "2026-10-12T03:30:00.000Z" : "2026-10-19T03:30:00.000Z",
              { groupId: "group-2" },
            ),
          ],
        })),
      },
      {
        id: KNOCKOUT,
        kind: "knockout",
        order: 2,
        rounds: [
          {
            id: `${KNOCKOUT}:round:1`,
            stageId: KNOCKOUT,
            number: 1,
            scheduledStartAt: "2026-10-26T01:00:00.000Z",
            encounters: [semifinal1, semifinal2],
          },
          {
            id: `${KNOCKOUT}:round:2`,
            stageId: KNOCKOUT,
            number: 2,
            scheduledStartAt: "2026-11-02T01:00:00.000Z",
            encounters: [
              encounter(
                KNOCKOUT,
                2,
                1,
                { kind: "winner", encounterId: semifinal1.id },
                { kind: "winner", encounterId: semifinal2.id },
                "2026-11-02T01:00:00.000Z",
              ),
            ],
          },
        ],
      },
    ],
  },
  teams: [
    { teamId: "team-cuervos", name: "Cuervos FC" },
    { teamId: "team-maderas", name: "Maderas FC" },
    { teamId: "team-halcones", name: "Club Atlético Halcones del Pacífico" },
  ],
};

export const noFixture: GetCurrentCompetitionFixtureResponse = { fixture: null, teams: [] };

const SWISS = `${PLAN}:stage:swiss`;
const swissStart = (round: number, slot = 0) =>
  new Date(Date.UTC(2026, 10, round * 7, 1, slot * 20)).toISOString();

const compactClubs = {
  cuervos: "Cuervos FC",
  maderas: "Maderas FC",
  halcones: "Club Atlético Halcones del Pacífico",
  sur: "Sur United",
  norte: "Norte Athletic",
};

const swissClubs = {
  ...compactClubs,
  atlas: "Atlas FC",
  barrio: "Barrio Once",
  eclipse: "Eclipse Club",
  union: "Unión del Valle",
  pacifico: "Deportivo Pacífico",
  aurora: "Aurora FC",
  pumas: "Pumas del Sur",
  andes: "Andes United",
  leones: "Leones de Lima",
  racing: "Racing Central",
  cristal: "Cristal Azul",
};

type SwissClub = keyof typeof swissClubs;
type Pairing = readonly [home: SwissClub, away: SwissClub | null, status?: "closed"];

function swissSchedule(
  clubs: Record<string, string>,
  rounds: readonly (readonly Pairing[])[],
): GetCurrentCompetitionFixtureResponse {
  const teams = Object.entries(clubs).map(([id, name]) => ({ teamId: `team-${id}`, name }));
  return {
    teams,
    fixture: {
      ...groupsKnockoutFixture.fixture!,
      format: "swiss",
      homeAndAway: false,
      withdrawnTeamIds: ["team-norte"],
      seed: teams.map(({ teamId }) => teamId),
      stages: [
        {
          id: SWISS,
          kind: "swiss",
          order: 1,
          rounds: rounds.map((pairings, index) => {
            const number = index + 1;
            return {
              id: `${SWISS}:round:${number}`,
              stageId: SWISS,
              number,
              scheduledStartAt: swissStart(number),
              encounters: pairings.map(([home, away, status], slot) =>
                encounter(
                  SWISS,
                  number,
                  slot + 1,
                  team(`team-${home}`),
                  away === null ? { kind: "bye" } : team(`team-${away}`),
                  swissStart(number, away === null ? 0 : slot),
                  status === "closed" ? { closedWithoutResult: true } : {},
                ),
              ),
            };
          }),
        },
      ],
    },
  };
}

/** A single current match for the featured layout and focused interaction tests. */
export const compactSwissFixture = swissSchedule(compactClubs, [
  [
    ["cuervos", "norte"],
    ["maderas", "halcones", "closed"],
    ["sur", null],
  ],
  [
    ["cuervos", "sur"],
    ["maderas", null],
  ],
  [],
  [],
]);

// Fixed pairings for Storybook. Norte withdraws after round one. A null rival is a bye.
export const swissFixture = swissSchedule(swissClubs, [
  [
    ["cuervos", "norte"],
    ["maderas", "halcones", "closed"],
    ["sur", "atlas"],
    ["barrio", "eclipse"],
    ["union", "pacifico"],
    ["aurora", "pumas"],
    ["andes", "leones"],
    ["racing", "cristal"],
  ],
  [
    ["cuervos", "atlas"],
    ["maderas", "barrio"],
    ["halcones", "eclipse"],
    ["union", "aurora"],
    ["pacifico", "andes"],
    ["pumas", "racing"],
    ["leones", "cristal"],
    ["sur", null],
  ],
  [
    ["cuervos", "barrio"],
    ["maderas", "sur"],
    ["halcones", "union"],
    ["atlas", "eclipse"],
    ["pacifico", "pumas"],
    ["aurora", "leones"],
    ["andes", "cristal"],
    ["racing", null],
  ],
  [
    ["cuervos", "sur"],
    ["atlas", "barrio"],
    ["eclipse", "union"],
    ["halcones", "andes"],
    ["leones", "racing"],
    ["aurora", "pacifico"],
    ["pumas", "cristal"],
    ["maderas", null],
  ],
  [],
  [],
  [],
  [],
]);
