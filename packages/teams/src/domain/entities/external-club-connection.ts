import type { TeamId } from "@futrob/shared-kernel";
import type { GameDataProviderKey } from "@futrob/game-data";

/** Which provider club a team is connected to: what a provider answer must still match. */
export interface ExternalClubIdentity {
  readonly teamId: TeamId;
  readonly providerKey: GameDataProviderKey;
  readonly externalClubId: string;
  readonly gameEdition: string;
  readonly platform: string;
}

export interface ExternalClubConnection extends ExternalClubIdentity {
  readonly externalClubName: string;
  /**
   * The provider's crest id for this club, read by the server from the provider after the club
   * was connected. Null until then, when the provider names none, and right after the team
   * switches club. Never taken from a member's input (ADR-0024).
   */
  readonly crestAssetId: string | null;
}

/** What a captain declares when connecting a club; the crest is never part of it. */
export type ExternalClubConnectionDraft = Omit<ExternalClubConnection, "crestAssetId">;

/** Same provider, club, edition and platform: a crest verified for one is valid for the other. */
export function isSameExternalClub(
  left: Omit<ExternalClubIdentity, "teamId">,
  right: Omit<ExternalClubIdentity, "teamId">,
): boolean {
  return (
    left.providerKey === right.providerKey &&
    left.externalClubId === right.externalClubId &&
    left.gameEdition === right.gameEdition &&
    left.platform === right.platform
  );
}
