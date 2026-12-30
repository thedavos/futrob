import type { CompetitionId, GamePlatform, OrganizationId } from "@futrob/shared-kernel";

export interface CompetitionPlatformReader {
  /** The platform the competition is played on, or `null` when it does not exist. */
  findPlatform(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
  ): Promise<GamePlatform | null>;
}
