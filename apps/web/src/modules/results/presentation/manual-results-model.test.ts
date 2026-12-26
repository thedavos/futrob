import { describe, expect, it } from "vite-plus/test";
import { es } from "@/shared/presentation/i18n/catalog.es.ts";
import { createTranslator } from "@/shared/presentation/i18n/translate.ts";
import { loadCatalog } from "@/shared/presentation/i18n/catalogs.ts";
import { awayCapture, homeCaptures, manualList } from "./manual-results.fixtures.ts";
import {
  captureDraftFrom,
  checkCapture,
  EMPTY_PLAYER,
  playerKey,
  withCaptured,
  type CaptureDraft,
  type PlayerDraft,
} from "./manual-results-model.ts";

const ana = playerKey("team-home", "player-ana");
const bruno = playerKey("team-home", "player-bruno");
const line = (change: Partial<PlayerDraft>): PlayerDraft => ({
  ...EMPTY_PLAYER,
  played: true,
  ...change,
});
const single = (
  home: string,
  away: string,
  players: Readonly<Record<string, PlayerDraft>> = {},
): CaptureDraft => [{ officialSlot: 1, home, away, players }];
const issueOf = (draft: CaptureDraft) => {
  const check = checkCapture(draft, manualList());
  return check.ok
    ? null
    : { code: check.issue.code, side: check.issue.side, player: check.issue.player };
};

describe("manual capture", () => {
  it("sends every player marked as having played, with empty numbers as zero", () => {
    expect(
      checkCapture(
        single("2", "0", {
          [ana]: line({ goals: "2" }),
          [bruno]: line({}),
          [playerKey("team-away", "player-dario")]: { ...EMPTY_PLAYER, goals: "1" },
        }),
        manualList(),
      ),
    ).toEqual({
      ok: true,
      slots: [
        {
          officialSlot: 1,
          homeGoals: 2,
          awayGoals: 0,
          players: [
            {
              playerProfileId: "player-ana",
              teamId: "team-home",
              goals: 2,
              assists: 0,
              yellowCards: 0,
              redCards: 0,
            },
            {
              playerProfileId: "player-bruno",
              teamId: "team-home",
              goals: 0,
              assists: 0,
              yellowCards: 0,
              redCards: 0,
            },
          ],
        },
      ],
    });
  });

  it("leaves players out when the competition does not record them", () => {
    expect(
      checkCapture(
        single("1", "0", { [ana]: line({ goals: "1" }) }),
        manualList({ playerStatsEnabled: false }),
      ),
    ).toEqual({ ok: true, slots: [{ officialSlot: 1, homeGoals: 1, awayGoals: 0 }] });
  });

  it.each([
    ["an empty score", single("1", ""), "invalid_score", "away", null],
    ["a decimal score", single("1.5", "0"), "invalid_score", "home", null],
    ["a negative score", single("-1", "0"), "invalid_score", "home", null],
    [
      "three yellow cards",
      single("0", "0", { [ana]: line({ yellowCards: "3" }) }),
      "invalid_stats",
      "home",
      ana,
    ],
    [
      "two red cards",
      single("0", "0", { [ana]: line({ redCards: "2" }) }),
      "invalid_stats",
      "home",
      ana,
    ],
    [
      "more goals than the team",
      single("1", "0", { [ana]: line({ goals: "1" }), [bruno]: line({ goals: "1" }) }),
      "invalid_totals",
      "home",
      null,
    ],
    [
      "assisting your own goal",
      single("1", "0", { [ana]: line({ goals: "1", assists: "1" }) }),
      "invalid_totals",
      "home",
      ana,
    ],
  ] as const)("refuses %s", (_, draft, code, side, player) => {
    expect(issueOf(draft)).toEqual({ code: `game_data.manual_capture_${code}`, side, player });
  });

  it("starts from the proposal being answered, else from the side's own last score", () => {
    const data = manualList({ candidates: [awayCapture, ...homeCaptures] });
    const scores = (draft: CaptureDraft) => draft.map(({ home, away }) => [home, away]);

    const answering = { 1: "manual:m-1", 2: "manual:m-2" };
    expect(scores(captureDraftFrom(data, answering, "team-away"))).toEqual([
      ["2", "1"],
      ["0", "0"],
    ]);
    expect(scores(captureDraftFrom(data, null, "team-away"))).toEqual([
      ["", ""],
      ["0", "1"],
    ]);
    expect(checkCapture(captureDraftFrom(data, answering, "team-away"), data)).toMatchObject({
      ok: true,
      slots: [{ players: homeCaptures[0]!.players }, { homeGoals: 0, awayGoals: 0 }],
    });
  });

  it("does not list a score twice when the same content is entered again", () => {
    const data = manualList({ candidates: [...homeCaptures] });
    expect(withCaptured(data, homeCaptures)).toBe(data);
    expect(withCaptured(data, [awayCapture]).candidates).toHaveLength(3);
  });
});

describe("manual copy variant", () => {
  it("only overrides keys that exist, so no EA wording survives a rename", () => {
    const orphans = Object.keys(es).filter(
      (key) => key.startsWith("manual.") && !Object.hasOwn(es, key.slice("manual.".length)),
    );
    expect(orphans).toEqual([]);
  });

  it("falls back to the base copy where the variant says nothing", async () => {
    await loadCatalog("es");
    const manual = createTranslator("es", "manual");
    expect(manual("encounter.detail.ea")).toBe("Marcadores");
    expect(manual("encounter.slots.title")).toBe(createTranslator("es")("encounter.slots.title"));
    expect(manual.error("results.duplicate_provider_match")).not.toContain("EA");
  });
});
