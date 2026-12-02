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
import { planEncounters } from "./edit-fixture-encounter.ts";
import { generateFixturePlan } from "./generate-fixture-plan.ts";
import {
  applyFixtureAdvancement,
  reconcileFixtureAdvancement,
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
    }
    for (const encounter of groupRankEncounters(qualifierRound?.encounters ?? [])) {
      expect(encounter.home.groupId).not.toBe(encounter.away.groupId);
    }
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

describe("knockout bracket seeding", () => {
  it("pairs eight seeds into a standard bracket where the favourites meet last", () => {
    const seed = seededTeams(8);
    const plan = playOut(generateFixturePlan({ ...baseInput(), format: "knockout", seed }), seed);

    expect(roundSeeds(plan, seed)).toEqual([
      [
        [1, 8],
        [4, 5],
        [2, 7],
        [3, 6],
      ],
      [
        [1, 4],
        [2, 3],
      ],
      [[1, 2]],
    ]);
  });

  it("gives the opening byes of a six-Team bracket to seeds 1 and 2", () => {
    const seed = seededTeams(6);
    const plan = generateFixturePlan({ ...baseInput(), format: "knockout", seed });

    expect(roundSeeds(plan, seed)[0]).toEqual([
      [1, null],
      [4, 5],
      [2, null],
      [3, 6],
    ]);
  });

  it("advances every opening bye as soon as the plan is reconciled without results", () => {
    const seed = seededTeams(6);
    const generated = generateFixturePlan({ ...baseInput(), format: "knockout", seed });
    const plan = applyFixtureAdvancement(generated, reconcile(generated, new Map()));
    const [opening, semis] = plan.stages[0]!.rounds;

    expect(semis!.encounters.map(({ home }) => home)).toEqual([
      {
        kind: "team",
        teamId: seed[0],
        advancedFrom: { kind: "winner", encounterId: opening!.encounters[0]!.id },
      },
      {
        kind: "team",
        teamId: seed[1],
        advancedFrom: { kind: "winner", encounterId: opening!.encounters[2]!.id },
      },
    ]);
    expect(semis!.encounters.map(({ away }) => away.kind)).toEqual(["winner", "winner"]);
  });

  it.each([3, 4, 5, 6, 7, 8, 10, 12, 16])(
    "seeds %i Teams deterministically, byes to the best seeds and favourites meeting last",
    (teamCount) => {
      const seed = seededTeams(teamCount);
      const spec = { ...baseInput(), format: "knockout" as const, seed };
      const generated = generateFixturePlan(spec);
      const bracketSize = 2 ** Math.ceil(Math.log2(teamCount));
      const opening = roundSeeds(generated, seed)[0]!;

      expect(generateFixturePlan(spec)).toEqual(generated);
      expect(opening).toHaveLength(bracketSize / 2);
      expect(
        opening
          .filter(([, away]) => away === null)
          .map(([home]) => home)
          .sort((left, right) => left! - right!),
      ).toEqual(Array.from({ length: bracketSize - teamCount }, (_, index) => index + 1));
      expect(opening.every(([home]) => home !== null)).toBe(true);

      const rounds = roundSeeds(playOut(generated, seed), seed);
      rounds.forEach((pairings, index) => {
        const field = bracketSize / 2 ** index;
        for (const [home, away] of pairings) {
          if (away === null) continue;
          expect([home, away]).toEqual([home, field + 1 - home!]);
          expect(home!).toBeLessThan(away);
        }
      });
      expect(rounds.at(-1)).toEqual([[1, 2]]);
    },
  );

  it("gives the three-spot playoff bye to the league leader", () => {
    const seed = seededTeams(3);
    const generated = generateFixturePlan({
      ...baseInput(),
      format: "league-playoffs",
      seed,
      playoffs: { teamCount: 3 },
    });
    const leagueStageId = generated.stages[0]!.id;
    const [semis] = generated.stages[1]!.rounds;

    expect(semis!.encounters.map(({ home, away }) => [home, away])).toEqual([
      [{ kind: "stage-rank", stageId: leagueStageId, rank: 1 }, { kind: "bye" }],
      [
        { kind: "stage-rank", stageId: leagueStageId, rank: 2 },
        { kind: "stage-rank", stageId: leagueStageId, rank: 3 },
      ],
    ]);

    const played = playOut(generated, seed);
    const [playedSemis, playedFinal] = played.stages[1]!.rounds;
    expect(playedSemis!.encounters[1]).toMatchObject({
      home: { kind: "team", teamId: seed[1] },
      away: { kind: "team", teamId: seed[2] },
    });
    expect(playedFinal!.encounters[0]!.home).toEqual({
      kind: "team",
      teamId: seed[0],
      advancedFrom: { kind: "winner", encounterId: semis!.encounters[0]!.id },
    });
  });
});

function seededTeams(count: number): TeamId[] {
  return Array.from({ length: count }, (_, index) => asTeamId(`seed-${index + 1}`));
}

function reconcile(plan: FixturePlan, scores: ReadonlyMap<EncounterId, OfficialEncounterScore>) {
  return reconcileFixtureAdvancement({
    plan,
    scores,
    standingPoints: { winPoints: 3, drawPoints: 1, lossPoints: 0 },
    advancedResolutionMode: "aggregate_score",
  });
}

/** Approves every playable Encounter with the better seed winning until nothing is left. */
function playOut(plan: FixturePlan, seed: readonly TeamId[]): FixturePlan {
  const scores = new Map<EncounterId, OfficialEncounterScore>();
  let current = plan;
  for (;;) {
    current = applyFixtureAdvancement(current, reconcile(current, scores));
    const pending = [...planEncounters(current)].filter(
      (encounter) => encounter.series && !scores.has(encounter.id),
    );
    if (pending.length === 0) return current;
    for (const encounter of pending) {
      const { home, away, series } = encounter;
      if (home.kind !== "team" || away.kind !== "team" || !series) continue;
      const homeWins = seed.indexOf(home.teamId) < seed.indexOf(away.teamId);
      scores.set(encounter.id, {
        officialResultId: `result:${encounter.id}`,
        revision: 1,
        slots: series.officialMatches.map((match) => ({
          officialSlot: match.slot,
          homeGoals: homeWins ? 1 : 0,
          awayGoals: homeWins ? 0 : 1,
        })),
      });
    }
  }
}

/** Each knockout round as `[homeSeed, awaySeed]` pairs; a bye reads as null. */
function roundSeeds(
  plan: FixturePlan,
  seed: readonly TeamId[],
): (readonly [number | null, number | null])[][] {
  const seedOf = (slot: FixtureParticipantSlot) =>
    slot.kind === "team" ? seed.indexOf(slot.teamId) + 1 : null;
  return plan.stages
    .at(-1)!
    .rounds.map((round) =>
      round.encounters.map(({ home, away }) => [seedOf(home), seedOf(away)] as const),
    );
}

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
