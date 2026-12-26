import { describe, expect, it } from "vite-plus/test";
import type { CompetitionDto } from "@futrob/api-contracts";
import { playsOnlyManualCompetitions, withResultSource } from "./competition-result-source.ts";

const entry = (
  resultSource: CompetitionDto["resultSource"],
  status: CompetitionDto["status"] = "published",
) => ({ competition: { resultSource, status } });

describe("playsOnlyManualCompetitions", () => {
  it.each([
    ["no competitions", [], false],
    ["one manual competition", [entry("manual")], true],
    ["manual and EA competitions", [entry("manual"), entry("ea-clubs")], false],
    [
      "an EA competition that already finished",
      [entry("manual"), entry("ea-clubs", "finished")],
      true,
    ],
    ["only a finished manual competition", [entry("manual", "finished")], false],
    ["a paused EA competition", [entry("manual"), entry("ea-clubs", "paused")], false],
  ])("answers for %s", (_, competitions, expected) => {
    expect(playsOnlyManualCompetitions(competitions)).toBe(expected);
  });
});

describe("withResultSource", () => {
  it("drops the player stats choice when the competition goes back to EA", () => {
    const manual = { resultSource: "manual", manualPlayerStatsEnabled: true } as const;
    expect(withResultSource(manual, "ea-clubs")).toEqual({
      resultSource: "ea-clubs",
      manualPlayerStatsEnabled: false,
    });
    expect(withResultSource(manual, "manual")).toEqual(manual);
  });
});
