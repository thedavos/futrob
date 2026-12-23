import type { ActorId, ClockPort, IdGeneratorPort, OrganizationId } from "@futrob/shared-kernel";
import {
  EMAIL_CLAIM_LEASE_MINUTES,
  EMAIL_SKIP_REASON,
  nextEmailAttemptAt,
  type EmailDelivery,
  type EmailDeliveryOutcome,
  type EmailSkipReason,
} from "../../domain/entities/email-delivery.ts";
import { isCriticalEmail } from "../../domain/entities/email-intent.ts";
import {
  defaultEmailPreferences,
  type EmailPreferences,
} from "../../domain/entities/email-preferences.ts";
import type { EmailOutboxRepository } from "../../domain/ports/email-outbox.repository.ts";
import type { EmailPreferencesRepository } from "../../domain/ports/email-preferences.repository.ts";
import type { EmailSuppressionRepository } from "../../domain/ports/email-suppression.repository.ts";
import { normalizeEmailAddress } from "../../domain/entities/email-suppression.ts";
import type {
  EmailChannelAccessPort,
  EmailContact,
  EmailContactsPort,
} from "../../domain/ports/email-recipients.port.ts";
import type { EmailMessage, EmailSenderPort } from "../../domain/ports/email-sender.port.ts";
import { renderEmail } from "../../domain/templates/render-email.ts";

export const EMAIL_DISPATCH_BATCH = 50;

export interface DispatchEmailsOutput {
  readonly sent: number;
  readonly retried: number;
  readonly failed: number;
  readonly skipped: number;
}

export interface EmailLinks {
  readonly webBaseUrl: string;
  /** Page that confirms the opt-out. */
  unsubscribeUrl(token: string): string;
  /** RFC 8058 one-click endpoint; a POST to it opts out without a page. */
  oneClickUnsubscribeUrl(token: string): string;
}

/**
 * Sends the due emails of the outbox. Every claimed delivery settles as sent, skipped,
 * failed or retried with backoff, so a provider outage only delays email: the command
 * that produced the fact committed long before.
 */
export class DispatchEmailsUseCase {
  constructor(
    private readonly deps: {
      readonly outbox: EmailOutboxRepository;
      readonly sender: EmailSenderPort;
      readonly contacts: EmailContactsPort;
      readonly preferences: EmailPreferencesRepository;
      readonly suppressions?: EmailSuppressionRepository;
      readonly channelAccess: EmailChannelAccessPort;
      readonly links: EmailLinks;
      readonly clock: ClockPort;
      readonly ids: IdGeneratorPort;
    },
  ) {}

  async execute(input: { readonly limit?: number } = {}): Promise<DispatchEmailsOutput> {
    const now = this.deps.clock.now();
    const claimed = await this.deps.outbox.claimDue({
      now,
      leaseUntil: new Date(now.getTime() + EMAIL_CLAIM_LEASE_MINUTES * 60_000),
      limit: input.limit ?? EMAIL_DISPATCH_BATCH,
    });
    if (claimed.length === 0) return { sent: 0, retried: 0, failed: 0, skipped: 0 };
    const recipients = [...new Set(claimed.map((delivery) => delivery.recipientActorId))];
    const [contactRows, storedPreferences] = await Promise.all([
      this.deps.contacts.listByActorIds(recipients),
      this.deps.preferences.findByActors(recipients),
    ]);
    // One plan read per organization and one preferences read per batch (#403); a recipient
    // without preferences still gets its defaults stored once, only when an email needs them.
    const batch: DispatchBatch = {
      contacts: new Map(contactRows.map((contact) => [contact.actorId, contact])),
      emailAllowed: new Map(),
      preferences: new Map(
        storedPreferences.map((preferences) => [preferences.actorId, Promise.resolve(preferences)]),
      ),
    };
    const totals = { sent: 0, retried: 0, failed: 0, skipped: 0 };
    for (const delivery of claimed) {
      const outcome = await this.attempt(delivery, batch);
      await this.deps.outbox.settle(delivery.id, outcome);
      totals[OUTCOME_TOTAL[outcome.kind]] += 1;
    }
    return totals;
  }

  private async attempt(
    delivery: EmailDelivery,
    batch: DispatchBatch,
  ): Promise<EmailDeliveryOutcome> {
    const skipped = (reason: EmailSkipReason): EmailDeliveryOutcome => ({
      kind: "skipped",
      reason,
      at: this.deps.clock.now(),
    });
    if (!(await this.emailAllowed(delivery.organizationId, batch))) {
      return skipped(EMAIL_SKIP_REASON.planWithoutEmail);
    }
    const contact = batch.contacts.get(delivery.recipientActorId);
    // No contact means no address to write to, even for a pinned request: a deleted account
    // keeps neither contact nor preferences, and this check must not recreate them.
    if (!contact) return skipped(EMAIL_SKIP_REASON.noAddress);
    const critical = isCriticalEmail(delivery.intent.template);
    const preferences = critical
      ? await this.preferencesOf(delivery.recipientActorId, batch)
      : await this.currentPreferencesOf(delivery.recipientActorId, batch);
    if (!critical && !preferences.nonCriticalEmail) return skipped(EMAIL_SKIP_REASON.optedOut);
    if (!critical && this.deps.suppressions) {
      const targetEmail = normalizeEmailAddress(delivery.message?.to ?? contact.email);
      if (await this.deps.suppressions.isSuppressed(targetEmail)) {
        return skipped(EMAIL_SKIP_REASON.suppressed);
      }
    }
    // A started send keeps its request: the idempotency key belongs to that exact body.
    if (delivery.message) return this.send(delivery, delivery.message);

    const rendered = renderEmail({
      intent: delivery.intent,
      locale: preferences.locale,
      recipientName: contact.displayName,
      webBaseUrl: this.deps.links.webBaseUrl,
      unsubscribeUrl: this.deps.links.unsubscribeUrl(preferences.unsubscribeToken),
      oneClickUnsubscribeUrl: this.deps.links.oneClickUnsubscribeUrl(preferences.unsubscribeToken),
    });
    const message = await this.deps.outbox.pinMessage(delivery.id, {
      to: contact.email,
      ...rendered,
      idempotencyKey: `email-delivery/${delivery.id}`,
    });
    return this.send(delivery, message);
  }

  private async send(
    delivery: EmailDelivery,
    message: EmailMessage,
  ): Promise<EmailDeliveryOutcome> {
    const sent = await this.deps.sender.send(message);
    const at = this.deps.clock.now();
    if (sent.isOk()) return { kind: "sent", providerMessageId: sent.value.providerMessageId, at };
    const nextAttemptAt = sent.error.retryable ? nextEmailAttemptAt(delivery.attempts, at) : null;
    return nextAttemptAt
      ? { kind: "retry", error: sent.error.message, nextAttemptAt }
      : { kind: "failed", error: sent.error.message, at };
  }

  private emailAllowed(organizationId: OrganizationId, batch: DispatchBatch): Promise<boolean> {
    const known = batch.emailAllowed.get(organizationId);
    if (known) return known;
    const allowed = this.deps.channelAccess.allowsEmail(organizationId);
    batch.emailAllowed.set(organizationId, allowed);
    return allowed;
  }

  /**
   * Preferences as they stand before a non-critical email is pinned and sent: an opt-out saved
   * after the batch read but before this read still stops it (ADR-0031).
   */
  private async currentPreferencesOf(
    actorId: ActorId,
    batch: DispatchBatch,
  ): Promise<EmailPreferences> {
    const current = await this.deps.preferences.findByActor(actorId);
    if (!current) return this.preferencesOf(actorId, batch);
    batch.preferences.set(actorId, Promise.resolve(current));
    return current;
  }

  private preferencesOf(actorId: ActorId, batch: DispatchBatch): Promise<EmailPreferences> {
    const known = batch.preferences.get(actorId);
    if (known) return known;
    const stored = this.deps.preferences.insertIfAbsent(
      defaultEmailPreferences({
        actorId,
        unsubscribeToken: this.deps.ids.generate(),
        now: this.deps.clock.now(),
      }),
    );
    batch.preferences.set(actorId, stored);
    return stored;
  }
}

/** What one claimed batch reads once and shares between its deliveries. */
interface DispatchBatch {
  readonly contacts: ReadonlyMap<ActorId, EmailContact>;
  readonly emailAllowed: Map<OrganizationId, Promise<boolean>>;
  readonly preferences: Map<ActorId, Promise<EmailPreferences>>;
}

const OUTCOME_TOTAL = {
  sent: "sent",
  retry: "retried",
  failed: "failed",
  skipped: "skipped",
} as const satisfies Record<EmailDeliveryOutcome["kind"], keyof DispatchEmailsOutput>;
