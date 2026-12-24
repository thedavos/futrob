import { TaggedError } from "@futrob/shared-kernel";

export class ManualCaptureEncounterNotFound extends TaggedError("ManualCaptureEncounterNotFound")<{
  code: "game_data.manual_capture_encounter_not_found";
  message: string;
}> {}

export class ManualCaptureForbidden extends TaggedError("ManualCaptureForbidden")<{
  code: "game_data.manual_capture_forbidden";
  message: string;
}> {}

/** The competition takes its results from a provider, so nobody may type them in. */
export class EncounterResultSourceNotManual extends TaggedError("EncounterResultSourceNotManual")<{
  code: "game_data.encounter_result_source_not_manual";
  message: string;
}> {}

export class ManualPlayerStatsDisabled extends TaggedError("ManualPlayerStatsDisabled")<{
  code: "game_data.manual_player_stats_disabled";
  message: string;
}> {}

export class ManualCaptureInvalidSlots extends TaggedError("ManualCaptureInvalidSlots")<{
  code: "game_data.manual_capture_invalid_slots";
  message: string;
  expected: number;
}> {}

/** Nobody can report a match that has not reached its scheduled start. */
export class ManualCaptureSlotNotStarted extends TaggedError("ManualCaptureSlotNotStarted")<{
  code: "game_data.manual_capture_slot_not_started";
  message: string;
  officialSlot: number;
}> {}

export class ManualCaptureInvalidScore extends TaggedError("ManualCaptureInvalidScore")<{
  code: "game_data.manual_capture_invalid_score";
  message: string;
  officialSlot: number;
}> {}

/** A player outside both rosters, on the rival's roster, or listed twice in a slot. */
export class ManualCaptureInvalidPlayer extends TaggedError("ManualCaptureInvalidPlayer")<{
  code: "game_data.manual_capture_invalid_player";
  message: string;
  officialSlot: number;
  playerProfileId: string;
}> {}

/** A count that is negative, fractional or beyond what one player can get in a match. */
export class ManualCaptureInvalidStats extends TaggedError("ManualCaptureInvalidStats")<{
  code: "game_data.manual_capture_invalid_stats";
  message: string;
  officialSlot: number;
  playerProfileId: string;
}> {}

/** The goals or assists of a Team's players do not fit the goals it scored. */
export class ManualCaptureInvalidTotals extends TaggedError("ManualCaptureInvalidTotals")<{
  code: "game_data.manual_capture_invalid_totals";
  message: string;
  officialSlot: number;
  side: "home" | "away";
}> {}

export type ManualCaptureInputError =
  | ManualPlayerStatsDisabled
  | ManualCaptureInvalidSlots
  | ManualCaptureSlotNotStarted
  | ManualCaptureInvalidScore
  | ManualCaptureInvalidPlayer
  | ManualCaptureInvalidStats
  | ManualCaptureInvalidTotals;

export type ManualCaptureAccessError =
  | ManualCaptureEncounterNotFound
  | ManualCaptureForbidden
  | EncounterResultSourceNotManual;

export type CaptureManualMatchesError = ManualCaptureAccessError | ManualCaptureInputError;
