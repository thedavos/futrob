import type { GameDataProviderKey } from "../value-objects/provider-key.ts";

export interface ExternalClub {
  readonly providerKey: GameDataProviderKey;
  readonly externalClubId: string;
  readonly name: string;
  readonly platform: string;
  readonly gameEdition: string;
  readonly imageUrl: string | null;
  /**
   * The provider's own crest id for the club, read server side from the provider (EA
   * `/clubs/info` `customKit.crestAssetId`); null when the provider names none. Never taken from
   * user input, so it is the only crest the public portal may publish (ADR-0024).
   */
  readonly crestAssetId: string | null;
}
