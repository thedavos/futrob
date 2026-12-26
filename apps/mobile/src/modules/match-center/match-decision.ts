import {
  approvedSourcesOf,
  assignmentsOf,
  candidateOrientation,
  currentProposalOf,
  needsSlots,
  NO_ASSIGNMENTS,
  officialStateOf,
  previewEncounter,
  selectionsFor,
  teamCommandsFor,
  type EncounterPreview,
  type TeamCommand,
  type TeamDraft,
} from "@futrob/sdk";
import type { Shared } from "./selection-record";
import type { ReviewPanelState, TeamPanelState } from "./use-match-center";

export type MatchDecision = ReturnType<typeof matchDecision>;

export function matchDecision(
  { view, candidates, copy, at, manual }: Shared,
  team: TeamPanelState,
  review: ReviewPanelState,
  draft: TeamDraft,
) {
  const read =
    team.kind === "visible" && team.read.kind === "ready" && draft.submission.status !== "refused"
      ? team.read
      : null;
  const operator = review.kind === "visible" && review.read.kind === "ready" ? review.read : null;
  const selection = operator ?? read;
  const official = officialStateOf(view, selection);
  const approved = approvedSourcesOf(view, selection?.view ?? null, official, candidates);
  const { status } = official;
  const acting = team.kind === "visible" ? view[team.side] : null;
  const allowed =
    read && acting && status !== "approved" ? teamCommandsFor(read.view, acting.teamId) : [];
  const target = read && currentProposalOf(read.view);
  const current = selection && currentProposalOf(selection.view);
  const proposed =
    current && status === "awaiting_opponent_confirmation"
      ? assignmentsOf(current.slots)
      : NO_ASSIGNMENTS;
  const preview = previewEncounter(view, candidates, draft.input.assignments);
  const targetPreview = target && previewEncounter(view, candidates, assignmentsOf(target.slots));
  const complete = (result: EncounterPreview) =>
    result.slots.every(
      (slot) =>
        slot.kind === "scored" && slot.candidate && candidateOrientation(view, slot.candidate),
    );
  const missingEvidence = !!targetPreview && !complete(targetPreview);
  const started = preview.slots.some((slot) => slot.kind !== "unassigned");
  const alternative = allowed.includes("propose_alternative") && started;
  const primary: TeamCommand | null = allowed.includes("propose")
    ? "propose"
    : alternative
      ? "propose_alternative"
      : allowed.includes("confirm")
        ? "confirm"
        : null;
  const same =
    !!target &&
    view.officialMatches.every(
      ({ officialSlot }) => draft.input.assignments[officialSlot] === proposed[officialSlot],
    );
  const canAssign = allowed.some(needsSlots);
  // Use the same validated draft for the buttons, confirmation dialog and submission.
  const selections =
    canAssign && !read?.refreshing && !read?.refreshFailed && complete(preview)
      ? selectionsFor(view, candidates, draft.input.assignments)
      : null;
  function available(command: TeamCommand) {
    if (!read || read.refreshing || read.refreshFailed || !allowed.includes(command)) return false;
    if (command === "confirm") return !missingEvidence && !alternative;
    return !needsSlots(command) || selections !== null;
  }
  const missing = preview.slots.find((slot) => slot.kind !== "scored");
  const kickoff = view.officialMatches.find((match) => match.officialSlot === missing?.slot);
  function nextStep() {
    if (status === "approved") return copy.nextApproved;
    if (status === "disputed" || status === "organizer_review") {
      if (operator?.view.allowedActions.includes("review_dispute")) return copy.nextTake;
      if (operator?.view.allowedActions.includes("resolve_dispute")) return copy.nextResolve;
      return copy.nextOrganization;
    }
    if (status === "awaiting_opponent_confirmation" && current) {
      const home = current.proposingTeamId === view.home.teamId;
      const action = alternative
        ? copy.nextAlternative
        : allowed.includes("confirm")
          ? copy.nextRespond(home ? view.home.name : view.away.name)
          : copy.nextWait(home ? view.away.name : view.home.name);
      return `${action} ${copy.deadline(at(current.confirmationDeadline))}`;
    }
    if (acting && allowed.includes("propose") && (candidates.length || manual)) {
      return missing ? copy.nextPick(missing.slot, acting.name) : copy.nextReview;
    }
    return status ? copy.status[status] : null;
  }
  return {
    status,
    approved,
    proposed,
    preview,
    started,
    selections,
    canAssign,
    allowed,
    primary,
    available,
    same,
    missingEvidence,
    next: nextStep(),
    scoreMatches: official.scoreMatches,
    nextKickoff: primary === "propose" && kickoff ? at(kickoff.scheduledStartAt) : null,
    showCorrection: allowed.includes("open_dispute") && current?.proposingTeamId === acting?.teamId,
  };
}
