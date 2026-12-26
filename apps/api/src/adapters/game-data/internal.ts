/** Private adapter surface for the composition root only (`src/di`). */
export { EaClubsGameDataAdapter } from "./ea-clubs/ea-clubs-game-data.adapter.ts";
export { ManualGameDataAdapter } from "./manual/manual-game-data.adapter.ts";
export {
  InMemoryManualMatchCaptureRepository,
  PostgresManualMatchCaptureRepository,
} from "./manual/manual-match-capture.repositories.ts";
export { InMemoryGameDataProviderRegistry } from "./registry/in-memory-provider-registry.adapter.ts";
export {
  InMemoryProviderMatchRepository,
  InMemoryRawObservationRepository,
} from "./persistence/in-memory.repository.ts";
export { PostgresProviderMatchRepository } from "./persistence/postgres.repository.ts";
export { PostgresRawObservationRepository } from "./persistence/postgres-raw-observation.repository.ts";
