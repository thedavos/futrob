import type { CompetitionId, OrganizationId } from "@futrob/shared-kernel";
import type { CompetitionResultSource } from "../value-objects/competition-result-source.ts";

export interface CompetitionRef {
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
}

/**
 * Tells other contexts where competitions take their results from (ADR-0035), so none of
 * them reads the competitions table. Unknown competitions are absent from the map.
 */
export interface CompetitionResultSourceReader {
  findResultSources(
    refs: readonly CompetitionRef[],
  ): Promise<ReadonlyMap<CompetitionId, CompetitionResultSource>>;
}
