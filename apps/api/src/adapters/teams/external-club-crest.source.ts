import { parseEaCrestAssetId } from "@futrob/ea-clubs";
import type { GameDataProviderPort } from "@futrob/game-data";
import { err, ok } from "@futrob/shared-kernel";
import type { ExternalClubCrestSourcePort, ExternalClubIdentity } from "@futrob/teams";

/**
 * A connected club's crest as EA itself names it now: `customKit.crestAssetId` from a live
 * `/clubs/info` answer of the EA adapter (the only EA egress, ADR-0013). It is wired to the
 * uncached adapter on purpose: the response cache answers a failed refresh with a stale entry,
 * which would turn an EA failure into a crest. `/clubs/info` answers for clubs without matches,
 * and never falls back to the real-team `TEAM` id that match payloads use.
 */
export class GameDataExternalClubCrestSource implements ExternalClubCrestSourcePort {
  readonly providerKeys: ExternalClubCrestSourcePort["providerKeys"];

  constructor(private readonly provider: Pick<GameDataProviderPort, "key" | "getClubInfo">) {
    this.providerKeys = [provider.key];
  }

  async crestAssetIdOf(club: ExternalClubIdentity) {
    const info = await this.provider.getClubInfo({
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
