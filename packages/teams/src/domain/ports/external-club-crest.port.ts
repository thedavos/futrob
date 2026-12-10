import type { Result } from "@futrob/shared-kernel";
import type { GameDataProviderKey, ProviderError } from "@futrob/game-data";
import type { ExternalClubIdentity } from "../entities/external-club-connection.ts";

/** Where a connected club's crest comes from: the provider itself, asked by the server. */
export interface ExternalClubCrestSourcePort {
  /** Providers this source can ask; connections to any other provider keep no crest. */
  readonly providerKeys: readonly GameDataProviderKey[];
  /** The provider's crest id for the club, or null when the provider names none. */
  crestAssetIdOf(club: ExternalClubIdentity): Promise<Result<string | null, ProviderError>>;
}

/** How a crest lookup ended, as stored. */
export type ExternalClubCrestAnswer =
  /** The provider answered: its crest id, or null when it names none. */
  | { readonly kind: "answered"; readonly crestAssetId: string | null }
  /** The provider could not be asked or failed; the stored crest stays as it is. */
  | { readonly kind: "unavailable" };

/** A connection due for a crest lookup, as saved when it was listed. */
export interface ExternalClubCrestRequest extends ExternalClubIdentity {
  /** Grows on every save of the connection; a lookup answers only the save it was listed for. */
  readonly revision: number;
}

export interface ExternalClubCrestRepository {
  /**
   * Connections to `providerKeys` that are due: saved since the provider last answered for
   * them, or still without a crest. The first lookup after a save is due at once; a later one
   * when the last is older than `checkedBefore`. Never-checked first.
   */
  listDueForCrestCheck(input: {
    readonly providerKeys: readonly GameDataProviderKey[];
    readonly checkedBefore: Date;
    readonly limit: number;
  }): Promise<readonly ExternalClubCrestRequest[]>;
  /**
   * Records a lookup for `club` only while the connection is still the save it was listed for
   * (same revision, provider, club, edition and platform) and no later lookup was recorded.
   * Returns false, writing nothing, when the answer is stale (the team saved or switched club
   * meanwhile). An answer settles the save; an unavailable provider leaves it due.
   */
  recordCrestCheck(input: {
    readonly club: ExternalClubCrestRequest;
    readonly answer: ExternalClubCrestAnswer;
    readonly checkedAt: Date;
  }): Promise<boolean>;
}
