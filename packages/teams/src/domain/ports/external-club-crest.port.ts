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

export interface ExternalClubCrestRepository {
  /**
   * Connections to `providerKeys` never checked since they were last saved, then those still
   * without a crest whose last lookup is older than `checkedBefore`; never-checked first.
   */
  listDueForCrestCheck(input: {
    readonly providerKeys: readonly GameDataProviderKey[];
    readonly checkedBefore: Date;
    readonly limit: number;
  }): Promise<readonly ExternalClubIdentity[]>;
  /**
   * Records a lookup for `club` only while the team is still connected to that same provider,
   * club, edition and platform, and no later lookup was recorded. Returns false, writing
   * nothing, when the answer is stale (the team switched club meanwhile).
   */
  recordCrestCheck(input: {
    readonly club: ExternalClubIdentity;
    readonly answer: ExternalClubCrestAnswer;
    readonly checkedAt: Date;
  }): Promise<boolean>;
}
