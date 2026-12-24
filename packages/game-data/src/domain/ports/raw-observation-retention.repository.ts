import type { RawProviderObservation } from "../entities/raw-provider-observation.ts";

/** Moves payloads out of the operational store once an archive holds them. */
export interface RawObservationRetentionRepository {
  /** Oldest first, only observations whose payload is still stored inline. */
  listInlineObservedBefore(input: {
    readonly observedBefore: Date;
    readonly limit: number;
  }): Promise<readonly RawProviderObservation[]>;
  /**
   * Points each observation at its archive artifact and drops the inline payload. The row stays,
   * so its idempotency key keeps rejecting the same content. Returns how many changed; an
   * observation another run already archived does not.
   */
  markArchived(input: {
    readonly observationIds: readonly string[];
    readonly storageRef: string;
  }): Promise<number>;
}
