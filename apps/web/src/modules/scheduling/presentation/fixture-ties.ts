import type {
  CompetitionFixtureView,
  FixtureEncounterView,
  FixtureRoundName,
  FixtureSide,
  FixtureTieCandidate,
} from "./competition-fixture-view.ts";

/**
 * One advanced place whose source ended tied (DEC-017, #357): waiting for the organizer, or
 * filled by the organizer's choice, which can still change while the Encounter is editable.
 */
export type FixtureTie = {
  readonly key: string;
  readonly encounterId: string;
  readonly side: "home" | "away";
  readonly round: FixtureRoundName;
  /** 1-based position inside its round. */
  readonly position: number;
  /** The place as the draw names it; on a decided place, the Team now in it. */
  readonly place: FixtureSide;
  readonly candidates: readonly FixtureTieCandidate[];
  /** The Team the organizer chose, or null while the place waits. */
  readonly decided: FixtureTieCandidate | null;
};

/** Every tied place of the fixture, pending first, then in play order. */
export function fixtureTies(view: CompetitionFixtureView): readonly FixtureTie[] {
  const ties: FixtureTie[] = [];
  for (const stage of view.stages) {
    for (const round of stage.rounds) {
      round.encounters.forEach((encounter, index) => {
        for (const side of ["home", "away"] as const) {
          const tie = tieOf(encounter, side, round.name, index + 1);
          if (tie) ties.push(tie);
        }
      });
    }
  }
  return [...ties.filter((tie) => !tie.decided), ...ties.filter((tie) => tie.decided)];
}

function tieOf(
  encounter: FixtureEncounterView,
  side: "home" | "away",
  round: FixtureRoundName,
  position: number,
): FixtureTie | null {
  const place = encounter[side];
  const base = { key: `${encounter.id}:${side}`, encounterId: encounter.id, side, round, position };
  if (place.kind === "team") {
    if (!place.tieBreak) return null;
    return {
      ...base,
      place,
      candidates: place.tieBreak,
      decided: { teamId: place.teamId, name: place.name },
    };
  }
  if (place.kind === "bye" || !place.pendingTie) return null;
  return { ...base, place, candidates: place.pendingTie, decided: null };
}
