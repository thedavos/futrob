import { TaggedError } from "@futrob/shared-kernel";

/** The archive refused, lost or could not answer a request. */
export class RawObservationArchiveUnavailable extends TaggedError(
  "RawObservationArchiveUnavailable",
)<{
  readonly code: "game_data.raw_archive_unavailable";
  readonly message: string;
  readonly cause?: unknown;
}> {}

/** What the archive returned is not what was written: the inline payloads must stay. */
export class RawObservationArchiveCorrupted extends TaggedError("RawObservationArchiveCorrupted")<{
  readonly code: "game_data.raw_archive_corrupted";
  readonly message: string;
  readonly storageRef: string;
}> {}

export type RawObservationArchiveError =
  | RawObservationArchiveUnavailable
  | RawObservationArchiveCorrupted;
