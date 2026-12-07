import type { EditFixtureEncounterRequest } from "@futrob/api-contracts";
import type { CompetitionFixtureView, FixtureEncounterView } from "./competition-fixture-view.ts";
import { resolutionInstant, resolutionLocalTime } from "./schedule-resolution-time.ts";

export type EncounterEditTeam = { readonly teamId: string; readonly name: string | null };

export type EncounterEditValues = {
  /** `datetime-local` wall time, read in the competition time zone. */
  readonly startsAt: string;
  readonly homeTeamId: string;
  readonly awayTeamId: string;
  readonly reason: string;
};

export type EncounterEditField = "startsAt" | "pairing" | "reason" | "unchanged";

export type EncounterEditValidation =
  | { readonly ok: true; readonly request: EditFixtureEncounterRequest }
  | { readonly ok: false; readonly invalid: readonly EncounterEditField[] };

/** Only an Encounter between two Teams has a start or pairing to edit. */
export function isEditableEncounter(encounter: FixtureEncounterView): boolean {
  return encounter.kind === "match";
}

/**
 * The Teams this Encounter may be paired with, or null when its pairing cannot change. Only
 * seeded pairings change: league and group rounds, and a knockout's opening round. A Swiss
 * pairing comes from the standings, and any later knockout place from an earlier result.
 */
export function encounterPairingTeams(
  view: CompetitionFixtureView,
  encounterId: string,
): readonly EncounterEditTeam[] | null {
  if (view.swiss) return null;
  for (const [stageIndex, stage] of view.stages.entries()) {
    for (const [roundIndex, round] of stage.rounds.entries()) {
      const encounter = round.encounters.find((candidate) => candidate.id === encounterId);
      if (!encounter) continue;
      const seeded =
        stage.kind === "league" ||
        stage.kind === "groups" ||
        (stage.kind === "knockout" && stageIndex === 0 && roundIndex === 0);
      if (!seeded || encounter.home.kind !== "team" || encounter.away.kind !== "team") return null;
      const teams = new Map<string, EncounterEditTeam>();
      for (const sibling of stage.rounds.flatMap((each) => each.encounters)) {
        if (sibling.group !== encounter.group) continue;
        for (const side of [sibling.home, sibling.away]) {
          if (side.kind === "team")
            teams.set(side.teamId, { teamId: side.teamId, name: side.name });
        }
      }
      return [...teams.values()];
    }
  }
  return null;
}

export function encounterEditDefaults(
  encounter: FixtureEncounterView,
  timeZone: string,
): EncounterEditValues {
  return {
    startsAt: resolutionLocalTime(encounter.scheduledStartAt, timeZone),
    homeTeamId: encounter.home.kind === "team" ? encounter.home.teamId : "",
    awayTeamId: encounter.away.kind === "team" ? encounter.away.teamId : "",
    reason: "",
  };
}

/** Sends only what changed, so a schedule edit never rewrites the pairing and vice versa. */
export function validateEncounterEdit(input: {
  readonly values: EncounterEditValues;
  readonly encounter: FixtureEncounterView;
  readonly timeZone: string;
  readonly pairing: readonly EncounterEditTeam[] | null;
  readonly requestId: string;
}): EncounterEditValidation {
  const { encounter, pairing, values } = input;
  const before = encounterEditDefaults(encounter, input.timeZone);
  const startsAt = resolutionInstant(values.startsAt, input.timeZone);
  const reason = values.reason.trim();
  const allowed = new Set(pairing?.map((team) => team.teamId) ?? []);
  const pairingChanged =
    pairing !== null &&
    (values.homeTeamId !== before.homeTeamId || values.awayTeamId !== before.awayTeamId);
  const pairingValid =
    !pairingChanged ||
    (values.homeTeamId !== values.awayTeamId &&
      allowed.has(values.homeTeamId) &&
      allowed.has(values.awayTeamId));
  // The field shows minutes; only a change to what it shows moves the kickoff, so a pairing edit
  // keeps any seconds the stored kickoff has.
  const moved = startsAt !== null && values.startsAt !== before.startsAt;

  const invalid: EncounterEditField[] = [];
  if (startsAt === null) invalid.push("startsAt");
  if (!pairingValid) invalid.push("pairing");
  if (!reason) invalid.push("reason");
  if (invalid.length === 0 && !moved && !pairingChanged) invalid.push("unchanged");
  if (invalid.length > 0 || startsAt === null) return { ok: false, invalid };

  const request: EditFixtureEncounterRequest = { reason, requestId: input.requestId };
  if (moved) request.scheduledStartAt = startsAt;
  if (pairingChanged) {
    request.homeTeamId = values.homeTeamId;
    request.awayTeamId = values.awayTeamId;
  }
  return { ok: true, request };
}
