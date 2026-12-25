import {
  asActorId,
  asCompetitionId,
  asEncounterId,
  asOrganizationId,
  asTeamId,
  type TeamId,
} from "@futrob/shared-kernel";
import { describe, expect, it } from "vite-plus/test";
import type {
  ManualCaptureEncounter,
  ManualMatchCapture,
  ManualMatchCaptureRepository,
  ManualSlotInput,
} from "../../index.ts";
import { manualCaptureToProviderMatch } from "../../domain/entities/manual-match-capture.ts";
import { CaptureManualMatchesUseCase } from "./capture-manual-matches.use-case.ts";

const HOME = asTeamId("home");
const AWAY = asTeamId("away");
const CAPTAIN = asActorId("captain");
const NOW = new Date("2026-09-14T22:00:00.000Z");

const encounter: ManualCaptureEncounter = {
  organizationId: asOrganizationId("org"),
  competitionId: asCompetitionId("comp"),
  encounterId: asEncounterId("enc"),
  home: { teamId: HOME, name: "Home" },
  away: { teamId: AWAY, name: "Away" },
  slots: [{ officialSlot: 1, scheduledStartAt: new Date("2026-09-14T20:00:00.000Z") }],
  game: { edition: "fc26", platform: "playstation", mode: "fc-clubs" },
  resultSourceIsManual: true,
  playerStatsEnabled: true,
};

const line = (playerProfileId: string, teamId: TeamId, stats: Partial<Record<string, number>>) => ({
  playerProfileId,
  teamId,
  goals: 0,
  assists: 0,
  yellowCards: 0,
  redCards: 0,
  ...stats,
});

function setup(overrides: Partial<ManualCaptureEncounter> = {}) {
  const rows: ManualMatchCapture[] = [];
  const captures: ManualMatchCaptureRepository = {
    addMany: async (added) => void rows.push(...added),
    listByEncounter: async () => rows,
    findById: async (_organizationId, _encounterId, id) =>
      rows.find((row) => row.id === id) ?? null,
  };
  let next = 0;
  const useCase = new CaptureManualMatchesUseCase({
    encounters: { read: async () => ({ ...encounter, ...overrides }) },
    rosters: {
      listPlayers: async ({ teamId }) =>
        (teamId === HOME ? ["h1", "h2"] : ["a1"]).map((playerProfileId) => ({
          playerProfileId,
          displayName: null,
        })),
    },
    authority: {
      canCapture: async ({ actorId }) => actorId === CAPTAIN,
      canRead: async () => true,
    },
    captures,
    ids: { generate: () => `capture-${++next}` },
    clock: { now: () => NOW },
  });
  const capture = async (slots: readonly ManualSlotInput[], actorId = CAPTAIN) => {
    const result = await useCase.execute({
      actorId,
      organizationId: encounter.organizationId,
      encounterId: encounter.encounterId,
      actingTeamId: HOME,
      slots,
    });
    return result.isOk() ? result.value : result.error.code;
  };
  return { rows, capture };
}

const slot = (input: Partial<ManualSlotInput> = {}): ManualSlotInput => ({
  officialSlot: 1,
  homeGoals: 2,
  awayGoals: 1,
  ...input,
});

describe("CaptureManualMatchesUseCase", () => {
  it("stores one candidate per official slot, dated at the slot's start", async () => {
    const second = new Date("2026-09-14T21:00:00.000Z");
    const { capture, rows } = setup({
      slots: [...encounter.slots, { officialSlot: 2, scheduledStartAt: second }],
    });

    await capture([slot({ officialSlot: 2, homeGoals: 0 }), slot()]);

    expect(rows).toMatchObject([
      { id: "capture-1", officialSlot: 1, home: { goals: 2 }, capturedByTeamId: HOME },
      { id: "capture-2", officialSlot: 2, home: { goals: 0 }, occurredAt: second },
    ]);
  });

  it("accepts a match from its scheduled start on", async () => {
    const startingNow = setup({ slots: [{ officialSlot: 1, scheduledStartAt: NOW }] });
    expect(await startingNow.capture([slot()])).toHaveLength(1);
  });

  it.each([
    ["a future encounter", [1]],
    ["an encounter whose second match has not started", [-1, 1]],
  ] as const)("refuses %s and stores nothing", async (_case, hoursFromNow) => {
    const slots = hoursFromNow.map((hours, index) => ({
      officialSlot: index === 0 ? (1 as const) : (2 as const),
      scheduledStartAt: new Date(NOW.getTime() + hours * 3_600_000),
    }));
    const { capture, rows } = setup({ slots });

    expect(await capture(slots.map(({ officialSlot }) => slot({ officialSlot })))).toBe(
      "game_data.manual_capture_slot_not_started",
    );
    expect(rows).toEqual([]);
  });

  it("returns the stored candidate when the same content is captured again", async () => {
    const { capture, rows } = setup();
    const players = [line("h1", HOME, { goals: 1 }), line("a1", AWAY, { goals: 1 })];
    const first = await capture([slot({ players })]);

    expect(await capture([slot({ players: [...players].reverse() })])).toEqual(first);
    expect(await capture([slot({ players: [players[0]!] })])).not.toEqual(first);
    expect(rows).toHaveLength(2);
  });

  it("accepts a Team goal nobody on the roster scored", async () => {
    const { capture } = setup();
    expect(
      await capture([slot({ players: [line("h1", HOME, { goals: 1 }), line("h2", HOME, {})] })]),
    ).toHaveLength(1);
  });

  it.each([
    ["a missing slot", [], "game_data.manual_capture_invalid_slots"],
    ["a slot out of range", [slot({ officialSlot: 2 })], "game_data.manual_capture_invalid_slots"],
    ["a repeated slot", [slot(), slot()], "game_data.manual_capture_invalid_slots"],
    ["negative goals", [slot({ homeGoals: -1 })], "game_data.manual_capture_invalid_score"],
    ["fractional goals", [slot({ awayGoals: 0.5 })], "game_data.manual_capture_invalid_score"],
    [
      "a player off the roster",
      [slot({ players: [line("stranger", HOME, {})] })],
      "game_data.manual_capture_invalid_player",
    ],
    [
      "a player credited to the rival",
      [slot({ players: [line("h1", AWAY, {})] })],
      "game_data.manual_capture_invalid_player",
    ],
    [
      "a player of a Team that does not play",
      [slot({ players: [line("h1", asTeamId("other"), {})] })],
      "game_data.manual_capture_invalid_player",
    ],
    [
      "a player listed twice",
      [slot({ players: [line("h1", HOME, {}), line("h1", HOME, {})] })],
      "game_data.manual_capture_invalid_player",
    ],
    [
      "negative player goals",
      [slot({ players: [line("h1", HOME, { goals: -1 })] })],
      "game_data.manual_capture_invalid_stats",
    ],
    [
      "a third yellow card",
      [slot({ players: [line("h1", HOME, { yellowCards: 3 })] })],
      "game_data.manual_capture_invalid_stats",
    ],
    [
      "more goals than the Team scored",
      [slot({ players: [line("h1", HOME, { goals: 2 }), line("h2", HOME, { goals: 1 })] })],
      "game_data.manual_capture_invalid_totals",
    ],
    [
      "more assists than the Team scored",
      [slot({ players: [line("a1", AWAY, { assists: 2 })] })],
      "game_data.manual_capture_invalid_totals",
    ],
    [
      "a player who assists their own only goal",
      [slot({ players: [line("a1", AWAY, { goals: 1, assists: 1 })] })],
      "game_data.manual_capture_invalid_totals",
    ],
  ] as const)("rejects %s and stores nothing", async (_case, slots, code) => {
    const { capture, rows } = setup();
    expect(await capture(slots)).toBe(code);
    expect(rows).toEqual([]);
  });

  it("rejects player statistics when the competition does not capture them", async () => {
    const { capture } = setup({ playerStatsEnabled: false });
    expect(await capture([slot({ players: [line("h1", HOME, {})] })])).toBe(
      "game_data.manual_player_stats_disabled",
    );
    expect(await capture([slot({ players: [] })])).toHaveLength(1);
  });

  it("refuses a competition synced from EA, but tells an outsider only that it is forbidden", async () => {
    const { capture } = setup({ resultSourceIsManual: false });
    expect(await capture([slot()])).toBe("game_data.encounter_result_source_not_manual");
    expect(await capture([slot()], asActorId("outsider"))).toBe(
      "game_data.manual_capture_forbidden",
    );
  });
});

describe("manualCaptureToProviderMatch", () => {
  it("reports what nobody recorded as unknown, never as zero", async () => {
    const { capture, rows } = setup();
    await capture([slot({ players: [line("h1", HOME, { goals: 1 })] })]);

    const match = manualCaptureToProviderMatch(rows[0]!);

    expect(match.provider).toEqual({ key: "manual", externalMatchId: "capture-1" });
    expect(match.home.externalClubId).toBe(HOME);
    expect(match.players[0]).toMatchObject({
      externalPlayerId: "h1",
      goals: 1,
      assists: 0,
      rating: null,
      minutesPlayed: null,
      passesMade: null,
      isMvp: null,
    });
  });
});
