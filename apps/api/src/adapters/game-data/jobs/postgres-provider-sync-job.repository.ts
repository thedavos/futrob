import type {
  ProviderSyncJob,
  ProviderSyncJobRepository,
  QueuedProviderSyncJob,
} from "@futrob/game-data";
import type { Pool } from "pg";
import { z } from "zod";
import { parseJsonColumn } from "@/adapters/persistence/parse-json-column.ts";
import { pgTextSchema, pgTimestampSchema } from "@/adapters/persistence/pg-scalar.ts";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";

export class PostgresProviderSyncJobRepository implements ProviderSyncJobRepository {
  constructor(private readonly pool: Pool) {}

  async enqueue(job: QueuedProviderSyncJob): Promise<ProviderSyncJob> {
    const executor = getPgExecutor(this.pool);
    const inserted = await executor.query(
      `INSERT INTO provider_sync_jobs (
         id, organization_id, provider_key, kind, input_json, dedupe_key, request_id,
         status, attempt, max_attempts, available_at, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11, $12, $13)
       ON CONFLICT (organization_id, dedupe_key)
         WHERE status IN ('queued', 'running', 'retry_scheduled')
       DO NOTHING
       RETURNING *`,
      [
        job.id,
        job.organizationId,
        job.providerKey,
        job.kind,
        JSON.stringify(job.sync),
        job.dedupeKey,
        job.requestId,
        job.status,
        job.attempt,
        job.maxAttempts,
        job.availableAt.toISOString(),
        job.createdAt.toISOString(),
        job.updatedAt.toISOString(),
      ],
    );
    if (inserted.rows[0]) return rehydrateJob(providerSyncJobRowSchema.parse(inserted.rows[0]));
    const existing = await executor.query(
      `SELECT * FROM provider_sync_jobs
       WHERE organization_id = $1 AND dedupe_key = $2
         AND status IN ('queued', 'running', 'retry_scheduled')`,
      [job.organizationId, job.dedupeKey],
    );
    if (!existing.rows[0]) return this.enqueue(job);
    return rehydrateJob(providerSyncJobRowSchema.parse(existing.rows[0]));
  }

  async findActiveByDedupeKey(
    organizationId: string,
    dedupeKey: string,
  ): Promise<ProviderSyncJob | null> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT * FROM provider_sync_jobs
       WHERE organization_id = $1 AND dedupe_key = $2
         AND status IN ('queued', 'running', 'retry_scheduled')`,
      [organizationId, dedupeKey],
    );
    return result.rows[0] ? rehydrateJob(providerSyncJobRowSchema.parse(result.rows[0])) : null;
  }

  async claimNext(input: Parameters<ProviderSyncJobRepository["claimNext"]>[0]) {
    const result = await getPgExecutor(this.pool).query(
      `WITH claimable AS (
         SELECT id FROM provider_sync_jobs
         WHERE ($4::text IS NULL OR id = $4)
           AND (
             (status IN ('queued', 'retry_scheduled') AND available_at <= $1)
             OR (status = 'running' AND lease_expires_at <= $1)
           )
         ORDER BY created_at ASC
         FOR UPDATE SKIP LOCKED
         LIMIT 1
       )
       UPDATE provider_sync_jobs AS job
       SET status = 'running', attempt = job.attempt + 1, lease_token = $2,
           lease_expires_at = $3, started_at = $1, updated_at = $1,
           available_at = NULL
       FROM claimable
       WHERE job.id = claimable.id
       RETURNING job.*`,
      [input.now.toISOString(), input.leaseToken, input.leaseExpiresAt.toISOString(), input.jobId],
    );
    const job = result.rows[0]
      ? rehydrateJob(providerSyncJobRowSchema.parse(result.rows[0]))
      : null;
    return job?.status === "running" ? job : null;
  }

  async findById(id: string): Promise<ProviderSyncJob | null> {
    const result = await getPgExecutor(this.pool).query(
      "SELECT * FROM provider_sync_jobs WHERE id = $1",
      [id],
    );
    return result.rows[0] ? rehydrateJob(providerSyncJobRowSchema.parse(result.rows[0])) : null;
  }

  async findLatest(input: {
    readonly organizationId: string;
    readonly dedupeKey: string;
  }): Promise<ProviderSyncJob | null> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT * FROM provider_sync_jobs
       WHERE organization_id = $1 AND dedupe_key = $2
       ORDER BY created_at DESC, id DESC
       LIMIT 1`,
      [input.organizationId, input.dedupeKey],
    );
    return result.rows[0] ? rehydrateJob(providerSyncJobRowSchema.parse(result.rows[0])) : null;
  }

  async findLatestMany(input: Parameters<ProviderSyncJobRepository["findLatestMany"]>[0]) {
    if (input.dedupeKeys.length === 0) return [];
    const result = await getPgExecutor(this.pool).query(
      `SELECT latest.*
       FROM unnest($2::text[]) AS requested(dedupe_key)
       CROSS JOIN LATERAL (
         SELECT * FROM provider_sync_jobs AS job
         WHERE job.organization_id = $1 AND job.dedupe_key = requested.dedupe_key
         ORDER BY job.created_at DESC, job.id DESC
         LIMIT 1
       ) AS latest`,
      [input.organizationId, [...new Set(input.dedupeKeys)]],
    );
    const latestByKey = new Map(
      result.rows.map((row) => {
        const job = rehydrateJob(providerSyncJobRowSchema.parse(row));
        return [job.dedupeKey, job] as const;
      }),
    );
    return input.dedupeKeys.map((dedupeKey) => latestByKey.get(dedupeKey) ?? null);
  }

  async recordIngestion(input: Parameters<ProviderSyncJobRepository["recordIngestion"]>[0]) {
    const result = await getPgExecutor(this.pool).query(
      `UPDATE provider_sync_jobs SET ingested_matches_json = $3::jsonb
       WHERE id = $1 AND status = 'running' AND lease_token = $2
         AND ingested_matches_json IS NULL`,
      [input.id, input.leaseToken, JSON.stringify(input.matches)],
    );
    return (result.rowCount ?? 0) === 1;
  }

  succeed(input: Parameters<ProviderSyncJobRepository["succeed"]>[0]) {
    return this.finish(input.id, input.leaseToken, "succeeded", input.completedAt, null);
  }

  async scheduleRetry(input: Parameters<ProviderSyncJobRepository["scheduleRetry"]>[0]) {
    const result = await getPgExecutor(this.pool).query(
      `UPDATE provider_sync_jobs
       SET status = 'retry_scheduled', available_at = $3, last_error_code = $4,
           lease_token = NULL, lease_expires_at = NULL, updated_at = $3
       WHERE id = $1 AND status = 'running' AND lease_token = $2`,
      [input.id, input.leaseToken, input.availableAt.toISOString(), input.lastErrorCode],
    );
    return (result.rowCount ?? 0) === 1;
  }

  moveToDead(input: Parameters<ProviderSyncJobRepository["moveToDead"]>[0]) {
    return this.finish(input.id, input.leaseToken, "dead", input.completedAt, input.lastErrorCode);
  }

  private async finish(
    id: string,
    leaseToken: string,
    status: "succeeded" | "dead",
    completedAt: Date,
    lastErrorCode: string | null,
  ) {
    const result = await getPgExecutor(this.pool).query(
      `UPDATE provider_sync_jobs
       SET status = $3, completed_at = $4, last_error_code = $5,
           lease_token = NULL, lease_expires_at = NULL, updated_at = $4
       WHERE id = $1 AND status = 'running' AND lease_token = $2`,
      [id, leaseToken, status, completedAt.toISOString(), lastErrorCode],
    );
    return (result.rowCount ?? 0) === 1;
  }
}

const recentMatchesSyncSchema = z.object({
  externalClubId: z.string(),
  platform: z.string(),
  gameEdition: z.string(),
  matchType: z.string(),
  maxResultCount: z.number(),
});

const providerSyncJobRowSchema = z.object({
  id: pgTextSchema,
  organization_id: pgTextSchema,
  provider_key: z.enum(["ea-clubs", "manual", "screenshot-ocr"]),
  input_json: z.unknown(),
  ingested_matches_json: z.unknown(),
  dedupe_key: pgTextSchema,
  request_id: pgTextSchema,
  attempt: z.coerce.number(),
  max_attempts: z.coerce.number(),
  created_at: pgTimestampSchema,
  updated_at: pgTimestampSchema,
  status: z.enum(["queued", "retry_scheduled", "running", "succeeded", "dead"]),
  available_at: pgTimestampSchema.nullable().optional(),
  lease_token: pgTextSchema.nullable().optional(),
  lease_expires_at: pgTimestampSchema.nullable().optional(),
  started_at: pgTimestampSchema.nullable().optional(),
  completed_at: pgTimestampSchema.nullable().optional(),
  last_error_code: pgTextSchema.nullable().optional(),
});

type ProviderSyncJobRow = z.infer<typeof providerSyncJobRowSchema>;

const ingestedMatchesSchema = z.array(
  z.object({
    provider: z.object({
      key: z.enum(["ea-clubs", "manual", "screenshot-ocr"]),
      externalMatchId: z.string(),
    }),
    game: z.object({ edition: z.string(), platform: z.string(), mode: z.string() }),
    occurredAt: z.coerce.date(),
    home: z.object({ externalClubId: z.string() }),
    away: z.object({ externalClubId: z.string() }),
  }),
);

function rehydrateJob(row: ProviderSyncJobRow): ProviderSyncJob {
  const parsed = row;
  const base = {
    id: parsed.id,
    organizationId: parsed.organization_id,
    providerKey: parsed.provider_key,
    kind: "recent-matches" as const,
    sync: parseJsonColumn(recentMatchesSyncSchema, parsed.input_json),
    dedupeKey: parsed.dedupe_key,
    requestId: parsed.request_id,
    attempt: parsed.attempt,
    maxAttempts: parsed.max_attempts,
    createdAt: parsed.created_at,
    updatedAt: parsed.updated_at,
    ingestedMatches:
      parsed.ingested_matches_json == null
        ? undefined
        : parseJsonColumn(ingestedMatchesSchema, parsed.ingested_matches_json),
  };
  switch (parsed.status) {
    case "queued":
      return {
        ...base,
        status: "queued",
        availableAt: pgTimestampSchema.parse(parsed.available_at),
      };
    case "retry_scheduled":
      return {
        ...base,
        status: "retry_scheduled",
        availableAt: pgTimestampSchema.parse(parsed.available_at),
        lastErrorCode: pgTextSchema.parse(parsed.last_error_code),
      };
    case "running":
      return {
        ...base,
        status: "running",
        leaseToken: pgTextSchema.parse(parsed.lease_token),
        leaseExpiresAt: pgTimestampSchema.parse(parsed.lease_expires_at),
        startedAt: pgTimestampSchema.parse(parsed.started_at),
      };
    case "succeeded":
      return {
        ...base,
        status: "succeeded",
        completedAt: pgTimestampSchema.parse(parsed.completed_at),
      };
    case "dead":
      return {
        ...base,
        status: "dead",
        completedAt: pgTimestampSchema.parse(parsed.completed_at),
        lastErrorCode: pgTextSchema.parse(parsed.last_error_code),
      };
    default: {
      const _exhaustive: never = parsed.status;
      throw new TypeError(`Unknown provider sync job status: ${String(_exhaustive)}`);
    }
  }
}
