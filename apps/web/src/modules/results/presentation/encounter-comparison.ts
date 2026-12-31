import type { EncounterViewDto, OfficialSelectionViewDto } from "@futrob/api-contracts";
import { assignmentsOf } from "@futrob/sdk";

/** Compare the two sides of the current round by provider reference, never by score. */
export function proposalComparison(encounter: EncounterViewDto, view: OfficialSelectionViewDto) {
  const { selection, proposals } = view;
  if (selection?.status !== "disputed" && selection?.status !== "organizer_review") return null;
  const round = proposals.filter((p) => p.round === selection.round);
  const home = round.find((p) => p.proposingTeamId === encounter.home.teamId);
  const away = round.find((p) => p.proposingTeamId === encounter.away.teamId);
  if (round.length !== 2 || !home || !away) return null;
  const columns = [home, away].map((proposal) => ({
    proposal,
    assignments: assignmentsOf(proposal.slots),
  }));
  const slots = encounter.officialMatches.map(({ officialSlot: slot }) => {
    const key = columns[0]!.assignments[slot];
    return { slot, same: key !== null && key === columns[1]!.assignments[slot] };
  });
  return { columns, slots };
}

export type ProposalComparison = NonNullable<ReturnType<typeof proposalComparison>>;
