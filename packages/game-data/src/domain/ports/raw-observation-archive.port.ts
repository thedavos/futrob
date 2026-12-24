import type { Result } from "@futrob/shared-kernel";
import type { RawProviderObservation } from "../entities/raw-provider-observation.ts";
import type { RawObservationArchiveError } from "../errors/raw-observation-archive.errors.ts";

/** Identity of one artifact: canonical JSONL, one observation per line. */
export interface RawObservationArchiveReceipt {
  readonly storageRef: string;
  /** SHA-256 of the artifact's bytes, as 64 lowercase hexadecimal digits. */
  readonly sha256: string;
  readonly recordCount: number;
}

export interface RawObservationArchiveContent extends RawObservationArchiveReceipt {
  readonly observations: readonly RawProviderObservation[];
}

/** Long-term store of raw observations (NFR-04), private to `game-data`. */
export interface RawObservationArchivePort {
  /** Repeating a batch writes the same artifact under the same `storageRef`. */
  write(
    observations: readonly RawProviderObservation[],
  ): Promise<Result<RawObservationArchiveReceipt, RawObservationArchiveError>>;
  /**
   * Reads an artifact back. Digest and count are recomputed from the bytes the archive returned,
   * never echoed from the write; a missing or unreadable artifact is an error.
   */
  read(
    storageRef: string,
  ): Promise<Result<RawObservationArchiveContent, RawObservationArchiveError>>;
}
