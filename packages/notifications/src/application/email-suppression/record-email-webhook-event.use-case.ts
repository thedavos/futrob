import type { ClockPort } from "@futrob/shared-kernel";
import {
  EMAIL_SUPPRESSION_REASON,
  normalizeEmailAddress,
  type EmailSuppressionReason,
} from "../../domain/entities/email-suppression.ts";
import type {
  EmailSuppressionEntry,
  EmailSuppressionRepository,
  RecordEmailWebhookEventOutcome,
} from "../../domain/ports/email-suppression.repository.ts";

export interface RecordEmailWebhookEventInput {
  /** Unique delivery/message identifier from the webhook provider (e.g. `svix-id`). */
  readonly eventId: string;
  readonly provider: string;
  readonly eventType: string;
  readonly recipients: readonly string[];
  readonly bounceType?: string | null;
  readonly providerMessageId?: string | null;
}

function suppressionReasonFor(
  eventType: string,
  bounceType: string | null | undefined,
): EmailSuppressionReason | null {
  if (eventType === "email.complained") return EMAIL_SUPPRESSION_REASON.complained;
  if (eventType === "email.bounced") {
    // Only confirmed permanent bounces suppress future non-critical sends
    // (Resend bounce.type: Permanent | Temporary | Undetermined).
    return bounceType?.trim().toLowerCase() === "permanent"
      ? EMAIL_SUPPRESSION_REASON.bounced
      : null;
  }
  return null;
}

/**
 * Records a verified email webhook event idempotently and adds permanently bounced or
 * complained addresses to the local suppression list (ADR-0031).
 */
export class RecordEmailWebhookEventUseCase {
  constructor(
    private readonly deps: {
      readonly suppressions: EmailSuppressionRepository;
      readonly clock: ClockPort;
    },
  ) {}

  async execute(input: RecordEmailWebhookEventInput): Promise<RecordEmailWebhookEventOutcome> {
    const reason = suppressionReasonFor(input.eventType, input.bounceType);
    const suppressions: EmailSuppressionEntry[] = [];
    if (reason) {
      const seen = new Set<string>();
      for (const rawEmail of input.recipients) {
        const email = normalizeEmailAddress(rawEmail);
        if (!email || seen.has(email)) continue;
        seen.add(email);
        suppressions.push({
          email,
          reason,
          providerMessageId: input.providerMessageId ?? null,
        });
      }
    }
    return this.deps.suppressions.recordWebhookEvent({
      eventId: input.eventId,
      provider: input.provider,
      eventType: input.eventType,
      receivedAt: this.deps.clock.now(),
      suppressions,
    });
  }
}
