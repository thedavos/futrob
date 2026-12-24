import type { RawProviderObservation } from "../entities/raw-provider-observation.ts";

export interface RawObservationRepository {
  append(observation: RawProviderObservation): Promise<void>;
  /** Same as `append` for each one, in bounded batches; the first of a repeated key wins. */
  appendMany(observations: readonly RawProviderObservation[]): Promise<void>;
}
