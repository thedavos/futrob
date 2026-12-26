import type { ExternalReference } from "@futrob/game-data";
import type { EncounterScheduleSnapshot } from "../ports/encounter-reader.port.ts";

/** An Encounter takes its results from one source: captured by hand or synced (ADR-0035). */
export function acceptsCandidateFrom(
  encounter: Pick<EncounterScheduleSnapshot, "acceptsProviderMatches">,
  providerKey: ExternalReference["providerKey"],
): boolean {
  return (providerKey === "manual") !== encounter.acceptsProviderMatches;
}
