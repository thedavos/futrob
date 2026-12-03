import { describe, expect, it } from "vite-plus/test";
import type { SelectionStatus } from "../value-objects/selection-status.ts";
import {
  canApplySelectionCommand,
  isUnderDispute,
  selectionCommandsFor,
  type SelectionCommand,
} from "./selection-transitions.ts";

const ALL_STATUSES: readonly SelectionStatus[] = [
  "awaiting_provider_data",
  "candidates_available",
  "selection_in_progress",
  "awaiting_opponent_confirmation",
  "confirmed",
  "disputed",
  "organizer_review",
  "approved",
  "voided",
];

describe("selection transition matrix", () => {
  it("accepts a proposal or an administrative result before any selection exists", () => {
    expect(selectionCommandsFor(null)).toEqual(["propose", "record_administrative_result"]);
    expect(canApplySelectionCommand(null, "confirm")).toBe(false);
  });

  it.each([
    [
      "awaiting_opponent_confirmation",
      ["confirm", "reject", "propose_alternative", "open_dispute", "record_administrative_result"],
    ],
    ["disputed", ["review_dispute", "record_administrative_result"]],
    ["organizer_review", ["resolve_dispute", "record_administrative_result"]],
    ["approved", ["void"]],
    ["voided", ["propose", "record_administrative_result"]],
    ["selection_in_progress", ["propose", "record_administrative_result"]],
    ["awaiting_provider_data", ["propose", "record_administrative_result"]],
    ["candidates_available", ["propose", "record_administrative_result"]],
    ["confirmed", []],
  ] as const)("%s accepts %j", (status, commands) => {
    expect(selectionCommandsFor(status)).toEqual(commands);
  });

  it("never lets a team command reach an approved, disputed or reviewed selection", () => {
    const teamCommands: SelectionCommand[] = ["confirm", "reject", "propose_alternative"];
    for (const status of ["approved", "disputed", "organizer_review"] as const) {
      for (const command of teamCommands) {
        expect(canApplySelectionCommand(status, command)).toBe(false);
      }
    }
  });

  it("records an administrative result in every status except approved and confirmed", () => {
    expect(
      ALL_STATUSES.filter(
        (status) => !canApplySelectionCommand(status, "record_administrative_result"),
      ),
    ).toEqual(["confirmed", "approved"]);
  });

  it("marks disputed and organizer_review as under dispute", () => {
    expect(ALL_STATUSES.filter(isUnderDispute)).toEqual(["disputed", "organizer_review"]);
  });
});
