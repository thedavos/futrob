import {
  RawObservationArchiveUnavailable,
  type RawObservationArchiveContent,
  type RawObservationArchiveError,
  type RawObservationArchivePort,
  type RawObservationArchiveReceipt,
  type RawProviderObservation,
} from "@futrob/game-data";
import { err, ok, type Result } from "@futrob/shared-kernel";
import { AwsClient } from "aws4fetch";
import { decodeRawObservations, encodeRawObservations } from "./raw-observation-archive.codec.ts";

export type R2ArchiveSettings = Readonly<{
  /** S3 API origin of the account, `https://<account-id>.r2.cloudflarestorage.com`. */
  endpoint: string;
  /** Private bucket: never the media bucket the web Worker serves. */
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}>;

const REQUEST_TIMEOUT_MS = 30_000;

/** Archive in R2 through its S3 API, because `apps/api` runs on Node without Worker bindings. */
export class R2RawObservationArchive implements RawObservationArchivePort {
  private readonly signer: AwsClient;

  constructor(
    private readonly deps: Readonly<{
      settings: R2ArchiveSettings;
      fetcher: typeof fetch;
      timeoutMs?: number;
    }>,
  ) {
    this.signer = new AwsClient({
      accessKeyId: deps.settings.accessKeyId,
      secretAccessKey: deps.settings.secretAccessKey,
      service: "s3",
      region: "auto",
    });
  }

  async write(
    observations: readonly RawProviderObservation[],
  ): Promise<Result<RawObservationArchiveReceipt, RawObservationArchiveError>> {
    const { body, ...receipt } = encodeRawObservations(observations);
    const stored = await this.request(receipt.storageRef, {
      method: "PUT",
      body,
      headers: {
        "content-type": "application/x-ndjson",
        // Signed, so R2 rejects a body that arrives altered.
        "x-amz-content-sha256": receipt.sha256,
      },
    });
    return stored.isOk() ? ok(receipt) : err(stored.error);
  }

  async read(
    storageRef: string,
  ): Promise<Result<RawObservationArchiveContent, RawObservationArchiveError>> {
    const stored = await this.request(storageRef, { method: "GET" });
    return stored.isOk() ? decodeRawObservations(storageRef, stored.value) : err(stored.error);
  }

  private async request(
    storageRef: string,
    init: RequestInit,
  ): Promise<Result<string, RawObservationArchiveUnavailable>> {
    const { endpoint, bucket } = this.deps.settings;
    const method = init.method ?? "GET";
    try {
      const signed = await this.signer.sign(`${endpoint}/${bucket}/${storageRef}`, init);
      const response = await this.deps.fetcher(signed, {
        signal: AbortSignal.timeout(this.deps.timeoutMs ?? REQUEST_TIMEOUT_MS),
      });
      const text = await response.text();
      if (response.ok) return ok(text);
      return err(unavailable(`The archive answered ${response.status} to ${method}`));
    } catch (cause) {
      return err(unavailable(`The archive did not complete ${method}`, cause));
    }
  }
}

function unavailable(message: string, cause?: unknown): RawObservationArchiveUnavailable {
  return new RawObservationArchiveUnavailable({
    code: "game_data.raw_archive_unavailable",
    message,
    cause,
  });
}
