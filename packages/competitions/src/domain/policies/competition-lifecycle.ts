import type { CompetitionStatus } from "../entities/competition.ts";

/** Statuses where staff may add, approve, reject or remove participants. */
export const PARTICIPANT_EDITABLE_STATUSES = ["draft", "registration"] as const;

/** Statuses a competition can be published from. */
export const PUBLISHABLE_STATUSES = PARTICIPANT_EDITABLE_STATUSES;

export function canEditParticipants(status: CompetitionStatus): boolean {
  return PARTICIPANT_EDITABLE_STATUSES.some((value) => value === status);
}

export function canPublish(status: CompetitionStatus): boolean {
  return PUBLISHABLE_STATUSES.some((value) => value === status);
}

/** Statuses that count against the plan's active competitions; finished ones stop counting. */
export const ACTIVE_COMPETITION_STATUSES = [
  "draft",
  "registration",
  "published",
  "paused",
] as const;

export function isActiveCompetitionStatus(status: CompetitionStatus): boolean {
  return ACTIVE_COMPETITION_STATUSES.some((value) => value === status);
}

/** Statuses where staff may impose or revoke sanctions (ADR-0028). */
export const SANCTIONABLE_STATUSES = ["registration", "published", "paused", "finished"] as const;

export function canSanction(status: CompetitionStatus): boolean {
  return SANCTIONABLE_STATUSES.some((value) => value === status);
}

/** Organizer commands that move a competition through the rest of its lifecycle. */
export const COMPETITION_LIFECYCLE_ACTIONS = [
  "pause",
  "resume",
  "finish",
  "archive",
  "delete_draft",
] as const;

export type CompetitionLifecycleAction = (typeof COMPETITION_LIFECYCLE_ACTIONS)[number];

/** Where each lifecycle command may start and where it lands; `deleted` removes the row. */
export const COMPETITION_LIFECYCLE_TRANSITIONS = {
  pause: { from: ["published"], to: "paused" },
  resume: { from: ["paused"], to: "published" },
  finish: { from: ["published", "paused"], to: "finished" },
  archive: { from: ["finished"], to: "archived" },
  delete_draft: { from: ["draft"], to: "deleted" },
} as const satisfies Record<
  CompetitionLifecycleAction,
  { readonly from: readonly CompetitionStatus[]; readonly to: CompetitionStatus | "deleted" }
>;

export type CompetitionLifecycleTarget =
  (typeof COMPETITION_LIFECYCLE_TRANSITIONS)[CompetitionLifecycleAction]["to"];

export function canApplyLifecycleAction(
  action: CompetitionLifecycleAction,
  status: CompetitionStatus,
): boolean {
  const from: readonly CompetitionStatus[] = COMPETITION_LIFECYCLE_TRANSITIONS[action].from;
  return from.includes(status);
}

/** The lifecycle commands an organizer can run from `status`, in display order. */
export function availableLifecycleActions(
  status: CompetitionStatus,
): readonly CompetitionLifecycleAction[] {
  return COMPETITION_LIFECYCLE_ACTIONS.filter((action) => canApplyLifecycleAction(action, status));
}

/**
 * Statuses where play is stopped or over: no new entries and no new schedule-change requests.
 * A paused competition keeps its plan slot so it can resume (ADR-0025).
 */
export const PLAY_STOPPED_STATUSES = ["paused", "finished", "archived"] as const;

export function isPlayStoppedStatus(status: CompetitionStatus): boolean {
  return PLAY_STOPPED_STATUSES.some((value) => value === status);
}

/** Longest optional reason an organizer can leave when finishing a competition. */
export const COMPETITION_LIFECYCLE_REASON_MAX_LENGTH = 500;
