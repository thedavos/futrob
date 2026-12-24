import { addDays, err, ok, type ClockPort, type Result } from "@futrob/shared-kernel";
import type { RawProviderObservation } from "../../domain/entities/raw-provider-observation.ts";
import {
  RawObservationArchiveCorrupted,
  type RawObservationArchiveError,
} from "../../domain/errors/raw-observation-archive.errors.ts";
import type {
  RawObservationArchiveContent,
  RawObservationArchivePort,
  RawObservationArchiveReceipt,
} from "../../domain/ports/raw-observation-archive.port.ts";
import type { RawObservationRetentionRepository } from "../../domain/ports/raw-observation-retention.repository.ts";

export const RAW_OBSERVATION_RETENTION_DAYS = 30;
export const RAW_OBSERVATION_ARCHIVE_BATCH_SIZE = 100;
export const RAW_OBSERVATION_ARCHIVE_MAX_BATCHES = 20;

export interface ArchiveRawProviderObservationsResult {
  readonly archived: number;
  readonly batches: number;
}

/**
 * Moves payloads older than the retention window to the archive (NFR-04). Each batch is written,
 * read back and compared before its inline payloads are dropped; the first failure stops the run
 * with that batch intact. Runs may overlap: artifacts are content-addressed and an observation is
 * only marked once.
 */
export class ArchiveRawProviderObservationsUseCase {
  constructor(
    private readonly deps: {
      readonly observations: RawObservationRetentionRepository;
      readonly archive: RawObservationArchivePort;
      readonly clock: ClockPort;
      readonly retentionDays?: number;
      readonly batchSize?: number;
      readonly maxBatches?: number;
    },
  ) {}

  /** `shouldStop` is asked before each batch, so a shutdown does not start another one. */
  async execute(
    shouldStop: () => boolean = () => false,
  ): Promise<Result<ArchiveRawProviderObservationsResult, RawObservationArchiveError>> {
    const retentionDays = this.deps.retentionDays ?? RAW_OBSERVATION_RETENTION_DAYS;
    const batchSize = this.deps.batchSize ?? RAW_OBSERVATION_ARCHIVE_BATCH_SIZE;
    const maxBatches = this.deps.maxBatches ?? RAW_OBSERVATION_ARCHIVE_MAX_BATCHES;
    const observedBefore = addDays(this.deps.clock.now(), -retentionDays);
    let archived = 0;
    let batches = 0;
    while (batches < maxBatches && !shouldStop()) {
      const batch = await this.deps.observations.listInlineObservedBefore({
        observedBefore,
        limit: batchSize,
      });
      if (batch.length === 0) break;

      const written = await this.deps.archive.write(batch);
      if (!written.isOk()) return err(written.error);
      const stored = await this.deps.archive.read(written.value.storageRef);
      if (!stored.isOk()) return err(stored.error);
      if (!matchesBatch(batch, written.value, stored.value)) {
        return err(
          new RawObservationArchiveCorrupted({
            code: "game_data.raw_archive_corrupted",
            message: "The archived observations do not match the batch that was written",
            storageRef: written.value.storageRef,
          }),
        );
      }

      archived += await this.deps.observations.markArchived({
        observationIds: batch.map((observation) => observation.id),
        storageRef: written.value.storageRef,
      });
      batches += 1;
      if (batch.length < batchSize) break;
    }
    return ok({ archived, batches });
  }
}

function matchesBatch(
  batch: readonly RawProviderObservation[],
  written: RawObservationArchiveReceipt,
  stored: RawObservationArchiveContent,
): boolean {
  return (
    stored.sha256 === written.sha256 &&
    stored.recordCount === batch.length &&
    stored.observations.length === batch.length &&
    batch.every((observation, index) => {
      const copy = stored.observations[index];
      return copy?.id === observation.id && copy.payloadHash === observation.payloadHash;
    })
  );
}
