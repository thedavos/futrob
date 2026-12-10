import { parseEaCrestAssetId } from "@futrob/ea-clubs";
import type { GetExternalClubUseCase } from "@futrob/game-data";
import { err, ok } from "@futrob/shared-kernel";
import type { ExternalClubCrestSourcePort, ExternalClubIdentity } from "@futrob/teams";

/**
 * A connected club's crest as EA itself names it: `customKit.crestAssetId` from `/clubs/info`,
 * through the game-data provider (and its cache), which is the only EA egress (ADR-0013).
 * `/clubs/info` answers for clubs without matches, and never falls back to the real-team `TEAM`
 * id that match payloads use.
 */
export class GameDataExternalClubCrestSource implements ExternalClubCrestSourcePort {
  readonly providerKeys = ["ea-clubs"] as const;

  constructor(private readonly clubs: Pick<GetExternalClubUseCase, "execute">) {}

  async crestAssetIdOf(club: ExternalClubIdentity) {
    const info = await this.clubs.execute(club.providerKey, {
      externalClubId: club.externalClubId,
      platform: club.platform,
      gameEdition: club.gameEdition,
    });
    if (!info.isOk()) return err(info.error);
    return ok(
      info.value.externalClubId === club.externalClubId
        ? parseEaCrestAssetId(info.value.crestAssetId)
        : null,
    );
  }
}
