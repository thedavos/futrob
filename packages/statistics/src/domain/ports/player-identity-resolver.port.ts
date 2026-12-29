export type PlayerIdentityResolution =
  | {
      readonly status: "matched";
      readonly playerProfileId: string;
      readonly gameAccountId: string;
    }
  | { readonly status: "unmatched" }
  | { readonly status: "ambiguous" };

export interface PlayerIdentityQuery {
  readonly externalPlayerId: string;
  /** Name the provider shows for the player: the identifier the player declares (DEC-073). */
  readonly displayName: string;
  readonly platform: string;
  readonly gameEdition: string;
  readonly organizationId?: string;
  readonly competitionId?: string;
  readonly teamId?: string;
}

export interface PlayerIdentityResolverPort {
  /**
   * Resolves the players of one official result together, so the adapter reads rosters and
   * accounts once for all of them (#403). Each resolution is the one its query would get
   * alone, in the same order.
   */
  resolveMany(
    queries: readonly PlayerIdentityQuery[],
  ): Promise<readonly PlayerIdentityResolution[]>;
}
