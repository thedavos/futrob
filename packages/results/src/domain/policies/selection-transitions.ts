import type { SelectionStatus } from "../value-objects/selection-status.ts";

/** Commands that move an OfficialMatchSelection between statuses. */
export type SelectionCommand =
  | "propose"
  | "confirm"
  | "reject"
  | "propose_alternative"
  | "open_dispute"
  | "review_dispute"
  | "resolve_dispute"
  | "record_administrative_result"
  | "void";

/**
 * Commands each status accepts. The mapped type makes the table exhaustive:
 * adding a `SelectionStatus` without deciding its commands fails to compile.
 * `confirmed` is transient inside an approving command and accepts nothing. An operator can
 * record an administrative result over any case that is not approved yet (#356).
 */
const COMMANDS_BY_STATUS = {
  awaiting_provider_data: ["propose", "record_administrative_result"],
  candidates_available: ["propose", "record_administrative_result"],
  selection_in_progress: ["propose", "record_administrative_result"],
  awaiting_opponent_confirmation: [
    "confirm",
    "reject",
    "propose_alternative",
    "open_dispute",
    "record_administrative_result",
  ],
  confirmed: [],
  disputed: ["review_dispute", "record_administrative_result"],
  organizer_review: ["resolve_dispute", "record_administrative_result"],
  approved: ["void"],
  voided: ["propose", "record_administrative_result"],
} satisfies Record<SelectionStatus, readonly SelectionCommand[]>;

/** Commands accepted before the Encounter has any selection. */
const COMMANDS_WITHOUT_SELECTION: readonly SelectionCommand[] = [
  "propose",
  "record_administrative_result",
];

function commandsOf(status: SelectionStatus): readonly SelectionCommand[] {
  return COMMANDS_BY_STATUS[status];
}

/** `null` means no selection exists yet for the Encounter. */
export function canApplySelectionCommand(
  status: SelectionStatus | null,
  command: SelectionCommand,
): boolean {
  if (status === null) return COMMANDS_WITHOUT_SELECTION.includes(command);
  return commandsOf(status).includes(command);
}

export function selectionCommandsFor(status: SelectionStatus | null): readonly SelectionCommand[] {
  return status === null ? COMMANDS_WITHOUT_SELECTION : commandsOf(status);
}

/** Statuses in which an active dispute may exist and Teams can no longer mutate the case. */
export function isUnderDispute(status: SelectionStatus): boolean {
  return status === "disputed" || status === "organizer_review";
}
