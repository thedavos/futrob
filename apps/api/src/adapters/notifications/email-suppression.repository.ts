import {
  normalizeEmailAddress,
  type EmailSuppressionRepository,
  type RecordEmailWebhookEventCommand,
  type RecordEmailWebhookEventOutcome,
} from "@futrob/notifications";
import type { Pool } from "pg";
import { getPgExecutor, isInPgTransaction } from "@/adapters/persistence/pg-transaction.ts";

/**
 * Postgres ledger for verified email webhooks and local suppression addresses (ADR-0031).
 * `recordWebhookEvent` runs inside a transaction so event deduplication and suppression writes
 * commit or roll back atomically.
 */
export class PostgresEmailSuppressionRepository implements EmailSuppressionRepository {
  constructor(private readonly pool: Pool) {}

  async isSuppressed(email: string): Promise<boolean> {
    const normalized = normalizeEmailAddress(email);
    if (!normalized) return false;
    const result = await getPgExecutor(this.pool).query(
      `SELECT 1 FROM email_suppressions WHERE email = $1`,
      [normalized],
    );
    return result.rows.length > 0;
  }

  async findSuppressedEmails(emails: readonly string[]): Promise<ReadonlySet<string>> {
    const normalized = [...new Set(emails.map(normalizeEmailAddress).filter(Boolean))];
    if (normalized.length === 0) return new Set();
    const result = await getPgExecutor(this.pool).query<{ email: string }>(
      `SELECT email FROM email_suppressions WHERE email = ANY($1::text[])`,
      [normalized],
    );
    return new Set(result.rows.map((row) => row.email));
  }

  async recordWebhookEvent(
    command: RecordEmailWebhookEventCommand,
  ): Promise<RecordEmailWebhookEventOutcome> {
    if (isInPgTransaction()) {
      return this.recordWithExecutor(getPgExecutor(this.pool), command);
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const outcome = await this.recordWithExecutor(client, command);
      await client.query("COMMIT");
      return outcome;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  private async recordWithExecutor(
    executor: Pick<Pool, "query">,
    command: RecordEmailWebhookEventCommand,
  ): Promise<RecordEmailWebhookEventOutcome> {
    const inserted = await executor.query(
      `INSERT INTO email_webhook_events (event_id, provider, event_type, received_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (event_id) DO NOTHING
       RETURNING event_id`,
      [command.eventId, command.provider, command.eventType, command.receivedAt.toISOString()],
    );
    if (inserted.rows.length === 0) {
      return { processed: false, suppressedCount: 0 };
    }
    if (command.suppressions.length === 0) {
      return { processed: true, suppressedCount: 0 };
    }
    await executor.query(
      `INSERT INTO email_suppressions (
         email, reason, source_event_id, provider_message_id, suppressed_at, updated_at
       )
       SELECT email, reason, $4, provider_message_id, $5::timestamptz, $5::timestamptz
       FROM UNNEST($1::text[], $2::text[], $3::text[]) AS input(email, reason, provider_message_id)
       ON CONFLICT (email) DO UPDATE SET
         reason = EXCLUDED.reason,
         source_event_id = EXCLUDED.source_event_id,
         provider_message_id = COALESCE(EXCLUDED.provider_message_id, email_suppressions.provider_message_id),
         updated_at = EXCLUDED.updated_at`,
      [
        command.suppressions.map((entry) => normalizeEmailAddress(entry.email)),
        command.suppressions.map((entry) => entry.reason),
        command.suppressions.map((entry) => entry.providerMessageId),
        command.eventId,
        command.receivedAt.toISOString(),
      ],
    );
    return { processed: true, suppressedCount: command.suppressions.length };
  }
}

/** Process-local suppression list with the same contract as the Postgres adapter. */
export class InMemoryEmailSuppressionRepository implements EmailSuppressionRepository {
  readonly events = new Set<string>();
  readonly suppressed = new Map<
    string,
    {
      readonly reason: string;
      readonly sourceEventId: string;
      readonly providerMessageId: string | null;
      readonly suppressedAt: Date;
      readonly updatedAt: Date;
    }
  >();

  async isSuppressed(email: string): Promise<boolean> {
    const normalized = normalizeEmailAddress(email);
    return Boolean(normalized && this.suppressed.has(normalized));
  }

  async findSuppressedEmails(emails: readonly string[]): Promise<ReadonlySet<string>> {
    const matches = new Set<string>();
    for (const email of emails) {
      const normalized = normalizeEmailAddress(email);
      if (normalized && this.suppressed.has(normalized)) matches.add(normalized);
    }
    return matches;
  }

  async recordWebhookEvent(
    command: RecordEmailWebhookEventCommand,
  ): Promise<RecordEmailWebhookEventOutcome> {
    if (this.events.has(command.eventId)) {
      return { processed: false, suppressedCount: 0 };
    }
    this.events.add(command.eventId);
    for (const entry of command.suppressions) {
      const normalized = normalizeEmailAddress(entry.email);
      if (!normalized) continue;
      const existing = this.suppressed.get(normalized);
      this.suppressed.set(normalized, {
        reason: entry.reason,
        sourceEventId: command.eventId,
        providerMessageId: entry.providerMessageId ?? existing?.providerMessageId ?? null,
        suppressedAt: existing?.suppressedAt ?? command.receivedAt,
        updatedAt: command.receivedAt,
      });
    }
    return { processed: true, suppressedCount: command.suppressions.length };
  }
}
