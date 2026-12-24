import { describe, expect, it } from "vite-plus/test";
import { describeChemistry } from "./teammate-chemistry.ts";
import { absence, day, gap, line, mate, match, season } from "./player-match.fixtures.ts";

describe("describeChemistry", () => {
  it("describes the player's own results with each teammate against the whole period", () => {
    const chemistry = describeChemistry([
      match(0, { outcome: "win", own: line({ rating: 8 }), teammates: [mate("7"), mate("9")] }),
      match(1, { outcome: "draw", own: line({ rating: null }), teammates: [mate("7")] }),
      match(2, { outcome: "loss", own: line({ rating: 5 }) }),
      absence(3),
      gap(4),
    ]);
    expect(chemistry.baseline).toEqual({
      includesSharedMatches: true,
      matches: 3,
      record: { wins: 1, draws: 1, losses: 1, unknown: 0, winRate: 1 / 3 },
      ownRating: { value: 6.5, sampleCount: 2 },
    });
    expect(chemistry.teammates).toMatchObject([
      {
        teammateId: "7",
        sharedMatches: 2,
        lastSharedAt: day(1),
        record: { wins: 1, draws: 1, losses: 0, winRate: 0.5 },
        ownRating: { value: 8, sampleCount: 1 },
      },
      { teammateId: "9", sharedMatches: 1 },
    ]);
  });

  it.each([0, 1, 4])("highlights nobody with %i shared matches", (count) => {
    expect(describeChemistry(season(count, () => ({ teammates: [mate("7")] }))).bestPair).toEqual({
      status: "insufficient_sample",
      requiredSharedMatches: 5,
      mostSharedMatches: count,
    });
  });

  it.each([5, 9, 10, 50])("highlights a pair with %i shared matches", (count) => {
    expect(describeChemistry(season(count, () => ({ teammates: [mate("7")] }))).bestPair).toEqual({
      status: "ready",
      teammateId: "7",
      sharedMatches: count,
    });
  });

  it("prefers win rate, and never a perfect pair below the minimum", () => {
    const matches = season(12, (n) => ({
      outcome: n < 5 ? "win" : n < 8 ? "loss" : "win",
      teammates:
        n < 5 ? [mate("steady"), mate("often")] : n < 8 ? [mate("often")] : [mate("lucky")],
    }));
    expect(describeChemistry(matches).bestPair).toMatchObject({ teammateId: "steady" });
  });

  it("breaks ties by own rating, then shared matches, then provider player ID", () => {
    const pair = (ids: readonly string[], rating: number, from: number, count = 5) =>
      season(count, (n) => ({
        externalMatchId: `${ids.join()}-${n}`,
        occurredAt: day(from + n),
        own: line({ rating }),
        teammates: ids.map((id) => mate(id)),
      }));
    const best = (matches: ReturnType<typeof season>) => describeChemistry(matches).bestPair;

    expect(best([...pair(["a"], 7, 0), ...pair(["b"], 8, 10)])).toMatchObject({ teammateId: "b" });
    expect(best([...pair(["a"], 7, 0), ...pair(["b"], 7, 10, 6)])).toMatchObject({
      teammateId: "b",
    });
    expect(best(pair(["20", "100"], 7, 0))).toMatchObject({ teammateId: "100" });
    expect(best(pair(["20", "100"], 7, 0).reverse())).toMatchObject({ teammateId: "100" });
  });
});
