import type { Pool } from "pg";
import { z } from "zod";
import { parseJsonColumn } from "@/adapters/persistence/parse-json-column.ts";
import { pgTimestampSchema } from "@/adapters/persistence/pg-scalar.ts";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";

export interface ProviderCacheEntry<T> {
  readonly value: T;
  readonly freshUntil: Date;
  readonly staleUntil: Date;
}

export interface ProviderCacheWriteInput<T> {
  readonly key: string;
  readonly providerKey: string;
  readonly operation: string;
  readonly value: T;
  readonly freshUntil: Date;
  readonly staleUntil: Date;
  readonly token: string;
  readonly now: Date;
}

export interface ProviderResponseCache {
  read(key: string): Promise<ProviderCacheEntry<unknown> | null>;
  /** Refused while another refresh holds the lease or the stored entry is still fresh. */
  tryAcquireRefresh(input: {
    readonly key: string;
    readonly providerKey: string;
    readonly operation: string;
    readonly token: string;
    readonly now: Date;
    readonly leaseExpiresAt: Date;
  }): Promise<boolean>;
  write<T>(input: ProviderCacheWriteInput<T>): Promise<void>;
  release(key: string, token: string): Promise<void>;
}

export class InMemoryProviderResponseCache implements ProviderResponseCache {
  private readonly entries = new Map<string, ProviderCacheEntry<unknown>>();
  private readonly leases = new Map<string, { token: string; expiresAt: Date }>();

  read(key: string): Promise<ProviderCacheEntry<unknown> | null> {
    return Promise.resolve(this.entries.get(key) ?? null);
  }

  tryAcquireRefresh(
    input: Parameters<ProviderResponseCache["tryAcquireRefresh"]>[0],
  ): Promise<boolean> {
    const lease = this.leases.get(input.key);
    if (lease && lease.expiresAt > input.now) return Promise.resolve(false);
    const entry = this.entries.get(input.key);
    if (entry && entry.freshUntil > input.now) return Promise.resolve(false);
    this.leases.set(input.key, { token: input.token, expiresAt: input.leaseExpiresAt });
    return Promise.resolve(true);
  }

  write(input: ProviderCacheWriteInput<unknown>): Promise<void> {
    const lease = this.leases.get(input.key);
    if (!lease || lease.token !== input.token) return Promise.resolve();
    this.entries.set(input.key, {
      value: input.value,
      freshUntil: input.freshUntil,
      staleUntil: input.staleUntil,
    });
    this.leases.delete(input.key);
    return Promise.resolve();
  }

  release(key: string, token: string): Promise<void> {
    if (this.leases.get(key)?.token === token) this.leases.delete(key);
    return Promise.resolve();
  }
}

export class PostgresProviderResponseCache implements ProviderResponseCache {
  constructor(private readonly pool: Pool) {}

  async purgeExpiredProfiles(now: Date, batchSize = 500): Promise<number> {
    const result = await this.pool.query(
      `WITH expired AS (
         SELECT cache_key FROM provider_response_cache
         WHERE provider_key = 'ea-clubs' AND operation = 'profile-matches'
           AND (fresh_until IS NULL OR fresh_until <= $1)
           AND (refresh_token IS NULL OR refresh_lease_expires_at <= $1)
         ORDER BY fresh_until NULLS FIRST
         LIMIT $2 FOR UPDATE SKIP LOCKED
       )
       DELETE FROM provider_response_cache AS cache
       USING expired WHERE cache.cache_key = expired.cache_key`,
      [now.toISOString(), batchSize],
    );
    return result.rowCount ?? 0;
  }

  /**
   * Deletes one bounded batch of entries nothing can serve any more: past `stale_until`, or left
   * without a value by a refresh that never finished. A live refresh lease protects its row, and
   * `SKIP LOCKED` leaves the ones another session holds for a later run. The expression matches
   * `provider_response_cache_purge_index`, so a batch reads expired rows and not the whole cache.
   */
  async purgeExpired(input: { readonly now: Date; readonly batchSize: number }): Promise<number> {
    const result = await this.pool.query(
      `WITH expired AS (
         SELECT cache_key FROM provider_response_cache
         WHERE COALESCE(stale_until, '-infinity'::timestamptz) <= $1
           AND (refresh_token IS NULL OR refresh_lease_expires_at <= $1)
         ORDER BY COALESCE(stale_until, '-infinity'::timestamptz)
         LIMIT $2 FOR UPDATE SKIP LOCKED
       )
       DELETE FROM provider_response_cache
       WHERE cache_key = ANY (ARRAY(SELECT cache_key FROM expired))`,
      [input.now.toISOString(), input.batchSize],
    );
    return result.rowCount ?? 0;
  }

  async read(key: string): Promise<ProviderCacheEntry<unknown> | null> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT value_json, fresh_until, stale_until
       FROM provider_response_cache
       WHERE cache_key = $1 AND value_json IS NOT NULL`,
      [key],
    );
    const row = result.rows[0];
    if (!row) return null;
    const parsed = z
      .object({
        value_json: z.unknown(),
        fresh_until: pgTimestampSchema,
        stale_until: pgTimestampSchema,
      })
      .parse(row);
    return {
      value: parseJsonColumn(z.unknown(), parsed.value_json),
      freshUntil: parsed.fresh_until,
      staleUntil: parsed.stale_until,
    };
  }

  async tryAcquireRefresh(
    input: Parameters<ProviderResponseCache["tryAcquireRefresh"]>[0],
  ): Promise<boolean> {
    const result = await getPgExecutor(this.pool).query(
      `INSERT INTO provider_response_cache (
         cache_key, provider_key, operation, refresh_token, refresh_lease_expires_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (cache_key) DO UPDATE SET
         refresh_token = EXCLUDED.refresh_token,
         refresh_lease_expires_at = EXCLUDED.refresh_lease_expires_at,
         updated_at = EXCLUDED.updated_at
       WHERE (provider_response_cache.refresh_token IS NULL
              OR provider_response_cache.refresh_lease_expires_at <= $6)
         AND (provider_response_cache.fresh_until IS NULL
              OR provider_response_cache.fresh_until <= $6)
       RETURNING cache_key`,
      [
        input.key,
        input.providerKey,
        input.operation,
        input.token,
        input.leaseExpiresAt.toISOString(),
        input.now.toISOString(),
      ],
    );
    return (result.rowCount ?? 0) === 1;
  }

  async write(input: ProviderCacheWriteInput<unknown>): Promise<void> {
    await getPgExecutor(this.pool).query(
      `UPDATE provider_response_cache
       SET value_json = $3::jsonb, fresh_until = $4, stale_until = $5,
           refresh_token = NULL, refresh_lease_expires_at = NULL, updated_at = $6
       WHERE cache_key = $1 AND refresh_token = $2`,
      [
        input.key,
        input.token,
        JSON.stringify(input.value),
        input.freshUntil.toISOString(),
        input.staleUntil.toISOString(),
        input.now.toISOString(),
      ],
    );
  }

  async release(key: string, token: string): Promise<void> {
    await getPgExecutor(this.pool).query(
      `UPDATE provider_response_cache
       SET refresh_token = NULL, refresh_lease_expires_at = NULL
       WHERE cache_key = $1 AND refresh_token = $2`,
      [key, token],
    );
  }
}
