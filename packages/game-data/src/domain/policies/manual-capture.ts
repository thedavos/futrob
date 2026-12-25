import { compareTime, err, ok, type Result, type TeamId } from "@futrob/shared-kernel";
import type { ManualMatchCapture, ManualPlayerLine } from "../entities/manual-match-capture.ts";
import {
  ManualCaptureInvalidPlayer,
  ManualCaptureInvalidScore,
  ManualCaptureInvalidSlots,
  ManualCaptureInvalidStats,
  ManualCaptureInvalidTotals,
  ManualCaptureSlotNotStarted,
  ManualPlayerStatsDisabled,
  type ManualCaptureInputError,
} from "../errors/manual-capture.errors.ts";
import type { ManualCaptureEncounter } from "../ports/manual-capture-context.port.ts";

/** Same ceiling as an administrative score. */
export const MANUAL_CAPTURE_MAX_GOALS = 99;
const MAX_YELLOW_CARDS = 2;
const MAX_RED_CARDS = 1;

export interface ManualSlotInput {
  readonly officialSlot: number;
  readonly homeGoals: number;
  readonly awayGoals: number;
  readonly players?: readonly ManualPlayerLine[];
}

/** One validated slot; players are home first, then by profile. */
export type ManualMatchScore = Pick<
  ManualMatchCapture,
  "officialSlot" | "home" | "away" | "players" | "occurredAt"
>;

/**
 * Validates what a person typed against the Encounter: one score per official slot, all of
 * them past their scheduled start (`now`), players
 * from the right roster listed once, possible counts, and goals and assists that fit the
 * Team's score. A Team may score more goals than its players do (own goals, or a scorer
 * nobody recorded), never fewer. An assist needs a goal by somebody else.
 */
export function normalizeManualCapture(
  slots: readonly ManualSlotInput[],
  encounter: ManualCaptureEncounter,
  rosterOf: (teamId: TeamId) => ReadonlySet<string>,
  now: Date,
): Result<readonly ManualMatchScore[], ManualCaptureInputError> {
  const inputs = new Map(slots.map((slot) => [slot.officialSlot, slot]));
  if (
    slots.length !== encounter.slots.length ||
    !encounter.slots.every((slot) => inputs.has(slot.officialSlot))
  ) {
    return err(
      new ManualCaptureInvalidSlots({
        code: "game_data.manual_capture_invalid_slots",
        message: "A manual capture needs exactly one score per official slot",
        expected: encounter.slots.length,
      }),
    );
  }
  const upcoming = encounter.slots.find((slot) => compareTime(now, slot.scheduledStartAt) < 0);
  if (upcoming) {
    return err(
      new ManualCaptureSlotNotStarted({
        code: "game_data.manual_capture_slot_not_started",
        message: "Every match must have reached its scheduled start to capture the result",
        officialSlot: upcoming.officialSlot,
      }),
    );
  }
  if (!encounter.playerStatsEnabled && slots.some((slot) => (slot.players ?? []).length > 0)) {
    return err(
      new ManualPlayerStatsDisabled({
        code: "game_data.manual_player_stats_disabled",
        message: "The competition does not capture individual statistics",
      }),
    );
  }

  const scores: ManualMatchScore[] = [];
  for (const { officialSlot, scheduledStartAt } of encounter.slots) {
    const input = inputs.get(officialSlot)!;
    if (!isCount(input.homeGoals) || !isCount(input.awayGoals)) {
      return err(
        new ManualCaptureInvalidScore({
          code: "game_data.manual_capture_invalid_score",
          message: `Goals must be whole numbers from 0 to ${MANUAL_CAPTURE_MAX_GOALS}`,
          officialSlot,
        }),
      );
    }
    const score: ManualMatchScore = {
      officialSlot,
      home: { ...encounter.home, goals: input.homeGoals },
      away: { ...encounter.away, goals: input.awayGoals },
      players: sortPlayers(input.players ?? [], encounter.home.teamId),
      occurredAt: scheduledStartAt,
    };
    const issue = playersIssue(score, rosterOf);
    if (issue) return err(issue);
    scores.push(score);
  }
  return ok(scores);
}

function playersIssue(
  score: ManualMatchScore,
  rosterOf: (teamId: TeamId) => ReadonlySet<string>,
): ManualCaptureInputError | null {
  const { officialSlot } = score;
  const seen = new Set<string>();
  for (const line of score.players) {
    const { playerProfileId, teamId } = line;
    const plays = teamId === score.home.teamId || teamId === score.away.teamId;
    if (!plays || seen.has(playerProfileId) || !rosterOf(teamId).has(playerProfileId)) {
      return new ManualCaptureInvalidPlayer({
        code: "game_data.manual_capture_invalid_player",
        message: "Each player must be on the roster of the Team they played for, once per slot",
        officialSlot,
        playerProfileId,
      });
    }
    seen.add(playerProfileId);
    if (
      !isCount(line.goals) ||
      !isCount(line.assists) ||
      !isCount(line.yellowCards, MAX_YELLOW_CARDS) ||
      !isCount(line.redCards, MAX_RED_CARDS)
    ) {
      return new ManualCaptureInvalidStats({
        code: "game_data.manual_capture_invalid_stats",
        message: "Goals, assists and cards must be possible whole numbers",
        officialSlot,
        playerProfileId,
      });
    }
  }
  for (const side of ["home", "away"] as const) {
    const team = score[side];
    const lines = score.players.filter((line) => line.teamId === team.teamId);
    const goals = lines.reduce((sum, line) => sum + line.goals, 0);
    const assists = lines.reduce((sum, line) => sum + line.assists, 0);
    if (
      goals > team.goals ||
      assists > team.goals ||
      lines.some((line) => line.goals + line.assists > team.goals)
    ) {
      return new ManualCaptureInvalidTotals({
        code: "game_data.manual_capture_invalid_totals",
        message: "The players' goals and assists do not fit the goals of their Team",
        officialSlot,
        side,
      });
    }
  }
  return null;
}

/**
 * Two people who type the same slot get the same capture, so a rival who enters an identical
 * result confirms the pending one instead of disputing it, and a retry stores nothing.
 */
export function sameManualScore(left: ManualMatchScore, right: ManualMatchScore): boolean {
  return (
    left.officialSlot === right.officialSlot &&
    compareTime(left.occurredAt, right.occurredAt) === 0 &&
    left.home.teamId === right.home.teamId &&
    left.away.teamId === right.away.teamId &&
    left.home.goals === right.home.goals &&
    left.away.goals === right.away.goals &&
    playersKey(left) === playersKey(right)
  );
}

function playersKey(score: ManualMatchScore): string {
  return JSON.stringify(
    sortPlayers(score.players, score.home.teamId).map((line) => [
      line.teamId,
      line.playerProfileId,
      line.goals,
      line.assists,
      line.yellowCards,
      line.redCards,
    ]),
  );
}

function sortPlayers(lines: readonly ManualPlayerLine[], homeTeamId: TeamId): ManualPlayerLine[] {
  return [...lines].sort(
    (left, right) =>
      Number(right.teamId === homeTeamId) - Number(left.teamId === homeTeamId) ||
      (left.playerProfileId < right.playerProfileId
        ? -1
        : left.playerProfileId > right.playerProfileId
          ? 1
          : 0),
  );
}

function isCount(value: number, max = MANUAL_CAPTURE_MAX_GOALS): boolean {
  return Number.isSafeInteger(value) && value >= 0 && value <= max;
}
