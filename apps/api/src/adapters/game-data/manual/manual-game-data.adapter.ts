import { err, type Result } from "@futrob/shared-kernel";
import {
  UnsupportedGameDataOperation,
  type ExternalClub,
  type ProviderMatch,
  type GameDataProviderPort,
  type GetExternalClubInput,
  type GetRecentMatchesInput,
  type ProviderError,
  type SearchExternalClubsInput,
} from "@futrob/game-data";

/**
 * Manual results have no provider to poll: people push them per Encounter through
 * `CaptureManualMatchesUseCase`. The adapter keeps the `manual` key registered and refuses
 * every club-based read.
 */
export class ManualGameDataAdapter implements GameDataProviderPort {
  readonly key = "manual" as const;

  readonly capabilities = {
    searchClubs: false,
    getClubInfo: false,
    getRecentMatches: false,
    getPlayerStats: false,
    getTeamStats: false,
  } as const;

  async searchClubs(
    _input: SearchExternalClubsInput,
  ): Promise<Result<ExternalClub[], ProviderError>> {
    return unsupported("club search");
  }

  async getClubInfo(_input: GetExternalClubInput): Promise<Result<ExternalClub, ProviderError>> {
    return unsupported("club info");
  }

  async getRecentMatches(
    _input: GetRecentMatchesInput,
  ): Promise<Result<ProviderMatch[], ProviderError>> {
    return unsupported("recent matches of a club; capture results per Encounter");
  }
}

function unsupported(operation: string) {
  return err(
    new UnsupportedGameDataOperation({
      code: "game_data.unsupported_operation",
      message: `Manual provider does not support ${operation}`,
    }),
  );
}
