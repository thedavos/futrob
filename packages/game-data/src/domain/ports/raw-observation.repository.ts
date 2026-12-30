import type { RawProviderObservation } from "../entities/raw-provider-observation.ts";

export interface RawObservationRepository {
  /** Appends in bounded batches; the first of a repeated key wins. */
  appendMany(observations: readonly RawProviderObservation[]): Promise<void>;
}
