import type {
  RawObservationRepository,
  RawObservationRetentionRepository,
  RawProviderObservation,
} from "@futrob/game-data";
import type { Pool } from "pg";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";
import { inBatches, uniqueInKeyOrder } from "@/adapters/persistence/write-batches.ts";
import { rawObservationRowSchema } from "./raw-observation-row.ts";

export class PostgresRawObservationRepository
  implements RawObservationRepository, RawObservationRetentionRepository
{
  constructor(private readonly pool: Pool) {}

  append(observation: RawProviderObservation): Promise<void> {
    return this.appendMany([observation]);
  }

  async appendMany(observations: readonly RawProviderObservation[]): Promise<void> {
    // DO NOTHING keeps the first observation of a key, so a repeated one here must too.
    const unique = uniqueInKeyOrder(observations, idempotencyKey, "first");
    for (const batch of inBatches(unique)) {
      await getPgExecutor(this.pool).query(
        `INSERT INTO raw_provider_observations (
           id, provider_key, resource_type, external_resource_id, endpoint_key,
           payload_hash, storage_ref, payload_json, observed_at, http_status, schema_version,
           ingestion_context
         )
         SELECT id, provider_key, resource_type, external_resource_id, endpoint_key,
                payload_hash, storage_ref, payload_json::jsonb, observed_at, http_status,
                schema_version, ingestion_context::jsonb
         FROM UNNEST(
           $1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[],
           $8::text[], $9::timestamptz[], $10::int[], $11::text[], $12::text[]
         ) AS input(
           id, provider_key, resource_type, external_resource_id, endpoint_key,
           payload_hash, storage_ref, payload_json, observed_at, http_status, schema_version,
           ingestion_context
         )
         ON CONFLICT (provider_key, resource_type, external_resource_id, payload_hash)
         DO NOTHING`,
        [
          batch.map((row) => row.id),
          batch.map((row) => row.providerKey),
          batch.map((row) => row.resourceType),
          batch.map((row) => row.externalResourceId),
          batch.map((row) => row.endpointKey),
          batch.map((row) => row.payloadHash),
          batch.map((row) => row.storageRef),
          batch.map((row) => JSON.stringify(row.payload)),
          batch.map((row) => row.observedAt.toISOString()),
          batch.map((row) => row.httpStatus),
          batch.map((row) => row.schemaVersion),
          batch.map((row) => row.ingestionContext && JSON.stringify(row.ingestionContext)),
        ],
      );
    }
  }

  async listInlineObservedBefore(input: {
    readonly observedBefore: Date;
    readonly limit: number;
  }): Promise<readonly RawProviderObservation[]> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT id, provider_key, resource_type, external_resource_id, endpoint_key, payload_hash,
              storage_ref, payload_json::text AS payload_text, observed_at, http_status,
              schema_version, ingestion_context
       FROM raw_provider_observations
       WHERE payload_json IS NOT NULL AND observed_at < $1
       ORDER BY observed_at, id
       LIMIT $2`,
      [input.observedBefore.toISOString(), input.limit],
    );
    return result.rows.map((row) => rawObservationRowSchema.parse(row));
  }

  async markArchived(input: {
    readonly observationIds: readonly string[];
    readonly storageRef: string;
  }): Promise<number> {
    const result = await getPgExecutor(this.pool).query(
      `UPDATE raw_provider_observations
       SET storage_ref = $2, payload_json = NULL
       WHERE id = ANY($1::text[]) AND payload_json IS NOT NULL`,
      [input.observationIds, input.storageRef],
    );
    return result.rowCount ?? 0;
  }
}

function idempotencyKey(row: RawProviderObservation): string {
  return JSON.stringify([
    row.providerKey,
    row.resourceType,
    row.externalResourceId,
    row.payloadHash,
  ]);
}
