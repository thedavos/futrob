import { describe, expect, it } from "vite-plus/test";
import { asTeamId } from "@futrob/shared-kernel";
import {
  administrativeOriginMatches,
  administrativeSeriesIssue,
  normalizeAdministrativeResult,
  type AdministrativeSlotInput,
} from "./administrative-result.ts";

const HOME = asTeamId("home");
const AWAY = asTeamId("away");
const encounter = (officialMatchCount: 1 | 2 = 1) => ({
  homeTeamId: HOME,
  awayTeamId: AWAY,
  officialMatchCount,
});
const admin = (officialSlot: number, homeGoals: number, awayGoals: number) =>
  ({ officialSlot, source: "administrative", homeGoals, awayGoals }) as const;
const ea = (officialSlot: number, externalId: string) =>
  ({
    officialSlot,
    source: "provider",
    providerMatchRef: { providerKey: "ea-clubs", externalId },
  }) as const;

function normalize(
  kind: "manual_result" | "walkover" | "administrative_defeat",
  slots: readonly AdministrativeSlotInput[],
  winningTeamId: string | null = null,
  count: 1 | 2 = 1,
) {
  return normalizeAdministrativeResult(
    { kind, winningTeamId: winningTeamId === null ? null : asTeamId(winningTeamId), slots },
    encounter(count),
  );
}

describe("normalizeAdministrativeResult", () => {
  it("accepts a walkover that favors the winner and sorts slots", () => {
    const result = normalize("walkover", [admin(2, 3, 0), admin(1, 3, 0)], "home", 2);
    expect(result).toEqual({
      ok: true,
      value: {
        kind: "walkover",
        winningTeamId: HOME,
        slots: [
          { officialSlot: 1, source: "administrative", homeGoals: 3, awayGoals: 0 },
          { officialSlot: 2, source: "administrative", homeGoals: 3, awayGoals: 0 },
        ],
      },
    });
  });

  it("keeps a mixed series with an EA slot", () => {
    const result = normalize("administrative_defeat", [ea(1, "m-1"), admin(2, 0, 3)], "away", 2);
    expect(result.ok && result.value.slots.map((slot) => slot.source)).toEqual([
      "provider",
      "administrative",
    ]);
  });

  it("allows a manual result made only of EA matches", () => {
    expect(normalize("manual_result", [ea(1, "m-1")]).ok).toBe(true);
  });

  it("allows a drawn manual result without a winner", () => {
    expect(normalize("manual_result", [admin(1, 2, 2)]).ok).toBe(true);
  });

  it.each([
    ["count", normalize("walkover", [admin(1, 3, 0)], "home", 2), { kind: "count" }],
    [
      "slots",
      normalize("walkover", [admin(1, 3, 0), admin(1, 3, 0)], "home", 2),
      { kind: "slots" },
    ],
    [
      "duplicate reference",
      normalize("manual_result", [ea(1, "m-1"), ea(2, "m-1")], null, 2),
      { kind: "duplicate_reference" },
    ],
    [
      "negative goals",
      normalize("manual_result", [admin(1, -1, 0)]),
      { kind: "invalid_score", officialSlot: 1 },
    ],
    [
      "fractional goals",
      normalize("manual_result", [admin(1, 1.5, 0)]),
      { kind: "invalid_score", officialSlot: 1 },
    ],
    [
      "too many goals",
      normalize("manual_result", [admin(1, 100, 0)]),
      { kind: "invalid_score", officialSlot: 1 },
    ],
    [
      "walkover without winner",
      normalize("walkover", [admin(1, 3, 0)]),
      { kind: "winner_required" },
    ],
    [
      "winner outside the Encounter",
      normalize("walkover", [admin(1, 3, 0)], "stranger"),
      { kind: "winner_not_participant" },
    ],
    [
      "manual result with winner",
      normalize("manual_result", [admin(1, 3, 0)], "home"),
      { kind: "winner_not_allowed" },
    ],
    [
      "walkover made only of EA matches",
      normalize("walkover", [ea(1, "m-1")], "home"),
      { kind: "administrative_slot_required" },
    ],
    [
      "drawn walkover slot",
      normalize("walkover", [admin(1, 0, 0)], "home"),
      { kind: "score_contradicts_winner", officialSlot: 1 },
    ],
    [
      "walkover slot won by the loser",
      normalize("administrative_defeat", [admin(1, 3, 0)], "away"),
      { kind: "score_contradicts_winner", officialSlot: 1 },
    ],
  ] as const)("rejects %s", (_label, result, issue) => {
    expect(result).toMatchObject({ ok: false, issue });
  });
});

describe("administrativeSeriesIssue", () => {
  const decision = { kind: "walkover" as const, winningTeamId: HOME };

  it("accepts a series the winner takes on aggregate", () => {
    expect(
      administrativeSeriesIssue(
        decision,
        [
          { officialSlot: 1, homeGoals: 0, awayGoals: 1 },
          { officialSlot: 2, homeGoals: 3, awayGoals: 0 },
        ],
        HOME,
        "aggregate_score",
      ),
    ).toBeNull();
  });

  it("rejects a series the winner loses on aggregate", () => {
    expect(
      administrativeSeriesIssue(
        decision,
        [
          { officialSlot: 1, homeGoals: 0, awayGoals: 4 },
          { officialSlot: 2, homeGoals: 3, awayGoals: 0 },
        ],
        HOME,
        "aggregate_score",
      ),
    ).toEqual({ kind: "series_contradicts_winner" });
  });

  it("counts matches won in an independent-matches series, as the bracket does", () => {
    const slots = [
      { officialSlot: 1, homeGoals: 0, awayGoals: 1 },
      { officialSlot: 2, homeGoals: 3, awayGoals: 0 },
    ] as const;
    // 3–1 on aggregate, but one match each: the bracket sends this series to a tiebreak.
    expect(administrativeSeriesIssue(decision, slots, HOME, "independent_matches")).toEqual({
      kind: "series_contradicts_winner",
    });
    expect(
      administrativeSeriesIssue(
        decision,
        [
          { officialSlot: 1, homeGoals: 1, awayGoals: 0 },
          { officialSlot: 2, homeGoals: 3, awayGoals: 0 },
        ],
        HOME,
        "independent_matches",
      ),
    ).toBeNull();
  });

  it("rejects an EA slot that cannot be attributed to the Encounter teams", () => {
    expect(
      administrativeSeriesIssue(
        decision,
        [null, { officialSlot: 2, homeGoals: 3, awayGoals: 0 }],
        HOME,
        "aggregate_score",
      ),
    ).toEqual({ kind: "provider_slot_unattributable", officialSlot: 1 });
  });

  it("does not judge a manual result", () => {
    expect(
      administrativeSeriesIssue(
        { kind: "manual_result", winningTeamId: null },
        [{ officialSlot: 1, homeGoals: 0, awayGoals: 4 }],
        HOME,
        "aggregate_score",
      ),
    ).toBeNull();
  });
});

describe("administrativeOriginMatches", () => {
  const enc = encounter();

  it("matches a walkover resolution with the same winner", () => {
    expect(
      administrativeOriginMatches(
        { type: "schedule_change_request" },
        { kind: "walkover", winningTeamId: HOME },
        { kind: "walkover", winningTeamId: HOME },
        enc,
      ),
    ).toBe(true);
  });

  it("rejects a walkover resolution for the other Team", () => {
    expect(
      administrativeOriginMatches(
        { type: "schedule_change_request" },
        { kind: "walkover", winningTeamId: AWAY },
        { kind: "walkover", winningTeamId: HOME },
        enc,
      ),
    ).toBe(false);
  });

  it("matches an administrative defeat of the losing Team", () => {
    expect(
      administrativeOriginMatches(
        { type: "sanction" },
        { kind: "administrative_defeat", losingTeamId: AWAY },
        { kind: "administrative_defeat", winningTeamId: HOME },
        enc,
      ),
    ).toBe(true);
  });

  it.each([
    [
      "missing origin",
      { type: "sanction" as const },
      null,
      { kind: "administrative_defeat" as const, winningTeamId: HOME },
    ],
    [
      "sanction used for a walkover",
      { type: "sanction" as const },
      { kind: "administrative_defeat" as const, losingTeamId: AWAY },
      { kind: "walkover" as const, winningTeamId: HOME },
    ],
    [
      "reschedule used for an administrative defeat",
      { type: "schedule_change_request" as const },
      { kind: "walkover" as const, winningTeamId: HOME },
      { kind: "administrative_defeat" as const, winningTeamId: HOME },
    ],
    [
      "sanctioned Team declared winner",
      { type: "sanction" as const },
      { kind: "administrative_defeat" as const, losingTeamId: HOME },
      { kind: "administrative_defeat" as const, winningTeamId: HOME },
    ],
    [
      "manual result with an origin",
      { type: "sanction" as const },
      { kind: "administrative_defeat" as const, losingTeamId: AWAY },
      { kind: "manual_result" as const, winningTeamId: null },
    ],
  ])("rejects %s", (_label, origin, facts, decision) => {
    expect(administrativeOriginMatches(origin, facts, decision, enc)).toBe(false);
  });
});
