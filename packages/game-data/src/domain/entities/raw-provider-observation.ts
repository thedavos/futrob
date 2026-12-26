import type { GameDataProviderKey } from "../value-objects/provider-key.ts";

export type ProviderResourceType =
  | "club"
  | "club_members"
  | "match"
  | "leaderboard"
  | "player_stats";

/** Query that returned a payload. The payload alone does not say which club is at home. */
export interface RawObservationIngestionContext {
  readonly externalClubId: string;
  readonly platform: string;
  readonly gameEdition: string;
  readonly matchType: string;
}

export interface RawProviderObservation {
  readonly id: string;
  readonly providerKey: GameDataProviderKey;
  readonly resourceType: ProviderResourceType;
  readonly externalResourceId: string;
  readonly endpointKey: string;
  readonly payloadHash: string;
  readonly storageRef: string;
  readonly payload: unknown;
  readonly observedAt: Date;
  readonly httpStatus: number | null;
  readonly schemaVersion: string;
  /** `null` only for observations stored before it was recorded. */
  readonly ingestionContext: RawObservationIngestionContext | null;
}
