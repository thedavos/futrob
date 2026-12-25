import { asTeamId, type TeamId } from "@futrob/shared-kernel";
import { describe, expect, it } from "vite-plus/test";
import type { CompetitionStandingRow } from "../entities/competition-standing-snapshot.ts";
import type { CompetitionSwissStandingContext } from "../ports/competition-standing-context-reader.port.ts";
import { applySwissStandings } from "./apply-swiss-standings.ts";

const [a, b, c, d] = ["a", "b", "c", "d"].map(asTeamId) as [TeamId, TeamId, TeamId, TeamId];

function row(teamId: TeamId, points: number, overrides: Partial<CompetitionStandingRow> = {}) {
  return {
    position: 1,
    teamId,
    played: 1,
    wins: points > 0 ? 1 : 0,
    draws: 0,
    losses: points > 0 ? 0 : 1,
    goalsFor: 1,
    goalsAgainst: 1,
    goalDifference: 0,
    points,
    form: [],
    ...overrides,
  } satisfies CompetitionStandingRow;
}

function context(
  overrides: Partial<CompetitionSwissStandingContext> = {},
): CompetitionSwissStandingContext {
  return {
    seed: [a, b, c, d],
    opponentsByTeam: new Map([[a, [b]]]),
    byesByTeam: new Map(),
    withdrawnTeamIds: [],
    pointsPerBye: 3,
    roundsTotal: 3,
    roundsCompleted: 1,
    currentRound: 2,
    isFinal: false,
    ...overrides,
  };
}

const order = (rows: readonly CompetitionStandingRow[]) => rows.map((item) => item.teamId);

describe("applySwissStandings", () => {
  it("breaks a tie on points by Buchholz, using the rivals' final points", () => {
    const applied = applySwissStandings(
      [row(a, 3), row(b, 3), row(c, 6), row(d, 0)],
      context({
        opponentsByTeam: new Map([
          [a, [d]],
          [b, [c]],
          [c, [b]],
          [d, [a]],
        ]),
      }),
    );
    expect(order(applied)).toEqual([c, b, a, d]);
    expect(applied.map((item) => item.position)).toEqual([1, 2, 3, 4]);
    expect(applied.find((item) => item.teamId === b)?.swiss?.buchholz).toBe(6);
    expect(applied.find((item) => item.teamId === a)?.swiss?.buchholz).toBe(0);
  });

  it("falls through goal difference, goals for and seed", () => {
    const applied = applySwissStandings(
      [
        row(d, 3, { goalDifference: 2 }),
        row(c, 3, { goalDifference: 1, goalsFor: 5 }),
        row(b, 3, { goalDifference: 1, goalsFor: 1 }),
        row(a, 3, { goalDifference: 1, goalsFor: 1 }),
      ],
      context({ opponentsByTeam: new Map() }),
    );
    expect(order(applied)).toEqual([d, c, a, b]);
  });

  it.each([
    ["independent matches over two slots", 6],
    ["an aggregate", 3],
  ])("adds the bye credit of %s without inventing a match", (_label, pointsPerBye) => {
    const applied = applySwissStandings(
      [row(a, 3)],
      context({ pointsPerBye, byesByTeam: new Map([[c, 1]]) }),
    );
    const rested = applied.find((item) => item.teamId === c);
    expect(rested).toMatchObject({
      points: pointsPerBye,
      played: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      swiss: { byes: 1, buchholz: pointsPerBye, withdrawn: false },
    });
  });

  it("counts a bye toward the Team's own Buchholz and ignores encounters not listed", () => {
    const applied = applySwissStandings(
      [row(a, 3), row(b, 0)],
      context({
        opponentsByTeam: new Map([
          [a, [b]],
          [b, [a]],
        ]),
        byesByTeam: new Map([[a, 1]]),
      }),
    );
    const top = applied.find((item) => item.teamId === a);
    expect(top?.points).toBe(6);
    expect(top?.swiss?.buchholz).toBe(0 + 6);
    expect(applied.find((item) => item.teamId === b)?.swiss?.buchholz).toBe(6);
  });

  it("keeps a withdrawn Team and marks it", () => {
    const applied = applySwissStandings([row(a, 3), row(b, 0)], context({ withdrawnTeamIds: [a] }));
    expect(applied[0]).toMatchObject({ teamId: a, points: 3, swiss: { withdrawn: true } });
  });

  it("lists every seeded Team from the first official result", () => {
    const applied = applySwissStandings([row(a, 3), row(b, 0)], context());
    expect(new Set(order(applied))).toEqual(new Set([a, b, c, d]));
    expect(applied.find((item) => item.teamId === d)).toMatchObject({ played: 0, points: 0 });
  });

  it("has no table before any official result or credited bye", () => {
    expect(applySwissStandings([], context({ opponentsByTeam: new Map() }))).toEqual([]);
  });

  it("lists a round settled only by a bye: the rested Team scores with no match played (#359)", () => {
    const applied = applySwissStandings(
      [],
      context({ opponentsByTeam: new Map(), byesByTeam: new Map([[c, 1]]) }),
    );
    expect(applied[0]).toMatchObject({
      position: 1,
      teamId: c,
      played: 0,
      points: 3,
      swiss: { byes: 1, buchholz: 3, withdrawn: false },
    });
    expect(new Set(order(applied))).toEqual(new Set([a, b, c, d]));
  });
});
