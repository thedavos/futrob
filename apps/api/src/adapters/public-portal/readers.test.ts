import type { OfficialResultSlotSnapshot } from "@futrob/results";
import { generateFixturePlan, type FixtureEncounter, type FixturePlan } from "@futrob/scheduling";
import {
  asActorId,
  asCompetitionId,
  asEncounterId,
  asOrganizationId,
  asTeamId,
  type TeamId,
} from "@futrob/shared-kernel";
import { describe, expect, it } from "vite-plus/test";
import { buildProviderSlot, buildResult } from "@/adapters/results/official-selection.fixtures.ts";
import { SchedulingPublicBracketReader, SchedulingPublicCalendarReader } from "./readers.ts";

const scope = {
  organizationId: asOrganizationId("org-portal"),
  competitionId: asCompetitionId("comp-portal"),
};
const teamA = asTeamId("team-a");
const teamB = asTeamId("team-b");
const encounterId = asEncounterId("encounter-a-b");
const kickoff = new Date("2026-11-01T18:00:00.000Z");

const encounter = {
  id: encounterId,
  order: 1,
  home: { kind: "team", teamId: teamA },
  away: { kind: "team", teamId: teamB },
  scheduledStartAt: kickoff,
  officialMatchCount: 2,
  series: null,
} as unknown as FixtureEncounter;

const plan = {
  timeZone: "UTC",
  stages: [
    {
      kind: "knockout",
      order: 1,
      rounds: [{ number: 1, scheduledStartAt: kickoff, encounters: [encounter] }],
    },
  ],
} as unknown as FixturePlan;

function slot(
  officialSlot: 1 | 2,
  home: [team: TeamId | null, goals: number],
  away: [team: TeamId | null, goals: number],
): OfficialResultSlotSnapshot {
  const base = buildProviderSlot();
  return {
    ...base,
    officialSlot,
    homeTeamId: home[0],
    homeGoals: home[1],
    awayTeamId: away[0],
    awayGoals: away[1],
  };
}

function readers(slots: readonly OfficialResultSlotSnapshot[]) {
  const result = buildResult(scope, encounterId, asActorId("actor-1"), { slots: [...slots] });
  const fixturePlans = { listActive: async () => [plan] };
  const officialResults = { listScoresByCompetition: async () => [result] };
  return {
    result,
    calendar: new SchedulingPublicCalendarReader(fixturePlans, officialResults),
    bracket: new SchedulingPublicBracketReader(fixturePlans, officialResults),
  };
}

async function published(slots: readonly OfficialResultSlotSnapshot[]) {
  const { calendar, bracket } = readers(slots);
  const [entry] = await calendar.list(scope);
  const tree = await bracket.read(scope);
  return {
    calendar: entry?.officialScore,
    bracket: tree?.stages[0]?.rounds[0]?.encounters[0]?.officialScore,
  };
}

describe("public portal official scores", () => {
  // Fixture A–B. Slot 1 was recorded by EA as A 2–0 B; slot 2 as B 3–1 A, i.e. A 1–3 B.
  const expected = [
    { homeGoals: 2, awayGoals: 0 },
    { homeGoals: 1, awayGoals: 3 },
  ];

  it("keeps league round one separate from paired semifinals in the same fixture", async () => {
    const seed = [teamA, teamB, asTeamId("team-c"), asTeamId("team-d")];
    const fixture = generateFixturePlan({
      ...scope,
      generationVersion: 1,
      rulesVersion: 1,
      format: "league-playoffs",
      timeZone: "America/Lima",
      startsAt: kickoff,
      roundIntervalDays: 7,
      officialMatchCounts: { regular: 1, knockout: 1 },
      resolutionModes: { regular: "independent_matches", knockout: "independent_matches" },
      seed,
      homeAndAway: false,
      playoffs: { teamCount: 4 },
    });
    const semifinals = fixture.stages[1]!.rounds[0]!;
    const paired = {
      ...semifinals,
      encounters: semifinals.encounters.map((match, i) => ({
        ...match,
        home: { kind: "team" as const, teamId: seed[i]! },
        away: { kind: "team" as const, teamId: seed[3 - i]! },
      })),
    };
    const reader = new SchedulingPublicCalendarReader(
      {
        listActive: async () => [
          { ...fixture, stages: [fixture.stages[0]!, { ...fixture.stages[1]!, rounds: [paired] }] },
        ],
      },
      { listScoresByCompetition: async () => [] },
    );
    const first = (await reader.list(scope)).filter((e) => e.roundNumber === 1);
    expect(first.map((e) => e.stageKind)).toEqual(["league", "league", "playoffs", "playoffs"]);
    expect(first[0]?.roundRef).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(first[0]?.roundRef).toBe(first[1]?.roundRef);
    expect(first[2]?.roundRef).toBe(first[3]?.roundRef);
    expect(first[0]?.roundRef).not.toBe(first[2]?.roundRef);
    expect(
      (await reader.list({ ...scope, organizationId: asOrganizationId("other") }))[0]?.roundRef,
    ).not.toBe(first[0]?.roundRef);
  });

  it("scopes the same paired fixture to its tenant and competition and only exposes it on request", async () => {
    const reader = new SchedulingPublicCalendarReader(
      { listActive: async () => [plan] },
      { listScoresByCompetition: async () => [] },
    );
    const refs = await Promise.all(
      [
        scope,
        { ...scope, organizationId: asOrganizationId("another-org") },
        { ...scope, competitionId: asCompetitionId("another-comp") },
      ].map(
        async (scope) =>
          (await reader.list(scope, { share: false, fixtures: true }))[0]?.fixture?.ref,
      ),
    );
    expect(new Set(refs).size).toBe(3);
    for (const ref of refs) expect(ref).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect((await reader.list(scope, { share: true }))[0]?.fixture).toBeUndefined();
  });

  it("never shares a previous approval when the latest revision is voided", async () => {
    const { result } = readers([slot(1, [teamA, 2], [teamB, 1])]);
    const calendar = new SchedulingPublicCalendarReader(
      { listActive: async () => [plan] },
      {
        listScoresByCompetition: async () => [
          { ...result, revision: 2, status: "voided" },
          { ...result, revision: 1 },
        ],
      },
    );
    const [entry] = await calendar.list(scope, { share: true, fixtures: true });
    expect(entry?.fixture).toBeUndefined();
    expect(entry?.officialScore).toBeNull();
    expect(entry?.share).toBeUndefined();
  });

  it("orients each calendar and bracket slot to the Encounter's teams", async () => {
    const slots = [slot(2, [teamB, 3], [teamA, 1]), slot(1, [teamA, 2], [teamB, 0])];

    expect(await published(slots)).toEqual({ calendar: expected, bracket: expected });
    const [shared] = await readers(slots).calendar.list(scope, { share: true });
    expect(shared?.share?.ref).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(shared?.officialScore).toEqual(expected);
    // The stored EA observation is left as recorded.
    expect(slots[0]).toMatchObject({ homeTeamId: teamB, homeGoals: 3 });
  });

  it("orients from either attributed side", async () => {
    const scores = await published([
      slot(1, [teamA, 2], [null, 0]),
      slot(2, [null, 3], [teamA, 1]),
    ]);

    expect(scores).toEqual({ calendar: expected, bracket: expected });
  });

  it("keeps an approved score when both teams are later re-linked to other clubs", async () => {
    // Approved as club-a 2–0 club-b with A on club-a. Re-linking A→club-c and B→club-a changes
    // only ExternalClubConnections; the attribution frozen on the result is what the portal reads.
    const approved = { ...slot(1, [teamA, 2], [teamB, 0]), homeExternalClubId: "club-a" };

    const scores = await published([approved]);

    expect(scores).toEqual({
      calendar: [{ homeGoals: 2, awayGoals: 0 }],
      bracket: [{ homeGoals: 2, awayGoals: 0 }],
    });
  });

  it("publishes no score when a slot cannot be attributed to the Encounter's teams", async () => {
    const unattributed = buildResult(scope, encounterId, asActorId("actor-1")).slots[0]!;

    const scores = await published([
      slot(1, [teamA, 2], [teamB, 0]),
      { ...unattributed, officialSlot: 2 },
    ]);

    expect(scores).toEqual({ calendar: null, bracket: null });
  });
});

describe("public bracket winner", () => {
  // Fixture A–B: A 3–0 B, then A 0–1 B. One win each, 3–1 on aggregate.
  const slots = [slot(1, [teamA, 3], [teamB, 0]), slot(2, [teamA, 0], [teamB, 1])];

  async function winnerUnder(resolutionMode: "independent_matches" | "aggregate_score") {
    const withSeries = {
      ...plan,
      stages: plan.stages.map((stage) => ({
        ...stage,
        rounds: stage.rounds.map((round) => ({
          ...round,
          encounters: [{ ...encounter, series: { id: "series-a-b", resolutionMode } }],
        })),
      })),
    } as unknown as FixturePlan;
    const result = buildResult(scope, encounterId, asActorId("actor-1"), { slots });
    const reader = new SchedulingPublicBracketReader(
      { listActive: async () => [withSeries] },
      { listScoresByCompetition: async () => [result] },
    );
    const tree = await reader.read(scope);
    return tree?.stages[0]?.rounds[0]?.encounters[0]?.winner;
  }

  it("leaves a series tied when each side won one independent match", async () => {
    expect(await winnerUnder("independent_matches")).toBeNull();
  });

  it("sends the home side through on aggregate goals", async () => {
    expect(await winnerUnder("aggregate_score")).toBe("home");
  });
});
