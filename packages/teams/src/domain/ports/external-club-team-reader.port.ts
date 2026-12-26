import type { GameDataProviderKey } from "@futrob/game-data";
import type { OrganizationId, TeamId } from "@futrob/shared-kernel";

export interface ExternalClubTeamReaderPort {
  /**
   * The organization's teams connected to each of these clubs, in team id order.
   * A club that no team is connected to has no entry.
   */
  listTeamIdsByClub(input: {
    readonly organizationId: OrganizationId;
    readonly providerKey: GameDataProviderKey;
    readonly externalClubIds: readonly string[];
    readonly gameEdition: string;
    readonly platform: string;
  }): Promise<ReadonlyMap<string, readonly TeamId[]>>;
}
