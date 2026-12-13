import type { CompetitionId, EncounterId, OrganizationId } from "@futrob/shared-kernel";
import type { OfficialResult, OfficialResultScoreSummary } from "../entities/official-result.ts";

/**
 * Cross-BC read model for official results, including voided rows.
 * Statistics projection looks up by id or latest revision of any status.
 */
export interface OfficialResultReaderPort {
  getApprovedByEncounter(encounterId: EncounterId): Promise<OfficialResult | null>;
  getLatestByEncounter(encounterId: EncounterId): Promise<OfficialResult | null>;
  getById(officialResultId: string): Promise<OfficialResult | null>;
  listByCompetition(
    competitionId: CompetitionId,
    organizationId?: OrganizationId,
  ): Promise<OfficialResult[]>;
  /** Approved summaries by default. Request voided revisions to check the latest status first. */
  listScoresByCompetition(
    competitionId: CompetitionId,
    organizationId?: OrganizationId,
    options?: { readonly includeVoided: boolean },
  ): Promise<OfficialResultScoreSummary[]>;
  listScoresByEncounters?(
    competitionId: CompetitionId,
    encounterIds: readonly EncounterId[],
    organizationId?: OrganizationId,
  ): Promise<OfficialResultScoreSummary[]>;
}
