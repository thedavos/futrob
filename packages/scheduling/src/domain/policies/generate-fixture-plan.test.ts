import {
  asCompetitionId,
  asOrganizationId,
  asTeamId,
  type EncounterId,
  type TeamId,
} from "@futrob/shared-kernel";
import { describe, expect, it } from "vite-plus/test";
import type {
  FixtureEncounter,
  FixtureParticipantSlot,
  FixturePlan,
} from "../entities/fixture-plan.ts";
import type { OfficialEncounterScore } from "../ports/official-encounter-score-reader.port.ts";
import { planEncounters, replaceEncounter } from "./edit-fixture-encounter.ts";
import { generateFixturePlan } from "./generate-fixture-plan.ts";
import {
  reconcileFixtureAdvancement,
  withOpeningAdvancement,
} from "./reconcile-fixture-advancement.ts";

const teams = ["alpha", "bravo", "charlie", "delta"].map(asTeamId);

function baseInput() {
  return {
    organizationId: asOrganizationId("org-1"),
    competitionId: asCompetitionId("competition-1"),
    generationVersion: 1,
    rulesVersion: 3,
    timeZone: "America/Lima",
    startsAt: new Date("2026-09-01T01:00:00.000Z"),
    roundIntervalDays: 7,
    officialMatchCounts: { regular: 1 as const, knockout: 2 as const },
    resolutionModes: {
      regular: "independent_matches" as const,
      knockout: "aggregate_score" as const,
    },
    seed: teams,
    homeAndAway: false,
  };
}

describe("generateFixturePlan", () => {
  it("generates a deterministic single round-robin without duplicate pairings", () => {
    const input = {
      ...baseInput(),
      format: "league" as const,
    };

    const first = generateFixturePlan(input);
    const replay = generateFixturePlan(input);

    expect(first).toEqual(replay);
    expect(first.stages).toHaveLength(1);
    expect(first.stages[0]?.rounds).toHaveLength(3);
    const encounters = first.stages.flatMap((stage) =>
      stage.rounds.flatMap((round) => round.encounters),
    );
    expect(encounters).toHaveLength(6);
    expect(encounters[0]?.series).toMatchObject({
      resolutionMode: "independent_matches",
      officialMatches: [{ slot: 1 }],
    });
    expect(
      new Set(
        encounters.map((encounter) =>
          [encounter.home, encounter.away]
            .map((slot) => (slot.kind === "team" ? slot.teamId : slot.kind))
            .sort()
            .join(":"),
        ),
      ).size,
    ).toBe(6);
  });

  it("creates one explicit bye per round for an odd league", () => {
    const oddTeams = teams.slice(0, 3);
    const plan = generateFixturePlan({
      ...baseInput(),
      format: "league",
      seed: oddTeams,
    });

    expect(plan.stages[0]?.rounds).toHaveLength(3);
    for (const round of plan.stages[0]?.rounds ?? []) {
      expect(
        round.encounters.filter(
          (encounter) => encounter.home.kind === "bye" || encounter.away.kind === "bye",
        ),
      ).toHaveLength(1);
      expect(
        round.encounters.find(
          (encounter) => encounter.home.kind === "bye" || encounter.away.kind === "bye",
        )?.series,
      ).toBeNull();
    }
  });

  it("creates one encounter for the minimum two-participant league", () => {
    const plan = generateFixturePlan({
      ...baseInput(),
      format: "league",
      seed: teams.slice(0, 2),
    });

    expect(plan.stages[0]?.rounds).toHaveLength(1);
    expect(plan.stages[0]?.rounds[0]?.encounters).toHaveLength(1);
  });

  it("swaps home and away in the return leg", () => {
    const plan = generateFixturePlan({
      ...baseInput(),
      format: "league",
      homeAndAway: true,
    });
    const rounds = plan.stages[0]?.rounds ?? [];

    expect(rounds).toHaveLength(6);
    for (let index = 0; index < 3; index += 1) {
      const firstLeg = rounds[index]?.encounters ?? [];
      const returnLeg = rounds[index + 3]?.encounters ?? [];
      expect(returnLeg.map(({ home, away }) => [home, away])).toEqual(
        firstLeg.map(({ home, away }) => [away, home]),
      );
    }
  });

  it("builds a knockout bracket with explicit byes and winner references", () => {
    const sixTeams = [...teams, asTeamId("echo"), asTeamId("foxtrot")];
    const plan = generateFixturePlan({
      ...baseInput(),
      format: "knockout",
      seed: sixTeams,
    });
    const rounds = plan.stages[0]?.rounds ?? [];

    expect(rounds.map((round) => round.encounters.length)).toEqual([4, 2, 1]);
    expect(
      rounds[0]?.encounters.filter(
        (encounter) => encounter.home.kind === "bye" || encounter.away.kind === "bye",
      ),
    ).toHaveLength(2);
    expect(
      rounds[1]?.encounters.every(
        ({ home, away }) => home.kind === "winner" && away.kind === "winner",
      ),
    ).toBe(true);
    expect(rounds[1]?.encounters.every((encounter) => encounter.series === null)).toBe(true);
    expect(
      rounds[0]?.encounters.find(({ home, away }) => home.kind === "team" && away.kind === "team")
        ?.series,
    ).toMatchObject({
      resolutionMode: "aggregate_score",
      officialMatches: [{ slot: 1 }, { slot: 2 }],
    });
  });

  it("combines stable groups with a reproducible qualifier bracket", () => {
    const eightTeams = [
      ...teams,
      asTeamId("echo"),
      asTeamId("foxtrot"),
      asTeamId("golf"),
      asTeamId("hotel"),
    ];
    const plan = generateFixturePlan({
      ...baseInput(),
      format: "groups-knockout",
      seed: eightTeams,
      groups: { count: 2, qualifiersPerGroup: 2 },
    });

    expect(plan.stages.map((stage) => stage.kind)).toEqual(["groups", "knockout"]);
    expect(plan.stages[0]?.rounds).toHaveLength(3);
    expect(plan.stages[0]?.rounds[0]?.encounters.map((encounter) => encounter.groupId)).toEqual([
      "group-1",
      "group-1",
      "group-2",
      "group-2",
    ]);
    const qualifierRound = plan.stages[1]?.rounds[0];
    expect(qualifierRound?.encounters).toHaveLength(2);
    expect(plan.stages[0]?.rounds[0]?.encounters[0]?.officialMatchCount).toBe(1);
    expect(qualifierRound?.encounters[0]?.officialMatchCount).toBe(2);
    expect(qualifierRound?.encounters.flatMap(({ home, away }) => [home.kind, away.kind])).toEqual([
      "group-rank",
      "group-rank",
      "group-rank",
      "group-rank",
    ]);
    for (const encounter of groupRankEncounters(qualifierRound?.encounters ?? [])) {
      expect(encounter.home.groupId).not.toBe(encounter.away.groupId);
    }
    expect(qualifierRound?.encounters.every((encounter) => encounter.series === null)).toBe(true);
    expect(
      plan.stages[1]?.rounds[1]?.encounters.every((encounter) => encounter.series === null),
    ).toBe(true);
  });

  it("avoids same-group opening knockout rematches when qualifiers are not a power of two", () => {
    const sixTeams = [...teams, asTeamId("echo"), asTeamId("foxtrot")];
    const plan = generateFixturePlan({
      ...baseInput(),
      format: "groups-knockout",
      seed: sixTeams,
      groups: { count: 3, qualifiersPerGroup: 2 },
    });
    const qualifierRound = plan.stages[1]?.rounds[0];
    expect(qualifierRound?.encounters).toHaveLength(4);
    expect(
      qualifierRound?.encounters.filter(
        (encounter) => encounter.home.kind === "bye" || encounter.away.kind === "bye",
      ),
    ).toHaveLength(2);
    for (const encounter of qualifierRound?.encounters ?? []) {
      expect(encounter.home.kind === "bye" && encounter.away.kind === "bye").toBe(false);
      if (encounter.away.kind === "bye") {
        expect(encounter.home).toMatchObject({ kind: "group-rank", rank: 1 });
      }
    }
    for (const encounter of groupRankEncounters(qualifierRound?.encounters ?? [])) {
      expect(encounter.home.groupId).not.toBe(encounter.away.groupId);
    }
  });

  it("gives the opening byes to the best seeds in standard bracket order", () => {
    const seeds = seededTeams(6);
    const plan = generateFixturePlan({ ...baseInput(), format: "knockout", seed: seeds });

    expect(roundLabels(plan, 0, 0)).toEqual(["S1 v bye", "S4 v S5", "S2 v bye", "S3 v S6"]);
    expect(plan.stages[0]?.rounds[1]?.encounters.map(({ home, away }) => [home, away])).toEqual([
      [winnerOf(plan, 0, 0, 0), winnerOf(plan, 0, 0, 1)],
      [winnerOf(plan, 0, 0, 2), winnerOf(plan, 0, 0, 3)],
    ]);
  });

  it("sends the league leader through a three-team playoff bye", () => {
    const plan = generateFixturePlan({
      ...baseInput(),
      format: "league-playoffs",
      playoffs: { teamCount: 3 },
    });
    const playoffs = plan.stages[1];
    const leagueStageId = plan.stages[0]!.id;

    expect(playoffs?.rounds[0]?.encounters.map(({ home, away }) => [home, away])).toEqual([
      [{ kind: "stage-rank", stageId: leagueStageId, rank: 1 }, { kind: "bye" }],
      [
        { kind: "stage-rank", stageId: leagueStageId, rank: 2 },
        { kind: "stage-rank", stageId: leagueStageId, rank: 3 },
      ],
    ]);
    expect(playoffs?.rounds[1]?.encounters.map(({ home, away }) => [home, away])).toEqual([
      [winnerOf(plan, 1, 0, 0), winnerOf(plan, 1, 0, 1)],
    ]);
  });

  it("meets the best seeds as late as possible in an eight-team bracket", () => {
    const plan = playBestSeedWins(
      generateFixturePlan({ ...baseInput(), format: "knockout", seed: seededTeams(8) }),
    );

    expect(roundLabels(plan, 0, 0)).toEqual(["S1 v S8", "S4 v S5", "S2 v S7", "S3 v S6"]);
    expect(roundLabels(plan, 0, 1)).toEqual(["S1 v S4", "S2 v S3"]);
    expect(roundLabels(plan, 0, 2)).toEqual(["S1 v S2"]);
  });

  it.each([3, 4, 5, 6, 7, 10, 12, 16])(
    "keeps a standard %i-team bracket when the best seed always wins",
    (teamCount) => {
      const plan = playBestSeedWins(
        generateFixturePlan({ ...baseInput(), format: "knockout", seed: seededTeams(teamCount) }),
      );
      const rounds = plan.stages[0]?.rounds ?? [];
      const bracketSize = 2 ** rounds.length;
      const byeSeeds = (rounds[0]?.encounters ?? []).flatMap(({ home, away }) =>
        away.kind === "bye" ? [seedOf(home)] : [],
      );
      byeSeeds.sort((left, right) => left - right);

      expect(byeSeeds).toEqual(
        Array.from({ length: bracketSize - teamCount }, (_, index) => index + 1),
      );
      for (const round of rounds) {
        const seedSum = round.encounters.length * 2 + 1;
        for (const { home, away } of round.encounters) {
          expect(home.kind).not.toBe("bye");
          expect(seedOf(home) + (away.kind === "bye" ? seedSum - seedOf(home) : seedOf(away))).toBe(
            seedSum,
          );
          expect(away.kind === "bye" || seedOf(home) < seedOf(away)).toBe(true);
        }
      }
    },
  );

  it("places bye winners in the next round before any result", () => {
    const generated = generateFixturePlan({
      ...baseInput(),
      format: "knockout",
      seed: seededTeams(5),
    });
    const plan = withOpeningAdvancement(generated, {
      standingPoints: { winPoints: 3, drawPoints: 1, lossPoints: 0 },
      advancedResolutionMode: "aggregate_score",
    });
    const semifinals = plan.stages[0]?.rounds[1]?.encounters ?? [];

    expect(roundLabels(plan, 0, 0)).toEqual(["S1 v bye", "S4 v S5", "S2 v bye", "S3 v bye"]);
    expect(semifinals[0]?.home).toEqual({
      kind: "team",
      teamId: asTeamId("S1"),
      advancedFrom: winnerOf(generated, 0, 0, 0),
    });
    expect(semifinals[0]?.away).toEqual(winnerOf(generated, 0, 0, 1));
    expect(semifinals[0]?.series).toBeNull();
    expect(roundLabels(plan, 0, 1)).toEqual(["S1 v winner", "S2 v S3"]);
    expect(semifinals[1]?.series).toMatchObject({
      resolutionMode: "aggregate_score",
      officialMatches: [{ slot: 1 }, { slot: 2 }],
    });
    expect(
      withOpeningAdvancement(plan, {
        standingPoints: { winPoints: 3, drawPoints: 1, lossPoints: 0 },
        advancedResolutionMode: "aggregate_score",
      }),
    ).toEqual(plan);
  });

  it("changes the generation key when schedule inputs change", () => {
    const base = {
      ...baseInput(),
      format: "league" as const,
    };
    const first = generateFixturePlan(base);
    const shifted = generateFixturePlan({
      ...base,
      startsAt: new Date("2026-09-08T01:00:00.000Z"),
    });

    expect(first.generationKey).not.toBe(shifted.generationKey);
    expect(first.id).not.toBe(shifted.id);
  });

  it("links league standings to a playoff stage", () => {
    const plan = generateFixturePlan({
      ...baseInput(),
      format: "league-playoffs",
      playoffs: { teamCount: 4 },
    });

    expect(plan.stages.map((stage) => stage.kind)).toEqual(["league", "playoffs"]);
    expect(plan.stages[1]?.rounds.map((round) => round.encounters.length)).toEqual([2, 1]);
    expect(plan.stages[1]?.rounds[0]?.encounters[0]?.home.kind).toBe("stage-rank");
  });

  it("preserves the competition wall-clock time across daylight-saving changes", () => {
    const plan = generateFixturePlan({
      ...baseInput(),
      format: "league",
      timeZone: "America/New_York",
      startsAt: new Date("2026-03-02T01:00:00.000Z"),
    });
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });

    expect(plan.stages[0]?.rounds.map((round) => formatter.format(round.scheduledStartAt))).toEqual(
      ["20:00", "20:00", "20:00"],
    );
  });
});

type GroupRankSlot = Extract<FixtureParticipantSlot, { kind: "group-rank" }>;

function groupRankEncounters(
  encounters: readonly FixtureEncounter[],
): readonly (FixtureEncounter & { readonly home: GroupRankSlot; readonly away: GroupRankSlot })[] {
  return encounters.filter(
    (
      encounter,
    ): encounter is FixtureEncounter & {
      readonly home: GroupRankSlot;
      readonly away: GroupRankSlot;
    } => encounter.home.kind === "group-rank" && encounter.away.kind === "group-rank",
  );
}

function seededTeams(count: number): TeamId[] {
  return Array.from({ length: count }, (_, index) => asTeamId(`S${index + 1}`));
}

function seedOf(slot: FixtureParticipantSlot): number {
  if (slot.kind !== "team") throw new Error(`expected a seeded Team, got ${slot.kind}`);
  return Number(slot.teamId.slice(1));
}

function slotLabel(slot: FixtureParticipantSlot): string {
  return slot.kind === "team" ? slot.teamId : slot.kind;
}

function roundLabels(plan: FixturePlan, stageIndex: number, roundIndex: number): string[] {
  return (plan.stages[stageIndex]?.rounds[roundIndex]?.encounters ?? []).map(
    ({ home, away }) => `${slotLabel(home)} v ${slotLabel(away)}`,
  );
}

function winnerOf(
  plan: FixturePlan,
  stageIndex: number,
  roundIndex: number,
  encounterIndex: number,
): FixtureParticipantSlot {
  const encounter = plan.stages[stageIndex]?.rounds[roundIndex]?.encounters[encounterIndex];
  if (!encounter) throw new Error("missing source encounter");
  return { kind: "winner", encounterId: encounter.id };
}

/** Approves every playable encounter with the better seed winning until the plan settles. */
function playBestSeedWins(generated: FixturePlan): FixturePlan {
  const scores = new Map<EncounterId, OfficialEncounterScore>();
  let plan = generated;
  for (;;) {
    const { changes } = reconcileFixtureAdvancement({
      plan,
      scores,
      standingPoints: { winPoints: 3, drawPoints: 1, lossPoints: 0 },
      advancedResolutionMode: "aggregate_score",
    });
    for (const { after } of changes) plan = replaceEncounter(plan, after);
    const playable = [...planEncounters(plan)].filter(
      (encounter) =>
        encounter.home.kind === "team" &&
        encounter.away.kind === "team" &&
        !scores.has(encounter.id),
    );
    if (changes.length === 0 && playable.length === 0) return plan;
    for (const encounter of playable) {
      const homeWins = seedOf(encounter.home) < seedOf(encounter.away);
      scores.set(encounter.id, {
        officialResultId: `result:${encounter.id}`,
        revision: 1,
        slots: [{ officialSlot: 1, homeGoals: homeWins ? 1 : 0, awayGoals: homeWins ? 0 : 1 }],
      });
    }
  }
}
