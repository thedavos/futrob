import {
  RawObservationArchiveUnavailable,
  type RawObservationArchiveContent,
  type RawObservationArchiveError,
  type RawObservationArchivePort,
  type RawObservationArchiveReceipt,
  type RawProviderObservation,
} from "@futrob/game-data";
import { err, ok, type Result } from "@futrob/shared-kernel";
import { decodeRawObservations, encodeRawObservations } from "./raw-observation-archive.codec.ts";

/** Test archive with the real artifact format. `artifacts` is open so a test can damage one. */
export class InMemoryRawObservationArchive implements RawObservationArchivePort {
  readonly artifacts = new Map<string, string>();

  write(
    observations: readonly RawProviderObservation[],
  ): Promise<Result<RawObservationArchiveReceipt, RawObservationArchiveError>> {
    const { body, ...receipt } = encodeRawObservations(observations);
    this.artifacts.set(receipt.storageRef, body);
    return Promise.resolve(ok(receipt));
  }

  read(
    storageRef: string,
  ): Promise<Result<RawObservationArchiveContent, RawObservationArchiveError>> {
    const body = this.artifacts.get(storageRef);
    if (body === undefined) {
      return Promise.resolve(
        err(
          new RawObservationArchiveUnavailable({
            code: "game_data.raw_archive_unavailable",
            message: "The archive has no such artifact",
          }),
        ),
      );
    }
    return Promise.resolve(decodeRawObservations(storageRef, body));
  }
}
