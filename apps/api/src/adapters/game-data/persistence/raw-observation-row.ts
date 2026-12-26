import type { RawProviderObservation } from "@futrob/game-data";
import { gameDataProviderKeyQuerySchema } from "@futrob/api-contracts";
import { z } from "zod";
import { pgTextSchema, pgTimestampSchema } from "@/adapters/persistence/pg-scalar.ts";

export const providerResourceTypeSchema = z.enum([
  "club",
  "club_members",
  "match",
  "leaderboard",
  "player_stats",
]);

export const ingestionContextSchema = z.object({
  externalClubId: z.string(),
  platform: z.string(),
  gameEdition: z.string(),
  matchType: z.string(),
});

/** JSON read as text, so a payload that is itself a string is not parsed twice. */
const jsonTextSchema = z.string().transform((text, ctx) => {
  try {
    return z.json().parse(JSON.parse(text));
  } catch {
    ctx.addIssue({ code: "custom", message: "Invalid JSON payload" });
    return z.NEVER;
  }
});

export const rawObservationRowSchema = z
  .object({
    id: pgTextSchema,
    provider_key: gameDataProviderKeyQuerySchema,
    resource_type: providerResourceTypeSchema,
    external_resource_id: pgTextSchema,
    endpoint_key: pgTextSchema,
    payload_hash: pgTextSchema,
    storage_ref: pgTextSchema,
    payload_text: jsonTextSchema,
    observed_at: pgTimestampSchema,
    http_status: z.number().int().nullable(),
    schema_version: pgTextSchema,
    ingestion_context: ingestionContextSchema.nullable(),
  })
  .transform((row): RawProviderObservation => ({
    id: row.id,
    providerKey: row.provider_key,
    resourceType: row.resource_type,
    externalResourceId: row.external_resource_id,
    endpointKey: row.endpoint_key,
    payloadHash: row.payload_hash,
    storageRef: row.storage_ref,
    payload: row.payload_text,
    observedAt: row.observed_at,
    httpStatus: row.http_status,
    schemaVersion: row.schema_version,
    ingestionContext: row.ingestion_context,
  }));
