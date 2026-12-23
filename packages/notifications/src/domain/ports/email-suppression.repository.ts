import type { EmailSuppressionReason } from "../entities/email-suppression.ts";

export interface EmailSuppressionEntry {
  readonly email: string;
  readonly reason: EmailSuppressionReason;
  readonly providerMessageId: string | null;
}

export interface RecordEmailWebhookEventCommand {
  readonly eventId: string;
  readonly provider: string;
  readonly eventType: string;
  readonly receivedAt: Date;
  readonly suppressions: readonly EmailSuppressionEntry[];
}

export interface RecordEmailWebhookEventOutcome {
  /** `false` when `eventId` was already processed (idempotent replay). */
  readonly processed: boolean;
  readonly suppressedCount: number;
}

/**
 * Local suppression list and webhook event deduplication (ADR-0031).
 * Addresses are stored normalized (trimmed, lowercased).
 */
export interface EmailSuppressionRepository {
  isSuppressed(email: string): Promise<boolean>;
  findSuppressedEmails(emails: readonly string[]): Promise<ReadonlySet<string>>;
  recordWebhookEvent(
    command: RecordEmailWebhookEventCommand,
  ): Promise<RecordEmailWebhookEventOutcome>;
}
