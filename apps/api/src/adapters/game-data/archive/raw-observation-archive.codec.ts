import { createHash } from "node:crypto";
import {
  RawObservationArchiveCorrupted,
  type RawObservationArchiveContent,
  type RawObservationArchiveReceipt,
  type RawProviderObservation,
} from "@futrob/game-data";
import { gameDataProviderKeyQuerySchema } from "@futrob/api-contracts";
import { err, ok, type Result } from "@futrob/shared-kernel";
import { z } from "zod";
import {
  ingestionContextSchema,
  providerResourceTypeSchema,
} from "../persistence/raw-observation-row.ts";

/** Changes with the record shape, so a reader can tell formats apart by key. */
const KEY_PREFIX = "raw-provider-observations/v1";

const archivedRecordSchema = z.strictObject({
  id: z.string().min(1),
  providerKey: gameDataProviderKeyQuerySchema,
  resourceType: providerResourceTypeSchema,
  externalResourceId: z.string(),
  endpointKey: z.string(),
  payloadHash: z.string(),
  observedAt: z.iso.datetime(),
  httpStatus: z.number().int().nullable(),
  schemaVersion: z.string(),
  ingestionContext: ingestionContextSchema.nullable(),
  payload: z.json(),
});

export interface RawObservationArtifact extends RawObservationArchiveReceipt {
  readonly body: string;
}

/**
 * One JSON object per line with a fixed field order. Payloads come from `jsonb`, which already
 * normalizes key order, so the same batch always gives the same bytes and the same key.
 */
export function encodeRawObservations(
  observations: readonly RawProviderObservation[],
): RawObservationArtifact {
  const body = observations
    .map(
      (observation) =>
        `${JSON.stringify({
          id: observation.id,
          providerKey: observation.providerKey,
          resourceType: observation.resourceType,
          externalResourceId: observation.externalResourceId,
          endpointKey: observation.endpointKey,
          payloadHash: observation.payloadHash,
          observedAt: observation.observedAt.toISOString(),
          httpStatus: observation.httpStatus,
          schemaVersion: observation.schemaVersion,
          ingestionContext: observation.ingestionContext && {
            externalClubId: observation.ingestionContext.externalClubId,
            platform: observation.ingestionContext.platform,
            gameEdition: observation.ingestionContext.gameEdition,
            matchType: observation.ingestionContext.matchType,
          },
          payload: observation.payload,
        })}\n`,
    )
    .join("");
  const sha256 = sha256Hex(body);
  return {
    body,
    sha256,
    recordCount: observations.length,
    storageRef: `${KEY_PREFIX}/${sha256}.jsonl`,
  };
}

/**
 * Parses stored bytes back into observations whose `storageRef` is the artifact. The key names the
 * digest, so an artifact can be verified years later without any other record of the write.
 */
export function decodeRawObservations(
  storageRef: string,
  body: string,
): Result<RawObservationArchiveContent, RawObservationArchiveCorrupted> {
  const sha256 = sha256Hex(body);
  if (storageRef !== `${KEY_PREFIX}/${sha256}.jsonl`) {
    return err(corrupted(storageRef, "The archived bytes do not match the digest in their key"));
  }
  const observations: RawProviderObservation[] = [];
  for (const line of body.split("\n")) {
    if (line === "") continue;
    const record = parseRecord(line);
    if (!record) return err(corrupted(storageRef, "An archived record could not be parsed"));
    observations.push({ ...record, storageRef, observedAt: new Date(record.observedAt) });
  }
  return ok({ storageRef, sha256, recordCount: observations.length, observations });
}

function parseRecord(line: string): z.infer<typeof archivedRecordSchema> | null {
  try {
    return archivedRecordSchema.parse(JSON.parse(line));
  } catch {
    return null;
  }
}

function corrupted(storageRef: string, message: string): RawObservationArchiveCorrupted {
  return new RawObservationArchiveCorrupted({
    code: "game_data.raw_archive_corrupted",
    message,
    storageRef,
  });
}

function sha256Hex(body: string): string {
  return createHash("sha256").update(body, "utf8").digest("hex");
}
